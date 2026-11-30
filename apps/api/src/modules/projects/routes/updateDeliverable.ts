import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  deliverableParamsSchema,
  deliverableSchema,
  errorResponseSchema,
  successResponseSchema,
  updateDeliverableSchema,
} from '@nexus/zod-schemas';

import { getDb } from '@nexus/db';

import { DeliverableService } from '../../deliverables/service';

export const updateDeliverableRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'patch',
    path: '/:projectId/deliverables/:deliverableId',
    request: {
      params: deliverableParamsSchema,
      body: {
        content: { 'application/json': { schema: updateDeliverableSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: successResponseSchema(deliverableSchema) } },
        description: 'Deliverable updated',
      },
      400: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Invalid deliverable update',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Deliverable not found for this project',
      },
    },
  }),
  handler: async (c) => {
    const { projectId, deliverableId } = c.req.valid('param');
    const input = c.req.valid('json');

    const db = getDb();
    const service = DeliverableService(db);

    const item = await service.update(projectId, deliverableId, input);
    return c.json({ data: item, message: 'Deliverable updated' }, 200);
  },
});
