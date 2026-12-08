import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactIdParamsSchema,
  artifactRefinementSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getArtifact } from '../../../lib/hono-context';
import { bearerSecurity } from '../../../openapi';
import { requireArtifactAccess } from '../middlewares';
import { ArtifactService } from '../service';

export const getArtifactRefinementRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'get',
    path: '/{artifactId}/refinement',
    security: bearerSecurity,
    middleware: [requireArtifactAccess],
    request: {
      params: artifactIdParamsSchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: artifactRefinementSchema.nullable() } },
        description: 'Pending refinement for this artifact, or null',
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
    const refinement = await ArtifactService(getDb()).getRefinement(artifact.id);
    return c.json(refinement ?? null, 200);
  },
});
