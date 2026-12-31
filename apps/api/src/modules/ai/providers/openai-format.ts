import type OpenAI from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses.mjs';
import z from 'zod';

import type { ChatMessage } from '../types';

export type OpenAIFormatTool = {
  name: string;
  description: string;
  parameters: z.ZodType;
};

export type OpenAIResponsesConversation = {
  instructions: string;
  input: ResponseInputItem[];
};

/** Maps neutral chat messages to the Responses API's instructions + input items. */
export function toOpenAIResponsesInput(messages: ChatMessage[]): OpenAIResponsesConversation {
  // Responses takes system text separately from the conversation turns.
  const instructions = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');

  const input: ResponseInputItem[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'system':
        break;
      case 'user':
        input.push({ role: 'user', content: message.content });
        break;
      case 'assistant':
        if (message.content) input.push({ role: 'assistant', content: message.content });
        for (const call of message.toolCalls ?? []) {
          // Tool calls/results are standalone input items in the Responses API.
          input.push({
            type: 'function_call',
            call_id: call.id,
            name: call.name,
            arguments: JSON.stringify(call.args ?? {}),
          });
        }
        break;
      case 'tool':
        input.push({
          type: 'function_call_output',
          call_id: message.toolCallId,
          output: message.content,
        });
        break;
    }
  }

  return { instructions, input };
}

export function toOpenAIMessages(
  messages: ChatMessage[],
): OpenAI.Chat.ChatCompletionMessageParam[] {
  return messages.map((m): OpenAI.Chat.ChatCompletionMessageParam => {
    switch (m.role) {
      case 'system':
        return { role: 'system', content: m.content };
      case 'user':
        return { role: 'user', content: m.content };
      case 'assistant':
        return {
          role: 'assistant',
          content: m.content || null,
          ...(m.toolCalls?.length
            ? {
                tool_calls: m.toolCalls.map((c) => ({
                  id: c.id,
                  type: 'function' as const,
                  function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
                })),
              }
            : {}),
        };
      case 'tool':
        return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
  });
}

export function toOpenAITools(tools: OpenAIFormatTool[]): OpenAI.Chat.ChatCompletionTool[] {
  return tools.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: z.toJSONSchema(t.parameters) as Record<string, unknown>,
    },
  }));
}
