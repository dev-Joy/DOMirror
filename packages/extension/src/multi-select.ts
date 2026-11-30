// 다중 요소 선택 집합 상태 전이와 "같은 요소 모두 선택" 매칭 키 계산(INT-021, DOM 비의존 순수 모듈).

export const MAX_MULTI_SELECT = 50;

export interface MultiSelection<T> {
  readonly anchor: T | null;
  /** 기준 요소(anchor)를 포함한 선택 목록(추가 순서). */
  readonly items: readonly T[];
}

export type ToggleResult<T> =
  | { kind: 'ok'; selection: MultiSelection<T> }
  | { kind: 'limit'; selection: MultiSelection<T> };

export function emptySelection<T>(): MultiSelection<T> {
  return { anchor: null, items: [] };
}

export function singleSelection<T>(item: T): MultiSelection<T> {
  return { anchor: item, items: [item] };
}

/**
 * 선택 집합에 요소를 토글한다(FR-2·FR-4).
 * - 포함 시 제거하고, 기준 요소가 제거되면 남은 요소 중 첫 번째로 승계한다.
 * - 미포함 시 상한(`max`)에 도달했으면 `{ kind: 'limit', selection: sel }`을 돌려준다.
 */
export function toggleSelection<T>(
  sel: MultiSelection<T>,
  item: T,
  max = MAX_MULTI_SELECT,
): ToggleResult<T> {
  if (sel.items.includes(item)) {
    const nextItems = sel.items.filter((x) => x !== item);
    const nextAnchor = sel.anchor === item ? (nextItems[0] ?? null) : sel.anchor;
    return { kind: 'ok', selection: { anchor: nextAnchor, items: nextItems } };
  }
  if (sel.items.length >= max) {
    return { kind: 'limit', selection: sel };
  }
  return {
    kind: 'ok',
    selection: {
      anchor: sel.anchor ?? item,
      items: [...sel.items, item],
    },
  };
}

/**
 * "같은 요소 모두 선택" 결과로 기존 선택 집합을 대체한다(FR-3·FR-4).
 * 중복을 제거하고 `anchor`가 빠졌으면 맨 앞에 넣으며, `max`를 넘으면 `anchor`를 포함해 절단한다.
 */
export function replaceSelection<T>(
  anchor: T,
  matches: readonly T[],
  max = MAX_MULTI_SELECT,
): { selection: MultiSelection<T>; total: number } {
  const deduped = [...new Set(matches)];
  if (!deduped.includes(anchor)) deduped.unshift(anchor);
  const total = deduped.length;
  let items: T[];
  if (deduped.length > max) {
    const head = deduped.slice(0, max);
    items = head.includes(anchor) ? head : [...deduped.slice(0, Math.max(0, max - 1)), anchor];
  } else {
    items = deduped;
  }
  return { selection: { anchor, items }, total };
}

/**
 * 조건(`keep`)을 만족하지 않는 요소(예: DOM에서 분리된 요소)를 집합에서 제거한다(E-4).
 * 변동이 없으면 원래 `sel` 참조를 그대로 돌려준다.
 */
export function pruneSelection<T>(sel: MultiSelection<T>, keep: (item: T) => boolean): MultiSelection<T> {
  const nextItems = sel.items.filter(keep);
  if (nextItems.length === sel.items.length) return sel;
  const nextAnchor = sel.anchor !== null && nextItems.includes(sel.anchor) ? sel.anchor : (nextItems[0] ?? null);
  return { anchor: nextAnchor, items: nextItems };
}

/**
 * 같은 종류 요소 매칭 키(FR-3·D-03).
 * `data-domirror` 값이 있으면 소스 위치 기준(`src:<값>`), 없으면 소문자 태그명과 정렬된 클래스 집합(`tag:<tag>|<classes>`).
 */
export function matchKey(tagName: string, classList: readonly string[], sourceAttr: string | null): string {
  const src = sourceAttr?.trim();
  if (src) return `src:${src}`;
  const classes = [...new Set(classList.map((c) => c.trim()).filter(Boolean))].sort();
  return `tag:${tagName.toLowerCase()}|${classes.join(' ')}`;
}

/** "같은 요소 모두 선택" 가능 여부(E-9): 소스 속성이나 클래스가 하나 이상 있어야 한다. */
export function canSelectMatching(classList: readonly string[], sourceAttr: string | null): boolean {
  return (sourceAttr?.trim() ?? '') !== '' || classList.some((c) => c.trim() !== '');
}
