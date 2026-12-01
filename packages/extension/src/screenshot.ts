import type {
  CaptureRect,
  CaptureTarget,
  ElementScreenshotInput,
  ScreenshotMimeType,
} from '@domirror/shared';

/** 크롭 시 대상 요소 사방에 추가하는 CSS px 패딩(FR-2). */
export const SCREENSHOT_PADDING_PX = 16;
/** 기본 리사이즈 최대 긴 변 픽셀(FR-2). */
export const SCREENSHOT_MAX_EDGE_PX = 1280;
/** 용량 초과 시 재압축용 축소 긴 변 픽셀(FR-2). */
export const SCREENSHOT_FALLBACK_EDGE_PX = 800;
/** 장당 디코딩 바이너리 최대 크기(256 KiB, FR-2·NFR-2). */
export const SCREENSHOT_MAX_BYTES = 256 * 1024;
/** 기본 인코딩 품질(FR-2). */
export const SCREENSHOT_QUALITY = 0.82;
/** 용량 초과 시 재압축 품질(FR-2). */
export const SCREENSHOT_FALLBACK_QUALITY = 0.6;

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CropBox {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface BitmapLike {
  readonly width: number;
  readonly height: number;
  close?: () => void;
}

export interface CanvasContextLike {
  drawImage(
    image: unknown,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface CanvasLike {
  getContext(contextId: '2d'): CanvasContextLike | null;
  convertToBlob(options?: { type?: string; quality?: number }): Promise<Blob>;
}

export interface ScreenshotCaptureDeps {
  captureVisibleTab?: (windowId: number) => Promise<string>;
  decodeDataUrl?: (dataUrl: string) => Promise<BitmapLike>;
  createCanvas?: (width: number, height: number) => CanvasLike;
  now?: () => string;
}

/**
 * 요소의 `getBoundingClientRect()` 결과를 `CaptureRect`로 변환한다(FR-1).
 * 0×0 크기이거나 뷰포트와 전혀 겹치지 않으면 `null`을 반환한다.
 */
export function toCaptureRect(rect: RectLike, viewportWidth: number, viewportHeight: number): CaptureRect | null {
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight)
  ) {
    return null;
  }
  if (rect.width <= 0 || rect.height <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }
  const right = rect.left + rect.width;
  const bottom = rect.top + rect.height;
  if (right <= 0 || bottom <= 0 || rect.left >= viewportWidth || rect.top >= viewportHeight) {
    return null;
  }
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    viewportWidth,
    viewportHeight,
  };
}

/**
 * `CaptureRect`에 패딩을 더하고 뷰포트 경계로 클램프한 뒤 실제 비트맵 비율로 크롭 박스를 계산한다(FR-2).
 */
export function computeCropBox(
  rect: CaptureRect,
  bitmapWidth: number,
  bitmapHeight: number,
  paddingPx = SCREENSHOT_PADDING_PX,
): CropBox | null {
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    !Number.isFinite(rect.viewportWidth) ||
    !Number.isFinite(rect.viewportHeight) ||
    !Number.isFinite(bitmapWidth) ||
    !Number.isFinite(bitmapHeight)
  ) {
    return null;
  }
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    rect.viewportWidth <= 0 ||
    rect.viewportHeight <= 0 ||
    bitmapWidth <= 0 ||
    bitmapHeight <= 0
  ) {
    return null;
  }

  // 요소 자체가 뷰포트 밖에 완전히 벗어나 있으면 제외한다.
  if (
    rect.x + rect.width <= 0 ||
    rect.y + rect.height <= 0 ||
    rect.x >= rect.viewportWidth ||
    rect.y >= rect.viewportHeight
  ) {
    return null;
  }

  const x1 = Math.max(0, rect.x - paddingPx);
  const y1 = Math.max(0, rect.y - paddingPx);
  const x2 = Math.min(rect.viewportWidth, rect.x + rect.width + paddingPx);
  const y2 = Math.min(rect.viewportHeight, rect.y + rect.height + paddingPx);
  if (x2 <= x1 || y2 <= y1) return null;

  const scaleX = bitmapWidth / rect.viewportWidth;
  const scaleY = bitmapHeight / rect.viewportHeight;
  const sx = Math.max(0, Math.min(bitmapWidth - 1, Math.floor(x1 * scaleX)));
  const sy = Math.max(0, Math.min(bitmapHeight - 1, Math.floor(y1 * scaleY)));
  const ex = Math.max(sx, Math.min(bitmapWidth, Math.ceil(x2 * scaleX)));
  const ey = Math.max(sy, Math.min(bitmapHeight, Math.ceil(y2 * scaleY)));
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw <= 0 || sh <= 0) return null;

  return { sx, sy, sw, sh };
}

