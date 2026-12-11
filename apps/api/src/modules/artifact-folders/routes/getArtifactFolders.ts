import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactFolderListQuerySchema,
  artifactFolderListSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { assertProjectAccess } from '../../projects/service';
import { ArtifactFolderService } from '../service';

export const getArtifactFoldersRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'get',
    path: '/',
    request: {
      query: artifactFolderListQuerySchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: artifactFolderListSchema } },
        description: 'Folders for this project',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Project not found',
      },
    },
  }),
  handler: async (c) => {
    const { projectId } = c.req.valid('query');
    const user = getUser(c);
    const db = getDb();

    await assertProjectAccess(db, user.id, projectId);

    const folders = await ArtifactFolderService(db).list(projectId);
    return c.json(folders, 200);
  },
});
