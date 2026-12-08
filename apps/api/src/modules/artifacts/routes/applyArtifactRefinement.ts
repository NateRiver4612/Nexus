import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  applyArtifactRefinementSchema,
  artifactIdParamsSchema,
  artifactWriteResultSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { getArtifact } from '../../../lib/hono-context';
import { bearerSecurity } from '../../../openapi';
import { requireArtifactAccess } from '../middlewares';
import { ArtifactService } from '../service';

export const applyArtifactRefinementRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/{artifactId}/refinement/apply',
    security: bearerSecurity,
    middleware: [requireArtifactAccess],
    request: {
      params: artifactIdParamsSchema,
      body: {
        content: {
          'application/json': {
            schema: applyArtifactRefinementSchema.openapi('ApplyArtifactRefinement'),
          },
        },
        required: true,
      },
    },
    responses: {
      201: {
        content: { 'application/json': { schema: artifactWriteResultSchema } },
        description: 'Applied the pending refinement as a new artifact version',
      },
      400: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'The refinement or its base version no longer exists',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Artifact or refinement not found',
      },
    },
  }),
  handler: async (c) => {
    const artifact = getArtifact(c);
    const user = getUser(c);
    const { content } = c.req.valid('json');

    const result = await ArtifactService(getDb()).applyRefinement({
      artifactId: artifact.id,
      userId: user.id,
      content,
    });
    return c.json(result, 201);
  },
});
