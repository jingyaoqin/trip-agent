import { afterEach, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import { discoverTrip } from '../src/agent/index.js';
import type { ModelClient, ModelReply } from '../src/llm/client.js';
import type { NormalizedRequest } from '../src/domain/contracts.js';
import * as tools from '../src/tools/index.js';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

const unknown = { value: null, source: 'unknown' as const, note: '' };
function request(): NormalizedRequest {
  return { origin: unknown, destination: unknown, region: unknown, month: unknown,
    season: unknown, dateText: unknown, days: unknown, nights: unknown, partySize: unknown,
    warmth: unknown, excludedDestinations: [], requiredAmenities: [], preferenceTags: [],
    budgetLimits: [], flightsAlreadyBooked: false, childAges: [] };
}
function calls(name: string, args: unknown, id = 'search'): ModelReply {
  return { kind: 'tool_calls', calls: [{ id, name, argumentsJson: JSON.stringify(args) }] };
}
function terminal(normalized = request()): ModelReply {
  return { kind: 'final', value: { kind: 'constraints', request: normalized, caveats: [] } };
}
function scripted(replies: ModelReply[]): ModelClient {
  let index = 0;
  return { complete: async () => {
    const reply = replies[index++];
    if (!reply) throw new Error('Unexpected extra model request');
    return reply;
  } };
}

it('discovers six grounded cities with disclosed defaults and no ranking', async () => {
  const result = await discoverTrip('Ideas for a trip', { client: scripted([terminal()]) });
  expect(result.kind).toBe('discovery');
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.candidates).toHaveLength(6);
  expect(result.request.partySize).toMatchObject({ value: 2, source: 'default' });
  expect(result.request.days).toMatchObject({ value: 7, source: 'default' });
  expect(result.request.nights).toMatchObject({ value: 6, source: 'default' });
  expect(result.candidates[0].city.name).toBe('Lisbon');
  expect(result.candidates[0].flight).toBeNull();
  expect(result.candidates[0].caveats.join(' ')).toMatch(/flight/i);
  expect(result.trace.filter(event => event.type === 'model_start')).toHaveLength(1);
  expect(result.trace.filter(event => event.type === 'tool_end')).toHaveLength(7);
  expect(result.trace.find(event => event.type === 'constraints')?.data).toMatchObject({
    extracted: { days: { value: null } }, normalized: { days: { value: 7, source: 'default' } },
  });
  expect(result.trace.some(event => event.stage === 'ranking')).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(/mock/i);
});

it('links flight and hotel evidence to the chosen city and preserves party size', async () => {
  const normalized = request();
  normalized.origin = { value: 'JFK', source: 'explicit', note: '' };
  normalized.destination = { value: 'Lisbon', source: 'explicit', note: '' };
  normalized.partySize = { value: 4, source: 'explicit', note: '' };
  const result = await discoverTrip('JFK to Lisbon for four', { client: scripted([terminal(normalized)]) });
  expect(result.kind).toBe('discovery');
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.request.partySize.value).toBe(4);
  expect(result.candidates[0].flight?.perTraveler.amountMinor).toBe(45000);
  expect(result.candidates[0].hotel?.id).toBe('lisbon-hotel');
  expect(result.trace.filter(event => event.type === 'tool_end')).toHaveLength(3);
  expect(result.candidates[0].evidenceIds).toEqual(['tool-1', 'tool-2', 'tool-3']);
});

it('returns clarification for a context-free request', async () => {
  const result = await discoverTrip('Cheap.', { client: scripted([{ kind: 'final', value: {
    kind: 'clarification', questions: ['Where are you leaving from?', 'What is your budget?'], caveats: [] } }]) });
  expect(result).toMatchObject({ kind: 'clarification', questions: expect.any(Array) });
  expect(result.summary).toMatch(/information|clarif/i);
});

it.each([['invented'], ['lisbon', 'lisbon']])('rejects model-selected candidate IDs: %j', async (...ids) => {
  const reply = terminal();
  if (reply.kind === 'final') (reply.value as Record<string, unknown>).candidates = ids;
  const result = await discoverTrip('A trip', { client: scripted([reply]) });
  expect(result).toMatchObject({ kind: 'error', code: 'validation_error' });
  expect(result.trace.filter(event => event.type === 'tool_start')).toHaveLength(0);
});

it('searches only cities inside the extracted region', async () => {
  const normalized = request();
  normalized.region = { value: 'Europe', source: 'explicit', note: '' };
  const result = await discoverTrip('Europe', { client: scripted([terminal(normalized)]) });
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.candidates).toHaveLength(6);
  expect(result.candidates.every(candidate => candidate.city.region === 'Europe')).toBe(true);
});

it('rejects invalid extracted constraints before dispatching tools', async () => {
  const normalized = request();
  normalized.month = { value: 13, source: 'explicit', note: '' };
  const result = await discoverTrip('Trip', { client: scripted([terminal(normalized)]) });
  expect(result).toMatchObject({ kind: 'error', code: 'validation_error' });
  expect(result.trace.filter(event => event.type === 'tool_start')).toHaveLength(0);
});

it('ends a non-cooperative model call at twenty seconds and seals the trace', async () => {
  vi.useFakeTimers();
  let finish!: (reply: ModelReply) => void;
  let signal!: AbortSignal;
  const client: ModelClient = { complete: async (_input, abort) => {
    signal = abort;
    return new Promise(resolve => { finish = resolve; });
  } };
  const pending = discoverTrip('Beach trip', { client });
  await vi.advanceTimersByTimeAsync(20000);
  const result = await pending;
  expect(result).toMatchObject({ kind: 'error', code: 'model_timeout' });
  expect(signal.aborted).toBe(true);
  const events = result.trace.length;
  finish(terminal());
  await vi.advanceTimersByTimeAsync(0);
  expect(result.trace).toHaveLength(events);
  expect(vi.getTimerCount()).toBe(0);
});

