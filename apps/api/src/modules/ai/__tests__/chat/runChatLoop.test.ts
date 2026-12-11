import { describe, expect, test } from 'bun:test';
import { z } from '@hono/zod-openapi';

import type { AIProvider, ChatLoopEvent, StreamEvent, Tool, ToolContext } from '../../types';
import { runChatLoop } from '../../chat/runChatLoop';

/** Minimal provider that replays one script of events per model call. */
function scriptedProvider(turns: StreamEvent[][], seen: { maxTokens?: number }[] = []): AIProvider {
  let call = 0;
  return {
    name: 'test',
    async *streamChat(input) {
      seen.push({ maxTokens: input.maxTokens });
      const events = turns[Math.min(call, turns.length - 1)] ?? [];
      call++;
      yield* events;
    },
    async generateText() {
      return { text: '', usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}

const ctx = {} as unknown as ToolContext;

async function drain(events: AsyncIterable<ChatLoopEvent>) {
  const out: ChatLoopEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const input = {
  model: 'test-model',
  messages: [{ role: 'user' as const, content: 'hi' }],
  tools: [] as Tool[],
  ctx,
  signal: new AbortController().signal,
};

describe('runChatLoop truncation', () => {
  test('surfaces finish_reason length with no tool call instead of ending silently', async () => {
    const provider = scriptedProvider([
      [
        { type: 'text-delta', text: 'I have the structure, now I will…' },
        { type: 'finish', reason: 'length' },
      ],
    ]);

    await expect(drain(runChatLoop({ ...input, provider }))).rejects.toMatchObject({
      name: 'AIProviderError',
      kind: 'truncated',
    });
  });

  test('treats a normal stop with no tool call as a finished turn', async () => {
    const provider = scriptedProvider([
      [
        { type: 'text-delta', text: 'Here is the answer.' },
        { type: 'finish', reason: 'stop' },
      ],
    ]);

    const events = await drain(runChatLoop({ ...input, provider }));

    expect(events).toContainEqual({ type: 'text-delta', text: 'Here is the answer.' });
  });

  test('skips a cut-off tool call without running it, then lets the model recover', async () => {
    let ran = false;
    const tool: Tool = {
      name: 'create_artifact',
      description: '',
      label: 'Creating artifact…',
      parameters: z.object({}),
      async run() {
        ran = true;
        return { content: 'saved' };
      },
    };

    const provider = scriptedProvider([
      [
        { type: 'text-delta', text: 'Saving it…' },
        { type: 'tool-call', call: { id: 'call_1', name: 'create_artifact', args: {} } },
        { type: 'finish', reason: 'length' },
      ],
      [
        { type: 'text-delta', text: 'The file was cut off, so it was not saved.' },
        { type: 'finish', reason: 'stop' },
      ],
    ]);

    const events = await drain(runChatLoop({ ...input, provider, tools: [tool] }));

    expect(ran).toBe(false);
    expect(events).toContainEqual({
      type: 'tool',
      id: 'call_1',
      name: 'create_artifact',
      label: 'Creating artifact…',
      status: 'error',
    });
  });

  test('forwards maxTokens to the provider', async () => {
    const seen: { maxTokens?: number }[] = [];
    const provider = scriptedProvider(
      [
        [
          { type: 'text-delta', text: 'ok' },
          { type: 'finish', reason: 'stop' },
        ],
      ],
      seen,
    );

    await drain(runChatLoop({ ...input, provider, maxTokens: 8192 }));

    expect(seen[0]?.maxTokens).toBe(8192);
  });
});
