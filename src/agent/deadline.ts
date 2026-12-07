import { AgentError } from '../domain/contracts.js';

/** One request clock; individual calls never restart the overall deadline. */
export class RequestDeadline {
  private readonly expiresAt = performance.now() + 60000;
  private readonly controller = new AbortController();
  private readonly timer = setTimeout(() => this.controller.abort(), 60000);

  check(): void {
    if (this.controller.signal.aborted || performance.now() >= this.expiresAt) throw new AgentError('timeout');
  }

  async modelCall<Value>(operation: (signal: AbortSignal) => Promise<Value>, timeoutMs: number): Promise<Value> {
    this.check();
    const call = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abortRequest = () => {};
    const expired = new Promise<never>((_resolve, reject) => {
      const expire = () => {
        const code = performance.now() >= this.expiresAt || this.controller.signal.aborted ? 'timeout' : 'model_timeout';
        // Reject the timeout guard before aborting fetch so the safe timeout code wins.
        reject(new AgentError(code));
        call.abort();
      };
      abortRequest = expire;
      this.controller.signal.addEventListener('abort', abortRequest, { once: true });
      timer = setTimeout(expire, Math.min(timeoutMs, this.expiresAt - performance.now()));
    });
    try {
      const value = await Promise.race([operation(call.signal), expired]);
      this.check();
      return value;
    } finally {
      clearTimeout(timer);
      this.controller.signal.removeEventListener('abort', abortRequest);
    }
  }

  close(): void { clearTimeout(this.timer); }
}