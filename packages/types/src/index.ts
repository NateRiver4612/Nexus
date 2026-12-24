import { z } from 'zod';

import {
  aiRunListSchema,
  aiRunSchema,
  aiTaskDataSchema,
  aiSuggestionListSchema,
  aiSuggestionSchema,
  artifactContentSchema,
  artifactDownloadUrlSchema,
  artifactFolderListQuerySchema,
  artifactFolderListSchema,
  artifactFolderSchema,
  artifactIdParamsSchema,
  artifactListItemSchema,
  artifactListSchema,
  artifactRefinementSchema,
  artifactSchema,
  artifactSourceSchema,
  artifactVersionSchema,
  artifactWriteResultSchema,
  createArtifactFolderSchema,
  createArtifactSchema,
  createAiSuggestionSchema,
  createConversationSchema,
  createKnowledgeItemSchema,
  createKnowledgeSourceAudioSchema,
  createKnowledgeSourcesSchema,
  deleteKnowledgeSourcesSchema,
  createMessageSchema,
  createNotificationSchema,
  createPlannerItemSchema,
  createProjectSchema,
  createUploadUrlResponseSchema,
  createUploadUrlSchema,
  errorResponseSchema,
  errorSchema,
  folderIdParamsSchema,
  idParamsSchema,
  idSchema,
  knowledgeItemListSchema,
  knowledgeItemSchema,
  knowledgeSourceDownloadUrlSchema,
  knowledgeSourceListSchema,
  knowledgeSourceSchema,
  messagePageQuerySchema,
  messagePageSchema,
  messageSchema,
  notificationListSchema,
  notificationSchema,
  okSchema,
  paginationSchema,
  thumbnailUrlSchema,
  plannerItemListSchema,
  plannerItemSchema,
  milestoneSchema,
  taskSchema,
  taskStepSchema,
  taskDodSchema,
  taskNoteSchema,
  createTaskNoteSchema,
  updateTaskNoteSchema,
  taskDetailSchema,
  updateTaskSchema,
  milestoneWithTasksSchema,
  milestonesWithTasksSchema,
  projectMilestonesTasksSchema,
  projectProgressSchema,
  kickoffPlanSchema,
  kickoffSummarySchema,
  completeOnboardingSchema,
  onboardingIdQuerySchema,
  projectIdParamsSchema,
  projectListSchema,
  projectSchema,
  projectDetailListSchema,
  projectDetailSchema,
  searchQuerySchema,
  searchResultSchema,
  searchResultsSchema,
  updateArtifactSchema,
  updateArtifactFolderSchema,
  saveArtifactVersionSchema,
  applyArtifactRefinementSchema,
  refineArtifactSchema,
  updateAiSuggestionSchema,
  updateConversationSchema,
  updateKnowledgeItemSchema,
  updatePlannerItemSchema,
  updateProjectSchema,
  userSchema,
  conversationListSchema,
  conversationSchema,
  onboardingStatusSchema,
  onboardingLevelEnum,
  onboardingStep1Schema,
  onboardingStep2Schema,
  onboardingStep3Schema,
  onboardingStep4Schema,
  onboardingStep5Schema,
  onboardingDataSchema,
  onboardingStateSchema,
  updateOnboardingSchema,
  createKnowledgeSourceTextSchema,
  createKnowledgeSourceYoutubeSchema,
  assignDeliverablesSchema,
  deliverableSchema,
  deliverableListSchema,
  deliverableParamsSchema,
  deliverableKindSchema,
  updateDeliverableSchema,
  aiTaskEnum,
  runStageEnum,
  submitOnboardingOutputSchema,
  projectStatusEnum,
  projectCategoryEnum,
  projectResearchSchema,
  researchModelSchema,
  researchOutputLengthSchema,
  researchStatusSchema,
  researchSourceSchema,
  startResearchParamsSchema,
  startResearchResultSchema,
  researchPollSchema,
  researchBriefSchema,
  researchDigestSchema,
  startProjectResearchInputSchema,
  removeResearchSourceInputSchema,
  projectResearchRunSchema,
  projectResearchListSchema,
  taskStatusSchema,
  taskStepStatusSchema,
  chatDoneEventSchema,
  chatTextDeltaEventSchema,
  chatErrorEventSchema,
  chatCitationSchema,
  chatArtifactSchema,
  chatArtifactEventSchema,
  chatQuestionEventSchema,
  chatQuestionOptionSchema,
  chatQuestionSchema,
  chatQuestionsSchema,
  accordionBlockSchema,
  compareBlockSchema,
  statsBlockSchema,
  stepItemSchema,
  stepsBlockSchema,
  timelineBlockSchema,
  chatToolEventSchema,
  chatToolTraceSchema,
  chatSourcesEventSchema,
  chatAttachmentSchema,
  chatAttachmentsSchema,
  attachmentStatusSchema,
  attachmentSchema,
  attachmentListSchema,
  attachmentDownloadUrlSchema,
  createAttachmentUploadUrlSchema,
  attachmentUploadUrlResponseSchema,
} from '@nexus/zod-schemas';

