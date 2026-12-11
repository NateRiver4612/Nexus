import { createRoute, defineOpenAPIRoute } from '@hono/zod-openapi';

import {
  errorResponseSchema,
  onboardingStateSchema,
  projectOnboardingParamsSchema,
} from '@nexus/zod-schemas';
import { getDb } from '@nexus/db';

import { getUser } from '../../../auth-middleware';
import { OnboardingService } from '../../onboarding/service';

/**
 * Returns a submitted onboarding to the editable state when the user goes back from the
 * preview to the wizard, so step edits and deliverable regeneration are allowed again.
 */
export const reopenOnboardingRoute = defineOpenAPIRoute({
  route: createRoute({
    method: 'post',
    path: '/:projectId/onboarding/:onboardingId/reopen',
    request: {
      params: projectOnboardingParamsSchema,
    },
    responses: {
      200: {
        content: { 'application/json': { schema: onboardingStateSchema } },
        description: 'Onboarding reopened for editing',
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
        description: 'Onboarding is already complete',
      },
    },
  }),
  handler: async (c) => {
    const { projectId, onboardingId } = c.req.valid('param');
    const user = getUser(c);
    const db = getDb();

    const state = await OnboardingService(db).reopenOnboarding({
      userId: user.id,
      projectId,
      onboardingId,
    });

    return c.json(state, 200);
  },
});
