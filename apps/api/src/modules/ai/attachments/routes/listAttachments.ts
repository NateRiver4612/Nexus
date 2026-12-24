import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  attachmentListSchema,
  conversationIdParamsSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../../auth-middleware';
import { AttachmentService } from '../service';

export const listAttachmentsRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'get',
    path: '/conversations/{conversationId}/attachments',
    request: {
      params: conversationIdParamsSchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: attachmentListSchema } },
        description: 'Unsent attachments in this conversation',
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
    const { conversationId } = c.req.valid('param');
    const user = getUser(c);

    const attachments = await AttachmentService(getDb()).listDrafts({
      conversationId,
      userId: user.id,
    });

    return c.json(attachments, 200);
  },
});
