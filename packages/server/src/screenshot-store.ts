import type { ElementScreenshot, ElementScreenshotInput, ScreenshotTargetType } from '@domirror/shared';

/** 서버 메모리 저장소 최대 보관 건수(NFR-2). */
export const MAX_SCREENSHOT_COUNT = 100;
/** 서버 메모리 저장소 최대 총 디코딩 바이트 상한(20 MiB, NFR-2). */
export const MAX_SCREENSHOT_TOTAL_BYTES = 20 * 1024 * 1024;

export interface ScreenshotStoreOptions {
  maxCount?: number;
  maxTotalBytes?: number;
}

/**
 * 요소·코멘트 단위 스크린샷을 메모리에만 보관하는 저장소(FR-4·NFR-2).
 * 동일 `targetId` 재삽입 시 최신본으로 교체하며, 건수 또는 총 바이트 상한 초과 시 FIFO 퇴거한다.
 */
export class ScreenshotStore {
  readonly #items = new Map<string, ElementScreenshot>();
  readonly #maxCount: number;
  readonly #maxTotalBytes: number;
  #totalBytes = 0;

  constructor(options: ScreenshotStoreOptions = {}) {
    this.#maxCount = options.maxCount ?? MAX_SCREENSHOT_COUNT;
    this.#maxTotalBytes = options.maxTotalBytes ?? MAX_SCREENSHOT_TOTAL_BYTES;
  }

  get size(): number {
    return this.#items.size;
  }

  get totalBytes(): number {
    return this.#totalBytes;
  }

  /** 항목을 삽입·갱신하고 수신 건수를 반환한다. */
  upsert(items: readonly ElementScreenshotInput[]): number {
    for (const item of items) {
      const existing = this.#items.get(item.targetId);
      if (existing) {
        this.#totalBytes -= existing.byteLength;
        this.#items.delete(item.targetId);
      }

      this.#items.set(item.targetId, { ...item });
      this.#totalBytes += item.byteLength;

      while (this.#items.size > this.#maxCount || this.#totalBytes > this.#maxTotalBytes) {
        const oldestKey = this.#items.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = this.#items.get(oldestKey);
        this.#items.delete(oldestKey);
        if (oldest) this.#totalBytes -= oldest.byteLength;
      }
    }
    return items.length;
  }

  get(targetId: string, targetType?: ScreenshotTargetType): ElementScreenshot | undefined {
    const item = this.#items.get(targetId);
    if (!item) return undefined;
    if (targetType !== undefined && item.targetType !== targetType) return undefined;
    return item;
  }

  has(targetId: string, targetType?: ScreenshotTargetType): boolean {
    return this.get(targetId, targetType) !== undefined;
  }

  /** 완료·해결된 변경/코멘트 ID에 연결된 스크린샷을 삭제하고 삭제 건수를 반환한다(FR-6). */
  deleteMany(ids: readonly string[]): number {
    let deleted = 0;
    for (const id of ids) {
      const existing = this.#items.get(id);
      if (!existing) continue;
      this.#items.delete(id);
      this.#totalBytes -= existing.byteLength;
      deleted += 1;
    }
    return deleted;
  }
}
