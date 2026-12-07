import OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { AgentError, extractionSchema, rankingSchema } from '../domain/contracts.js';

export type ModelMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
export type ModelReply = { kind: 'tool_calls'; calls: { id: string; name: string; argumentsJson: string }[] } |
  { kind: 'final'; value: unknown };
export type ModelClient = {
  complete(input: { stage: 'discovery' | 'ranking'; messages: ModelMessage[] }, signal: AbortSignal): Promise<ModelReply>;
};
export type ClientOptions = { env?: NodeJS.ProcessEnv; fetch?: typeof fetch };

export function createTransport(options: ClientOptions = {}) {
  const env = options.env ?? process.env;
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  const model = env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) throw new AgentError('configuration_error');
  return { model, client: new OpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1',
    maxRetries: 0, timeout: 60000, fetch: options.fetch }) };
}

export function createModelClient(options: ClientOptions = {}): ModelClient {
  const { client, model } = createTransport(options);
  // Structured-output providers require an object at the root, not a union.
  return {
    async complete(input, signal) {
      const envelope = input.stage === 'ranking' ? z.strictObject({ result: rankingSchema })
        : z.strictObject({ result: extractionSchema });
      const request: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
        provider: { require_parameters: boolean; max_price: { prompt: number; completion: number } };
        reasoning: { enabled: boolean };
      } = { model: input.stage === 'ranking' ? (options.env ?? process.env).OPENROUTER_RANKING_MODEL?.trim() || model : model,
        messages: input.messages,
        temperature: 0,
        max_tokens: 2048,
        reasoning: { enabled: false },
        provider: { require_parameters: true, max_price: { prompt: 0, completion: 0 } },
        response_format: zodResponseFormat(envelope, input.stage === 'ranking' ? 'candidate_ranking' : 'constraint_extraction'),
      };
      const response = await client.chat.completions.create(request, { signal });
      const choice = response.choices[0];
      if (!choice || choice.message.refusal) throw new AgentError('validation_error');
      const calls = choice.message.tool_calls;
      if (choice.finish_reason !== 'stop' || calls?.length || !choice.message.content) throw new AgentError('validation_error');
      try { return { kind: 'final', value: envelope.parse(JSON.parse(choice.message.content)).result }; }
      catch { throw new AgentError('validation_error'); }
    },
  };
}