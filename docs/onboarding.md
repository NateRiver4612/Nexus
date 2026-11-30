# Onboarding

A project is created through a **4-step onboarding wizard**, then an **AI kickoff**
run generates the first plan. This doc is the reference for the flow, its data
model, and the `level` input that scopes the generated plan.

## Steps

| #   | Step                | Captures                          | Notes                                                                           |
| --- | ------------------- | --------------------------------- | ------------------------------------------------------------------------------- |
| 1   | Identity & category | `name`, `description`, `category` | Creates the draft project + `project_onboarding` row.                           |
| 2   | Goal & track        | `context` (the goal), `level`     | `level` is **required** — it scopes the plan (see below).                       |
| 3   | Knowledge sources   | knowledge sources                 | Files / links / YouTube / copied text — see `docs/knowledge-sources.md`.        |
| 4   | Deliverables        | AI-suggested deliverables         | Generated from steps 1–3, editable/selectable, assigned to the project.         |

The four steps render as one connected, single-screen workflow: only the current
step is expanded, and a sticky **live blueprint preview** on the right reviews
everything entered so far. There is no separate review step — **Generate
Project Plan** saves all four steps and fires the kickoff.

Each step persists its payload into `project_onboarding.step_data` (jsonb). The
per-step shape is the matching `onboardingStepN` schema in `@nexus/zod-schemas`;
`@nexus/types` derives `OnboardingStepNInputType` from it.

## Category

Chosen in step 1, `category` is required and currently limited to
`engineering | research | personal`. It scopes the deliverable-suggestion prompt
and selects which fallback set is used if that AI run fails. Changing the category
invalidates any existing suggestions.

## Deliverable suggestions

Step 4 is not a static preset picker. Entering it starts a separate AI run after
steps 1–3 are saved:

```
steps 1–3 complete + all non-failed knowledge sources ready
  → insert ai_runs (ai_task = deliverable-suggestion)
  → set project_onboarding.deliverable_run
  → worker: step 1–3 + knowledge excerpts → forced tool call → Zod validation
  → replace the project's generated deliverables
  → step 4 polls the run and shows the cards
```

- The run returns 4–6 deliverables, each with `name`, `description`, and `kind`
  (`report | study_guide | diagram | code`).
- Suggestions are editable (name/description) before selection.
- If generation fails, the worker inserts **three category fallbacks** for that
  project and step 4 offers retry.
- Regenerating replaces the project's previous generated rows and clears the old
  step-4 selection.
- Saving steps 1–3 never deletes the generated deliverables or the selection. When
  the saved inputs actually differ from what the current suggestions were based on,
  step 4 flags them as possibly outdated and offers a regenerate — the user decides
  whether to refresh.

## Level

Chosen in step 2, `level` is a required enum (`beginner | intermediate | advanced`)
that scopes how much of the arc the generated plan covers. It's applied through
`LEVEL_GUIDANCE` in `apps/api/src/modules/kickoff/prompts/shared.ts`:

- **beginner** — a small, contained plan covering the fundamentals and producing
  something basic but complete. Lightest of the three.
- **intermediate** — fundamentals handled briefly, with the bulk of milestones,
  tasks, and depth in the real build.
- **advanced** — the full arc (fundamentals → intermediate → advanced) as one
  project, weighted heavily toward the advanced end; the largest, most demanding plan.

## Data model

- `project_onboarding` — `onboarding_status` (`in_progress | submitted | completed`),
  `step`, `ai_run` (kickoff run), `deliverable_run` (suggestion run), `step_data`
  (jsonb), `completed_at`.
- `deliverables` — project-scoped generated deliverables: `project_id`, `category`,
  `name`, `description`, and `kind` (`report | study_guide | diagram | code`).
  `(project_id, name)` is unique. There is no global preset catalog.
- `deliverables_projects_assignment` — many-to-many link; a project's _selected_
  deliverables are read by joining through this table.

## AI kickoff flow

The kickoff runs after step 4, separate from the deliverable-suggestion run:

```
Submit ("Generate Project Plan")
  → insert ai_runs row (status queued), set project_onboarding.ai_run, enqueue "kickoff" job (jobId = run id)
  → worker: build context → generate_project_plan tool call → validate with kickoffPlanSchema
  → store the plan on ai_runs.data, status completed | failed

Preview page (polls the run via project_onboarding.ai_run):

  ├─ status: completed → show plan
  │     ├─ Complete → commit (milestones + tasks + deliverables assignment,
  │     │              project_onboarding.status = completed, project.status = active,
  │     │              seed project_progress) — final, no going back past this point
  │     └─ Back → return to an earlier step, edit, resubmit via Generate Project Plan
  │                → new ai_runs row + job, project_onboarding.ai_run repointed to it
  │
  └─ status: failed → show error state
        ├─ Back → edit inputs, resubmit (as above)
        └─ Regenerate → retry with unchanged step_data
                        → new ai_runs row + job, project_onboarding.ai_run repointed to it
```

See `docs/ai-architecture.md` §11 for the AI workflow principles (single forced
tool-calling request, Zod validation, human-in-the-loop draft/approve boundary).

## Regenerate & failure handling

Both "Back" and "Regenerate" produce a fresh `ai_runs` row and a fresh job —
there's no in-place retry of a run. `project_onboarding.ai_run` always points
at the most recent run; earlier runs remain in `ai_runs` as history but are
no longer referenced by the onboarding record.

- **Back** — available on both `completed` and `failed` states. Returns the
  user to an earlier step to edit `step_data`, then resubmits via Generate
  Project Plan.
  This is the only path forward from a completed plan the user doesn't want
  as-is — there is no plain retry-with-same-inputs once generation succeeds.
- **Regenerate** — available only on `failed` state. Resubmits the current
  `step_data` unchanged, for another attempt without changing anything.

Once a run reaches `completed` and the user hits **Complete**, the commit is
final — there is no un-committing. Reviewing happens before Complete, not
after.

## Validation

- **Client (per step):** each step exposes `save()` (via `StepHandle`); it runs the
  step's zod resolver / explicit checks and returns `false` when invalid, so
  `Onboarding.handleNext` won't advance. Resuming with already-valid saved data
  skips a redundant re-save.
- **Server:** `saveOnboarding` validates each step against its `onboardingStepN`
  schema; `requireCompleteOnboarding` / `requireOnboardingForProject` enforce all
  four steps before submit/complete, while `requireOnboardingThroughStep3` gates
  deliverable suggestions.

## Surfaces

- **API:** `apps/api/src/modules/projects/routes` — `getOnboarding`, `saveOnboarding`,
  `suggestDeliverables`, `submitOnboarding`, `completeOnboarding`,
  `getGeneratedDeliverables`, `getSelectedDeliverables`, plus the deliverable
  edit/assign/remove routes.
- **Web:** `apps/web/components/onboarding/` (`Step1`–`Step4`, `Onboarding.tsx`,
  `StepCard`, `BlueprintPreview`) and the `new-project/preview` page.
