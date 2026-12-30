import { describe, expect, test } from 'bun:test';
import type Anthropic from '@anthropic-ai/sdk';
import z from 'zod';

import { AnthropicProvider, toAnthropicMessages } from '..';

const toolSchema = z.object({
  findings: z.array(z.string()),
});

function fakeClient(
  response: Record<string, unknown>,
  onRequest?: (params: Record<string, unknown>) => void,
): Anthropic {
  return {
    messages: {
      create: async (params: Record<string, unknown>) => {
        onRequest?.(params);
        return response;
      },
    },
  } as unknown as Anthropic;
}

const baseInput = {
  model: 'claude-test',
  messages: [
    { role: 'system' as const, content: 'Judge the plan.' },
    { role: 'user' as const, content: 'Plan...' },
  ],
  toolName: 'submit_judgement',
  toolDescription: 'Submit the judgement.',
  toolParamsSchema: toolSchema,
  maxTokens: 256,
};

describe('AnthropicProvider.callTool', () => {
  test('uses structured output and reads the returned text', async () => {
    let received: Record<string, unknown> | undefined;
    const provider = new AnthropicProvider(() =>
      fakeClient(
        {
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: '{"findings":["ok"]}' }],
          usage: { input_tokens: 12, output_tokens: 7 },
        },
        (params) => {
          received = params;
        },
      ),
    );

    const result = await provider.callTool(baseInput);

    expect(received).toMatchObject({
      model: 'claude-test',
      max_tokens: 256,
      system: 'Judge the plan.\n\nSubmit the judgement.',
      output_config: { format: { type: 'json_schema' } },
    });
    expect(received).not.toHaveProperty('tools');
    expect(received).not.toHaveProperty('tool_choice');
    expect(result.toolCall).toEqual({
      name: 'submit_judgement',
      arguments: '{"findings":["ok"]}',
    });
    expect(result.finishReason).toBe('end_turn');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 7 });
  });

  test('does not accept a token-truncated response as a result', async () => {
    const provider = new AnthropicProvider(() =>
      fakeClient({
        stop_reason: 'max_tokens',
        content: [{ type: 'text', text: '{"findings":[' }],
        usage: { input_tokens: 12, output_tokens: 7 },
      }),
    );

    const result = await provider.callTool(baseInput);

    expect(result.toolCall).toBeUndefined();
    expect(result.finishReason).toBe('length');
  });
});

describe('toAnthropicMessages', () => {
  test('merges consecutive tool results into one user message', () => {
    const messages = toAnthropicMessages([
      {
        role: 'assistant',
        content: 'Looking.',
        toolCalls: [
          { id: 'c1', name: 'a', args: {} },
          { id: 'c2', name: 'b', args: {} },
        ],
      },
      { role: 'tool', toolCallId: 'c1', content: 'one' },
      { role: 'tool', toolCallId: 'c2', content: 'two' },
    ]);

    expect(messages).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Looking.' },
          { type: 'tool_use', id: 'c1', name: 'a', input: {} },
          { type: 'tool_use', id: 'c2', name: 'b', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'c1', content: 'one' },
          { type: 'tool_result', tool_use_id: 'c2', content: 'two' },
        ],
      },
    ]);
  });
});
