import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactFolderSchema,
  errorResponseSchema,
  folderIdParamsSchema,
  updateArtifactFolderSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { requireArtifactFolderAccess } from '../middlewares';
import { ArtifactFolderService } from '../service';

export const updateArtifactFolderRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'patch',
    path: '/{folderId}',
    middleware: [requireArtifactFolderAccess],
    request: {
      params: folderIdParamsSchema,
      body: {
        content: {
          'application/json': { schema: updateArtifactFolderSchema.openapi('UpdateFolder') },
        },
        required: true,
      },
    },
    responses: {
      200: {
        content: { 'application/json': { schema: artifactFolderSchema } },
        description: 'Folder updated',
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
    const body = c.req.valid('json');

    const folder = await ArtifactFolderService(getDb()).update(folderId, body);
    return c.json(folder, 200);
  },
});
