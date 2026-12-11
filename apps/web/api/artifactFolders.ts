import type {
  ArtifactFolderListType,
  ArtifactFolderType,
  CreateArtifactFolderInputType,
  UpdateArtifactFolderInputType,
} from '@nexus/types';

import { apiClient, handleResponse } from '@/lib/client';

export async function getArtifactFolders(projectId: string): Promise<ArtifactFolderListType> {
  return (await handleResponse(
    await apiClient.api.v1['artifact-folders'].$get({ query: { projectId } }),
  )) as ArtifactFolderListType;
}

export async function createArtifactFolder(
  input: CreateArtifactFolderInputType,
): Promise<ArtifactFolderType> {
  return (await handleResponse(
    await apiClient.api.v1['artifact-folders'].$post({ json: input }),
  )) as ArtifactFolderType;
}

export async function updateArtifactFolder({
  folderId,
  input,
}: {
  folderId: string;
  input: UpdateArtifactFolderInputType;
}): Promise<ArtifactFolderType> {
  return (await handleResponse(
    await apiClient.api.v1['artifact-folders'][':folderId'].$patch({
      param: { folderId },
      json: input,
    }),
  )) as ArtifactFolderType;
}

export async function deleteArtifactFolder(folderId: string) {
  return handleResponse(
    await apiClient.api.v1['artifact-folders'][':folderId'].$delete({ param: { folderId } }),
  );
}
