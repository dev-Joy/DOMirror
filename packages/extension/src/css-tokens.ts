import type { StyleToken } from '@domirror/shared';
import { readRules } from './css-read.js';
import { EDITABLE_PROPERTIES } from './properties.js';

// 디자인 토큰(CSS 사용자 정의 속성) 판별·수집·해석·분류(INT-018 FR-1~FR-3·FR-6·NFR-4·NFR-5).

export const TOKEN_COLLECT_MAX = 2_000;
export const TOKEN_LIST_MAX = 50;
export const TOKEN_VALUE_MAX = 200;
export const TOKEN_NAME_RE = /^--[A-Za-z0-9_-]+$/;

export type TokenKind = 'color' | 'length' | 'other';

export interface ResolvedToken {
  name: string;
  value: string;
  kind: TokenKind;
}

export interface TokenCollectResult {
  names: string[];
  capped: boolean;
}

export interface StyleSheetLike {
  readonly disabled?: boolean;
  readonly cssRules: ArrayLike<unknown>;
}

export type CssSupportsFn = (property: string, value: string) => boolean;

const LENGTH_EXTRA_PROPERTIES = new Set(['font-size', 'line-height', 'row-gap', 'column-gap']);
const VAR_HEAD_RE = /^var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,|\))/;

function defaultCssSupports(property: string, value: string): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports(property, value);
}

/**
 * 값 전체가 단일 `var(--이름)` 또는 `var(--이름, 폴백)`일 때만 토큰 이름을 돌려준다(FR-6·E-3·E-4).
 * `calc(var(--x) * 2)`·`var(--a) var(--b)` 같은 복합식은 `null`이다.
 */
export function parseTokenRef(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('var(') || !trimmed.endsWith(')')) return null;

  // 최상위 `var(`의 닫는 `)`가 문자열 마지막인지 확인한다(`var(--a) var(--b)` 차단, 중첩 폴백 허용).
  let depth = 0;
  for (let i = 3; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) {
        if (i !== trimmed.length - 1) return null;
        break;
      }
      if (depth < 0) return null;
    }
  }
  if (depth !== 0) return null;

  const match = VAR_HEAD_RE.exec(trimmed);
  if (!match) return null;
  const name = match[1];
  return name.length <= TOKEN_VALUE_MAX ? name : null;
}

/** 해석값 분류: color → length → other(FR-2·D-S4). */
export function classifyTokenValue(value: string, supports: CssSupportsFn = defaultCssSupports): TokenKind {
  const v = value.trim();
  if (!v) return 'other';
  if (supports('color', v)) return 'color';
  if (supports('margin-top', v)) return 'length';
  return 'other';
}

/** 편집 속성에 대응하는 기본 토큰 필터 종류. `null`이면 필터 없음(전체, FR-3). */
export function tokenKindsFor(property: string): TokenKind | null {
  const prop = EDITABLE_PROPERTIES.find((p) => p.name === property);
  if (!prop) return null;
  if (prop.group === 'color') return 'color';
  if (prop.group === 'spacing' || prop.group === 'size' || LENGTH_EXTRA_PROPERTIES.has(prop.name)) return 'length';
  return null;
}

/** 저장소 복원 시 `token` 필드 형태 검증(FR-8·NFR-4·E-9). */
export function isValidStyleToken(value: unknown): value is StyleToken {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { name?: unknown; value?: unknown };
  return (
    typeof candidate.name === 'string' &&
    TOKEN_NAME_RE.test(candidate.name) &&
    candidate.name.length <= TOKEN_VALUE_MAX &&
    typeof candidate.value === 'string' &&
    candidate.value.length <= TOKEN_VALUE_MAX
  );
}

/**
 * 스타일시트 배열에서 `--*` 사용자 정의 속성 이름을 중복 없이 수집한다(FR-1·NFR-2·NFR-5).
 * 교차출처 시트는 예외를 삼키고 건너뛰며, `limit` 도달 시 중단하고 `capped: true`를 돌려준다.
 */
export function collectTokenNames(sheets: readonly StyleSheetLike[], limit = TOKEN_COLLECT_MAX): TokenCollectResult {
  const seen = new Set<string>();
  const visitedSheets = new Set<object>();
  let capped = false;

  const visit = (rules: ArrayLike<unknown> | null): void => {
    if (!rules || capped) return;
    for (let i = 0; i < rules.length; i++) {
      if (capped) return;
      const rule = rules[i];
      if (!rule || typeof rule !== 'object') continue;

      if ('selectorText' in rule && 'style' in rule) {
        const style = (rule as { style?: ArrayLike<string> | null }).style;
        if (style && typeof style.length === 'number') {
          for (let j = 0; j < style.length; j++) {
            const prop = style[j];
            if (typeof prop !== 'string' || !prop.startsWith('--') || !TOKEN_NAME_RE.test(prop) || prop.length > TOKEN_VALUE_MAX) {
              continue;
            }
            if (seen.has(prop)) continue;
            if (seen.size >= limit) {
              capped = true;
              return;
            }
            seen.add(prop);
          }
        }
      }

      if ('styleSheet' in rule) {
        const imported = (rule as { styleSheet?: StyleSheetLike | null }).styleSheet;
        if (imported && typeof imported === 'object' && !imported.disabled && !visitedSheets.has(imported)) {
          visitedSheets.add(imported);
          visit(readRules(imported));
        }
      }

      if ('cssRules' in rule) {
        visit(readRules(rule as { readonly cssRules: ArrayLike<unknown> }));
      }
    }
  };

  for (const sheet of sheets) {
    if (capped) break;
    if (!sheet || sheet.disabled || visitedSheets.has(sheet)) continue;
    visitedSheets.add(sheet);
    visit(readRules(sheet));
  }

  return { names: [...seen], capped };
}

/** 선택 요소 문맥에서 각 토큰의 해석값과 분류를 구한다. 빈 해석값은 제외한다(FR-2·E-2). */
export function resolveTokens(
  el: Element,
  names: readonly string[],
  deps?: {
    getComputedStyle?: (el: Element) => { getPropertyValue(prop: string): string };
    supports?: CssSupportsFn;
  },
): ResolvedToken[] {
  const readComputed = deps?.getComputedStyle ?? getComputedStyle;
  const supports = deps?.supports ?? defaultCssSupports;
  const cs = readComputed(el);
  const out: ResolvedToken[] = [];
  for (const name of names) {
    const value = cs.getPropertyValue(name).trim();
    if (!value) continue;
    out.push({ name, value, kind: classifyTokenValue(value, supports) });
  }
  return out;
}
