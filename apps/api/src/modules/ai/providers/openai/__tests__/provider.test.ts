import { describe, expect, test } from 'bun:test';
import type OpenAI from 'openai';
import z from 'zod';

import { toOpenAIResponsesInput } from '../../openai-format';
import { EMBEDDING_BATCH_SIZE, EMBEDDING_DIMENSIONS, OpenAIProvider } from '..';

const judgementSchema = z.object({
  verdict: z.enum(['pass', 'fail']),
});

const baseCallInput = {
  model: 'gpt-test',
  messages: [
    { role: 'system' as const, content: 'Judge the plan.' },
    { role: 'user' as const, content: 'Plan...' },
  ],
  toolName: 'submit_judgement',
  toolDescription: 'Submit the judgement.',
  toolParamsSchema: judgementSchema,
  maxTokens: 256,
};

describe('OpenAIProvider.callTool', () => {
  test('uses Responses structured output and reads output_text', async () => {
    let received: Record<string, unknown> | undefined;
    const fake = {
      responses: {
        create: async (params: Record<string, unknown>) => {
          received = params;
          return {
            status: 'completed',
            output_text: '{"verdict":"pass"}',
            incomplete_details: null,
            usage: { input_tokens: 11, output_tokens: 4 },
          };
        },
      },
    } as unknown as OpenAI;

    const provider = new OpenAIProvider(() => fake);
    const result = await provider.callTool(baseCallInput);

    expect(received).toMatchObject({
      model: 'gpt-test',
      max_output_tokens: 256,
      instructions: 'Judge the plan.',
      input: [{ role: 'user', content: 'Plan...' }],
      text: {
        format: {
          type: 'json_schema',
          name: 'submit_judgement',
          description: 'Submit the judgement.',
          strict: true,
        },
      },
    });
    expect(received).not.toHaveProperty('tools');
    expect(received).not.toHaveProperty('tool_choice');
    expect(result).toEqual({
      finishReason: 'stop',
      usage: { inputTokens: 11, outputTokens: 4 },
      toolCall: { name: 'submit_judgement', arguments: '{"verdict":"pass"}' },
    });
  });

  test('does not accept a token-truncated response as a result', async () => {
    const fake = {
      responses: {
        create: async () => ({
          status: 'incomplete',
          output_text: '{"verdict":"pa',
          incomplete_details: { reason: 'max_output_tokens' },
          usage: { input_tokens: 11, output_tokens: 4 },
        }),
      },
    } as unknown as OpenAI;

    const provider = new OpenAIProvider(() => fake);
    const result = await provider.callTool(baseCallInput);

    expect(result.toolCall).toBeUndefined();
    expect(result.finishReason).toBe('length');
  });
});

describe('toOpenAIResponsesInput', () => {
  test('maps system prompts to instructions and tool traffic to function items', () => {
    const result = toOpenAIResponsesInput([
      { role: 'system', content: 'System.' },
      { role: 'user', content: 'Question.' },
      {
        role: 'assistant',
        content: 'Checking.',
        toolCalls: [{ id: 'call_1', name: 'get_task', args: { taskId: 'T-1' } }],
      },
      { role: 'tool', toolCallId: 'call_1', content: '{"status":"todo"}' },
    ]);

    expect(result).toEqual({
      instructions: 'System.',
      input: [
        { role: 'user', content: 'Question.' },
        { role: 'assistant', content: 'Checking.' },
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'get_task',
          arguments: '{"taskId":"T-1"}',
        },
        { type: 'function_call_output', call_id: 'call_1', output: '{"status":"todo"}' },
      ],
    });
  });
});

describe('OpenAIProvider.embed', () => {
  test('sends dimensions and splits large inputs into ordered sequential batches', async () => {
    const calls: Array<{ input: string[]; dimensions?: number }> = [];
    const fake = {
      embeddings: {
        create: async (params: { input: string[]; dimensions?: number }) => {
          calls.push({ input: params.input, dimensions: params.dimensions });
          return {
            data: params.input
              .map((text, index) => ({
                index,
                embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, (_, dim) =>
                  dim === 0 ? Number(text.split('-')[1]) : 0,
                ),
              }))
              .reverse(),
          };
        },
      },
    } as unknown as OpenAI;

    const texts = Array.from({ length: 250 }, (_, index) => `text-${index}`);
    const provider = new OpenAIProvider(() => fake);
    const vectors = await provider.embed(texts);

    expect(calls.map((call) => call.input.length)).toEqual([
      EMBEDDING_BATCH_SIZE,
      EMBEDDING_BATCH_SIZE,
      50,
    ]);
    expect(calls.every((call) => call.dimensions === EMBEDDING_DIMENSIONS)).toBe(true);
    expect(vectors).toHaveLength(250);
    expect(vectors.map((vector) => vector[0])).toEqual(texts.map((_, index) => index));

    const before = calls.length;
    expect(await provider.embed([])).toEqual([]);
    expect(calls).toHaveLength(before);
  });
});

describe('OpenAIProvider.transcribe', () => {
  test('requests json and returns the transcript text', async () => {
    let received: Record<string, unknown> | undefined;
    const fake = {
      audio: {
        transcriptions: {
          create: async (params: Record<string, unknown>) => {
            received = params;
            return { text: 'hello transcript' };
          },
        },
      },
    } as unknown as OpenAI;

    const provider = new OpenAIProvider(() => fake);
    const text = await provider.transcribe({
      body: Buffer.from('audio'),
      name: 'clip.mp3',
      mimeType: 'audio/mpeg',
    });

    expect(received).toMatchObject({ response_format: 'json' });
    expect(text).toBe('hello transcript');
  });
});
