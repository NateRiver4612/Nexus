'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, RotateCw, TriangleAlert } from 'lucide-react';

import type { DeliverableType, OnboardingStep4InputType } from '@nexus/types';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  CardCheckboxGroup,
  type CardCheckboxOption,
  type CardCheckboxValue,
} from '@/components/CardCheckboxGroup';
import { useGetAiRun } from '@/hooks/useAi';
import {
  useGetGeneratedDeliverables,
  useSuggestDeliverables,
  useUpdateDeliverable,
} from '@/hooks/useDeliverables';
import { deliverableKeys } from '@/hooks/queryKeys';

import type { StepHandle } from './shared';
import { RegenerateDeliverablesDialog } from './RegenerateDeliverablesDialog';
import { DELIVERABLE_KIND_ICONS } from '@nexus/zod-schemas/constants';

type Step4Props = {
  ref?: Ref<StepHandle>;
  projectId?: string;
  onboardingId?: string;
  category?: string;
  active?: boolean;
  sourcesReady?: boolean;
  deliverableRunId?: string | null;
  /** Project details changed after these deliverables were generated. */
  outdated?: boolean;
  /** Last selection persisted on the server — not the merged client draft. */
  saved?: Partial<OnboardingStep4InputType>;
  defaults?: Partial<OnboardingStep4InputType>;
  onSave: (data: OnboardingStep4InputType) => Promise<unknown>;
  onDraftChange?: (data: Partial<OnboardingStep4InputType>) => void;
};

// The card group keeps { label, value: rowId }; stepData stores { id, name, kind } — mapped on save.
type Step4Form = { deliverables: CardCheckboxValue[] };

const Step4Skeleton = () => {
  return (
    <div className="space-y-3 text-left">
      <Skeleton className="h-5 w-56" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="min-h-[50px] rounded-lg border border-border" />
        ))}
      </div>
    </div>
  );
};

const RunProgress = ({ stage }: { stage: string | null }) => {
  const label =
    stage === 'gathering_context'
      ? 'Reading your sources…'
      : stage === 'suggesting_deliverables'
        ? 'Drafting suggestions…'
        : stage === 'retrying'
          ? 'Retrying…'
          : 'Starting…';

  return (
    <div className="flex items-center gap-3 rounded-item border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 shrink-0 animate-spin text-primary-foreground" />
      {label}
    </div>
  );
};

