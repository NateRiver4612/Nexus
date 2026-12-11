import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import { artifactIdParamsSchema, errorResponseSchema, okSchema } from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getArtifact } from '../../../lib/hono-context';
import { bearerSecurity } from '../../../openapi';
import { requireArtifactAccess } from '../middlewares';
import { ArtifactService } from '../service';

export const discardArtifactRefinementRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'delete',
    path: '/{artifactId}/refinement',
    security: bearerSecurity,
    middleware: [requireArtifactAccess],
    request: {
      params: artifactIdParamsSchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: okSchema } },
        description: 'Pending refinement discarded',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Artifact not found',
      },
    },
  }),
  handler: async (c) => {
    const artifact = getArtifact(c);
    await ArtifactService(getDb()).discardRefinement(artifact.id);
    return c.json({ ok: true }, 200);
  },
});
