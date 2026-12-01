export const DEFAULT_WAIT_SECONDS = 20;
export const MAX_WAIT_SECONDS = 60;
export const DEFAULT_SETTLE_MS = 300;
export const MAX_HISTORY = 100;

export type HandoffReason = 'handoff' | 'new_items';

export interface HandoffCounts {
  changes: number;
  contentChanges: number;
  comments: number;
}

export interface HandoffEvent {
  seq: number;
  reason: HandoffReason;
  counts: HandoffCounts;
}

export interface WaitResult {
  reason: HandoffReason | 'timeout';
  cursor: number;
  batch: HandoffCounts;
  truncated: boolean;
}

export interface WaitOptions {
  timeoutMs: number;
  after?: number;
  settleMs?: number;
  signal?: AbortSignal;
}

function zeroCounts(): HandoffCounts {
  return { changes: 0, contentChanges: 0, comments: 0 };
}

function aggregateEvents(events: readonly HandoffEvent[]): { reason: HandoffReason; batch: HandoffCounts } {
  const batch = zeroCounts();
  let reason: HandoffReason = 'new_items';
  for (const ev of events) {
    if (ev.reason === 'handoff') reason = 'handoff';
    batch.changes += ev.counts.changes;
    batch.contentChanges += ev.counts.contentChanges;
    batch.comments += ev.counts.comments;
  }
  return { reason, batch };
}

/** HTTP POST 수신과 MCP `wait_for_handoff` 사이의 인메모리 이벤트 허브(FR-5·FR-7). */
export class HandoffHub {
  #cursor = 0;
  readonly #history: HandoffEvent[] = [];
  readonly #waiters = new Set<(event: HandoffEvent) => void>();

  get cursor(): number {
    return this.#cursor;
  }

  get waiterCount(): number {
    return this.#waiters.size;
  }

  publish(reason: HandoffReason, counts: HandoffCounts): void {
    const event: HandoffEvent = {
      seq: ++this.#cursor,
      reason,
      counts: {
        changes: counts.changes,
        contentChanges: counts.contentChanges,
        comments: counts.comments,
      },
    };
    this.#history.push(event);
    if (this.#history.length > MAX_HISTORY) {
      this.#history.shift();
    }
    for (const waiter of Array.from(this.#waiters)) {
      waiter(event);
    }
  }

  wait({ timeoutMs, after, settleMs = DEFAULT_SETTLE_MS, signal }: WaitOptions): Promise<WaitResult> {
    if (after !== undefined && after < this.#cursor) {
      const oldest = this.#history[0];
      const truncated = oldest !== undefined && oldest.seq > after + 1;
      const missed = this.#history.filter((ev) => ev.seq > after);
      const { reason, batch } = aggregateEvents(missed);
      return Promise.resolve({
        reason,
        cursor: this.#cursor,
        batch,
        truncated,
      });
    }

    if (signal?.aborted) {
      return Promise.resolve({
        reason: 'timeout',
        cursor: this.#cursor,
        batch: zeroCounts(),
        truncated: false,
      });
    }

    return new Promise<WaitResult>((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const events: HandoffEvent[] = [];
      let done = false;
      let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
      let settleTimer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = (): void => {
        if (timeoutTimer !== undefined) {
          clearTimeout(timeoutTimer);
          timeoutTimer = undefined;
        }
        if (settleTimer !== undefined) {
          clearTimeout(settleTimer);
          settleTimer = undefined;
        }
        this.#waiters.delete(onEvent);
        signal?.removeEventListener('abort', onAbort);
      };

      const finish = (result: WaitResult): void => {
        if (done) return;
        done = true;
        cleanup();
        resolve(result);
      };

      const flush = (): void => {
        const { reason, batch } = aggregateEvents(events);
        finish({
          reason,
          cursor: this.#cursor,
          batch,
          truncated: false,
        });
      };

      const onTimeout = (): void => {
        if (events.length > 0) {
          flush();
          return;
        }
        finish({
          reason: 'timeout',
          cursor: this.#cursor,
          batch: zeroCounts(),
          truncated: false,
        });
      };

      const onAbort = (): void => {
        finish({
          reason: 'timeout',
          cursor: this.#cursor,
          batch: zeroCounts(),
          truncated: false,
        });
      };

      const onEvent = (event: HandoffEvent): void => {
        events.push(event);
        if (settleTimer === undefined) {
          const remaining = Math.max(0, deadline - Date.now());
          const delay = Math.min(settleMs, remaining);
          if (delay <= 0) {
            flush();
          } else {
            settleTimer = setTimeout(flush, delay);
          }
        }
      };

      this.#waiters.add(onEvent);
      timeoutTimer = setTimeout(onTimeout, timeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
