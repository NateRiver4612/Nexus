import { projectOnboarding, type Db } from '@nexus/db';
import type { OnboardingStateType, UpdateOnboardingInputType } from '@nexus/types';
import { slugify } from '@nexus/shared-helpers';

import { ConflictError, ensure, ensureExists, NotFoundError, ValidationError } from '../../errors';
import { toProjectCategory } from '../../helpers';
import { ensureWorkspace, ProjectService } from '../projects/service';
import { OnboardingRepository } from './repository';

type OnboardingRow = typeof projectOnboarding.$inferSelect;

export const OnboardingService = (db: Db) => {
  const onboardingRepository = OnboardingRepository(db);

  async function getOnboarding(userId: string): Promise<OnboardingStateType | null> {
    const row = await onboardingRepository.getByUserId(userId);
    return row ? toOnboardingView(row) : null;
  }

  /**
   * Returns a submitted onboarding to the editable state when the user goes back to the
   * wizard. A completed onboarding is final and can't be reopened. Idempotent.
   */
  async function reopenOnboarding({
    userId,
    projectId,
    onboardingId,
  }: {
    userId: string;
    projectId: string;
    onboardingId: string;
  }): Promise<OnboardingStateType> {
    const row = ensureExists(
      await onboardingRepository.getById(onboardingId),
      NotFoundError('Onboarding not found for this project.'),
    );

    ensure(
      row.userId === userId && row.projectId === projectId,
      NotFoundError('Onboarding not found for this project.'),
    );
    ensure(row.status !== 'completed', ConflictError('Onboarding is already complete.'));

    if (row.status === 'in_progress') return toOnboardingView(row);

    const updated = await onboardingRepository.update(row.id, { status: 'in_progress' });
    return toOnboardingView(updated ?? row);
  }

  async function saveOnboarding({
    userId,
    input,
  }: {
    userId: string;
    input: UpdateOnboardingInputType;
  }): Promise<OnboardingStateType> {
    const step = input.step;

    const key = `step${step}`;

    const step1Data = input.data as {
      name: string;
      description?: string | null | undefined;
      category: string;
    };

    const createdOnboarding = await db.transaction(async (tx) => {
      const txProjectService = ProjectService(tx);
      const txOnboardingRepository = OnboardingRepository(tx);

      const workspace = await ensureWorkspace(tx, userId);

      const existing = await txOnboardingRepository.getByUserId(userId);

      if (existing) {
        assertOnboardingOrder(existing, input.step);

        const projectId = existing.projectId;

        if (step === 1) {
          await txProjectService.update(projectId, {
            name: step1Data.name,
            slug: slugify(step1Data.name) || 'project',
            description: step1Data.description ?? null,
            category: toProjectCategory(step1Data.category),
          });
        }

        // Steps 1–3 are inputs to the deliverable suggestions, but we don't delete or
        // clear anything here: the existing deliverables stay put and step 4 simply
        // flags them as possibly outdated so the user can choose to regenerate.
        const prev = (existing.stepData ?? {}) as Record<string, unknown>;
        const nextStepData = { ...prev, [key]: input.data };

        const updatedOnboarding = await txOnboardingRepository.update(existing.id, {
          step: input.step,
          projectId,
          status: 'in_progress',
          stepData: nextStepData,
        });

        return updatedOnboarding!;
      }

      const project = await txProjectService.create(userId, {
        name: step1Data.name,
        slug: slugify(step1Data.name) || 'project',
        description: step1Data.description ?? null,
        category: toProjectCategory(step1Data.category),
        status: 'draft',
      });

      const createdOnboarding = await txOnboardingRepository.create({
        userId,
        workspaceId: workspace.id,
        projectId: project.id,
        step: input.step,
        status: 'in_progress',
        stepData: { [key]: input.data },
      });

      return createdOnboarding;
    });

    return toOnboardingView(createdOnboarding!);
  }

  return {
    getOnboarding,
    saveOnboarding,
    reopenOnboarding,
  };
};

function toOnboardingView(row: OnboardingRow): OnboardingStateType {
  return {
    id: row.id,
    status: row.status,
    step: row.step,
    projectId: row.projectId,
    aiRunId: row.aiRun,
    deliverableRunId: row.deliverableRun,
    stepData: (row.stepData ?? {}) as OnboardingStateType['stepData'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A step may only be saved once every earlier step's data exists in stepData. */
const stepPrerequisites: Record<number, number[]> = {
  2: [1],
  3: [1, 2],
  4: [1, 2, 3],
};

function assertOnboardingOrder(existing: OnboardingRow, step: number) {
  const stepData = (existing.stepData ?? {}) as Record<string, unknown>;

  for (const required of stepPrerequisites[step] ?? []) {
    ensure(
      stepData[`step${required}`] != null,
      ValidationError(`Complete step ${required} before continuing.`),
    );
  }
}

export type OnboardingServiceType = ReturnType<typeof OnboardingService>;
