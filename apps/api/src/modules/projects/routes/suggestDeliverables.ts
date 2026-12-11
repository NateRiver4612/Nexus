import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';
import { eq } from 'drizzle-orm';

import {
  errorResponseSchema,
  projectOnboardingParamsSchema,
  submitOnboardingOutputSchema,
} from '@nexus/zod-schemas';
import { aiRuns, getDb, projectOnboarding } from '@nexus/db';

import { getUser, getOnboarding } from '../../../lib/hono-context';
import { ConflictError, ensure, ensureExists, InternalError, NotFoundError } from '../../../errors';
import { modelForTask } from '../../../lib/client';
import { AI_QUEUE_DELIVERABLE_SUGGESTIONS, enqueueAI } from '../../ai/queues';
import { KnowledgeRepository } from '../../knowledge/repository';
import { OnboardingRepository } from '../../onboarding/repository';
import { requireOnboardingThroughStep3 } from '../middlewares';

export const suggestDeliverablesRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/:projectId/onboarding/:onboardingId/deliverables/suggest',
    request: {
      params: projectOnboardingParamsSchema,
    },
    middleware: [requireOnboardingThroughStep3],
    responses: {
      200: {
        content: { 'application/json': { schema: submitOnboardingOutputSchema } },
        description: 'Deliverable suggestion run queued',
      },
      400: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Onboarding steps are incomplete',
      },
      401: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Authentication required',
      },
      404: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Onboarding or project not found',
      },
      409: {
        content: { 'application/json': { schema: errorResponseSchema } },
        description: 'Sources are not ready, or onboarding is already complete',
      },
    },
  }),
  handler: async (c) => {
    const { projectId, onboardingId } = c.req.valid('param');
    const user = getUser(c);
    const stepData = getOnboarding(c);
    const db = getDb();

    const onboarding = ensureExists(
      await OnboardingRepository(db).getById(onboardingId),
      NotFoundError('Onboarding not found for this project.'),
    );

    // Only a completed onboarding is final; regenerating while submitted is an edit and
    // returns the onboarding to the editable state (below).
    ensure(onboarding.status !== 'completed', ConflictError('Onboarding is already complete.'));

    const sources = await KnowledgeRepository(db).listSources(projectId);
    const activeSources = sources.filter((source) => source.status !== 'failed');

    ensure(
      activeSources.length > 0,
      ConflictError('Add at least one knowledge source before suggesting deliverables.'),
    );
    ensure(
      activeSources.every((source) => source.status === 'ready'),
      ConflictError('Wait for all knowledge sources to finish processing.'),
    );

    const aiRun = await db.transaction(async (tx) => {
      const [run] = await tx
        .insert(aiRuns)
        .values({
          projectId,
          userId: user.id,
          aiTask: AI_QUEUE_DELIVERABLE_SUGGESTIONS,
          model: modelForTask(AI_QUEUE_DELIVERABLE_SUGGESTIONS),
          status: 'queued',
        })
        .returning();

      const createdRun = ensureExists(run, InternalError('Failed to create the suggestion run.'));

      await tx
        .update(projectOnboarding)
        .set({ deliverableRun: createdRun.id, status: 'in_progress', updatedAt: new Date() })
        .where(eq(projectOnboarding.id, onboardingId));

      await enqueueAI({
        name: AI_QUEUE_DELIVERABLE_SUGGESTIONS,
        data: stepData,
        projectId,
        onboardingId,
        jobId: createdRun.id,
      });

      return createdRun;
    });

    return c.json({ runId: aiRun.id }, 200);
  },
});
