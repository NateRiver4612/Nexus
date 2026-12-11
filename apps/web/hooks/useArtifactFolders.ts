import {
  createArtifactFolder,
  deleteArtifactFolder,
  getArtifactFolders,
  updateArtifactFolder,
} from '@/api/artifactFolders';

import { createMutationHook } from './createMutation';
import { createQueryHook } from './createQuery';
import { artifactFolderKeys, artifactKeys } from './queryKeys';

export const useGetArtifactFolders = createQueryHook(getArtifactFolders, (projectId) =>
  artifactFolderKeys.list(projectId),
);

/** Folder changes also refresh artifact cards, whose path/name is joined from the folder. */
export const useCreateArtifactFolder = createMutationHook(createArtifactFolder, (queryClient) => ({
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: artifactFolderKeys.all });
    queryClient.invalidateQueries({ queryKey: artifactKeys.all });
  },
}));

export const useUpdateArtifactFolder = createMutationHook(updateArtifactFolder, (queryClient) => ({
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: artifactFolderKeys.all });
    queryClient.invalidateQueries({ queryKey: artifactKeys.all });
  },
}));

export const useDeleteArtifactFolder = createMutationHook(deleteArtifactFolder, (queryClient) => ({
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: artifactFolderKeys.all });
    queryClient.invalidateQueries({ queryKey: artifactKeys.all });
  },
}));
