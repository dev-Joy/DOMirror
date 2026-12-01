import type { ElementScreenshotInput } from '@domirror/shared';
import { describe, expect, it } from 'vitest';
import {
  MAX_SCREENSHOT_COUNT,
  MAX_SCREENSHOT_TOTAL_BYTES,
  ScreenshotStore,
} from '../src/screenshot-store.js';

function makeShot(
  targetId: string,
  overrides: Partial<ElementScreenshotInput> = {},
): ElementScreenshotInput {
  return {
    targetType: 'change',
    targetId,
    mimeType: 'image/webp',
    dataBase64: 'AAAA',
    width: 100,
    height: 50,
    byteLength: 1024,
    url: 'http://localhost:5173/',
    capturedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('ScreenshotStore (INT-023 AC-5)', () => {
  it('기본 상한 상수가 100건 / 20 MiB이다', () => {
    expect(MAX_SCREENSHOT_COUNT).toBe(100);
    expect(MAX_SCREENSHOT_TOTAL_BYTES).toBe(20 * 1024 * 1024);
  });

  it('동일 targetId 재삽입 시 최신본으로 교체하고 totalBytes와 FIFO 순서를 갱신한다', () => {
    const store = new ScreenshotStore({ maxCount: 2 });
    store.upsert([makeShot('a', { byteLength: 100 }), makeShot('b', { byteLength: 200 })]);
    expect(store.size).toBe(2);
    expect(store.totalBytes).toBe(300);

    // 'a'를 최신본으로 갱신하면 'b'가 가장 오래된 항목이 된다.
    store.upsert([makeShot('a', { byteLength: 150, dataBase64: 'BBBB' })]);
    expect(store.size).toBe(2);
    expect(store.totalBytes).toBe(350);
    expect(store.get('a')?.dataBase64).toBe('BBBB');

    // 'c' 삽입 시 가장 오래된 'b'가 퇴거된다.
    store.upsert([makeShot('c', { byteLength: 50 })]);
    expect(store.has('b')).toBe(false);
    expect(store.has('a')).toBe(true);
    expect(store.has('c')).toBe(true);
    expect(store.totalBytes).toBe(200);
  });

  it('100건 초과 시 가장 오래된 항목부터 FIFO 퇴거한다', () => {
    const store = new ScreenshotStore();
    const items = Array.from({ length: 105 }, (_, i) => makeShot(`id-${i}`, { byteLength: 100 }));
    expect(store.upsert(items)).toBe(105);

    expect(store.size).toBe(100);
    expect(store.totalBytes).toBe(100 * 100);
    for (let i = 0; i < 5; i++) expect(store.has(`id-${i}`)).toBe(false);
    for (let i = 5; i < 105; i++) expect(store.has(`id-${i}`)).toBe(true);
  });

  it('총 20 MiB 초과 시 가장 오래된 항목부터 FIFO 퇴거한다', () => {
    const store = new ScreenshotStore();
    const each = 256 * 1024; // 256 KiB -> 80개 = 정확히 20 MiB
    const items = Array.from({ length: 82 }, (_, i) => makeShot(`big-${i}`, { byteLength: each }));
    store.upsert(items);

    expect(store.size).toBe(80);
    expect(store.totalBytes).toBe(MAX_SCREENSHOT_TOTAL_BYTES);
    expect(store.has('big-0')).toBe(false);
    expect(store.has('big-1')).toBe(false);
    expect(store.has('big-2')).toBe(true);
    expect(store.has('big-81')).toBe(true);
  });

  it('targetType 필터와 deleteMany(ids) 정리가 정확히 동작한다', () => {
    const store = new ScreenshotStore();
    store.upsert([
      makeShot('c-1', { targetType: 'comment', byteLength: 300 }),
      makeShot('s-1', { targetType: 'change', byteLength: 400 }),
      makeShot('t-1', { targetType: 'content_change', byteLength: 500 }),
    ]);

    expect(store.get('c-1', 'comment')?.targetId).toBe('c-1');
    expect(store.get('c-1', 'change')).toBeUndefined();
    expect(store.has('c-1', 'change')).toBe(false);

    expect(store.deleteMany(['c-1', 'missing', 't-1'])).toBe(2);
    expect(store.size).toBe(1);
    expect(store.totalBytes).toBe(400);
    expect(store.has('c-1')).toBe(false);
    expect(store.has('t-1')).toBe(false);
    expect(store.has('s-1')).toBe(true);
  });
});
