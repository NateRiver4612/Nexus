import { OpenAPIHono } from '@hono/zod-openapi';

import { requireAuth } from '../../../auth-middleware';
import { createArtifactFolderRoute } from './createArtifactFolder';
import { deleteArtifactFolderRoute } from './deleteArtifactFolder';
import { getArtifactFoldersRoute } from './getArtifactFolders';
import { updateArtifactFolderRoute } from './updateArtifactFolder';

/** Artifact folders are their own resource: the path carries `:folderId`, never a project id. */
export function artifactFolderRoutes() {
  const app = new OpenAPIHono();
  app.use('*', requireAuth);

  return app.openapiRoutes([
    { route: getArtifactFoldersRoute.route, handler: getArtifactFoldersRoute.handler },
    { route: createArtifactFolderRoute.route, handler: createArtifactFolderRoute.handler },
    { route: updateArtifactFolderRoute.route, handler: updateArtifactFolderRoute.handler },
    { route: deleteArtifactFolderRoute.route, handler: deleteArtifactFolderRoute.handler },
  ] as const);
}
