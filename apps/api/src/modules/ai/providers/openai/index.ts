import OpenAI, { toFile } from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type { Usage } from '@nexus/types';

import { env } from '../../../../env';
import { withUnrecoverable } from '../../../../queue-errors';
import { AIProviderError, toAIProviderError } from '../deepseek/errors';
import { toOpenAIResponsesInput } from '../openai-format';
import type {
  EmbeddingProvider,
  StructuredToolCallInput,
  StructuredToolCallProvider,
  StructuredToolCallResult,
  TranscriptionInput,
  TranscriptionProvider,
} from '../../types';

/** Must match the pgvector column dimensions (`knowledge_source_chunks.embedding`). */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Chunks are ~800 tokens; 100 inputs stays well under the 2048-input and 300k-token
 * per-request caps.
 */
export const EMBEDDING_BATCH_SIZE = 100;

/** 400/401/403/404 (bad input, bad key, forbidden, missing model) won't improve on retry. */
const EMBEDDING_UNRECOVERABLE_STATUSES = [400, 401, 403, 404];

/**
 * Statuses that retrying can't fix: bad/corrupt audio (400/415/422), bad key or access
 * (401/403), missing model (404), oversized file (413). 429/5xx/network still retry.
 */
const TRANSCRIPTION_UNRECOVERABLE_STATUSES = [400, 401, 403, 404, 413, 415, 422];

function toUsage(u?: { input_tokens?: number; output_tokens?: number }): Usage | undefined {
  if (!u) return undefined;
  return { inputTokens: u.input_tokens ?? 0, outputTokens: u.output_tokens ?? 0 };
}

/** OpenAI backs embeddings, audio transcription, and structured tool calls. */
export class OpenAIProvider
  implements EmbeddingProvider, TranscriptionProvider, StructuredToolCallProvider
{
  readonly name = 'openai' as const;

  constructor(private readonly getClient: () => OpenAI) {}

  async callTool(input: StructuredToolCallInput): Promise<StructuredToolCallResult> {
    const { instructions, input: responseInput } = toOpenAIResponsesInput(input.messages);

    try {
      // Responses structured output keeps reasoning models working and avoids the
      // Chat Completions forced-tool restrictions on newer models. The same Zod schema
      // is still validated locally by attemptToolCall.
      const res = await this.getClient().responses.create(
        {
          model: input.model,
          max_output_tokens: input.maxTokens,
          ...(instructions ? { instructions } : {}),
          input: responseInput,
          text: {
            format: zodTextFormat(input.toolParamsSchema, input.toolName, {
              description: input.toolDescription,
            }),
          },
        },
        // Set per request: embeddings share this client and keep the SDK defaults.
        { maxRetries: 0, timeout: env.AI_RUN_TIMEOUT_MS },
      );

      const status = res.status ?? 'unknown';

      // An incomplete response can still contain partial JSON; never treat it as a result.
      const toolCall =
        status === 'completed' && res.output_text
          ? { name: input.toolName, arguments: res.output_text }
          : undefined;

      return {
        finishReason:
          status === 'completed'
            ? 'stop'
            : status === 'incomplete' && res.incomplete_details?.reason === 'max_output_tokens'
              ? 'length'
              : (res.incomplete_details?.reason ?? status),
        usage: toUsage(res.usage),
        toolCall,
      };
    } catch (err) {
      throw toAIProviderError(err);
    }
  }

  get model() {
    return env.AI_EMBEDDING_MODEL;
  }

  get dimensions() {
    return EMBEDDING_DIMENSIONS;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const vectors: number[][] = [];

    // Sequential batches preserve input order and avoid bursts of rate-limit pressure.
    for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE);

      const batchVectors = await withUnrecoverable({
        promise: this.getClient()
          // Dimensions must match the pgvector column; without this, a model with a
          // different default fails only later at insert time.
          .embeddings.create({ model: this.model, input: batch, dimensions: this.dimensions })
          .then((response) => {
            const ordered = response.data
              .slice()
              .sort((a, b) => a.index - b.index)
              .map((entry) => entry.embedding);

            // A model that ignores `dimensions` would otherwise fail later in pgvector.
            for (const vector of ordered) {
              if (vector.length !== this.dimensions) {
                throw new AIProviderError(
                  'config',
                  `Embedding model ${this.model} returned ${vector.length} dimensions; expected ${this.dimensions}.`,
                );
              }
            }

            return ordered;
          }),
        isUnrecoverable: (error) =>
          (error instanceof AIProviderError && error.kind === 'config') ||
          (error instanceof OpenAI.APIError &&
            EMBEDDING_UNRECOVERABLE_STATUSES.includes(error.status ?? 0)),
      });

      vectors.push(...batchVectors);
    }

    return vectors;
  }

  async transcribe({ body, name, mimeType }: TranscriptionInput): Promise<string> {
    // OpenAI infers the format from the file name, so keep the original extension.
    const file = await toFile(body, name, { type: mimeType });

    const result = await withUnrecoverable({
      promise: this.getClient().audio.transcriptions.create(
        // gpt-transcribe should be called with json, which returns the transcript in `text`.
        { file, model: env.AI_TRANSCRIPTION_MODEL, response_format: 'json' },
        // BullMQ already retries the job; SDK retries on top would multiply billed attempts.
        { maxRetries: 0, timeout: env.AI_TRANSCRIPTION_TIMEOUT_MS },
      ),
      isUnrecoverable: (error) =>
        error instanceof OpenAI.APIError &&
        TRANSCRIPTION_UNRECOVERABLE_STATUSES.includes(error.status ?? 0),
    });

    return result.text;
  }
}
