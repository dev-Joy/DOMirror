import type { CaptureTarget } from '@domirror/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  bytesToBase64,
  captureElementScreenshots,
  computeCropBox,
  computeTargetDimensions,
  SCREENSHOT_FALLBACK_EDGE_PX,
  SCREENSHOT_FALLBACK_QUALITY,
  SCREENSHOT_MAX_BYTES,
  SCREENSHOT_MAX_EDGE_PX,
  SCREENSHOT_PADDING_PX,
  SCREENSHOT_QUALITY,
  toCaptureRect,
  type CanvasLike,
} from '../src/screenshot.js';

describe('toCaptureRect (INT-023 AC-2)', () => {
  it('뷰포트 안의 유효 요소는 CaptureRect를 반환한다', () => {
    expect(toCaptureRect({ left: 10, top: 20, width: 100, height: 40 }, 1280, 720)).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 40,
      viewportWidth: 1280,
      viewportHeight: 720,
    });
  });

  it('0×0 또는 뷰포트 완전 이탈 요소는 null을 반환한다', () => {
    expect(toCaptureRect({ left: 10, top: 20, width: 0, height: 40 }, 1280, 720)).toBeNull();
    expect(toCaptureRect({ left: 10, top: 20, width: 100, height: 0 }, 1280, 720)).toBeNull();
    expect(toCaptureRect({ left: -100, top: 20, width: 100, height: 40 }, 1280, 720)).toBeNull();
    expect(toCaptureRect({ left: 1280, top: 20, width: 50, height: 40 }, 1280, 720)).toBeNull();
    expect(toCaptureRect({ left: 10, top: 720, width: 50, height: 40 }, 1280, 720)).toBeNull();
  });
});

describe('computeCropBox (INT-023 AC-2)', () => {
  it('16px 패딩 적용 및 DPR 2 스케일 변환을 정확히 계산한다', () => {
    const rect = { x: 100, y: 50, width: 200, height: 80, viewportWidth: 1000, viewportHeight: 600 };
    // DPR 2 -> bitmap 2000x1200
    expect(computeCropBox(rect, 2000, 1200)).toEqual({
      sx: (100 - SCREENSHOT_PADDING_PX) * 2,
      sy: (50 - SCREENSHOT_PADDING_PX) * 2,
      sw: (200 + SCREENSHOT_PADDING_PX * 2) * 2,
      sh: (80 + SCREENSHOT_PADDING_PX * 2) * 2,
    });
  });

  it('뷰포트 경계에 걸친 요소는 [0, viewport]로 클램프한다', () => {
    const rect = { x: -10, y: 5, width: 60, height: 40, viewportWidth: 100, viewportHeight: 100 };
    expect(computeCropBox(rect, 100, 100)).toEqual({
      sx: 0,
      sy: 0,
      sw: 66, // min(100, -10 + 60 + 16) = 66
      sh: 61, // min(100, 5 + 40 + 16) = 61
    });
  });

  it('뷰포트 밖 요소나 0 크기 요소는 null을 반환한다', () => {
    expect(
      computeCropBox({ x: 1000, y: 0, width: 50, height: 50, viewportWidth: 1000, viewportHeight: 600 }, 1000, 600),
    ).toBeNull();
    expect(
      computeCropBox({ x: 10, y: 10, width: 0, height: 50, viewportWidth: 1000, viewportHeight: 600 }, 1000, 600),
    ).toBeNull();
  });
});

describe('computeTargetDimensions (INT-023 AC-2)', () => {
  it('긴 변이 1280px 이하이면 원본 정수 치수를 유지한다', () => {
    expect(computeTargetDimensions(640, 480)).toEqual({ width: 640, height: 480 });
    expect(computeTargetDimensions(1280, 720)).toEqual({ width: 1280, height: 720 });
  });

  it('긴 변이 1280px 초과이면 비율을 유지해 1280px로 축소한다', () => {
    expect(computeTargetDimensions(2560, 1280)).toEqual({ width: SCREENSHOT_MAX_EDGE_PX, height: 640 });
    expect(computeTargetDimensions(1000, 2000)).toEqual({ width: 640, height: SCREENSHOT_MAX_EDGE_PX });
  });
});

describe('bytesToBase64', () => {
  it('임의 바이트를 순수 Base64로 인코딩한다', () => {
    const bytes = new Uint8Array([104, 101, 108, 108, 111]); // "hello"
    expect(bytesToBase64(bytes)).toBe('aGVsbG8=');
  });
});

function makeTarget(targetId: string, overrides: Partial<CaptureTarget> = {}): CaptureTarget {
  return {
    targetType: 'change',
    targetId,
    rect: { x: 10, y: 20, width: 200, height: 100, viewportWidth: 1000, viewportHeight: 800 },
    url: 'http://localhost:5173/',
    ...overrides,
  };
}