export type Usage = { inputTokens: number; outputTokens: number };

export type OnboardingStatusType = z.infer<typeof onboardingStatusSchema>;
export type OnboardingLevelType = z.infer<typeof onboardingLevelEnum>;
export type OnboardingStep1InputType = z.infer<typeof onboardingStep1Schema>;
export type OnboardingStep2InputType = z.infer<typeof onboardingStep2Schema>;
export type OnboardingStep3InputType = z.infer<typeof onboardingStep3Schema>;
export type OnboardingStep4InputType = z.infer<typeof onboardingStep4Schema>;
export type OnboardingStep5InputType = z.infer<typeof onboardingStep5Schema>;
export type OnboardingDataType = z.infer<typeof onboardingDataSchema>;
export type OnboardingStateType = z.infer<typeof onboardingStateSchema>;
export type UpdateOnboardingInputType = z.infer<typeof updateOnboardingSchema>;

export type IdType = z.infer<typeof idSchema>;
export type IdParamsType = z.infer<typeof idParamsSchema>;
export type ProjectIdParamsType = z.infer<typeof projectIdParamsSchema>;
export type PaginationQueryType = z.infer<typeof paginationSchema>;

export type AiSuggestionType = z.infer<typeof aiSuggestionSchema>;
export type AiSuggestionListType = z.infer<typeof aiSuggestionListSchema>;
export type CreateAiSuggestionInputType = z.infer<typeof createAiSuggestionSchema>;
export type UpdateAiSuggestionInputType = z.infer<typeof updateAiSuggestionSchema>;

export type AiRunType = z.infer<typeof aiRunSchema>;
export type AiRunListType = z.infer<typeof aiRunListSchema>;

export type ConversationType = z.infer<typeof conversationSchema>;
export type ConversationListType = z.infer<typeof conversationListSchema>;
export type CreateConversationInputType = z.infer<typeof createConversationSchema>;
export type UpdateConversationInputType = z.infer<typeof updateConversationSchema>;

export type MessageType = z.infer<typeof messageSchema>;
export type MessagePageType = z.infer<typeof messagePageSchema>;
export type MessagePageQueryType = z.infer<typeof messagePageQuerySchema>;
export type CreateMessageInputType = z.infer<typeof createMessageSchema>;
export type ChatTextDeltaEventType = z.infer<typeof chatTextDeltaEventSchema>;
export type ChatDoneEventType = z.infer<typeof chatDoneEventSchema>;
export type ChatErrorEventType = z.infer<typeof chatErrorEventSchema>;
export type ChatToolEventType = z.infer<typeof chatToolEventSchema>;
export type ChatToolTraceType = z.infer<typeof chatToolTraceSchema>;
export type ChatSourcesEventType = z.infer<typeof chatSourcesEventSchema>;
export type ChatCitationType = z.infer<typeof chatCitationSchema>;
export type ChatArtifactType = z.infer<typeof chatArtifactSchema>;
export type ChatArtifactEventType = z.infer<typeof chatArtifactEventSchema>;
export type ChatQuestionOptionType = z.infer<typeof chatQuestionOptionSchema>;
export type ChatQuestionType = z.infer<typeof chatQuestionSchema>;
export type ChatQuestionsType = z.infer<typeof chatQuestionsSchema>;
export type ChatQuestionEventType = z.infer<typeof chatQuestionEventSchema>;

