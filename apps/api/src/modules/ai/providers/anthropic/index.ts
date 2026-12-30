import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

import { toAIProviderError } from '../deepseek/errors';
import type {
  ChatMessage,
  StructuredToolCallInput,
  StructuredToolCallProvider,
  StructuredToolCallResult,
} from '../../types';

export function toAnthropicMessages(messages: ChatMessage[]): Anthropic.MessageParam[] {
  const result: Anthropic.MessageParam[] = [];

  for (const message of messages) {
    switch (message.role) {
      case 'system':
        break;
      case 'user':
        result.push({ role: 'user', content: message.content });
        break;
      case 'assistant':
        result.push({
          role: 'assistant',
          content: message.toolCalls?.length
            ? [
                ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
                ...message.toolCalls.map((call) => ({
                  type: 'tool_use' as const,
                  id: call.id,
                  name: call.name,
                  input: call.args ?? {},
                })),
              ]
            : message.content,
        });
        break;
      case 'tool': {
        const block: Anthropic.ToolResultBlockParam = {
          type: 'tool_result',
          tool_use_id: message.toolCallId,
          content: message.content,
        };
        // Anthropic expects consecutive tool results in one user message, not one per result.
        const last = result.at(-1);
        if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(block);
        else result.push({ role: 'user', content: [block] });
        break;
      }
    }
  }

  return result;
}

export class AnthropicProvider implements StructuredToolCallProvider {
  constructor(private readonly getClient: () => Anthropic) {}

  readonly name = 'anthropic' as const;

  async callTool(input: StructuredToolCallInput): Promise<StructuredToolCallResult> {
    const systemPrompt = input.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    // Structured output has no tool definition to carry the description, so fold it into system.
    const system = [systemPrompt, input.toolDescription].filter(Boolean).join('\n\n');

    try {
      // Structured outputs avoid forced tool_choice, which several current models reject
      // with a 400. JSON Schema still comes from the same Zod schema the caller validates.
      const res = await this.getClient().messages.create({
        model: input.model,
        max_tokens: input.maxTokens,
        ...(system ? { system } : {}),
        messages: toAnthropicMessages(input.messages),
        output_config: { format: zodOutputFormat(input.toolParamsSchema) },
      });

      const text = res.content.find((block): block is Anthropic.TextBlock => block.type === 'text');
      // A token-truncated response can still contain partial text; never treat it as a result.
      const toolCall =
        res.stop_reason === 'end_turn' && text
          ? { name: input.toolName, arguments: text.text }
          : undefined;

      return {
        finishReason: res.stop_reason === 'max_tokens' ? 'length' : (res.stop_reason ?? 'unknown'),
        usage: {
          inputTokens: res.usage.input_tokens,
          outputTokens: res.usage.output_tokens,
        },
        toolCall,
      };
    } catch (err) {
      throw toAIProviderError(err);
    }
  }
}