export function Step4({
  ref,
  projectId,
  onboardingId,
  category,
  active,
  sourcesReady,
  deliverableRunId,
  outdated,
  saved,
  defaults,
  onSave,
  onDraftChange,
}: Step4Props) {
  const queryClient = useQueryClient();
  const { data: deliverables, isLoading } = useGetGeneratedDeliverables({
    variables: projectId ?? '',
  });
  const { data: run, isLoading: isRunLoading } = useGetAiRun({
    variables: deliverableRunId ?? '',
  });
  const suggestDeliverables = useSuggestDeliverables();
  const updateDeliverable = useUpdateDeliverable();

  const [editing, setEditing] = useState<DeliverableType | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isRegenerateConfirmOpen, setIsRegenerateConfirmOpen] = useState(false);
  const autoTriggered = useRef(false);

  const categoryDeliverables = useMemo(
    () => (deliverables ?? []).filter((row) => row.category === category),
    [deliverables, category],
  );

  const form = useForm<Step4Form>({
    defaultValues: {
      // Restore the last-saved selection like steps 1–3 (ids are real row ids).
      deliverables: (defaults?.deliverables ?? []).map((item) => ({
        label: item.name,
        value: item.id,
      })),
    },
  });

  // Let a new input set trigger a fresh auto-run.
  useEffect(() => {
    autoTriggered.current = false;
  }, [projectId, category]);

  // Auto-start the suggestion run once all inputs and sources are ready.
  useEffect(() => {
    if (deliverableRunId) {
      autoTriggered.current = false;
      return;
    }

    if (!active || !projectId || !onboardingId || !sourcesReady) return;
    if (autoTriggered.current || suggestDeliverables.isPending) return;

    autoTriggered.current = true;
    void suggestDeliverables.mutateAsync({ projectId, onboardingId }).catch(() => {
      // Keep the ref set so a failed auto-start doesn't loop; the retry
      // button calls the mutation explicitly.
    });
  }, [active, projectId, onboardingId, sourcesReady, deliverableRunId, suggestDeliverables]);

  // Refresh rows when the run finishes (completed = AI, failed = fallback).
  useEffect(() => {
    if (!projectId || !run) return;
    if (run.status !== 'completed' && run.status !== 'failed') return;

    queryClient.invalidateQueries({ queryKey: deliverableKeys.generated(projectId) });
  }, [projectId, run, queryClient]);

  // Drop picks from another category when the user goes back and changes it.
  useEffect(() => {
    if (!deliverables) return;

    const allowed = new Set(categoryDeliverables.map((row) => row.id));
    const current = form.getValues('deliverables') ?? [];
    const next = current.filter((value) => allowed.has(value.value));

    if (next.length !== current.length) {
      form.reset({ deliverables: next });
      onDraftChange?.({
        deliverables: next.flatMap((value) => {
          const row = categoryDeliverables.find((item) => item.id === value.value);
          return row
            ? [{ id: value.value, name: row.name, kind: row.kind, description: row.description }]
            : [];
        }),
      });
    }
  }, [categoryDeliverables, deliverables, form, onDraftChange]);

  // Mirror the selection into the draft so the live blueprint preview updates
  // as cards are toggled, without waiting for the step to be saved.
  useEffect(() => {
    if (!onDraftChange) return;

    const subscription = form.watch((values) => {
      const rowById = new Map(categoryDeliverables.map((row) => [row.id, row]));

      const next = (values.deliverables ?? []).flatMap((item) => {
        if (!item?.value || !item.label) return [];

        const row = rowById.get(item.value);
        if (!row) return [];

        return [{ id: item.value, name: row.name, kind: row.kind, description: row.description }];
      });

      onDraftChange({ deliverables: next });
    });

    return () => subscription.unsubscribe();
  }, [form, categoryDeliverables, onDraftChange]);

  useImperativeHandle(ref, () => ({
    save: async () => {
      const values = form.getValues('deliverables') ?? [];
      const rowById = new Map(categoryDeliverables.map((row) => [row.id, row]));

      // Stale or other-category draft entries are dropped.
      const selected = values.flatMap((value) => {
        const row = rowById.get(value.value);
        return row
          ? [{ id: value.value, name: row.name, kind: row.kind, description: row.description }]
          : [];
      });

      if (selected.length === 0) {
        form.setError('deliverables', { message: 'Select at least one deliverable' });
        return false;
      }

      // `defaults` includes the client draft, so a selection restored from
      // localStorage can look unchanged while the server has no step 4 yet.
      // Compare against the server-persisted selection instead of the dirty flag.
      const savedIds = new Set((saved?.deliverables ?? []).map((item) => item.id));
      const unchanged =
        selected.length === savedIds.size && selected.every((item) => savedIds.has(item.id));
      if (unchanged) {
        return true;
      }

      await onSave({ deliverables: selected });
      return true;
    },
  }));

  const handleRegenerate = () => {
    if (!projectId || !onboardingId || suggestDeliverables.isPending) return;
    void suggestDeliverables.mutateAsync({ projectId, onboardingId }).catch(() => {});
  };

  // Replacing existing deliverables is destructive (clears the selection), so confirm first.
  const openRegenerateConfirm = () => setIsRegenerateConfirmOpen(true);

  const openEdit = (row: DeliverableType) => {
    setEditing(row);
    setEditName(row.name);
    setEditDescription(row.description);
  };

  const handleSaveEdit = async () => {
    if (!editing || !projectId) return;

    const name = editName.trim();
    const description = editDescription.trim();
    if (!name || !description) return;

    const result = await updateDeliverable.mutateAsync({
      projectId,
      deliverableId: editing.id,
      patch: { name, description },
    });

    const values = form.getValues('deliverables') ?? [];
    form.setValue(
      'deliverables',
      values.map((value) =>
        value.value === editing.id ? { ...value, label: result.data.name } : value,
      ),
      { shouldDirty: true },
    );

    setEditing(null);
  };

  if (isLoading) {
    return <Step4Skeleton />;
  }

  if (!projectId) {
    return (
      <div className="space-y-3 text-left text-sm text-muted-foreground">
        <p>Finish step 1 first — the project has to exist before deliverables can be added.</p>
      </div>
    );
  }

  if (!category) {
    return (
      <div className="space-y-3 text-left text-sm text-muted-foreground">
        <p>Choose a category in step 1 to see its deliverable suggestions.</p>
      </div>
    );
  }

  const runActive = run?.status === 'queued' || run?.status === 'processing';
  const runFailed = run?.status === 'failed';

  if (!sourcesReady) {
    return (
      <div className="space-y-3 text-left text-sm text-muted-foreground">
        <p>Reading your knowledge sources before suggesting deliverables…</p>
      </div>
    );
  }

  if (runActive || isRunLoading || (!run && suggestDeliverables.isPending)) {
    return <RunProgress stage={run?.stage ?? null} />;
  }

  const options: CardCheckboxOption[] = categoryDeliverables.map((row) => ({
    value: row.id,
    label: row.name,
    icon: DELIVERABLE_KIND_ICONS[row.kind],
    description: row.description,
    onEdit: () => openEdit(row),
  }));

  return (
    <FormProvider {...form}>
      <div className="space-y-4 text-left">
        {outdated && (
          <div className="flex items-start justify-between gap-3 rounded-item border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <p>
                Your project details changed since these deliverables were generated, so they may be
                outdated. Regenerate to get suggestions that match the latest inputs.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={openRegenerateConfirm}
              isLoading={suggestDeliverables.isPending}
            >
              <RotateCw className="size-3.5" />
              Regenerate
            </Button>
          </div>
        )}

        {runFailed && (
          <div className="flex items-start justify-between gap-3 rounded-item border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <p>
                AI suggestions failed, so these are fallback deliverables. You can retry to get a
                tailored set.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRegenerate}
              isLoading={suggestDeliverables.isPending}
            >
              <RotateCw className="size-3.5" />
              Retry
            </Button>
          </div>
        )}

        {categoryDeliverables.length > 0 ? (
          <CardCheckboxGroup name="deliverables" options={options} />
        ) : (
          <p className="text-sm text-muted-foreground">
            No suggestions came back. Regenerate to try again.
          </p>
        )}

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={openRegenerateConfirm}
            isLoading={suggestDeliverables.isPending}
          >
            <RotateCw className="size-3.5" />
            Regenerate suggestions
          </Button>
        </div>
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit deliverable</DialogTitle>
            <DialogDescription>
              Adjust the name or description before selecting it.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="deliverable-name" className="text-sm font-semibold text-foreground">
                Name
              </label>
              <Input
                id="deliverable-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="deliverable-description"
                className="text-sm font-semibold text-foreground"
              >
                Description
              </label>
              <Textarea
                id="deliverable-description"
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleSaveEdit()}
              isLoading={updateDeliverable.isPending}
              disabled={!editName.trim() || !editDescription.trim()}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RegenerateDeliverablesDialog
        open={isRegenerateConfirmOpen}
        onOpenChange={setIsRegenerateConfirmOpen}
        isPending={suggestDeliverables.isPending}
        onConfirm={() => {
          setIsRegenerateConfirmOpen(false);
          handleRegenerate();
        }}
      />
    </FormProvider>
  );
}
