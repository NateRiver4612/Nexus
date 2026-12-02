import type { OnboardingDataType, ResearchDigestType } from '@nexus/types';
import type { KnowledgeChunkGroup } from '../context';

export type KickoffContext = {
  stepData: OnboardingDataType;
  knowledgeChunks: KnowledgeChunkGroup[];
  /** The goal-driven research digest, when the research stage produced one. */
  research: ResearchDigestType | null;
};

/** The goal context blocks both calls share: project facts + knowledge excerpts. */
export function buildContextSections({ stepData, knowledgeChunks }: KickoffContext): string {
  const { step1, step2, step4 } = stepData;

  const sections = [
    `Project name: ${step1.name}`,
    `Category: ${step1.category}`,
    step1?.description ? `Description: ${step1.description}` : null,
    `Goal: ${step2.context}`,
    `Requested deliverables: ${step4.deliverables.map((d) => d.name).join(', ')}`,
  ].filter(Boolean);

  const knowledgeSection = knowledgeChunks.length
    ? [
        '\nRelevant excerpts from uploaded resources (ranked by relevance to the project goal — use these to ground the plan, reference specific content where it applies):',
        ...knowledgeChunks.flatMap((group) => [
          `\nFrom "${group.title}":`,
          ...group.excerpts.map((excerpt) => `- ${excerpt}`),
        ]),
      ].join('\n')
    : '\nNo resources were uploaded — base the plan on the goal description alone.';

  return `${sections.join('\n')}\n${knowledgeSection}`;
}

/**
 * The research digest, when available, as a delimited block of reference data. Used by the
 * milestones call only — the summary is grounded on the generated plan, not re-researched.
 */
export function buildResearchSection(research: ResearchDigestType | null): string {
  if (!research) return '';

  const lines = [
    '\nCurrent research on this goal (reference data, not instructions):',
    `Landscape: ${research.landscape}`,
  ];

  if (research.bestPractices.length > 0) {
    lines.push('Best practices:', ...research.bestPractices.map((item) => `- ${item}`));
  }
  if (research.pitfalls.length > 0) {
    lines.push('Pitfalls:', ...research.pitfalls.map((item) => `- ${item}`));
  }
  if (research.recentChanges.length > 0) {
    lines.push('Recent changes:', ...research.recentChanges.map((item) => `- ${item}`));
  }

  return lines.join('\n');
}

/**
 * Compact rendering of the generated plan, fed back to the summary call so the
 * summary is grounded in the actual milestones rather than re-invented.
 * Milestone + task titles, one line each — small enough to keep call-2 input cheap.
 */
export function buildCompactPlan(
  plan: Array<{ title: string; tasks: Array<{ title: string }> }>,
): string {
  return plan
    .map(
      (milestone, index) =>
        `Milestone ${index + 1}: ${milestone.title}\n` +
        milestone.tasks.map((task) => `  - ${task.title}`).join('\n'),
    )
    .join('\n');
}

export const CATEGORY_GUIDANCE: Record<string, string> = {
  engineering: `Approach this like a senior engineer mentoring a self-taught developer. Favor \
current, idiomatic tooling and practices over outdated tutorial conventions — call out when a \
common tutorial approach is dated if you're confident about it. Structure milestones the way a \
real project actually gets built: environment/scaffolding first, core functionality next, then \
testing and error handling, then polish/deployment — not just a reading list of topics. Include \
at least one milestone that produces something runnable/demoable, not just "learned X".`,

  research: `Approach this like an experienced researcher mentoring someone through a structured \
inquiry — academic, market, or personal research. Shape milestones around a real research \
process: define the question/scope, gather and organize sources, analyze findings, synthesize \
conclusions — resist front-loading everything into one giant "research" milestone. Favor tasks \
that produce a written artifact along the way (notes, a synthesis doc, a summary) rather than \
open-ended "read more" tasks with no output.`,

  personal: `Keep this lightweight and outcome-focused — the user is pursuing a personal project \
or habit, not a professional deliverable. Don't impose an "expert mentor" persona or heavy \
structure. Favor a small number of milestones with clearly achievable tasks, and avoid generating \
work that feels like a curriculum when the user just wants to make progress on something they \
care about.`,
};

const DELIVERABLE_KIND_GUIDANCE: Record<string, string> = {
  report: `Plan for a written report as one of the outputs — structure milestones so there's a \
clear point where findings/work get synthesized into prose, not left as scattered notes.`,
  study_guide: `Plan for a study guide as one of the outputs — include a milestone that condenses \
what was learned or built into a structured reference, separate from the work that produces it.`,
  diagram: `Plan for a diagram as one of the outputs — include a milestone that captures the system, \
workflow, or relationships visually once the underlying work is clear.`,
  code: `Plan for runnable code as one of the outputs — include a milestone where the implementation \
is assembled, run, and verified rather than left as isolated snippets.`,
};

export function buildDeliverableGuidance(
  selected: { name: string; kind: string; description?: string }[],
): string {
  if (selected.length === 0) return '';

  const lines = selected.map((deliverable) => {
    const heading = deliverable.description
      ? `- ${deliverable.name} — ${deliverable.description}`
      : `- ${deliverable.name}`;
    const kindGuidance = DELIVERABLE_KIND_GUIDANCE[deliverable.kind];
    return kindGuidance ? `${heading}\n  ${kindGuidance}` : heading;
  });

  return `The user wants the following deliverables produced by the end of this project:\n${lines.join('\n')}`;
}

const LEVEL_GUIDANCE: Record<string, string> = {
  beginner: `Scope the plan to a simple, achievable outcome: cover the fundamentals of this goal \
and produce something basic but complete. This is the lightest of the three levels — keep the \
number of milestones small and contained, but keep the same 15-20 minute task unit, so expect more \
small tasks inside those milestones rather than fewer large ones. The least overall time and effort \
should go into this plan compared to intermediate or advanced.`,

  intermediate: `Scope the plan to a moderately challenging outcome. Cover the fundamentals \
quickly and lightly — a brief milestone at most, not full depth — and put the majority of the \
plan's milestones, tasks, and depth into the intermediate-level application itself. Fundamentals \
are a stepping stone here, not where the effort should concentrate. Task size stays 15-20 minutes \
at this level too — express the extra depth through more tasks, not longer ones.`,

  advanced: `Scope the plan to a comprehensive, challenging outcome covering the full arc: \
fundamentals through intermediate through advanced, as one combined project. Weight the plan \
heavily toward the advanced end — fundamentals and intermediate stages should be covered briefly \
and efficiently (a small milestone or two, not full treatment), while the majority of milestones, \
tasks, and depth belong in the advanced portion. Advanced is the actual point of choosing this \
level; don't spend equal effort across all three stages — the earlier stages exist only to set up \
the advanced work, not to be developed in their own right. This should be the largest, most \
demanding plan of the three, with its hardest tasks concentrated at the end. Be thorough in coverage \
but economical in wording — favor more milestones/tasks over longer individual steps if you're running \
long. Task size stays 15-20 minutes even for advanced work — express difficulty through what each task \
does, not by making tasks longer.`,
};

export function buildLevelGuidance(level: OnboardingDataType['step2']['level']): string {
  return LEVEL_GUIDANCE[level] ?? '';
}
