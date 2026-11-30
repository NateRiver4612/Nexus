import type { OnboardingDataType } from '@nexus/types';

import type { KnowledgeChunkGroup } from '../kickoff/context';

type SuggestionStepData = Pick<OnboardingDataType, 'step1' | 'step2' | 'step3'>;

const CATEGORY_FOCUS: Record<string, string> = {
  engineering: `Favor concrete engineering artifacts: technical design, architecture/flow diagrams, \
API or data contracts, test plans, deployment runbooks, or runnable code. Avoid generic "project plan" \
or "documentation" outputs.`,
  research: `Favor research artifacts: proposals, literature reviews, methodology/analysis plans, \
interview or survey guides, findings synthesis, or conceptual frameworks. Avoid generic "research report" \
outputs that don't say what the synthesis actually covers.`,
  personal: `Favor personal planning artifacts: goal/habit plans, routines, learning plans, roadmaps, \
decision journals, or retrospectives. Keep them specific to the user's goal, not generic productivity templates.`,
};

export function buildDeliverableSuggestionSystemPrompt(): string {
  return `You are Nexus's deliverable planner. Given a project's goal, category, level, and knowledge \
sources, choose the small set of outputs that would make this project feel complete.

Rules:
- Return 4-6 deliverables, ordered from the most important to the least.
- Every deliverable must be a concrete artifact the user can keep, not a milestone, task, habit, or \
next action.
- Give each one a short, specific name (not just "Report" or "Plan") and a one-sentence description of \
what it contains.
- Pick exactly one kind per deliverable:
  - report: structured written analysis or synthesis
  - study_guide: condensed learning/reference material
  - diagram: a visual map of a system, workflow, or framework
  - code: runnable code, scripts, or implementation files
- Use the user's actual goal and source material. Do not invent facts, tools, technologies, or \
requirements they did not mention.
- Do not suggest anything that needs a spreadsheet, slide deck, or PDF generator; those formats are \
not supported yet.
- Avoid duplicates and near-duplicates.
- Calibrate ambition to the level: beginner should produce a smaller, achievable set; advanced can \
include deeper synthesis and implementation artifacts.`;
}

export function buildDeliverableSuggestionUserPrompt({
  stepData,
  knowledgeChunks,
}: {
  stepData: SuggestionStepData;
  knowledgeChunks: KnowledgeChunkGroup[];
}): string {
  const { step1, step2, step3 } = stepData;

  const sourceLines = [
    ...step3.files.map((file) => `- File: ${file.name}`),
    ...(step3.link ? [`- Link: ${step3.link}`] : []),
    ...(step3.textTitle ? [`- Pasted text: ${step3.textTitle}`] : []),
  ];

  const knowledgeSection = knowledgeChunks.length
    ? [
        'Relevant excerpts from the project sources:',
        ...knowledgeChunks.flatMap((group) => [
          `From "${group.title}":`,
          ...group.excerpts.map((excerpt) => `- ${excerpt}`),
        ]),
      ].join('\n')
    : 'No source excerpts were available. Base the suggestions on the goal and project description.';

  return [
    `Project name: ${step1.name}`,
    `Category: ${step1.category}`,
    step1.description ? `Description: ${step1.description}` : 'Description: none provided',
    `Goal: ${step2.context}`,
    `Level: ${step2.level}`,
    sourceLines.length ? `Sources:\n${sourceLines.join('\n')}` : 'Sources: none listed',
    `Category guidance: ${CATEGORY_FOCUS[step1.category] ?? 'Use the goal to choose concrete outputs.'}`,
    '',
    knowledgeSection,
  ].join('\n');
}
