import type { Breakpoint, Viewport } from '@domirror/shared';

// 변경 기록 시점의 뷰포트 폭·기본 브레이크포인트 구간 계산과 복원 정제(INT-022).
// DOM·window에 의존하지 않는 순수 함수다.

/** mobile 상한(미만): width < 768 → 'mobile'. */
export const MOBILE_MAX_EXCLUSIVE = 768;
/** tablet 상한(미만): 768 <= width < 1024 → 'tablet', 그 외 → 'desktop'. */
export const TABLET_MAX_EXCLUSIVE = 1024;

/** 뷰포트 폭(px)을 기본 브레이크포인트 구간 이름으로 매핑한다. */
export function breakpointOf(width: number): Breakpoint {
  if (width < MOBILE_MAX_EXCLUSIVE) return 'mobile';
  if (width < TABLET_MAX_EXCLUSIVE) return 'tablet';
  return 'desktop';
}

/** `window.innerWidth`로 기록할 `Viewport` 값을 만든다. 소수는 반올림하고 음수는 0으로 보정한다. */
export function currentViewport(innerWidth: number): Viewport {
  const width = Math.max(0, Math.round(innerWidth));
  return { width, breakpoint: breakpointOf(width) };
}

/** 저장소에서 복원한 값이 유효한 `Viewport`인지 판정한다. */
export function isValidViewport(value: unknown): value is Viewport {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<Viewport>;
  return (
    typeof v.width === 'number' &&
    Number.isInteger(v.width) &&
    v.width >= 0 &&
    (v.breakpoint === 'mobile' || v.breakpoint === 'tablet' || v.breakpoint === 'desktop')
  );
}

/** 패널 변경 내역용 뷰포트 표기(`mobile · 375px`). */
export function formatViewportLabel(viewport: Viewport): string {
  return `${viewport.breakpoint} · ${viewport.width}px`;
}
