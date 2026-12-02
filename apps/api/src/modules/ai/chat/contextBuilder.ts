import type { Db } from '@nexus/db';

import { ArtifactService } from '../../artifacts/service';
import { DeliverableService } from '../../deliverables/service';
import { MilestoneService } from '../../milestones/service';
import { ProjectService } from '../../projects/service';
import { formatConversationArtifacts } from './artifactContext';

const MAX_DESCRIPTION_CHARS = 500;
const MAX_TITLE_CHARS = 80;
const MAX_MILESTONES = 10;
const MAX_DELIVERABLES = 8;
const MAX_DELIVERABLE_DESCRIPTION_CHARS = 200;

export const truncate = ({ text, max }: { text: string; max: number }) =>
  text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;

/**
 * A small, always-on general context of the project for the chat system prompt (~1.5k chars max).
 * It only orients the model; anything deeper is meant to be fetched by tools in later steps.
 *
 * There is no `goal` column on projects, so the kickoff summary's overview stands in for it.
 *
 * No access check here on purpose: the caller has already proven the user owns the
 * conversation and can access its project.
 */
export async function buildProjectGeneralContext({ db, projectId }: { db: Db; projectId: string }) {
  const [project, milestones] = await Promise.all([
    ProjectService(db).get(projectId),
    MilestoneService(db).listMilestones(projectId),
  ]);

  if (!project) return 'No project details are available.';

  const lines = [`Name: ${project.name} (${project.category}, ${project.status})`];

  if (project.description) {
    lines.push(
      `Description: ${truncate({ text: project.description, max: MAX_DESCRIPTION_CHARS })}`,
    );
  }
  if (project.summary?.overview) lines.push(`Overview: ${project.summary.overview}`);

  lines.push(
    `Progress: ${project.progressPercentage}% (${project.numOfCompletedTasks}/${project.numOfTasks} tasks done)`,
  );

  if (project.currentTask) {
    lines.push(
      `Current task: ${truncate({ text: project.currentTask.title, max: MAX_TITLE_CHARS })} [${project.currentTask.status}]`,
    );
  }

  if (milestones.length > 0) {
    lines.push('Milestones:');
    for (const [index, milestone] of milestones.slice(0, MAX_MILESTONES).entries()) {
      const done = milestone.tasks.filter((task) => task.status === 'completed').length;
      lines.push(
        `${index + 1}. ${truncate({ text: milestone.title, max: MAX_TITLE_CHARS })} - ${milestone.status}, ${done}/${milestone.tasks.length} tasks done`,
      );
    }
    if (milestones.length > MAX_MILESTONES) {
      lines.push(`(+${milestones.length - MAX_MILESTONES} more milestones)`);
    }
  }

  return lines.join('\n');
}

/**
 * The project's selected deliverables as a dedicated prompt section: name, kind, a one-line
 * description, and whether each already has an artifact. Empty string when there are none, so the
 * caller can omit the section.
 *
 * Artifact existence comes from `listSelected`'s join (`artifactId`), so this stays one query
 * instead of a per-deliverable lookup.
 */
export async function buildDeliverableContext({ db, projectId }: { db: Db; projectId: string }) {
  const deliverables = await DeliverableService(db).listSelected(projectId);
  if (deliverables.length === 0) return '';

  const lines = ['Deliverables the user selected for this project:'];
  for (const deliverable of deliverables.slice(0, MAX_DELIVERABLES)) {
    const drafted = deliverable.artifactId ? 'artifact exists' : 'not drafted yet';
    lines.push(
      `- ${deliverable.name} (${deliverable.kind}): ${truncate({ text: deliverable.description, max: MAX_DELIVERABLE_DESCRIPTION_CHARS })} — ${drafted}`,
    );
  }
  if (deliverables.length > MAX_DELIVERABLES) {
    lines.push(`(+${deliverables.length - MAX_DELIVERABLES} more deliverables)`);
  }
  return lines.join('\n');
}

/**
 * Artifacts already saved in this conversation. Read-only and conversation-scoped to match
 * `create_artifact`, which versions a same-name file only within its own conversation.
 * No access check here on purpose: the caller has already proven the user owns the conversation.
 */
export async function buildConversationArtifactContext({
  db,
  projectId,
  conversationId,
}: {
  db: Db;
  projectId: string;
  conversationId: string;
}) {
  const artifacts = await ArtifactService(db).list({ projectId, conversationId });
  return formatConversationArtifacts(artifacts);
}