export type StatsBlockType = z.infer<typeof statsBlockSchema>;
export type StepItemType = z.infer<typeof stepItemSchema>;
export type StepsBlockType = z.infer<typeof stepsBlockSchema>;
export type TimelineBlockType = z.infer<typeof timelineBlockSchema>;
export type CompareBlockType = z.infer<typeof compareBlockSchema>;
export type AccordionBlockType = z.infer<typeof accordionBlockSchema>;
export type ChatAttachmentType = z.infer<typeof chatAttachmentSchema>;
export type ChatAttachmentsType = z.infer<typeof chatAttachmentsSchema>;
export type AttachmentStatusType = z.infer<typeof attachmentStatusSchema>;
export type AttachmentType = z.infer<typeof attachmentSchema>;
export type AttachmentListType = z.infer<typeof attachmentListSchema>;
export type AttachmentDownloadUrlType = z.infer<typeof attachmentDownloadUrlSchema>;
export type CreateAttachmentUploadUrlInputType = z.infer<typeof createAttachmentUploadUrlSchema>;
export type AttachmentUploadUrlResponseType = z.infer<typeof attachmentUploadUrlResponseSchema>;
export type ChatStreamEvent =
  | ({ type: 'text-delta' } & ChatTextDeltaEventType)
  | ({ type: 'tool' } & ChatToolEventType)
  | ({ type: 'sources' } & ChatSourcesEventType)
  | ({ type: 'artifact' } & ChatArtifactEventType)
  | ({ type: 'question' } & ChatQuestionEventType)
  | ({ type: 'done' } & ChatDoneEventType)
  | ({ type: 'error' } & ChatErrorEventType);

export type ProjectType = z.infer<typeof projectSchema>;
export type ProjectStatusType = z.infer<typeof projectStatusEnum>;
export type ProjectCategoryType = z.infer<typeof projectCategoryEnum>;
export type ProjectListType = z.infer<typeof projectListSchema>;
export type ProjectDetailType = z.infer<typeof projectDetailSchema>;
export type ProjectDetailListType = z.infer<typeof projectDetailListSchema>;
export type CreateProjectInputType = z.infer<typeof createProjectSchema>;
export type UpdateProjectInputType = z.infer<typeof updateProjectSchema>;

export type PlannerItemType = z.infer<typeof plannerItemSchema>;
export type PlannerItemListType = z.infer<typeof plannerItemListSchema>;
export type MilestoneType = z.infer<typeof milestoneSchema>;
export type TaskType = z.infer<typeof taskSchema>;
export type TaskStepType = z.infer<typeof taskStepSchema>;
export type TaskDodType = z.infer<typeof taskDodSchema>;
export type TaskNoteType = z.infer<typeof taskNoteSchema>;
export type TaskNoteListType = TaskNoteType[];
export type CreateTaskNoteInputType = z.infer<typeof createTaskNoteSchema>;
export type UpdateTaskNoteInputType = z.infer<typeof updateTaskNoteSchema>;
export type TaskStatusEnum = z.infer<typeof taskStatusSchema>;
export type TaskStepStatusType = z.infer<typeof taskStepStatusSchema>;
export type TaskDetailType = z.infer<typeof taskDetailSchema>;
export type UpdateTaskInputType = z.infer<typeof updateTaskSchema>;
export type MilestoneWithTasksType = z.infer<typeof milestoneWithTasksSchema>;
export type MilestoneWithTasksListType = z.infer<typeof milestonesWithTasksSchema>;
export type ProjectMilestonesTasksInputType = z.infer<typeof projectMilestonesTasksSchema>;
export type ProjectProgressType = z.infer<typeof projectProgressSchema>;
export type CompleteOnboardingType = z.infer<typeof completeOnboardingSchema>;
export type SubmitOnboardingOutputType = z.infer<typeof submitOnboardingOutputSchema>;
export type OnboardingIdQueryType = z.infer<typeof onboardingIdQuerySchema>;
export type CreatePlannerItemInputType = z.infer<typeof createPlannerItemSchema>;
export type UpdatePlannerItemInputType = z.infer<typeof updatePlannerItemSchema>;

