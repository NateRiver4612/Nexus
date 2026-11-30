import type {
  AssignDeliverablesInputType,
  DeliverableListType,
  DeliverableType,
  OkType,
  SubmitOnboardingOutputType,
  SuccessResponse,
  UpdateDeliverableInputType,
} from '@nexus/types';

import { apiClient, handleResponse } from '@/lib/client';

export async function getGeneratedDeliverables(projectId: string): Promise<DeliverableListType> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].deliverables.generated.$get({
      param: { projectId },
    }),
  )) as DeliverableListType;
}

export async function suggestDeliverables(input: {
  projectId: string;
  onboardingId: string;
}): Promise<SubmitOnboardingOutputType> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].onboarding[
      ':onboardingId'
    ].deliverables.suggest.$post({
      param: {
        projectId: input.projectId,
        onboardingId: input.onboardingId,
      },
    }),
  )) as SubmitOnboardingOutputType;
}

export async function updateDeliverable(input: {
  projectId: string;
  deliverableId: string;
  patch: UpdateDeliverableInputType;
}): Promise<SuccessResponse<DeliverableType>> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].deliverables[':deliverableId'].$patch({
      param: {
        projectId: input.projectId,
        deliverableId: input.deliverableId,
      },
      json: input.patch,
    }),
  )) as SuccessResponse<DeliverableType>;
}

export async function getSelectedDeliverables(projectId: string): Promise<DeliverableListType> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].deliverables.selected.$get({
      param: { projectId },
    }),
  )) as DeliverableListType;
}

export async function assignDeliverables(input: {
  projectId: string;
  deliverableIds: AssignDeliverablesInputType['deliverableIds'];
}): Promise<SuccessResponse<DeliverableListType>> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].deliverables.$post({
      param: { projectId: input.projectId },
      json: { deliverableIds: input.deliverableIds },
    }),
  )) as SuccessResponse<DeliverableListType>;
}

export async function removeDeliverable(input: {
  projectId: string;
  deliverableId: string;
}): Promise<SuccessResponse<OkType>> {
  return (await handleResponse(
    await apiClient.api.v1.projects[':projectId'].deliverables[':deliverableId'].remove.$delete({
      param: {
        projectId: input.projectId,
        deliverableId: input.deliverableId,
      },
    }),
  )) as SuccessResponse<OkType>;
}
