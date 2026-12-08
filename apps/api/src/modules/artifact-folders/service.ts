import type { Db } from '@nexus/db';
import type {
  ArtifactFolderType,
  CreateArtifactFolderInputType,
  UpdateArtifactFolderInputType,
} from '@nexus/types';
import { slugify } from '@nexus/shared-helpers';

import { ensureExists, NotFoundError } from '../../errors';
import { ArtifactFolderRepository } from './repository';
import type { ArtifactFolderRow } from './repository';

/** Project-scoped folders that group artifacts. A folder is a UI grouping only. */
export function ArtifactFolderService(db: Db) {
  const repository = ArtifactFolderRepository(db);

  async function list(projectId: string): Promise<ArtifactFolderType[]> {
    const rows = await repository.listByProject(projectId);
    return rows.map(toFolderView);
  }

  /** Reuses a user-supplied slug or derives one from the name, suffixing collisions. */
  async function uniqueSlug({
    projectId,
    base,
    excludeId,
  }: {
    projectId: string;
    base: string;
    excludeId?: string;
  }) {
    const root = slugify(base) || 'folder';
    let slug = root;
    let suffix = 2;

    for (;;) {
      const existing = await repository.findBySlug({ projectId, slug });
      if (!existing || existing.id === excludeId) return slug;
      slug = `${root}-${suffix}`;
      suffix += 1;
    }
  }

  async function create({
    projectId,
    input,
  }: {
    projectId: string;
    input: CreateArtifactFolderInputType;
  }): Promise<ArtifactFolderType> {
    const slug = await uniqueSlug({
      projectId,
      base: input.slug ?? input.name,
    });
    const rows = await repository.insert({
      projectId,
      name: input.name,
      slug,
      color: input.color ?? null,
    });
    return toFolderView(ensureExists(rows[0], NotFoundError('Folder not found.')));
  }

  async function update(
    id: string,
    input: UpdateArtifactFolderInputType,
  ): Promise<ArtifactFolderType> {
    const existing = ensureExists(await repository.getById(id), NotFoundError('Folder not found.'));

    const patch = {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.slug !== undefined && {
        slug: await uniqueSlug({
          projectId: existing.projectId,
          base: input.slug,
          excludeId: id,
        }),
      }),
      ...(input.color !== undefined && { color: input.color }),
    };

    const row = Object.keys(patch).length === 0 ? existing : await repository.update(id, patch);

    return toFolderView(ensureExists(row, NotFoundError('Folder not found.')));
  }

  async function remove(id: string) {
    // `artifacts.folder_id` is ON DELETE SET NULL, so the files fall back to the workspace root.
    await repository.delete(id);
  }

  return { list, create, update, remove };
}

function toFolderView(row: ArtifactFolderRow): ArtifactFolderType {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    slug: row.slug,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
