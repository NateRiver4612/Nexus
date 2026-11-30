import type { MiddlewareHandler } from 'hono';
import { getUser } from '../../auth-middleware';
import { getDb } from '@nexus/db';
import { OnboardingService } from '../onboarding/service';
import { OnboardingRepository } from '../onboarding/repository';
import { ProjectsRepository } from './repository';
import { ensure, ensureExists, NotFoundError, ValidationError } from '../../errors';
import type { OnboardingDataType } from '@nexus/types';

/** Every step must be present before we can generate a plan. */
const REQUIRED_STEPS = ['step1', 'step2', 'step3', 'step4'] as const;

/**
 * Guards `POST /:projectId/submit`. Loads the user's onboarding and makes
 * sure all steps are complete (no null/undefined step data); only then
 * does it expose the fully-typed step data to the handler via `getOnboarding(c)`.
 */
export const requireCompleteOnboarding: MiddlewareHandler = async (c, next) => {
  const user = getUser(c);
  const db = getDb();

  const onboarding = ensureExists(
    await OnboardingService(db).getOnboarding(user.id),
    ValidationError('Onboarding has not been started yet.'),
  );
  const stepData = ensureExists(
    onboarding?.stepData,
    ValidationError('Onboarding has not been started yet.'),
  );

  for (const step of REQUIRED_STEPS) {
    ensure(
      stepData[step] != null,
      ValidationError(`Onboarding step ${step} is missing. Complete all steps first.`),
    );
  }

  c.set('onboarding', stepData as OnboardingDataType);
  await next();
};

/**
 * Guards onboarding routes scoped to a single project and requires the listed
 * steps to exist. Validates ownership, loads the (possibly draft) project, and
 * exposes both via `getOnboarding(c)` and `getProject(c)`.
 *
 * Reads path params via `c.req.param()` — route middleware runs before the
 * zValidator middleware, so `c.req.valid()` is not available here.
 */
const requireOnboardingForProjectWithSteps = (
  requiredSteps: readonly string[],
): MiddlewareHandler => {
  return async (c, next) => {
    const user = getUser(c);
    const db = getDb();

    const projectId = c.req.param('projectId')!;
    const onboardingId = c.req.param('onboardingId')!;

    const onboarding = ensureExists(
      await OnboardingRepository(db).getById(onboardingId),
      NotFoundError('Onboarding not found for this project.'),
    );

    ensure(
      onboarding.userId === user.id && onboarding.projectId === projectId,
      NotFoundError('Onboarding not found for this project.'),
    );

    const stepData = (onboarding.stepData ?? {}) as Record<string, unknown>;
    for (const step of requiredSteps) {
      ensure(
        stepData[step] != null,
        ValidationError(`Onboarding step ${step} is missing. Complete all steps first.`),
      );
    }

    const project = ensureExists(
      await ProjectsRepository(db).getByIdRaw(projectId),
      NotFoundError('Project not found.'),
    );

    c.set('onboarding', stepData as OnboardingDataType);
    c.set('project', project);
    await next();
  };
};

/** Standard kickoff/complete guard: all four onboarding steps. */
export const requireOnboardingForProject = requireOnboardingForProjectWithSteps(REQUIRED_STEPS);

/** Deliverable suggestions only need steps 1–3. */
export const requireOnboardingThroughStep3 = requireOnboardingForProjectWithSteps([
  'step1',
  'step2',
  'step3',
]);

export const requireProjectAccess: MiddlewareHandler = async (c, next) => {
  const user = getUser(c);
  const db = getDb();

  const projectId = c.req.param('projectId')!;

  const project = ensureExists(
    await ProjectsRepository(db).getByIdRaw(projectId),
    NotFoundError('Project not found.'),
  );

  ensure(
    await ProjectsRepository(db).isWorkspaceMember(user.id, project.workspaceId),
    NotFoundError('Project not found.'),
  );

  c.set('project', project);
  await next();
};
