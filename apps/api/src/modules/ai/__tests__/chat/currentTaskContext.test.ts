import { describe, expect, test } from 'bun:test';

import { formatCurrentTask } from '../../chat/contextBuilder';

const task = {
  id: '6f1c2b3a-0000-4000-8000-000000000001',
  title: 'Wire the task-aware chat',
  status: 'in_progress',
  difficulty: 'medium',
  estimatedTimeMinutes: 90,
  progress: 40,
  description: 'Inject the opened task into the system prompt.',
  milestone: { id: '6f1c2b3a-0000-4000-8000-000000000002', title: 'AI chat' },
};

describe('formatCurrentTask', () => {
  test('renders the task header, milestone, progress and description', () => {
    const out = formatCurrentTask(task);

    expect(out).toContain('id: 6f1c2b3a-0000-4000-8000-000000000001');
    expect(out).toContain('title: Wire the task-aware chat');
    expect(out).toContain('status: in_progress');
    expect(out).toContain('milestone: AI chat (6f1c2b3a-0000-4000-8000-000000000002)');
    expect(out).toContain('estimated: 90 min');
    expect(out).toContain('definition-of-done done: 40%');
    expect(out).toContain('description: Inject the opened task into the system prompt.');
    expect(out).toContain('call get_task with this id');
  });

  test('omits the milestone and falls back when there is no estimate', () => {
    const out = formatCurrentTask({
      ...task,
      milestone: null,
      estimatedTimeMinutes: null,
      description: null,
    });

    expect(out).not.toContain('milestone:');
    expect(out).toContain('estimated: unspecified');
    expect(out).not.toContain('description:');
  });
});
