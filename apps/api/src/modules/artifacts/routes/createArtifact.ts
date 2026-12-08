import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import { artifactSchema, createArtifactSchema, errorResponseSchema } from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { ensure, NotFoundError } from '../../../errors';
import { bearerSecurity } from '../../../openapi';
import { ConversationService } from '../../ai/conversations/service';
import { assertProjectAccess } from '../../projects/service';
import { ArtifactService } from '../service';

export const createArtifactRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/',
    security: bearerSecurity,
    request: {
      body: {
        content: {
          'application/json': { schema: createArtifactSchema.openapi('CreateArtifact') },
        },
        required: true,
      },
    },
    responses: {
      201: {
        content: { 'application/json': { schema: artifactSchema } },
        description: 'Artifact created',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Project or conversation not found',
      },
    },
  }),
  handler: async (c) => {
    const body = c.req.valid('json');
    const user = getUser(c);
    const db = getDb();

    await assertProjectAccess(db, user.id, body.projectId);

    const conversation = await ConversationService(db).get({
      id: body.conversationId,
      userId: user.id,
    });
    ensure(conversation.projectId === body.projectId, NotFoundError('Conversation not found.'));

    const artifact = await ArtifactService(db).create(body, user.id);

    return c.json(artifact, 201);
  },
});