export type ArtifactType = z.infer<typeof artifactSchema>;
/**
 * Minimal identity the preview surfaces need. Deliberately not `ChatArtifactType`: chat artifacts
 * are only the six kinds the model can write, while the panel also shows attachment artifacts
 * (pdf, image, audio, video, file, …). It is a UI view-model, so it's derived from `ArtifactType`
 * instead of adding a wire schema nothing validates.
 */
export type ArtifactRefType = Pick<ArtifactType, 'id' | 'name' | 'type'> & { version: number };
export type ArtifactSourceType = z.infer<typeof artifactSourceSchema>;
export type ArtifactListItemType = z.infer<typeof artifactListItemSchema>;
export type ArtifactListType = z.infer<typeof artifactListSchema>;
export type ArtifactVersionType = z.infer<typeof artifactVersionSchema>;
export type ArtifactContentType = z.infer<typeof artifactContentSchema>;
export type ArtifactDownloadUrlType = z.infer<typeof artifactDownloadUrlSchema>;
export type ArtifactIdParamsType = z.infer<typeof artifactIdParamsSchema>;
export type FolderIdParamsType = z.infer<typeof folderIdParamsSchema>;
export type CreateArtifactInputType = z.infer<typeof createArtifactSchema>;
export type UpdateArtifactInputType = z.infer<typeof updateArtifactSchema>;
export type ArtifactFolderType = z.infer<typeof artifactFolderSchema>;
export type ArtifactFolderListType = z.infer<typeof artifactFolderListSchema>;
export type ArtifactFolderListQueryType = z.infer<typeof artifactFolderListQuerySchema>;
export type CreateArtifactFolderInputType = z.infer<typeof createArtifactFolderSchema>;
export type UpdateArtifactFolderInputType = z.infer<typeof updateArtifactFolderSchema>;
export type SaveArtifactVersionInputType = z.infer<typeof saveArtifactVersionSchema>;
export type ArtifactWriteResultType = z.infer<typeof artifactWriteResultSchema>;
export type RefineArtifactInputType = z.infer<typeof refineArtifactSchema>;
export type ApplyArtifactRefinementInputType = z.infer<typeof applyArtifactRefinementSchema>;
export type ArtifactRefinementType = z.infer<typeof artifactRefinementSchema>;

export type KnowledgeItemType = z.infer<typeof knowledgeItemSchema>;
export type KnowledgeItemListType = z.infer<typeof knowledgeItemListSchema>;
export type CreateKnowledgeItemInputType = z.infer<typeof createKnowledgeItemSchema>;
export type UpdateKnowledgeItemInputType = z.infer<typeof updateKnowledgeItemSchema>;

export type KnowledgeSourceType = z.infer<typeof knowledgeSourceSchema>;
export type KnowledgeSourceListType = z.infer<typeof knowledgeSourceListSchema>;
export type KnowledgeSourceDownloadUrlType = z.infer<typeof knowledgeSourceDownloadUrlSchema>;
export type DeleteKnowledgeSourcesInputType = z.infer<typeof deleteKnowledgeSourcesSchema>;
export type CreateKnowledgeSourcesInputType = z.infer<typeof createKnowledgeSourcesSchema>;
export type CreateKnowledgeSourceItemType = CreateKnowledgeSourcesInputType[number];
export type CreateUploadUrlInputType = z.infer<typeof createUploadUrlSchema>;
export type CreateUploadUrlResponseType = z.infer<typeof createUploadUrlResponseSchema>;
export type CreateKnowledgeSourceAudioType = z.infer<typeof createKnowledgeSourceAudioSchema>;
export type CreateKnowledgeSourceTextType = z.infer<typeof createKnowledgeSourceTextSchema>;
export type CreateKnowledgeSourceYoutubeType = z.infer<typeof createKnowledgeSourceYoutubeSchema>;
export type DeliverableKindType = z.infer<typeof deliverableKindSchema>;
export type DeliverableType = z.infer<typeof deliverableSchema>;
export type DeliverableListType = z.infer<typeof deliverableListSchema>;
export type AssignDeliverablesInputType = z.infer<typeof assignDeliverablesSchema>;
export type DeliverableParamsType = z.infer<typeof deliverableParamsSchema>;
export type UpdateDeliverableInputType = z.infer<typeof updateDeliverableSchema>;

