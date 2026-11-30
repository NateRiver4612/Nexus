import type { ResearchBriefType } from '@nexus/types';
import { RESEARCH_BRIEF_LIMITS, researchBriefSchema } from '@nexus/zod-schemas';

/** A sentence cut must retain this share of the budget to be preferred over a word cut. */
const SENTENCE_CUT_MIN_RATIO = 0.7;

/**
 * Trims an over-length section to its budget without cutting mid-word. Prefers the last
 * sentence terminator when it keeps most of the budget, so the brief still reads cleanly.
 */
export function clampSection(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;

  const slice = trimmed.slice(0, max);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('.'),
    slice.lastIndexOf('!'),
    slice.lastIndexOf('?'),
  );
  if (sentenceEnd >= max * SENTENCE_CUT_MIN_RATIO) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }

  const wordEnd = slice.lastIndexOf(' ');
  return (wordEnd > 0 ? slice.slice(0, wordEnd) : slice).trim();
}

/**
 * Last-resort repair for a brief that is otherwise valid but has over-length sections.
 * Clamps each field to its budget and re-validates; any other problem still fails, so real
 * invalid output is never masked.
 */
export function salvageResearchBrief(parsedArgs: unknown): ResearchBriefType | null {
  if (!parsedArgs || typeof parsedArgs !== 'object' || Array.isArray(parsedArgs)) return null;

  const args = parsedArgs as Record<string, unknown>;
  if (typeof args.objective !== 'string' || typeof args.scope !== 'string') return null;

  const candidate = {
    objective: clampSection(args.objective, RESEARCH_BRIEF_LIMITS.objective.max),
    known:
      typeof args.known === 'string'
        ? clampSection(args.known, RESEARCH_BRIEF_LIMITS.known.max)
        : args.known,
    scope: clampSection(args.scope, RESEARCH_BRIEF_LIMITS.scope.max),
  };

  const parsed = researchBriefSchema.safeParse(candidate);
  if (!parsed.success) return null;

  const originalLengths = {
    objective: args.objective.trim().length,
    known: typeof args.known === 'string' ? args.known.trim().length : 0,
    scope: args.scope.trim().length,
  };

  for (const key of ['objective', 'known', 'scope'] as const) {
    const finalLength = parsed.data[key].length;
    if (originalLengths[key] > finalLength) {
      console.warn(
        `[research] clamped over-length brief ${key} from ${originalLengths[key]} to ${finalLength} chars`,
      );
    }
  }

  return parsed.data;
}
