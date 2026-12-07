import { afterEach, expect, it, vi } from 'vitest';
import { runSmoke } from '../src/model.js';

const env = { OPENROUTER_API_KEY: 'offline-test-key', OPENROUTER_MODEL: 'test/model' };
const final = { kind: 'integration_spike', destinationId: 'mock-lisbon', source: 'mock' };

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function completion(message: Record<string, unknown>, finishReason: string) {
  return new Response(JSON.stringify({
    id: 'offline-completion', object: 'chat.completion', created: 0, model: 'test/model',
    choices: [{ index: 0, message, finish_reason: finishReason, logprobs: null }],
  }), { headers: { 'content-type': 'application/json' } });
}

it('links the SDK tool call to mock evidence and returns a validated final result', async () => {
  const requests: Record<string, any>[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    expect(String(input)).toBe('https://openrouter.ai/api/v1/chat/completions');
    requests.push(JSON.parse(String(init?.body)));
    return requests.length === 1
      ? completion({ role: 'assistant', content: null, tool_calls: [{
        id: 'call-mock-1', type: 'function',
        function: { name: 'mock_destination', arguments: '{}' },
      }] }, 'tool_calls')
      : completion({ role: 'assistant', content: JSON.stringify(final) }, 'stop');
  };

  expect(await runSmoke('Demonstrate a destination tool.', { env, fetch: fetchMock })).toEqual(final);
  expect(requests).toHaveLength(2);
  expect(requests[0].model).toBe('test/model');
  expect(requests[0].tool_choice).toEqual({ type: 'function', function: { name: 'mock_destination' } });
  expect(requests[0].tools[0].function.parameters).toMatchObject({
    type: 'object', properties: {}, additionalProperties: false,
  });
  expect(requests[1].tools).toBeUndefined();
  expect(requests[1].response_format).toMatchObject({
    type: 'json_schema', json_schema: { strict: true, schema: { additionalProperties: false } },
  });
  expect(requests[1].messages.slice(-2)).toEqual([
    { role: 'assistant', content: null, tool_calls: [{
      id: 'call-mock-1', type: 'function',
      function: { name: 'mock_destination', arguments: '{}' },
    }] },
    { role: 'tool', tool_call_id: 'call-mock-1', content: JSON.stringify({
      destinationId: 'mock-lisbon', name: 'Lisbon', source: 'mock',
    }) },
  ]);
});

it.each([
  { OPENROUTER_MODEL: 'test/model' },
  { OPENROUTER_API_KEY: 'offline-test-key' },
  { OPENROUTER_API_KEY: '   ', OPENROUTER_MODEL: 'test/model' },
  { OPENROUTER_API_KEY: 'offline-test-key', OPENROUTER_MODEL: '   ' },
])('rejects missing or blank configuration before making a request: %j', async configuration => {
  let requests = 0;
  const fetchMock: typeof fetch = async () => { requests++; return new Response(); };
  expect(await runSmoke('Smoke', { env: configuration, fetch: fetchMock })).toMatchObject({
    kind: 'error', code: 'configuration_error',
  });
  expect(requests).toBe(0);
});

it.each([401, 429, 500])('sanitizes provider failure %i and does not retry', async status => {
  let requests = 0;
  const fetchMock: typeof fetch = async () => {
    requests++;
    return new Response(JSON.stringify({ error: { message: 'private-provider-text offline-test-key' } }), {
      status, headers: { 'content-type': 'application/json' },
    });
  };
  const result = await runSmoke('Smoke', { env, fetch: fetchMock });
  expect(result).toMatchObject({ kind: 'error', code: 'provider_error' });
  expect(JSON.stringify(result)).not.toMatch(/private-provider-text|offline-test-key/);
  expect(requests).toBe(1);
});