it('supports the fifteen-second model timeout', async () => {
  vi.useFakeTimers();
  const pending = discoverTrip('Trip', { modelTimeoutMs: 15000,
    client: { complete: () => new Promise<ModelReply>(() => {}) } });
  await vi.advanceTimersByTimeAsync(15000);
  expect(await pending).toMatchObject({ kind: 'error', code: 'model_timeout' });
  expect(vi.getTimerCount()).toBe(0);
});

it('shares the remaining deadline with tools rather than restarting it', async () => {
  vi.useFakeTimers();
  const start = Date.now();
  let processing = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => processing + Date.now() - start);
  const dispatch = tools.dispatchTool;
  vi.spyOn(tools, 'dispatchTool').mockImplementation((name, args) => {
    processing = 60000;
    return dispatch(name, args);
  });
  let count = 0;
  const pending = discoverTrip('Trip', { client: { complete: async () => {
    count++; processing = 55000; return terminal();
  } } });
  expect(await pending).toMatchObject({ kind: 'error', code: 'timeout' });
  expect(count).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('rejects unexpected model tool calls without entering a discovery loop', async () => {
  let count = 0;
  const result = await discoverTrip('Trip', { client: { complete: async () => {
    count++; return calls('search_destinations', {}, `call-${count}`);
  } } });
  expect(result).toMatchObject({ kind: 'error', code: 'validation_error' });
  expect(count).toBe(1);
});

it('uses the real SDK for constraints only and orchestrates all three tools', async () => {
  const normalized = request();
  normalized.destination = { value: 'Lisbon', source: 'explicit', note: '' };
  normalized.origin = { value: 'JFK', source: 'explicit', note: '' };
  const final = terminal(normalized);
  const bodies: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming[] = [];
  const result = await discoverTrip('Lisbon trip', { env: {
    OPENROUTER_API_KEY: 'offline-key', OPENROUTER_MODEL: 'test/model',
  }, fetch: async (url, init) => {
    expect(String(url)).toBe('https://openrouter.ai/api/v1/chat/completions');
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: 'offline', object: 'chat.completion', created: 0,
      model: 'test/model', choices: [{ index: 0, logprobs: null, finish_reason: 'stop',
        message: { role: 'assistant', content: JSON.stringify({ result: final.kind === 'final' ? final.value : null }) } }] }),
      { headers: { 'content-type': 'application/json' } });
  } });
  expect(result.kind).toBe('discovery');
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ reasoning: { enabled: false }, max_tokens: 2048,
    provider: { require_parameters: true, max_price: { prompt: 0, completion: 0 } } });
  expect(bodies[0].tools).toBeUndefined();
  expect(bodies[0].tool_choice).toBeUndefined();
  expect(result.trace.filter(event => event.type === 'tool_end').map(event => event.data.name)).toEqual([
    'search_destinations', 'estimate_flights', 'search_accommodations',
  ]);
  expect(bodies[0].response_format).toMatchObject({ type: 'json_schema', json_schema: {
    strict: true, schema: { type: 'object', additionalProperties: false },
  } });
  expect(bodies[0].messages).toHaveLength(2);
  expect(JSON.stringify(result)).not.toContain('offline-key');
});

it('preserves partial party information instead of assuming two travelers', async () => {
  const normalized = request();
  normalized.childAges = [8];
  normalized.nights = { value: 3, source: 'explicit', note: '' };
  const result = await discoverTrip('A trip with my eight-year-old for three nights', { client: scripted([terminal(normalized)]) });
  expect(result.kind).toBe('discovery');
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.request.partySize.value).toBeNull();
  expect(result.request.days).toMatchObject({ value: 4, source: 'inferred' });
  expect(result.request.nights).toMatchObject({ value: 3, source: 'explicit' });
});

it('passes inferred warmth and the supplied month to destination search', async () => {
  const normalized = request();
  normalized.month = { value: 12, source: 'explicit', note: '' };
  normalized.warmth = { value: 'warm', source: 'inferred', note: 'Escaping winter.' };
  const result = await discoverTrip('Escape the December cold', { client: scripted([terminal(normalized)]) });
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.candidates.map(candidate => candidate.city.id)).toEqual(['cancun', 'san-juan']);
  expect(result.request.warmth.source).toBe('inferred');
});

it.each(['Unlisted Airport', 'New York City'])('leaves unsupported origin %s without invented flight quotes', async origin => {
  const normalized = request();
  normalized.origin = { value: origin, source: 'explicit', note: '' };
  const result = await discoverTrip('Trip with an unsupported origin', { client: scripted([terminal(normalized)]) });
  if (result.kind !== 'discovery') throw new Error(result.summary);
  expect(result.request.origin.value).toBe(origin);
  expect(result.candidates.every(candidate => candidate.flight === null)).toBe(true);
});

it('bounds deterministic destination and quote execution to thirteen tool calls', async () => {
  const normalized = request();
  normalized.origin = { value: 'JFK', source: 'explicit', note: '' };
  const result = await discoverTrip('Trip from JFK', { client: scripted([terminal(normalized)]) });
  expect(result.kind).toBe('discovery');
  expect(result.trace.filter(event => event.type === 'tool_end')).toHaveLength(13);
  expect(result.trace.filter(event => event.type === 'model_start')).toHaveLength(1);
});