describe('captureElementScreenshots (INT-023 AC-2·AC-3)', () => {
  it('targets가 비어 있으면 captureVisibleTab을 호출하지 않는다', async () => {
    const captureVisibleTab = vi.fn<() => Promise<string>>();
    const result = await captureElementScreenshots(1, [], { captureVisibleTab });
    expect(result).toEqual([]);
    expect(captureVisibleTab).not.toHaveBeenCalled();
  });

  it('배치 내 다수 target에 대해 captureVisibleTab을 1회만 호출하고 bitmap.close를 해제한다', async () => {
    const captureVisibleTab = vi.fn(async () => 'data:image/png;base64,AAAA');
    const close = vi.fn();
    const decodeDataUrl = vi.fn(async () => ({ width: 2000, height: 1600, close }));
    const createCanvas = vi.fn(
      (): CanvasLike => ({
        getContext: () => ({ drawImage: vi.fn() }),
        convertToBlob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' }),
      }),
    );

    const shots = await captureElementScreenshots(1, [makeTarget('chg-1'), makeTarget('chg-2')], {
      captureVisibleTab,
      decodeDataUrl,
      createCanvas,
      now: () => '2026-12-01T09:00:00.000Z',
    });

    expect(captureVisibleTab).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(shots).toHaveLength(2);
    expect(shots[0]).toMatchObject({
      targetId: 'chg-1',
      mimeType: 'image/webp',
      byteLength: 4,
      capturedAt: '2026-12-01T09:00:00.000Z',
    });
  });

  it('webp 실패 시 jpeg로 폴백한다', async () => {
    const createCanvas = vi.fn(
      (): CanvasLike => ({
        getContext: () => ({ drawImage: vi.fn() }),
        convertToBlob: async (opts) => {
          if (opts?.type === 'image/webp') throw new Error('webp unsupported');
          return new Blob([new Uint8Array([9, 8, 7])], { type: 'image/jpeg' });
        },
      }),
    );

    const shots = await captureElementScreenshots(1, [makeTarget('chg-jpeg')], {
      captureVisibleTab: async () => 'data:image/png;base64,AAAA',
      decodeDataUrl: async () => ({ width: 1000, height: 800, close: vi.fn() }),
      createCanvas,
    });

    expect(shots).toHaveLength(1);
    expect(shots[0]?.mimeType).toBe('image/jpeg');
  });

  it('256 KiB 초과 시 quality 0.6 → 800px 순으로 재압축하고, 여전히 초과하면 스킵한다', async () => {
    const attempts: Array<{ width: number; height: number; quality?: number }> = [];
    const oversized = new Uint8Array(SCREENSHOT_MAX_BYTES + 10);
    const fitsAtFallbackEdge = new Uint8Array(1024);

    const createCanvas = vi.fn(
      (width: number, height: number): CanvasLike => ({
        getContext: () => ({ drawImage: vi.fn() }),
        convertToBlob: async (opts) => {
          attempts.push({ width, height, quality: opts?.quality });
          if (Math.max(width, height) <= SCREENSHOT_FALLBACK_EDGE_PX && opts?.quality === SCREENSHOT_FALLBACK_QUALITY) {
            return new Blob([fitsAtFallbackEdge], { type: 'image/webp' });
          }
          return new Blob([oversized], { type: 'image/webp' });
        },
      }),
    );

    const largeTarget = makeTarget('chg-big', {
      rect: { x: 0, y: 0, width: 1000, height: 600, viewportWidth: 1000, viewportHeight: 800 },
    });
    const shots = await captureElementScreenshots(1, [largeTarget], {
      captureVisibleTab: async () => 'data:image/png;base64,AAAA',
      decodeDataUrl: async () => ({ width: 2000, height: 1600, close: vi.fn() }),
      createCanvas,
    });

    expect(attempts).toEqual([
      { width: SCREENSHOT_MAX_EDGE_PX, height: 788, quality: SCREENSHOT_QUALITY },
      { width: SCREENSHOT_MAX_EDGE_PX, height: 788, quality: SCREENSHOT_FALLBACK_QUALITY },
      { width: SCREENSHOT_FALLBACK_EDGE_PX, height: 493, quality: SCREENSHOT_FALLBACK_QUALITY },
    ]);
    expect(shots).toHaveLength(1);
    expect(shots[0]?.byteLength).toBe(1024);

    // 800px 재압축 후에도 256 KiB 초과이면 스킵한다.
    const alwaysOversizedCanvas = vi.fn(
      (): CanvasLike => ({
        getContext: () => ({ drawImage: vi.fn() }),
        convertToBlob: async () => new Blob([oversized], { type: 'image/webp' }),
      }),
    );
    const skipped = await captureElementScreenshots(1, [largeTarget], {
      captureVisibleTab: async () => 'data:image/png;base64,AAAA',
      decodeDataUrl: async () => ({ width: 2000, height: 1600, close: vi.fn() }),
      createCanvas: alwaysOversizedCanvas,
    });
    expect(skipped).toEqual([]);
  });

  it('captureVisibleTab 실패 시 예외를 삼키고 빈 배열을 반환한다', async () => {
    const shots = await captureElementScreenshots(1, [makeTarget('chg-err')], {
      captureVisibleTab: async () => {
        throw new Error('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND');
      },
    });
    expect(shots).toEqual([]);
  });
});
