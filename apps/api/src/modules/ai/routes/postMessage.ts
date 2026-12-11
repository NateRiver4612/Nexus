import { createRoute, defineOpenAPIRoute, z } from '@hono/zod-openapi';

import {
  citationKey,
  conversationIdParamsSchema,
  createMessageSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb, type AiRun, type Db } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import {
  ConversationService,
  DEFAULT_CONVERSATION_TITLE,
  type ConversationServiceType,
} from '../conversations/service';
import { toAIProviderError, type AIProviderErrorKind } from '../providers/deepseek/errors';
import type { AIProvider, ChatMessage } from '../types';
import { AIService, type AIServiceType } from '../service';
import { getDeepSeekProvider } from '../providers';
import { modelForTask } from '../../../lib/client';
import {
  buildConversationArtifactContext,
  buildCurrentTaskContext,
  buildDeliverableContext,
  buildProjectGeneralContext,
} from '../chat/contextBuilder';
import { buildProjectChatSystemPrompt } from '../prompts/projectChat';
import { streamSSE } from 'hono/streaming';
import type { Context } from 'hono';
import type {
  ChatArtifactEventType,
  ChatArtifactType,
  ChatCitationType,
  ChatQuestionEventType,
  ChatQuestionsType,
  ChatTextDeltaEventType,
  ChatDoneEventType,
  ChatErrorEventType,
  ChatSourcesEventType,
  ChatToolEventType,
  Usage,
  ChatToolTraceType,
} from '@nexus/types';
import { collectUrls } from '@nexus/shared-helpers';

import { generateConversationTitle } from '../chat/generateTitle';
import { toModelMessages } from '../chat/historyContext';
import { runChatLoop } from '../chat/runChatLoop';
import { projectChatTools, webSearchEnabled } from '../tools/registry';
import { AttachmentService } from '../attachments/service';
import { DeliverableService } from '../../deliverables/service';
import { KnowledgeService } from '../../knowledge/service';
import { TaskService } from '../../tasks/service';
import { attachmentsOf, formatAttachedFiles } from '../chat/attachmentContext';

const HISTORY_LIMIT = 20;
/** DeepSeek's max completion budget. Chat artifacts can be long, so don't rely on the provider default. */
const PROJECT_CHAT_MAX_TOKENS = 8192;

const mergeTokens = ({ a, b }: { a: Usage; b: Usage }): Usage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});

