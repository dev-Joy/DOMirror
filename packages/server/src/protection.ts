import type { ChangeOrigin, ProtectedAreaWarning } from '@domirror/shared';

export const PROTECTED_AREA_MESSAGE =
  'Protected area (shared component / design system source): editing this file changes every screen that uses it. Prefer overriding the style at the usage site, or ask the user before editing the original.';

export const NODE_MODULES_AREA_MESSAGE =
  'External library component (node_modules): do not edit files under node_modules. Apply a project-internal CSS override (using the last @layer such as domirror-override when @layer is used, or an unlayered override stylesheet imported last).';

/** 저장하지 않고 응답 시 계산한다(D-S2). 경고가 없으면 저장된 객체를 그대로 돌려준다. */
export function withProtectionWarning<
  T extends { source: { file: string; protected?: boolean; origin?: ChangeOrigin } },
>(change: T): T & { warning?: ProtectedAreaWarning } {
  if (change.source.origin === 'node_modules' || change.source.file.split('/').includes('node_modules')) {
    return {
      ...change,
      warning: { code: 'protected-area', reason: 'node_modules', message: NODE_MODULES_AREA_MESSAGE },
    };
  }
  if (change.source.protected === true) {
    return {
      ...change,
      warning: { code: 'protected-area', reason: 'pattern', message: PROTECTED_AREA_MESSAGE },
    };
  }
  return change;
}
