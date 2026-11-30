import type { OnboardingStateType } from '@nexus/types';

import {
  assignDeliverables,
  removeDeliverable,
  getGeneratedDeliverables,
  getSelectedDeliverables,
  suggestDeliverables,
  updateDeliverable,
} from '@/api/deliverables';

import { createMutationHook } from '@/hooks/createMutation';
import { createDetailQueryHook } from '@/hooks/createQuery';
import { deliverableKeys, onboardingKeys } from './queryKeys';
import { toastError } from '@/lib/toast';
import { toast } from 'sonner';

/** Every generated deliverable for one project. */
export const useGetGeneratedDeliverables = createDetailQueryHook(
  getGeneratedDeliverables,
  (projectId) => deliverableKeys.generated(projectId),
);

/** A project's selected deliverables. */
export const useGetSelectedDeliverables = createDetailQueryHook(
  getSelectedDeliverables,
  (projectId) => deliverableKeys.selected(projectId),
);

export const useAssignDeliverables = createMutationHook(assignDeliverables, (queryClient) => ({
  onSuccess: (res, variables) => {
    queryClient.invalidateQueries({ queryKey: deliverableKeys.selected(variables.projectId) });
    toast.success(res.message);
  },
  onError: toastError,
}));

export const useSuggestDeliverables = createMutationHook(
  (input: { projectId: string; onboardingId: string }) => suggestDeliverables(input),
  (queryClient) => ({
    onSuccess: (res, variables) => {
      queryClient.setQueryData<OnboardingStateType | null>(onboardingKeys.all, (prev) =>
        prev ? { ...prev, deliverableRunId: res.runId } : prev,
      );
      queryClient.invalidateQueries({
        queryKey: deliverableKeys.generated(variables.projectId),
      });
    },
    onError: toastError,
  }),
);

export const useUpdateDeliverable = createMutationHook(updateDeliverable, (queryClient) => ({
  onSuccess: (res, variables) => {
    queryClient.invalidateQueries({ queryKey: deliverableKeys.generated(variables.projectId) });
    queryClient.invalidateQueries({ queryKey: deliverableKeys.selected(variables.projectId) });
    toast.success(res.message);
  },
  onError: toastError,
}));

export const useRemoveDeliverable = createMutationHook(removeDeliverable, (queryClient) => ({
  onSuccess: (res, variables) => {
    queryClient.invalidateQueries({ queryKey: deliverableKeys.selected(variables.projectId) });
    toast.success(res.message);
  },
  onError: toastError,
}));
