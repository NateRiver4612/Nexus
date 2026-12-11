import { describe, expect, test } from 'bun:test';

import { buildProjectChatSystemPrompt } from '../../prompts/projectChat';

const base = {
  projectCard: 'Name: Blossom (engineering, active)',
  currentTask: '',
  artifactContext: '',
  attachedFiles: '',
  deliverableContext: '',
  turnRequest: '',
  today: '2026-12-07',
  webSearchEnabled: false,
};

describe('buildProjectChatSystemPrompt attachments', () => {
  test('renders the attached-files section and the disambiguation rule', () => {
    const prompt = buildProjectChatSystemPrompt({
      ...base,
      attachedFiles: '- interview-notes.md (3412 chars)',
      artifactContext: '- swift-prep.md (document, v1)',
    });

    expect(prompt).toContain('# Attached to this message');
    expect(prompt).toContain('- interview-notes.md (3412 chars)');
    expect(prompt).toContain('"This file", "the file I uploaded", and "the new one"');
    expect(prompt).toContain('do not call read_artifact for it');
  });

  test('can omit the saved-artifacts section on an attachment turn', () => {
    const prompt = buildProjectChatSystemPrompt({
      ...base,
      attachedFiles: '- notes.md (10 chars)',
      artifactContext: '',
    });

    expect(prompt).not.toContain('# Saved in this conversation');
  });

  test('omits the attached-files section when there are none', () => {
    const prompt = buildProjectChatSystemPrompt(base);

    expect(prompt).not.toContain('# Attached to this message');
  });

  test('renders the opened task section and its rule', () => {
    const prompt = buildProjectChatSystemPrompt({
      ...base,
      currentTask: 'id: task-1\ntitle: Wire the chat\nstatus: in_progress',
    });

    expect(prompt).toContain('# Task this conversation is about');
    expect(prompt).toContain('id: task-1');
    expect(prompt).toContain('"this task", "the task", or "it"');
  });

  test('omits the opened task section when there is none', () => {
    const prompt = buildProjectChatSystemPrompt(base);

    expect(prompt).not.toContain('# Task this conversation is about');
  });

  test('keeps the saved-artifacts section alongside attachments', () => {
    const prompt = buildProjectChatSystemPrompt({
      ...base,
      attachedFiles: '- notes.md (10 chars)',
      artifactContext: '- swift-prep.md (document, v1)',
    });

    expect(prompt).toContain('# Saved in this conversation');
    expect(prompt).toContain('- swift-prep.md (document, v1)');
  });
});
