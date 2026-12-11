import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactListQuerySchema,
  artifactListSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { bearerSecurity } from '../../../openapi';
import { ConversationService } from '../../ai/conversations/service';
import { assertProjectAccess } from '../../projects/service';
import { ArtifactService } from '../service';

export const getArtifactsRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'get',
    path: '/',
    security: bearerSecurity,
    request: {
      query: artifactListQuerySchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: artifactListSchema } },
        description: 'Artifacts for a project, a conversation, or the whole workspace',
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
    const { projectId, conversationId, folderId, milestoneId } = c.req.valid('query');
    const user = getUser(c);
    const db = getDb();

    // A conversation owns its project, so the project filter comes from the conversation.
    if (conversationId) {
      const conversation = await ConversationService(db).get({
        id: conversationId,
        userId: user.id,
      });
      await assertProjectAccess(db, user.id, conversation.projectId);

      const artifacts = await ArtifactService(db).list({
        projectId: conversation.projectId,
        conversationId,
      });
      return c.json(artifacts, 200);
    }

    // An explicit project filter must be a project the user can access; otherwise the list is
    // workspace-wide (membership-scoped inside the query).
    if (projectId) await assertProjectAccess(db, user.id, projectId);

    const artifacts = await ArtifactService(db).listWorkspace({
      userId: user.id,
      projectId,
      folderId,
      milestoneId,
    });
    return c.json(artifacts, 200);
  },
});
