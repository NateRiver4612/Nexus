import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import { errorResponseSchema, folderIdParamsSchema, okSchema } from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { requireArtifactFolderAccess } from '../middlewares';
import { ArtifactFolderService } from '../service';

export const deleteArtifactFolderRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'delete',
    path: '/{folderId}',
    middleware: [requireArtifactFolderAccess],
    request: {
      params: folderIdParamsSchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: okSchema } },
        description: 'Folder deleted; its artifacts stay and move to the project root',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Folder not found',
      },
    },
  }),
  handler: async (c) => {
    const { folderId } = c.req.valid('param');

    await ArtifactFolderService(getDb()).remove(folderId);
    return c.json({ ok: true }, 200);
  },
});
