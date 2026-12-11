import { z } from '@hono/zod-openapi';

import { ArtifactService } from '../../artifacts/service';
import { AttachmentService } from '../attachments/service';
import { defineTool } from '../types';

const MAX_RESULT_CHARS = 16000;

export const readArtifactTool = defineTool({
  name: 'read_artifact',
  label: 'Reading artifact…',
  description:
    "Read the current text of a file the assistant saved earlier in this conversation, or a deliverable's artifact. Only for saved artifacts — a file the user attached is not an artifact and must be read with read_attachment (or from its inline <attachment> text). Use it when the user asks what is in an existing artifact, wants it shown, or wants it changed. Pass the exact name from the saved-artifacts list. Read before updating so the new version keeps the parts the user did not ask to change. When walking the user through it, keep its headings and order exact and elaborate rather than restate.",
  maxResultChars: MAX_RESULT_CHARS,
  parameters: z.object({
    name: z.string().min(1).max(255).describe('Exact artifact name from the saved-artifacts list.'),
  }),
  async run({ ctx, args }) {
    const service = ArtifactService(ctx.db);
    // A file saved earlier in this conversation first, then a deliverable's artifact (which may
    // have been generated in another conversation), matched by the deliverable's name.
    const artifact =
      (await service.findByName({ conversationId: ctx.conversationId, name: args.name })) ??
      (await service.findByDeliverableName({ projectId: ctx.projectId, name: args.name }));

    // The model supplies the name, so keep the result inside this conversation's project just
    // like get_task does for tasks.
    if (!artifact || artifact.projectId !== ctx.projectId) {
      // A name that matches an attached file is a wrong-tool choice, not a missing artifact.
      // Point the model at read_attachment so it doesn't fall back to an unrelated saved file.
      const attachment = await AttachmentService(ctx.db).findByName({
        conversationId: ctx.conversationId,
        name: args.name,
      });

      if (attachment?.userId === ctx.userId) {
        return {
          content: `"${args.name}" is a file the user attached to this conversation, not a saved artifact. Use read_attachment with the exact filename.`,
        };
      }

      return {
        content: `Artifact "${args.name}" not found in this conversation or this project's deliverables. Use the exact name from the saved-artifacts list, or create it.`,
      };
    }

    const { content, version, sources } = await service.getContent({ artifactId: artifact.id });

    return {
      content: JSON.stringify({
        name: artifact.name,
        type: artifact.type,
        version,
        content,
        sources,
      }),
    };
  },
});
