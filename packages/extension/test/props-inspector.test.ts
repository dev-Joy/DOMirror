import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLivePollController,
  LIVE_POLL_INTERVAL_MS,
  toggleExpandedPath,
} from '../src/props-inspector.js';

describe('createLivePollController (INT-016)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('기본 1000ms 주기로 onTick을 호출하고 stop 시 중단한다', async () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const poll = createLivePollController({ onTick });

    expect(poll.isRunning()).toBe(false);
    expect(poll.start()).toBe(true);
    expect(poll.isRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS * 3);
    expect(onTick).toHaveBeenCalledTimes(3);

    poll.stop();
    expect(poll.isRunning()).toBe(false);
    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS * 2);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it('이전 틱이 진행 중(inProgress)이면 중복 호출을 스킵한다', async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const onTick = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const poll = createLivePollController({ onTick });
    poll.start();

    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS);
    expect(onTick).toHaveBeenCalledTimes(1);

    // 아직 이전 틱이 완료되지 않았으므로 다음 2회 틱은 스킵된다.
    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS * 2);
    expect(onTick).toHaveBeenCalledTimes(1);

    // 이전 틱 완료 후 다음 주기에 다시 호출된다.
    release();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS);
    expect(onTick).toHaveBeenCalledTimes(2);

    poll.dispose();
  });

  it('shouldPause()가 true인 동안 틱을 스킵하고 false가 되면 재개한다', async () => {
    vi.useFakeTimers();
    let paused = true;
    const onTick = vi.fn();
    const poll = createLivePollController({ onTick, shouldPause: () => paused });
    poll.start();

    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS * 2);
    expect(onTick).not.toHaveBeenCalled();

    paused = false;
    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS);
    expect(onTick).toHaveBeenCalledTimes(1);

    poll.dispose();
  });

  it('shouldStop()이 true가 되면 즉시 폴링을 중단하고 onStop을 호출한다', async () => {
    vi.useFakeTimers();
    let disconnected = false;
    const onTick = vi.fn();
    const onStop = vi.fn();
    const poll = createLivePollController({
      onTick,
      shouldStop: () => disconnected,
      onStop,
    });
    poll.start();

    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS);
    expect(onTick).toHaveBeenCalledTimes(1);

    disconnected = true;
    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS);
    expect(poll.isRunning()).toBe(false);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dispose 이후 재시작 불가 및 잔류 타이머 0건을 보장한다', async () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const poll = createLivePollController({ onTick });
    poll.start();
    expect(vi.getTimerCount()).toBe(1);

    poll.dispose();
    expect(poll.isRunning()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(poll.start()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(LIVE_POLL_INTERVAL_MS * 2);
    expect(onTick).not.toHaveBeenCalled();
  });
});

describe('toggleExpandedPath (INT-016)', () => {
  it('경로를 불변 집합으로 추가·제거한다', () => {
    const empty = new Set<string>();
    const opened = toggleExpandedPath(empty, 'nested');
    expect(opened.has('nested')).toBe(true);
    expect(empty.size).toBe(0);

    const closed = toggleExpandedPath(opened, 'nested');
    expect(closed.has('nested')).toBe(false);
    expect(opened.has('nested')).toBe(true);
  });
});
