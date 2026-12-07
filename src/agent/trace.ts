import type { TraceEvent } from '../domain/contracts.js';

export function createTrace(requestId: string, secret: string, sink?: (event: TraceEvent) => void) {
  const start = performance.now();
  const events: TraceEvent[] = [];
  let sealed = false;
  return {
    events,
    emit(type: TraceEvent['type'], stage: TraceEvent['stage'], data: Record<string, unknown>) {
      if (sealed) return;
      const json = JSON.stringify(data);
      const safe = JSON.parse(secret ? json.replaceAll(secret, '[REDACTED]') : json) as Record<string, unknown>;
      const event = { requestId, sequence: events.length + 1, elapsedMs: performance.now() - start, stage, type, data: safe };
      events.push(event);
      // Debug observers receive a copy and cannot mutate evidence or break execution.
      if (sink) { try { sink(structuredClone(event)); } catch { /* Logging is best effort. */ } }
    },
    seal() { sealed = true; },
  };
}