/** What the user sees. Provider messages can leak internals, so we pick the text by kind. */
const userFacingError = (kind: AIProviderErrorKind) => {
  switch (kind) {
    case 'rate_limited':
      return 'The assistant is busy right now. Please try again in a moment.';
    case 'unavailable':
      return 'The assistant is temporarily unavailable. Please try again after a few minutes.';
    case 'truncated':
      return 'The reply was cut off before it finished. Please try again, or ask for a shorter version.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
};

// Correctly tells OpenAPI that the raw wire format is text chunks
// No False Promises to Client Generators
// Flexibility for Mixed Events
const RawFormatTextChunkDescription =
  'SSE stream. Events: `text-delta` {text}, `tool` {id, name, label, status}, `sources` {sources}, `artifact` {artifact}, `question` {questions}, `done` {messageId, runId, title?}, `error` {kind, message}.';

export const postMessageRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/conversations/{conversationId}/messages',
    request: {
      params: conversationIdParamsSchema,
      body: {
        content: {
          'application/json': { schema: createMessageSchema.openapi('CreateMessage') },
        },
        required: true,
      },
    },
    responses: {
      200: {
        content: {
          'text/event-stream': {
            schema: z.string().openapi({
              description: RawFormatTextChunkDescription,
            }),
          },
        },
        description: 'Assistant reply, streamed',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Conversation not found',
      },
    },
  }),
  handler: async (c) => {
    // Request inputs: path id, message body, authenticated user (never model-supplied).
    const { conversationId } = c.req.valid('param');
    const { content, attachmentIds, deliverableId } = c.req.valid('json');
    const user = getUser(c);

    const db = getDb();

    const conversationService = ConversationService(db);
    const aiService = AIService(db);

    // Provider + model are chosen server-side per task; callers can't override them.
    const provider = getDeepSeekProvider();
    const model = modelForTask('project-chat');

    // Everything that can fail with a normal HTTP error (404 on a missing or foreign
    // conversation) happens before the stream opens. Once streaming starts the status is
    // already 200, so failures from then on can only be reported as `error` events.
    const conversation = await conversationService.get({
      id: conversationId,
      userId: user.id,
    });

    // Files produced in a task chat inherit that task and its current milestone.
    const taskScope = conversation.taskId
      ? await TaskService(db).getArtifactScope(conversation.taskId)
      : undefined;
    const taskId = conversation.taskId;
    const milestoneId = taskScope?.milestoneId ?? null;

    // A targeted deliverable must be one the project has selected; otherwise it's a bad request.
    const targetDeliverable = deliverableId
      ? await DeliverableService(db).ensureSelected(conversation.projectId, deliverableId)
      : undefined;

    // Load and validate this turn's attachments before saving anything: each must be ready,
    // belong to this conversation+user, and not already be attached to a message.
    const attachmentRows = await AttachmentService(db).listReadyForSend({
      conversationId,
      userId: user.id,
      attachmentIds,
    });

    const saved = await conversationService.appendUserMessage({
      conversationId,
      userId: user.id,
      content,
      deliverableId: targetDeliverable?.id,
      attachments: attachmentRows.map((attachment) => ({
        id: attachment.id,
        name: attachment.name,
        mimeType: attachment.mimeType,
        size: attachment.size,
      })),
    });

    // Fetch recent history and both context blocks in parallel for the system prompt.
    const [history, projectCard, artifactContext, deliverableContext, currentTaskContext] =
      await Promise.all([
        // Includes the user message we just saved, oldest first.
        conversationService.getMessages({ conversationId, userId: user.id, limit: HISTORY_LIMIT }),
        buildProjectGeneralContext({ db, projectId: conversation.projectId }),
        buildConversationArtifactContext({
          db,
          projectId: conversation.projectId,
          conversationId,
        }),
        buildDeliverableContext({ db, projectId: conversation.projectId }),
        // Project-level chats have no task, so the section is simply omitted.
        taskId
          ? buildCurrentTaskContext({ db, projectId: conversation.projectId, taskId })
          : Promise.resolve(''),
      ]);

    // Each sent file also becomes a project knowledge source, sharing the attachment's S3
    // object (deduped at upload confirm). Done after the artifact context is built so the new
    // sources don't pollute this turn's prompt. Best-effort: a failed save must not break the reply.
    if (attachmentRows.length > 0) {
      try {
        await KnowledgeService(db).createSourcesFromAttachments({
          projectId: conversation.projectId,
          userId: user.id,
          attachments: attachmentRows.map((attachment) => ({
            name: attachment.name,
            mimeType: attachment.mimeType,
            size: attachment.size,
            storageKey: attachment.storageKey,
            extractedText: attachment.extractedText,
          })),
        });
      } catch (error) {
        console.warn(
          `[postMessage] could not add ${attachmentRows.length} attachment(s) to knowledge`,
          error,
        );
      }
    }

    // Char counts for earlier-turn attachments, so their stubs can say how big the file is.
    const earlierAttachmentIds = [
      ...new Set(
        history.messages
          .filter((message) => message.id !== saved.id)
          .flatMap((message) => attachmentsOf(message.metadata).map((a) => a.id)),
      ),
    ];
    const charCounts = await AttachmentService(db).getCharCounts({
      conversationId,
      userId: user.id,
      ids: earlierAttachmentIds,
    });

    const currentTurnText = new Map(
      attachmentRows.map((attachment) => [attachment.id, attachment.extractedText ?? '']),
    );

    // Names go into the system prompt; the full text stays in the inline `<attachment>` blocks.
    // Without this the model only sees the generated artifacts list and can mistake "this file"
    // for one of those instead of the file the user just attached.
    const attachedFilesContext = formatAttachedFiles(
      attachmentRows.map((attachment) => ({
        name: attachment.name,
        chars: attachment.extractedText?.length ?? 0,
      })),
    );

    const hasCurrentAttachments = attachmentRows.length > 0;

    // On an attachment turn the saved-artifacts list is the competing referent that makes the
    // model read a generated file instead of the upload, so drop it for this turn. Naming the
    // attachments in the turn request keeps "this file" bound to them.
    const turnRequest = [
      targetDeliverable
        ? `The user asked to generate deliverable "${targetDeliverable.name}" (id: ${targetDeliverable.id}).`
        : '',
      hasCurrentAttachments
        ? `The user attached ${attachmentRows.map((attachment) => `"${attachment.name}"`).join(', ')} to this message; "this file" refers to that attachment, not a saved artifact.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    // Prompt shape:
    //   [{ role: 'system', content: '<project card + instructions>' },
    //    { role: 'user', content: 'Hi' }, { role: 'assistant', content: '…' }, …]
    // Dropping `system` history rows keeps our one system prompt authoritative. Attachment text is
    // injected as separate `system` messages (never into `messages.content`), so `allowedUrls`
    // below still scans only what the user typed.
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: buildProjectChatSystemPrompt({
          projectCard,
          currentTask: currentTaskContext,
          artifactContext: hasCurrentAttachments ? '' : artifactContext,
          attachedFiles: attachedFilesContext,
          deliverableContext,
          turnRequest,
          today: new Date().toISOString().slice(0, 10),
          webSearchEnabled,
        }),
      },
      ...history.messages.flatMap((message) =>
        toModelMessages({
          message,
          currentMessageId: saved.id,
          currentTurnText,
          charCounts,
        }),
      ),
    ];

    // Open the run row first so the streamed `done`/`error` events can reference run.id.
    const run = await aiService.startChatRun({
      projectId: conversation.projectId,
      userId: user.id,
      model,
    });

    return streamProjectChat({
      ctx: { c, db, userId: user.id, provider },
      run,
      conversationId,
      content,
      messages,
      conversation,
      taskId,
      milestoneId,
      model,
      conversations: conversationService,
      aiService,
    });
  },
});

type StreamProjectChatProps = {
  ctx: {
    c: Context;
    db: Db;
    userId: string;
    provider: AIProvider;
  };
  conversationId: string;
  content: string;
  messages: ChatMessage[];
  conversation: {
    id: string;
    projectId: string;
    title: string;
  };
  taskId: string | null;
  milestoneId: string | null;
  model: string;
  run: AiRun;
  conversations: ConversationServiceType;
  aiService: AIServiceType;
};

async function streamProjectChat({
  ctx: { c, db, userId, provider },
  conversationId,
  content,
  messages,
  conversation,
  taskId,
  milestoneId,
  model,
  run,
  conversations,
  aiService,
}: StreamProjectChatProps) {
  return streamSSE(c, async (stream) => {
    // One signal per request: a client disconnect aborts the model stream and any tool run.
    const controller = new AbortController();

    // The HTTP connection closed → stop the upstream stream instead of wasting tokens.
    stream.onAbort(() => {
      console.warn('[project-chat] stream aborted (client disconnected or idle timeout)');
      controller.abort();
    });

    // A large tool call (e.g. an artifact) is buffered by the DSML sieve without emitting text, so
    // the stream can be silent for a long time. SSE comments keep the connection from idling out.
    const keepAlive = setInterval(() => {
      if (!stream.aborted) void stream.write(': keep-alive\n\n').catch(() => undefined);
    }, 15_000);

    // Single write path; skips writes after abort. Wire format:
    //   event: text-delta
    //   data: {"text":"…"}
    const send = async (
      event: 'text-delta' | 'tool' | 'sources' | 'artifact' | 'question' | 'done' | 'error',
      data: object,
    ): Promise<void> => {
      if (stream.aborted) {
        return;
      }

      await stream.writeSSE({
        event,
        data: JSON.stringify(data),
      });
    };

    // Accumulators for the whole turn (runChatLoop itself is per-iteration):
    //   text      → full reply, saved as the assistant message
    //   usage     → merged token totals for the run row
    //   toolTrace → persisted metadata: [{ name: 'searchKnowledge', status: 'done' }]
    //   citations → deduped by citationKey: Map<string, ChatCitationType>
    let text = '';
    let usage: Usage = {
      inputTokens: 0,
      outputTokens: 0,
    };
    const toolTrace: ChatToolTraceType = [];
    const citations = new Map<string, ChatCitationType>();
    const artifacts: ChatArtifactType[] = [];
    // `ask_user` ends the turn without text; its cards live in metadata instead.
    let questions: ChatQuestionsType | null = null;

    try {
      // Two levels on purpose: an error from the provider/loop is a normal failure we report
      // to the client; an error from our own save/rename code falls through to the outer catch.
      let failure: ReturnType<typeof toAIProviderError> | undefined;

      try {
        for await (const event of runChatLoop({
          model,
          messages,
          maxTokens: PROJECT_CHAT_MAX_TOKENS,
          signal: controller.signal,
          ctx: {
            db,
            projectId: conversation.projectId,
            conversationId: conversation.id,
            userId,
            taskId,
            milestoneId,
            // Seeded with every URL the user wrote in the loaded history. Assistant text is left
            // out on purpose: the model must not be able to authorize its own fetches.
            allowedUrls: new Set(
              messages.flatMap((message) =>
                message.role === 'user' && typeof message.content === 'string'
                  ? collectUrls({ text: message.content })
                  : [],
              ),
            ),
            artifactWrites: new Map(),
          },
          provider,
          tools: projectChatTools,
        })) {
          if (event.type === 'text-delta') {
            // Forward the delta, and accumulate locally for the saved message.
            text += event.text;
            await send('text-delta', { text: event.text } satisfies ChatTextDeltaEventType);
          } else if (event.type === 'usage') {
            // Not a wire event — totals only.
            usage = mergeTokens({ a: usage, b: event.usage });
          } else if (event.type === 'tool') {
            // 'running' is UI feedback; only terminal states go into persisted toolTrace.
            if (event.status !== 'running') {
              toolTrace.push({
                id: event.id,
                name: event.name,
                label: event.label,
                status: event.status,
              });
            }

            // Wire shape: { id, name, label, status: 'running' | 'done' | 'error' }
            await send('tool', {
              id: event.id,
              name: event.name,
              label: event.label,
              status: event.status,
            } satisfies ChatToolEventType);
          } else if (event.type === 'sources') {
            // Dedupe so repeated citations collapse in the saved metadata.
            for (const source of event.sources) citations.set(citationKey(source), source);
            await send('sources', { sources: event.sources } satisfies ChatSourcesEventType);
          } else if (event.type === 'artifact') {
            artifacts.push(event.artifact);
            // Wire shape: { artifact: { id, name, type, version } }
            await send('artifact', { artifact: event.artifact } satisfies ChatArtifactEventType);
          } else if (event.type === 'question') {
            questions = event.questions;
            // Wire shape: { questions: [{ id, prompt, kind, options?, allowOther? }] }
            await send('question', {
              questions: event.questions,
            } satisfies ChatQuestionEventType);
          }
        }
      } catch (err) {
        const aborted = controller.signal.aborted;
        console.error(
          `[project-chat] model/tool loop failed (run ${run.id}, aborted: ${aborted})`,
          err,
        );
        if (!aborted) {
          failure = toAIProviderError(err);
        }
      }

      // aborted → client left; failure → provider/loop error. Either way the reply is partial.
      const aborted = controller.signal.aborted;
      const partial = aborted || failure !== undefined;

      // The model can say "Done." even when create_artifact never ran (bad arguments, a
      // cut-off reply, or a handled failure). Correct that deterministically so the user is
      // never told a file was saved when it wasn't.
      const attemptedArtifact = toolTrace.some((entry) => entry.name === 'create_artifact');
      const savedArtifact = artifacts.length > 0;
      // Short success-sounding replies only, so a longer explanation is never rewritten.
      const bareSuccess =
        text.trim().length <= 60 && /^(done|saved|created|updated)\b/i.test(text.trim());
      const alreadyReportedFailure =
        /(not (been )?saved|wasn'?t saved|couldn'?t save|could not save|didn'?t save|failed to save|unable to save)/i.test(
          text,
        );

      if (
        !aborted &&
        !failure &&
        !savedArtifact &&
        (attemptedArtifact || bareSuccess) &&
        !alreadyReportedFailure
      ) {
        const warning = '\n\nNo file was saved — the write did not complete. Please try again.';
        text += warning;
        await send('text-delta', { text: warning });
      }

      // Keep whatever the user already saw, flagged `partial`, so a reload matches the screen.
      // A question-only turn is saved too: `ask_user` ends the turn with no text, and the cards
      // live in metadata. Nothing is saved only when neither text nor questions arrived. Metadata:
      //   {
      //    runId, partial?: true, tools?: [{ id, name, label, status }],
      //    citations?: [...],
      //    artifacts?: [{ id, name, type, version }],
      //    questions?: [{ id, prompt, kind, options?, allowOther? }]
      //   }
      let messageId: string | undefined;
      if (text.trim() || questions) {
        const saved = await conversations.appendAssistantMessage({
          conversationId,
          userId,
          content: text,
          metadata: {
            runId: run.id,
            ...(partial ? { partial: true } : {}),
            ...(toolTrace.length ? { tools: toolTrace } : {}),
            ...(citations.size ? { citations: [...citations.values()] } : {}),
            ...(artifacts.length ? { artifacts } : {}),
            ...(questions ? { questions } : {}),
          },
        });

        messageId = saved.id;
      }

      let title: string | undefined;

      // Auto-title only on a fresh, successful conversation with a saved reply.
      if (!partial && messageId && conversation.title === DEFAULT_CONVERSATION_TITLE) {
        const generated = await generateConversationTitle({
          provider,
          userId,
          conversationId,
          content,
          reply: text,
          signal: controller.signal,
          conversations,
        });

        if (generated.usage) usage = mergeTokens({ a: usage, b: generated.usage });

        title = generated.title;
      }

      if (failure) {
        // Mark the run failed before telling the client, so a reload never sees it as running.
        await aiService.failRun({
          id: run.id,
          usage,
          errorMessage: failure.message,
        });

        // Wire shape: { kind: 'rate_limited' | 'unavailable' | 'unknown', message: <user-facing> }
        await send('error', {
          kind: failure.kind,
          message: userFacingError(failure.kind),
        } satisfies ChatErrorEventType);

        return;
      }

      // Success: persist token totals, then close the stream with `done`.
      await aiService.completeRun({
        id: run.id,
        usage,
      });

      if (!aborted) {
        if (messageId) {
          // Wire shape: { messageId, runId, title? }
          await send('done', {
            messageId,
            runId: run.id,
            title,
          } satisfies ChatDoneEventType);
        } else {
          // Empty reply (no text, no error) still needs a terminal event.
          await send('error', {
            kind: 'unknown',
            message: 'The assistant returned an empty reply. Please try again.',
          } satisfies ChatErrorEventType);
        }
      }
    } catch (err) {
      // Last-resort catch (e.g. save/rename threw): mark the run failed and tell the client.
      // Secondary failures are swallowed so the SSE response can still finish.
      console.error(`[project-chat] unexpected failure (run ${run.id})`, err);

      await aiService
        .failRun({
          id: run.id,
          usage,
          errorMessage: String(err),
        })
        .catch(() => undefined);

      await send('error', {
        kind: 'unknown',
        message: userFacingError('unknown'),
      }).catch(() => undefined);
    } finally {
      clearInterval(keepAlive);
    }
  });
}