/**
 * 긴 변이 `maxEdge`를 넘으면 비율을 유지해 축소한 정수 치수를 계산한다(FR-2).
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxEdge = SCREENSHOT_MAX_EDGE_PX,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest <= 0) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** 청크 처리로 스택 오버플로 없이 Uint8Array를 순수 Base64 문자열로 변환한다. */
export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + CHUNK_SIZE);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function defaultCaptureVisibleTab(windowId: number): Promise<string> {
  return chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
}

async function defaultDecodeDataUrl(dataUrl: string): Promise<BitmapLike> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return createImageBitmap(blob);
}

function defaultCreateCanvas(width: number, height: number): CanvasLike {
  return new OffscreenCanvas(width, height);
}

interface EncodedResult {
  blob: Blob;
  mimeType: ScreenshotMimeType;
  width: number;
  height: number;
}

async function encodeCrop(
  bitmap: BitmapLike,
  box: CropBox,
  dims: { width: number; height: number },
  quality: number,
  createCanvas: (width: number, height: number) => CanvasLike,
): Promise<EncodedResult | null> {
  const canvas = createCanvas(dims.width, dims.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(bitmap, box.sx, box.sy, box.sw, box.sh, 0, 0, dims.width, dims.height);

  try {
    const webp = await canvas.convertToBlob({ type: 'image/webp', quality });
    if (webp.type === 'image/webp' && webp.size > 0) {
      return { blob: webp, mimeType: 'image/webp', width: dims.width, height: dims.height };
    }
  } catch {
    // webp 인코딩 실패 시 jpeg로 폴백한다.
  }

  try {
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    if (jpeg.size > 0) {
      const mimeType: ScreenshotMimeType = jpeg.type === 'image/png' ? 'image/png' : 'image/jpeg';
      return { blob: jpeg, mimeType, width: dims.width, height: dims.height };
    }
  } catch {
    // jpeg 인코딩도 실패하면 해당 대상을 스킵한다.
  }

  return null;
}

/**
 * 배치당 최대 1회 `captureVisibleTab`을 호출해 대상 요소별 크롭 스크린샷을 생성한다(FR-2·NFR-4).
 * 캡처·디코딩·개별 크롭 실패는 모두 삼키고 성공한 항목만 반환한다.
 */
export async function captureElementScreenshots(
  windowId: number,
  targets: readonly CaptureTarget[],
  deps: ScreenshotCaptureDeps = {},
): Promise<ElementScreenshotInput[]> {
  if (targets.length === 0) return [];

  const captureVisibleTab = deps.captureVisibleTab ?? defaultCaptureVisibleTab;
  const decodeDataUrl = deps.decodeDataUrl ?? defaultDecodeDataUrl;
  const createCanvas = deps.createCanvas ?? defaultCreateCanvas;
  const now = deps.now ?? (() => new Date().toISOString());

  let dataUrl: string;
  try {
    dataUrl = await captureVisibleTab(windowId);
  } catch {
    return [];
  }
  if (!dataUrl) return [];

  let bitmap: BitmapLike;
  try {
    bitmap = await decodeDataUrl(dataUrl);
  } catch {
    return [];
  }

  const results: ElementScreenshotInput[] = [];
  const capturedAt = now();

  try {
    for (const target of targets) {
      try {
        const box = computeCropBox(target.rect, bitmap.width, bitmap.height);
        if (!box) continue;

        const initialDims = computeTargetDimensions(box.sw, box.sh, SCREENSHOT_MAX_EDGE_PX);
        let encoded = await encodeCrop(bitmap, box, initialDims, SCREENSHOT_QUALITY, createCanvas);
        if (!encoded) continue;

        if (encoded.blob.size > SCREENSHOT_MAX_BYTES) {
          encoded = await encodeCrop(bitmap, box, initialDims, SCREENSHOT_FALLBACK_QUALITY, createCanvas);
          if (!encoded) continue;
        }

        if (encoded.blob.size > SCREENSHOT_MAX_BYTES) {
          const fallbackDims = computeTargetDimensions(box.sw, box.sh, SCREENSHOT_FALLBACK_EDGE_PX);
          encoded = await encodeCrop(bitmap, box, fallbackDims, SCREENSHOT_FALLBACK_QUALITY, createCanvas);
          if (!encoded) continue;
        }

        if (encoded.blob.size > SCREENSHOT_MAX_BYTES) continue;

        const bytes = new Uint8Array(await encoded.blob.arrayBuffer());
        if (bytes.byteLength === 0 || bytes.byteLength > SCREENSHOT_MAX_BYTES) continue;

        results.push({
          targetType: target.targetType,
          targetId: target.targetId,
          mimeType: encoded.mimeType,
          dataBase64: bytesToBase64(bytes),
          width: encoded.width,
          height: encoded.height,
          byteLength: bytes.byteLength,
          url: target.url,
          capturedAt,
        });
      } catch {
        // 개별 요소 크롭 실패는 격리하고 나머지 대상을 계속 처리한다.
      }
    }
  } finally {
    bitmap.close?.();
  }

  return results;
}