export type NotificationType = z.infer<typeof notificationSchema>;
export type NotificationListType = z.infer<typeof notificationListSchema>;
export type CreateNotificationInputType = z.infer<typeof createNotificationSchema>;

export type SearchQueryType = z.infer<typeof searchQuerySchema>;
export type SearchResultType = z.infer<typeof searchResultSchema>;
export type SearchResultsType = z.infer<typeof searchResultsSchema>;

export type KickoffPlanType = z.infer<typeof kickoffPlanSchema>;
export type KickoffSummaryType = z.infer<typeof kickoffSummarySchema>;

export type AITaskType = z.infer<typeof aiTaskEnum>;
export type RunStageType = z.infer<typeof runStageEnum>;

export type ResearchModelType = z.infer<typeof researchModelSchema>;
export type ResearchOutputLengthType = z.infer<typeof researchOutputLengthSchema>;
export type ResearchStatusType = z.infer<typeof researchStatusSchema>;
export type ResearchSourceType = z.infer<typeof researchSourceSchema>;
export type StartResearchParamsType = z.infer<typeof startResearchParamsSchema>;
export type StartResearchResultType = z.infer<typeof startResearchResultSchema>;
export type ResearchPollType = z.infer<typeof researchPollSchema>;
export type ResearchBriefType = z.infer<typeof researchBriefSchema>;
export type ResearchDigestType = z.infer<typeof researchDigestSchema>;
export type ProjectResearchType = z.infer<typeof projectResearchSchema>;
export type ProjectResearchListType = z.infer<typeof projectResearchListSchema>;
export type StartProjectResearchInputType = z.infer<typeof startProjectResearchInputSchema>;
export type RemoveResearchSourceInputType = z.infer<typeof removeResearchSourceInputSchema>;
export type ProjectResearchRunType = z.infer<typeof projectResearchRunSchema>;

/** The abstract research provider the kickoff research stage depends on, so the
 *  concrete (Tavily) implementation stays swappable. */
export type ResearchProviderType = {
  name: string;
  startResearch: (params: StartResearchParamsType) => Promise<StartResearchResultType>;
  pollResearch: (params: { requestId: string }) => Promise<ResearchPollType>;
};

type AiTaskResultEntry = z.output<typeof aiTaskDataSchema>;

/** Maps each AI task to the shape its result (`aiRun.data`) takes. Schema-derived. */
export type AITaskResultMap = {
  [K in AiTaskResultEntry['aiTask']]: Extract<AiTaskResultEntry, { aiTask: K }>['data'];
};

export type UserType = z.infer<typeof userSchema>;

export type OkType = z.infer<typeof okSchema>;
export type ThumbnailUrlType = z.infer<typeof thumbnailUrlSchema>;
/** Success responses wrapped as `{ data, message }` — the message is surfaced
 *  to the user (e.g. sonner toasts) and is not part of the DTO itself. */
export type SuccessResponse<T> = { data: T; message: string };
export type ApiErrorType = z.infer<typeof errorSchema>;
export type ErrorResponseType = z.infer<typeof errorResponseSchema>;

export type ApiModuleType =
  'ai' | 'projects' | 'planner' | 'artifacts' | 'knowledge' | 'notifications' | 'search' | 'users';

export type ApiContextType = {
  user: { id: string; email: string; name: string | null } | null;
  set: (user: ApiContextType['user']) => void;
};

export type ApiListType<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
};