it.each([
  { name: 'unapproved_tool', arguments: '{}' },
  { name: 'mock_destination', arguments: '{"extra":true}' },
  { name: 'mock_destination', arguments: 'not JSON' },
])('rejects invalid tool dispatch without a second SDK call: %j', async tool => {
  let requests = 0;
  const fetchMock: typeof fetch = async () => {
    requests++;
    return completion({ role: 'assistant', content: null, tool_calls: [{
      id: 'call-invalid', type: 'function', function: tool,
    }] }, 'tool_calls');
  };
  expect(await runSmoke('Smoke', { env, fetch: fetchMock })).toMatchObject({ kind: 'error', code: 'tool_error' });
  expect(requests).toBe(1);
});

it.each([
  '{"kind":"integration_spike","destinationId":"invented","source":"mock"}',
  '{"kind":"integration_spike","destinationId":"mock-lisbon","source":"live"}',
  '{"kind":"integration_spike","destinationId":"mock-lisbon","source":"mock","price":50}',
  'not JSON',
])('rejects ungrounded or malformed terminal responses: %s', async content => {
  let requests = 0;
  const fetchMock: typeof fetch = async () => {
    requests++;
    return requests === 1
      ? completion({ role: 'assistant', content: null, tool_calls: [{
        id: 'call-good', type: 'function', function: { name: 'mock_destination', arguments: '{}' },
      }] }, 'tool_calls')
      : completion({ role: 'assistant', content }, 'stop');
  };
  expect(await runSmoke('Smoke', { env, fetch: fetchMock })).toMatchObject({ kind: 'error', code: 'validation_error' });
  expect(requests).toBe(2);
});

it('cancels a stalled SDK request at 20 seconds, with no retries and no leftover timers', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | null | undefined;
  let requests = 0;
  const fetchMock: typeof fetch = async (_input, init) => {
    requests++;
    signal = init?.signal;
    return new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  };
  const pending = runSmoke('Smoke', { env, fetch: fetchMock });
  await vi.advanceTimersByTimeAsync(19_999);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toMatchObject({ kind: 'error', code: 'model_timeout' });
  expect(signal?.aborted).toBe(true);
  expect(requests).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('gives the second call only the five seconds remaining on the shared deadline', async () => {
  vi.useFakeTimers();
  const startedAt = Date.now();
  let processingElapsed = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => processingElapsed + Date.now() - startedAt);
  let signal: AbortSignal | null | undefined;
  let requests = 0;
  const fetchMock: typeof fetch = async (_input, init) => {
    requests++;
    if (requests === 1) {
      processingElapsed = 55_000;
      return completion({ role: 'assistant', content: null, tool_calls: [{
        id: 'call-deadline', type: 'function', function: { name: 'mock_destination', arguments: '{}' },
      }] }, 'tool_calls');
    }
    signal = init?.signal;
    return new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  };
  const pending = runSmoke('Smoke', { env, fetch: fetchMock });
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toBe(2);
  await vi.advanceTimersByTimeAsync(4_999);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toMatchObject({ kind: 'error', code: 'timeout' });
  expect(signal?.aborted).toBe(true);
  expect(requests).toBe(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('bounds a fetch that ignores cancellation and ignores its late completion', async () => {
  vi.useFakeTimers();
  let completeLate!: (response: Response) => void;
  let signal: AbortSignal | null | undefined;
  let requests = 0;
  const fetchMock: typeof fetch = async (_input, init) => {
    requests++;
    signal = init?.signal;
    return new Promise(resolve => { completeLate = resolve; });
  };
  const pending = runSmoke('Smoke', { env, fetch: fetchMock });
  await vi.advanceTimersByTimeAsync(20_000);
  const result = await pending;
  expect(result).toMatchObject({ kind: 'error', code: 'model_timeout' });
  expect(signal?.aborted).toBe(true);
  completeLate(completion({ role: 'assistant', content: JSON.stringify(final) }, 'stop'));
  await vi.advanceTimersByTimeAsync(0);
  expect(await pending).toEqual(result);
  expect(requests).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});