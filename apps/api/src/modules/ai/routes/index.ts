import { OpenAPIHono } from '@hono/zod-openapi';

import { requireAuth } from '../../../auth-middleware';
import { confirmAttachmentRoute } from '../attachments/routes/confirmAttachment';
import { createAttachmentUploadUrlRoute } from '../attachments/routes/createUploadUrl';
import { deleteAttachmentRoute } from '../attachments/routes/deleteAttachment';
import { getAttachmentDownloadUrlRoute } from '../attachments/routes/getDownloadUrl';
import { getAttachmentFileRoute } from '../attachments/routes/getFile';
import { getAttachmentPreviewRoute } from '../attachments/routes/preview';
import { getAttachmentThumbnailUrlRoute } from '../attachments/routes/getThumbnailUrl';
import { listAttachmentsRoute } from '../attachments/routes/listAttachments';
import { deleteAiSuggestionRoute } from './deleteAiSuggestion';
import { deleteConversationRoute } from './deleteConversation';
import { getAiRunRoute } from './getAiRun';
import { getMessagesRoute } from './getMessages';
import { postMessageRoute } from './postMessage';
import { updateAiSuggestionRoute } from './updateAiSuggestion';
import { updateConversationRoute } from './updateConversation';

export function aiRoutes() {
  const app = new OpenAPIHono();
  app.use('*', requireAuth);

  return app.openapiRoutes([
    { route: updateAiSuggestionRoute.route, handler: updateAiSuggestionRoute.handler },
    { route: deleteAiSuggestionRoute.route, handler: deleteAiSuggestionRoute.handler },
    // { route: getAiRunsRoute.route, handler: getAiRunsRoute.handler },
    { route: getAiRunRoute.route, handler: getAiRunRoute.handler },
    { route: updateConversationRoute.route, handler: updateConversationRoute.handler },
    { route: deleteConversationRoute.route, handler: deleteConversationRoute.handler },
    { route: getMessagesRoute.route, handler: getMessagesRoute.handler },
    { route: postMessageRoute.route, handler: postMessageRoute.handler },
    {
      route: createAttachmentUploadUrlRoute.route,
      handler: createAttachmentUploadUrlRoute.handler,
    },
    { route: listAttachmentsRoute.route, handler: listAttachmentsRoute.handler },
    { route: confirmAttachmentRoute.route, handler: confirmAttachmentRoute.handler },
    { route: deleteAttachmentRoute.route, handler: deleteAttachmentRoute.handler },
    { route: getAttachmentDownloadUrlRoute.route, handler: getAttachmentDownloadUrlRoute.handler },
    { route: getAttachmentFileRoute.route, handler: getAttachmentFileRoute.handler },
    { route: getAttachmentPreviewRoute.route, handler: getAttachmentPreviewRoute.handler },
    {
      route: getAttachmentThumbnailUrlRoute.route,
      handler: getAttachmentThumbnailUrlRoute.handler,
    },
  ] as const);
}
