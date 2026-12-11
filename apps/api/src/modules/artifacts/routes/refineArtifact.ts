import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactIdParamsSchema,
  artifactRefinementSchema,
  errorResponseSchema,
  refineArtifactSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { getArtifact } from '../../../lib/hono-context';
import { bearerSecurity } from '../../../openapi';
import { requireArtifactAccess } from '../middlewares';
import { ArtifactService } from '../service';

export const refineArtifactRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/{artifactId}/refine',
    security: bearerSecurity,
    middleware: [requireArtifactAccess],
    request: {
      params: artifactIdParamsSchema,
      body: {
        content: {
          'application/json': { schema: refineArtifactSchema.openapi('RefineArtifact') },
        },
        required: true,
      },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: artifactRefinementSchema } },
        description: 'Stored refinement proposal; it becomes a version only when applied',
      },
      400: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'The artifact is not editable text, or the instruction is invalid',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Artifact or version not found',
      },
    },
  }),
  handler: async (c) => {
    const artifact = getArtifact(c);
    const user = getUser(c);
    const { instruction, version } = c.req.valid('json');
    const service = ArtifactService(getDb());

    const proposal = await service.refineWithAi({
      artifactId: artifact.id,
      version,
      instruction,
    });

    const refinement = await service.saveRefinement({
      artifactId: artifact.id,
      baseVersion: proposal.version,
      instruction,
      content: proposal.content,
      mimeType: proposal.mimeType,
      userId: user.id,
    });
    return c.json(refinement, 200);
  },
});
