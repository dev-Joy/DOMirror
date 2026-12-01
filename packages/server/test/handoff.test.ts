import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTLE_MS, HandoffHub, MAX_HISTORY } from '../src/handoff.js';

describe('HandoffHub', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('이벤트 없이 제한 시간이 지나면 timeout을 반환하고 대기자를 정리한다 (E-1, AC-5)', async () => {
    const hub = new HandoffHub();
    const promise = hub.wait({ timeoutMs: 1000 });
    expect(hub.waiterCount).toBe(1);

    await vi.advanceTimersByTimeAsync(1000);
    await expect(promise).resolves.toEqual({
      reason: 'timeout',
      cursor: 0,
      batch: { changes: 0, contentChanges: 0, comments: 0 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('대기 중 handoff 이벤트가 오면 정착 구간 후 반환한다', async () => {
    const hub = new HandoffHub();
    const promise = hub.wait({ timeoutMs: 5000 });

    hub.publish('handoff', { changes: 2, contentChanges: 0, comments: 0 });
    await vi.advanceTimersByTimeAsync(DEFAULT_SETTLE_MS);

    await expect(promise).resolves.toEqual({
      reason: 'handoff',
      cursor: 1,
      batch: { changes: 2, contentChanges: 0, comments: 0 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('대기 중 new_items 이벤트만 오면 reason=new_items로 반환한다', async () => {
    const hub = new HandoffHub();
    const promise = hub.wait({ timeoutMs: 5000 });

    hub.publish('new_items', { changes: 0, contentChanges: 0, comments: 3 });
    await vi.advanceTimersByTimeAsync(DEFAULT_SETTLE_MS);

    await expect(promise).resolves.toEqual({
      reason: 'new_items',
      cursor: 1,
      batch: { changes: 0, contentChanges: 0, comments: 3 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('300ms 정착 구간 안의 병렬 이벤트를 한 묶음으로 합산하고 handoff를 우선한다 (E-7)', async () => {
    const hub = new HandoffHub();
    const promise = hub.wait({ timeoutMs: 5000 });

    hub.publish('new_items', { changes: 0, contentChanges: 0, comments: 1 });
    await vi.advanceTimersByTimeAsync(100);
    hub.publish('handoff', { changes: 2, contentChanges: 0, comments: 0 });
    await vi.advanceTimersByTimeAsync(100);
    hub.publish('handoff', { changes: 0, contentChanges: 1, comments: 0 });
    await vi.advanceTimersByTimeAsync(100);

    await expect(promise).resolves.toEqual({
      reason: 'handoff',
      cursor: 3,
      batch: { changes: 2, contentChanges: 1, comments: 1 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('after 커서 이후 누적 이벤트를 즉시 재생한다', async () => {
    const hub = new HandoffHub();
    hub.publish('handoff', { changes: 1, contentChanges: 0, comments: 0 });
    const after = hub.cursor;
    hub.publish('new_items', { changes: 0, contentChanges: 0, comments: 2 });
    hub.publish('handoff', { changes: 0, contentChanges: 3, comments: 0 });

    await expect(hub.wait({ timeoutMs: 5000, after })).resolves.toEqual({
      reason: 'handoff',
      cursor: 3,
      batch: { changes: 0, contentChanges: 3, comments: 2 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('after가 링 버퍼(100건)보다 오래되면 보관분만 합산하고 truncated=true를 반환한다 (E-4)', async () => {
    const hub = new HandoffHub();
    for (let i = 0; i < MAX_HISTORY + 5; i += 1) {
      hub.publish('new_items', { changes: 0, contentChanges: 0, comments: 1 });
    }

    await expect(hub.wait({ timeoutMs: 5000, after: 1 })).resolves.toEqual({
      reason: 'new_items',
      cursor: MAX_HISTORY + 5,
      batch: { changes: 0, contentChanges: 0, comments: MAX_HISTORY },
      truncated: true,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('after가 현재 cursor보다 크면(서버 재시작) 무시하고 새 이벤트를 대기한다 (E-3)', async () => {
    const hub = new HandoffHub();
    const promise = hub.wait({ timeoutMs: 5000, after: 99 });
    expect(hub.waiterCount).toBe(1);

    hub.publish('handoff', { changes: 1, contentChanges: 0, comments: 0 });
    await vi.advanceTimersByTimeAsync(DEFAULT_SETTLE_MS);

    await expect(promise).resolves.toEqual({
      reason: 'handoff',
      cursor: 1,
      batch: { changes: 1, contentChanges: 0, comments: 0 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('동시 대기자 전체에 이벤트를 브로드캐스트한다 (E-5)', async () => {
    const hub = new HandoffHub();
    const p1 = hub.wait({ timeoutMs: 5000 });
    const p2 = hub.wait({ timeoutMs: 5000 });
    expect(hub.waiterCount).toBe(2);

    hub.publish('handoff', { changes: 1, contentChanges: 1, comments: 0 });
    await vi.advanceTimersByTimeAsync(DEFAULT_SETTLE_MS);

    const expected = {
      reason: 'handoff',
      cursor: 1,
      batch: { changes: 1, contentChanges: 1, comments: 0 },
      truncated: false,
    };
    await expect(p1).resolves.toEqual(expected);
    await expect(p2).resolves.toEqual(expected);
    expect(hub.waiterCount).toBe(0);
  });

  it('이미 aborted된 signal은 대기자 등록 없이 즉시 timeout을 반환한다 (E-6)', async () => {
    const hub = new HandoffHub();
    const controller = new AbortController();
    controller.abort();

    await expect(hub.wait({ timeoutMs: 5000, signal: controller.signal })).resolves.toEqual({
      reason: 'timeout',
      cursor: 0,
      batch: { changes: 0, contentChanges: 0, comments: 0 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });

  it('대기 중 signal이 abort되면 즉시 해제되고 누수가 없다 (E-6, NFR-4)', async () => {
    const hub = new HandoffHub();
    const controller = new AbortController();
    const promise = hub.wait({ timeoutMs: 5000, signal: controller.signal });
    expect(hub.waiterCount).toBe(1);

    controller.abort();
    await expect(promise).resolves.toEqual({
      reason: 'timeout',
      cursor: 0,
      batch: { changes: 0, contentChanges: 0, comments: 0 },
      truncated: false,
    });
    expect(hub.waiterCount).toBe(0);
  });
});
