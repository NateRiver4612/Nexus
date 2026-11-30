import type { OnboardingDataType } from '@nexus/types';
import { deliverableKinds, deliverableSuggestionsSchema } from '@nexus/zod-schemas';
import type { CompletionUsage } from 'openai/resources/completions.mjs';

import type { KnowledgeChunkGroup } from '../kickoff/context';
import {
  attemptToolCallWithRetry,
  type AttemptToolCallFailure,
} from '../kickoff/generate/toolCall';
import {
  buildDeliverableSuggestionSystemPrompt,
  buildDeliverableSuggestionUserPrompt,
} from './prompts';

const SUGGESTION_TOOL_NAME = 'suggest_project_deliverables';

const MAX_TOKENS = 2000;
const MAX_TOKENS_RETRY = 3000;

export type DeliverableSuggestionItem = {
  name: string;
  description: string;
  kind: (typeof deliverableKinds)[number];
};

export type DeliverableSuggestionsResult = {
  deliverables: DeliverableSuggestionItem[];
  usage?: CompletionUsage;
};

function buildCorrection({ issues = [], missingKeys = [] }: AttemptToolCallFailure): string | null {
  if (issues.length > 0) {
    return (
      'Your previous response failed validation. Fix exactly these issues and re-output the FULL ' +
      'deliverables array:\n' +
      issues.map((issue) => `- ${issue}`).join('\n')
    );
  }

  if (missingKeys.length > 0) {
    return (
      `Your previous response was missing required field(s): ${missingKeys.join(', ')}. ` +
      'Re-generate the full deliverables array.'
    );
  }

  return null;
}

export async function generateDeliverableSuggestions({
  stepData,
  knowledgeChunks,
}: {
  stepData: Pick<OnboardingDataType, 'step1' | 'step2' | 'step3'>;
  knowledgeChunks: KnowledgeChunkGroup[];
}): Promise<DeliverableSuggestionsResult> {
  const { data, usage } = await attemptToolCallWithRetry({
    messages: [
      { role: 'system', content: buildDeliverableSuggestionSystemPrompt() },
      {
        role: 'user',
        content: buildDeliverableSuggestionUserPrompt({ stepData, knowledgeChunks }),
      },
    ],
    toolName: SUGGESTION_TOOL_NAME,
    toolParamsSchema: deliverableSuggestionsSchema,
    validateSchema: deliverableSuggestionsSchema,
    maxTokens: MAX_TOKENS,
    maxTokensRetry: MAX_TOKENS_RETRY,
    label: 'deliverable suggestions',
    buildCorrection,
  });

  return { deliverables: data.deliverables, usage };
}
