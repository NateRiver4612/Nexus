import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { UpdateArtifactInputType } from '@nexus/types';

import {
  applyArtifactRefinement,
  deleteArtifact,
  discardArtifactRefinement,
  getArtifactContent,
  getArtifactRefinement,
  getArtifacts,
  refineArtifact,
  saveArtifactVersion,
  updateArtifact,
} from '@/api/artifacts';

import { createMutationHook } from './createMutation';
import { createQueryHook } from './createQuery';
import { artifactKeys, thumbnailKeys } from './queryKeys';

export function useGetArtifacts({
  projectId,
  conversationId,
  enabled = true,
}: {
  /** Omit to list every artifact in the workspace (global page). */
  projectId?: string;
  conversationId?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: artifactKeys.list(projectId, conversationId),
    queryFn: () => getArtifacts(projectId, conversationId),
    enabled,
  });
}

/** One artifact's content (a specific version, or the newest when `version` is omitted). */
export const useGetArtifactContent = createQueryHook(
  ({ id, version }: { id: string; version?: number }) => getArtifactContent({ id, version }),
  ({ id, version }) => artifactKeys.content(id, version),
  { getEnabled: ({ id }) => Boolean(id) },
);

/** A specific version's content; disabled until a version is chosen. */
export function useArtifactVersionContent({
  id,
  version,
  enabled = true,
}: {
  id: string;
  version?: number;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: artifactKeys.content(id, version),
    queryFn: () => getArtifactContent({ id, version }),
    enabled: enabled && Boolean(id) && version !== undefined,
  });
}

/** The artifact's stored refinement proposal, or null. */
export const useGetArtifactRefinement = createQueryHook(
  getArtifactRefinement,
  (artifactId) => artifactKeys.refinement(artifactId),
  { getEnabled: (artifactId) => Boolean(artifactId) },
);

export function useUpdateArtifact() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateArtifactInputType }) =>
      updateArtifact(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: artifactKeys.all }),
  });
}

export function useDeleteArtifact() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteArtifact(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: artifactKeys.all }),
  });
}

/** A new version changes the version list, card metadata, and the stored thumbnail. */
export const useSaveArtifactVersion = createMutationHook(saveArtifactVersion, (queryClient) => ({
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: artifactKeys.all });
    queryClient.invalidateQueries({ queryKey: thumbnailKeys.all });
  },
}));

/** Generates and stores a proposal; the badge/list refresh so it is discoverable. */
export const useRefineArtifact = createMutationHook(refineArtifact, (queryClient) => ({
  onSuccess: (_, variables) => {
    queryClient.invalidateQueries({ queryKey: artifactKeys.refinement(variables.id) });
    queryClient.invalidateQueries({ queryKey: artifactKeys.all });
  },
}));

/** Saves the pending proposal as a version; removes it server-side in the same transaction. */
export const useApplyArtifactRefinement = createMutationHook(
  applyArtifactRefinement,
  (queryClient) => ({
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: artifactKeys.all });
      queryClient.invalidateQueries({ queryKey: artifactKeys.refinement(id) });
      queryClient.invalidateQueries({ queryKey: thumbnailKeys.all });
    },
  }),
);

export const useDiscardArtifactRefinement = createMutationHook(
  discardArtifactRefinement,
  (queryClient) => ({
    onSuccess: (_, artifactId) => {
      queryClient.invalidateQueries({ queryKey: artifactKeys.refinement(artifactId) });
      queryClient.invalidateQueries({ queryKey: artifactKeys.all });
    },
  }),
);
