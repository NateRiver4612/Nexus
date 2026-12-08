import type { MiddlewareHandler } from 'hono';
import { getDb } from '@nexus/db';

import { ensure, ensureExists, NotFoundError } from '../../errors';
import { getUser } from '../../auth-middleware';
import { ProjectsRepository } from '../projects/repository';
import { ArtifactFolderRepository } from './repository';

/**
 * Guards folder routes whose path carries `:folderId`. Resolves the folder's project and
 * requires the user to be a workspace member, treating another workspace's folder as missing.
 */
export const requireArtifactFolderAccess: MiddlewareHandler = async (c, next) => {
  const user = getUser(c);
  const db = getDb();

  const folder = ensureExists(
    await ArtifactFolderRepository(db).getById(c.req.param('folderId')!),
    NotFoundError('Folder not found.'),
  );
  const project = ensureExists(
    await ProjectsRepository(db).getByIdRaw(folder.projectId),
    NotFoundError('Folder not found.'),
  );

  ensure(
    await ProjectsRepository(db).isWorkspaceMember(user.id, project.workspaceId),
    NotFoundError('Folder not found.'),
  );

  await next();
};
