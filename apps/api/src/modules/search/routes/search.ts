import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';
import { getDb } from '@nexus/db';

import { errorResponseSchema, searchQuerySchema, searchResultsSchema } from '@nexus/zod-schemas';

import { getUser } from '../../../auth-middleware';
import { bearerSecurity } from '../../../openapi';
import { SearchService } from '../service';

export const searchRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'get',
    path: '/',
    security: bearerSecurity,
    request: {
      query: searchQuerySchema.openapi('SearchQuery'),
    },
    responses: {
      200: {
        content: {
          'application/json': {
            schema: searchResultsSchema,
          },
        },
        description: 'Search across the workspace',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
    },
  }),
  handler: async (c) => {
    const query = c.req.valid('query');
    const user = getUser(c);

    const results = await SearchService(getDb()).search({ userId: user.id, ...query });

    return c.json(results, 200);
  },
});
