import { OpenAPIHono } from '@hono/zod-openapi';

import { requireAuth } from '../../../auth-middleware';
import { applyArtifactRefinementRoute } from './applyArtifactRefinement';
import { createArtifactRoute } from './createArtifact';
import { deleteArtifactRoute } from './deleteArtifact';
import { discardArtifactRefinementRoute } from './discardArtifactRefinement';
import { getArtifactContentRoute } from './getArtifactContent';
import { getArtifactDownloadUrlRoute } from './getDownloadUrl';
import { getArtifactFileRoute } from './getFile';
import { getArtifactPreviewRoute } from './preview';
import { getArtifactRefinementRoute } from './getArtifactRefinement';
import { getArtifactThumbnailUrlRoute } from './getThumbnailUrl';
import { getArtifactsRoute } from './getArtifacts';
import { refineArtifactRoute } from './refineArtifact';
import { saveArtifactVersionRoute } from './saveArtifactVersion';
import { updateArtifactRoute } from './updateArtifact';

export function artifactRoutes() {
  const app = new OpenAPIHono();
  app.use('*', requireAuth);

  return app.openapiRoutes([
    { route: getArtifactsRoute.route, handler: getArtifactsRoute.handler },
    { route: createArtifactRoute.route, handler: createArtifactRoute.handler },
    { route: getArtifactContentRoute.route, handler: getArtifactContentRoute.handler },
    { route: getArtifactFileRoute.route, handler: getArtifactFileRoute.handler },
    { route: getArtifactPreviewRoute.route, handler: getArtifactPreviewRoute.handler },
    {
      route: getArtifactThumbnailUrlRoute.route,
      handler: getArtifactThumbnailUrlRoute.handler,
    },
    { route: getArtifactDownloadUrlRoute.route, handler: getArtifactDownloadUrlRoute.handler },
    { route: saveArtifactVersionRoute.route, handler: saveArtifactVersionRoute.handler },
    { route: getArtifactRefinementRoute.route, handler: getArtifactRefinementRoute.handler },
    { route: refineArtifactRoute.route, handler: refineArtifactRoute.handler },
    {
      route: applyArtifactRefinementRoute.route,
      handler: applyArtifactRefinementRoute.handler,
    },
    {
      route: discardArtifactRefinementRoute.route,
      handler: discardArtifactRefinementRoute.handler,
    },
    { route: updateArtifactRoute.route, handler: updateArtifactRoute.handler },
    { route: deleteArtifactRoute.route, handler: deleteArtifactRoute.handler },
  ] as const);
}
