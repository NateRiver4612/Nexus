import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactIdParamsSchema,
  artifactWriteResultSchema,
  errorResponseSchema,
  saveArtifactVersionSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { getArtifact } from '../../../lib/hono-context';
import { bearerSecurity } from '../../../openapi';
import { requireArtifactAccess } from '../middlewares';
import { ArtifactService } from '../service';

export const saveArtifactVersionRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/{artifactId}/versions',
    security: bearerSecurity,
    middleware: [requireArtifactAccess],
    request: {
      params: artifactIdParamsSchema,
      body: {
        content: {
          'application/json': { schema: saveArtifactVersionSchema.openapi('SaveArtifactVersion') },
        },
        required: true,
      },
    },
    responses: {
      201: {
        content: { 'application/json': { schema: artifactWriteResultSchema } },
        description: 'Saved manual edits as the next artifact version',
      },
      400: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'The artifact is not editable text, or the content is invalid',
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
    const { content } = c.req.valid('json');
    const user = getUser(c);

    const result = await ArtifactService(getDb()).saveTextVersion({
      artifactId: artifact.id,
      content,
      userId: user.id,
    });
    return c.json(result, 201);
  },
});
