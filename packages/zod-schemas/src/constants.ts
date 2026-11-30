import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Code,
  FileText,
  Rocket,
  Sprout,
  User,
  Workflow,
  Wrench,
} from 'lucide-react';

export const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB — bigger than your avatar upload limit, docs are larger

export const ACCEPTED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/flac',
];

export const ACCEPTED_FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
  'text/csv',
  'application/json',
  'text/markdown',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
];

/** Everything a knowledge source may upload: documents/images plus audio. */
export const ACCEPTED_UPLOAD_TYPES = [...ACCEPTED_FILE_TYPES, ...ACCEPTED_AUDIO_TYPES];

export const DEFAULT_ONBOARDING_CATEGORIES = [
  {
    label: 'Engineering',
    value: 'engineering',
    icon: Code,
  },
  {
    label: 'Research',
    value: 'research',
    icon: BookOpen,
  },
  {
    label: 'Personal',
    value: 'personal',
    icon: User,
  },
];

/** Experience level picked in onboarding step 2 — scopes the generated kickoff plan. */
export const ONBOARDING_LEVELS = [
  {
    value: 'beginner',
    label: 'Foundations',
    description: 'Learn the basics, build something simple',
    icon: Sprout,
  },
  {
    value: 'intermediate',
    label: 'Solid Build',
    description: 'Move past the basics, build something real',
    icon: Wrench,
  },
  {
    value: 'advanced',
    label: 'Full Mastery',
    description: 'The full arc — light on fundamentals, real depth once you get to advanced',
    icon: Rocket,
  },
] as const;

/**
 * Tiny built-in fallback set used only when the deliverable-suggestion AI run fails.
 * These are inserted as project-scoped deliverables so selection/assignment still work.
 */
export const DELIVERABLE_FALLBACKS = [
  {
    category: 'engineering',
    name: 'Technical Design Doc',
    description: 'Architecture, constraints, alternatives, and key decisions',
    kind: 'report',
  },
  {
    category: 'engineering',
    name: 'Architecture Diagram',
    description: 'Component, data-flow, or sequence view of the system',
    kind: 'diagram',
  },
  {
    category: 'engineering',
    name: 'Test Plan',
    description: 'Test levels, key cases, environments, and exit criteria',
    kind: 'report',
  },
  {
    category: 'research',
    name: 'Research Proposal',
    description: 'Question, scope, significance, method, and timeline',
    kind: 'report',
  },
  {
    category: 'research',
    name: 'Literature Review',
    description: 'Themes, debates, gaps, and cited synthesis',
    kind: 'report',
  },
  {
    category: 'research',
    name: 'Findings Synthesis',
    description: 'Patterns, evidence, contradictions, and implications',
    kind: 'report',
  },
  {
    category: 'personal',
    name: 'Goal & Habit Plan',
    description: 'Outcome, habits, triggers, and weekly review cadence',
    kind: 'report',
  },
  {
    category: 'personal',
    name: 'Personal Roadmap',
    description: 'Phases, milestones, and dependencies',
    kind: 'diagram',
  },
  {
    category: 'personal',
    name: 'Retrospective & Reflection',
    description: "What worked, what didn't, and next adjustments",
    kind: 'report',
  },
] as const;

type DeliverableKindLiteral = 'report' | 'study_guide' | 'diagram' | 'code';

export const DELIVERABLE_KIND_ICONS: Partial<Record<DeliverableKindLiteral, LucideIcon>> = {
  report: FileText,
  study_guide: BookOpen,
  diagram: Workflow,
  code: Code,
} as const;
