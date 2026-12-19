import { OpenAPIHono } from '@hono/zod-openapi';

import { createAiSuggestionRoute } from '../../ai/routes/createAiSuggestion';
import { createConversationRoute } from '../../ai/routes/createConversation';
import { getAiSuggestionsRoute } from '../../ai/routes/getAiSuggestions';
import { getConversationsRoute } from '../../ai/routes/getConversations';
import { assignDeliverablesRoute } from './assignDeliverables';
import { completeProjectOnboardingRoute } from './completeOnboarding';
import { createProjectRoute } from './createProject';
import { deleteProjectRoute } from './deleteProject';
import { getOnboardingRoute } from './getOnboarding';
import { getProjectRoute } from './getProject';
import { getGeneratedDeliverablesRoute } from './getGeneratedDeliverables';
import { getSelectedDeliverablesRoute } from './getSelectedDeliverables';
import { getProjectMilestonesRoute } from '../../milestones/routes/getMilestones';
import { updateProjectMilestonePositionsRoute } from '../../milestones/routes/updateMilestonePositions';
import { getProjectResearchRoute } from '../../research/routes/getProjectResearch';
import { getProjectResearchHistoryRoute } from '../../research/routes/getProjectResearchHistory';
import { startProjectResearchRoute } from '../../research/routes/startProjectResearch';
import { getActiveResearchRoute } from '../../research/routes/getActiveResearch';
import { removeResearchSourceRoute } from '../../research/routes/removeResearchSource';
import { getProjectsRoute } from './getProjects';
import { removeDeliverableRoute } from './removeDeliverable';
import { reopenOnboardingRoute } from './reopenOnboarding';
import { submitProjectOnboardingRoute } from './submitOnboarding';
import { suggestDeliverablesRoute } from './suggestDeliverables';
import { saveOnboardingRoute } from './saveOnboarding';
import { updateDeliverableRoute } from './updateDeliverable';
import { updateProjectRoute } from './updateProject';
import { requireAuth } from '../../../auth-middleware';
import { requireProjectAccess } from '../middlewares';

export function projectRoutes() {
  const app = new OpenAPIHono();

  app.use('*', requireAuth);

  app.use('/projects/:projectId/*', requireProjectAccess);
  app.use('/projects/:projectId', requireProjectAccess);

  return app.openapiRoutes([
    { route: getOnboardingRoute.route, handler: getOnboardingRoute.handler },
    { route: saveOnboardingRoute.route, handler: saveOnboardingRoute.handler },
    {
      route: submitProjectOnboardingRoute.route,
      handler: submitProjectOnboardingRoute.handler,
    },
    {
      route: completeProjectOnboardingRoute.route,
      handler: completeProjectOnboardingRoute.handler,
    },
    {
      route: reopenOnboardingRoute.route,
      handler: reopenOnboardingRoute.handler,
    },
    {
      route: suggestDeliverablesRoute.route,
      handler: suggestDeliverablesRoute.handler,
    },
    {
      route: getGeneratedDeliverablesRoute.route,
      handler: getGeneratedDeliverablesRoute.handler,
    },
    { route: getSelectedDeliverablesRoute.route, handler: getSelectedDeliverablesRoute.handler },
    { route: getProjectMilestonesRoute.route, handler: getProjectMilestonesRoute.handler },
    { route: getProjectResearchRoute.route, handler: getProjectResearchRoute.handler },
    {
      route: getProjectResearchHistoryRoute.route,
      handler: getProjectResearchHistoryRoute.handler,
    },
    { route: startProjectResearchRoute.route, handler: startProjectResearchRoute.handler },
    { route: getActiveResearchRoute.route, handler: getActiveResearchRoute.handler },
    { route: removeResearchSourceRoute.route, handler: removeResearchSourceRoute.handler },
    { route: getAiSuggestionsRoute.route, handler: getAiSuggestionsRoute.handler },
    { route: createAiSuggestionRoute.route, handler: createAiSuggestionRoute.handler },
    { route: getConversationsRoute.route, handler: getConversationsRoute.handler },
    { route: createConversationRoute.route, handler: createConversationRoute.handler },
    {
      route: updateProjectMilestonePositionsRoute.route,
      handler: updateProjectMilestonePositionsRoute.handler,
    },
    { route: assignDeliverablesRoute.route, handler: assignDeliverablesRoute.handler },
    { route: updateDeliverableRoute.route, handler: updateDeliverableRoute.handler },
    { route: removeDeliverableRoute.route, handler: removeDeliverableRoute.handler },
    { route: getProjectsRoute.route, handler: getProjectsRoute.handler },
    { route: createProjectRoute.route, handler: createProjectRoute.handler },
    { route: getProjectRoute.route, handler: getProjectRoute.handler },
    { route: updateProjectRoute.route, handler: updateProjectRoute.handler },
    { route: deleteProjectRoute.route, handler: deleteProjectRoute.handler },
  ] as const);
}
