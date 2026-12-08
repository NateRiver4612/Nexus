import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  artifactFolderSchema,
  createArtifactFolderSchema,
  errorResponseSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { assertProjectAccess } from '../../projects/service';
import { ArtifactFolderService } from '../service';

export const createArtifactFolderRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/',
    request: {
      body: {
        content: {
          'application/json': { schema: createArtifactFolderSchema.openapi('CreateFolder') },
        },
        required: true,
      },
    },
    responses: {
      201: {
        content: { 'application/json': { schema: artifactFolderSchema } },
        description: 'Folder created',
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
    const body = c.req.valid('json');
    const user = getUser(c);
    const db = getDb();

    await assertProjectAccess(db, user.id, body.projectId);

    const folder = await ArtifactFolderService(db).create({
      projectId: body.projectId,
      input: body,
    });
    return c.json(folder, 201);
  },
});
