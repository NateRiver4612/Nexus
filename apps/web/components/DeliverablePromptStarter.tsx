'use client';

import type { DeliverableType } from '@nexus/types';
import { FileText, Sparkles } from 'lucide-react';

const KIND_EXTENSION: Record<DeliverableType['kind'], string> = {
  report: '.MD',
  study_guide: '.MD',
  diagram: '.MMD',
  code: '.TS',
};

const KIND_LABEL: Record<DeliverableType['kind'], string> = {
  report: 'report',
  study_guide: 'study guide',
  diagram: 'diagram',
  code: 'code',
};

type SuggestedPrompt = {
  title: string;
  description: string;
  badge: string;
  prompt: string;
};

/** Three starting points, derived from the deliverable's own name and scope. */
const buildSuggestedPrompts = (deliverable: DeliverableType): SuggestedPrompt[] => [
  {
    title: `Generate full ${deliverable.name}`,
    description: `Create the complete ${deliverable.name} in one pass, covering the full scope described above.`,
    badge: 'Recommended',
    prompt: `Generate the complete ${deliverable.name}. ${deliverable.description}`,
  },
  {
    title: 'Start with an outline and key sections',
    description: `List the main sections and key points of the ${deliverable.name} first, then draft each section.`,
    badge: 'Step-by-step',
    prompt: `Start the ${deliverable.name} with an outline of its main sections and key points, then draft each section.`,
  },
  {
    title: 'Include examples and edge cases',
    description: `Extend the ${deliverable.name} with concrete examples, realistic sample data and edge cases.`,
    badge: '+ Sample data',
    prompt: `Generate the ${deliverable.name} with concrete examples, realistic sample data and edge cases.`,
  },
];

/** The quick-action chips shown above the composer while a deliverable is targeted. */
export const buildDeliverableQuickActions = (deliverable: DeliverableType) => [
  {
    label: `Generate ${KIND_LABEL[deliverable.kind]}`,
    prompt: `Generate the complete ${deliverable.name}. ${deliverable.description}`,
  },
  {
    label: 'Add missing sections',
    prompt: `Review the ${deliverable.name} and add any missing sections, edge cases and error handling.`,
  },
  {
    label: 'Include examples',
    prompt: `Extend the ${deliverable.name} with realistic examples and sample data.`,
  },
];

type DeliverablePromptStarterProps = {
  deliverable: DeliverableType;
  /** Fills the composer with the chosen prompt so the user can edit before sending. */
  onSelectPrompt: (prompt: string) => void;
};

/**
 * The deliverable banner and suggested prompts shown in the chat feed before the first message.
 * Everything is derived from the deliverable itself, so no extra request is needed.
 */
export const DeliverablePromptStarter = ({
  deliverable,
  onSelectPrompt,
}: DeliverablePromptStarterProps) => {
  const prompts = buildSuggestedPrompts(deliverable);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-primary/40 bg-primary-subtle p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-action text-action-foreground">
            <FileText className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground">
              Generating deliverable artifact
            </p>
            <p className="mt-0.5 truncate text-base font-bold text-foreground">
              {deliverable.name}
            </p>
          </div>
          <span className="shrink-0 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
            {KIND_EXTENSION[deliverable.kind]}
          </span>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {deliverable.description}
        </p>
        <p className="mt-2 text-[11px] font-medium text-foreground/80">
          Choose a starting prompt below or customize it before sending.
        </p>
      </div>

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Sparkles className="size-3.5 text-primary-foreground" aria-hidden="true" />
          Suggested prompts to generate this deliverable
        </p>

        <div className="space-y-2">
          {prompts.map((prompt) => (
            <button
              key={prompt.title}
              type="button"
              onClick={() => onSelectPrompt(prompt.prompt)}
              className="w-full cursor-pointer rounded-xl border border-border bg-surface px-3 py-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 truncate text-xs font-bold text-foreground">{prompt.title}</p>
                <span className="shrink-0 rounded-pill bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                  {prompt.badge}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                {prompt.description}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
