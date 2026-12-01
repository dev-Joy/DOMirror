// 편집 전 값(before) 읽기(S-16): 인라인 → 매칭 CSSStyleRule → getComputedStyle.
// `authored`는 작성 원문(없으면 null), `computed`는 resolved value다.
// 캐스케이드는 근사치다: !important → 인라인 → 명시도 → 문서 순서만 비교하고 @layer 순서·중첩 규칙·Shadow DOM 시트는 보지 않는다.

import { PSEUDO_STATES, type PseudoState } from '@domirror/shared';

export const PSEUDO_TARGET_ATTR = 'data-domirror-pseudo-target';
export const PSEUDO_MIRROR_ATTR = 'data-domirror-pseudo-mirror';
export const PSEUDO_EDIT_ATTR = 'data-domirror-pseudo-edit';

export interface BeforeValue {
  authored: string | null;
  computed: string;
}

/** [id, class·속성·의사 클래스, 타입·의사 요소] */
export type Specificity = readonly [number, number, number];

export interface Declaration {
  value: string;
  important: boolean;
  /** 인라인 style 속성이면 true(같은 중요도에서 규칙보다 우선). */
  inline: boolean;
  specificity: Specificity;
  /** 문서 순서. 클수록 나중. */
  order: number;
}

const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);
const PSEUDO_STATE_SET: ReadonlySet<string> = new Set(PSEUDO_STATES);
const ZERO: Specificity = [0, 0, 0];

/** 최상위 쉼표로 선택자 목록을 나눈다(괄호·대괄호·문자열 안의 쉼표는 무시). */
export function splitSelectorList(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      i++;
    } else if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(' || ch === '[') {
      depth++;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
    } else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

export function compareSpecificity(x: Specificity, y: Specificity): number {
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function maxSpecificity(list: readonly Specificity[]): Specificity {
  return list.reduce<Specificity>((max, s) => (compareSpecificity(s, max) > 0 ? s : max), ZERO);
}

/** `start`의 '('와 짝인 ')'의 인덱스(없으면 문자열 끝). */
function closingParen(text: string, start: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') i++;
    else if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return text.length;
}

/**
 * CSS 식별자 문자(영숫자·'_'·'-'·비 ASCII). 비 ASCII는 정규식 범위 대신 코드 값으로 판정한다
 * (번들러가 범위 끝을 U+FFFF 같은 비문자 리터럴로 바꾸면 Chrome이 content script를 UTF-8 아님으로 거부한다).
 */
function isIdentChar(ch: string): boolean {
  return /[\w-]/.test(ch) || ch.charCodeAt(0) >= 0x80;
}

function readIdent(text: string, start: number): string {
  let end = start;
  while (end < text.length) {
    if (text[end] === '\\') end += 2;
    else if (isIdentChar(text[end])) end++;
    else break;
  }
  return text.slice(start, Math.min(end, text.length));
}

/** 복합 선택자 1개의 명시도(근사). `:is`·`:not`·`:has`는 인자 최대값, `:where`는 0. */
export function specificity(selector: string): Specificity {
  let a = 0;
  let b = 0;
  let c = 0;
  let i = 0;
  while (i < selector.length) {
    const ch = selector[i];
    if (ch === '#') {
      a++;
      i += 1 + readIdent(selector, i + 1).length;
    } else if (ch === '.') {
      b++;
      i += 1 + readIdent(selector, i + 1).length;
    } else if (ch === '[') {
      b++;
      const end = selector.indexOf(']', i);
      i = end === -1 ? selector.length : end + 1;
    } else if (ch === ':') {
      const isElement = selector[i + 1] === ':';
      const nameStart = i + (isElement ? 2 : 1);
      const name = readIdent(selector, nameStart).toLowerCase();
      let next = nameStart + name.length;
      let inner: string | null = null;
      if (selector[next] === '(') {
        const close = closingParen(selector, next);
        inner = selector.slice(next + 1, close);
        next = close + 1;
      }
      if (isElement || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        c++;
      } else if (name === 'where') {
        // 명시도 0
      } else if ((name === 'is' || name === 'not' || name === 'has' || name === 'matches') && inner !== null) {
        const s = maxSpecificity(splitSelectorList(inner).map(specificity));
        a += s[0];
        b += s[1];
        c += s[2];
      } else {
        b++;
      }
      i = next;
    } else if (ch === '"' || ch === "'") {
      const end = selector.indexOf(ch, i + 1);
      i = end === -1 ? selector.length : end + 1;
    } else if (isIdentChar(ch) && !/[0-9]/.test(ch)) {
      c++;
      i += readIdent(selector, i).length || 1;
    } else {
      // 결합자·공백·'*'·'|'
      i++;
    }
  }
  return [a, b, c];
}

function outranks(x: Declaration, y: Declaration): boolean {
  if (x.important !== y.important) return x.important;
  if (x.inline !== y.inline) return x.inline;
  return (compareSpecificity(x.specificity, y.specificity) || x.order - y.order) > 0;
}

/** 캐스케이드 승자의 값. 선언이 없으면 null. */
export function pickAuthored(declarations: readonly Declaration[]): string | null {
  let winner: Declaration | null = null;
  for (const d of declarations) {
    if (!d.value) continue;
    if (!winner || outranks(d, winner)) winner = d;
  }
  return winner ? winner.value : null;
}

/** 선택자 목록 중 `el`과 일치하는 것의 최대 명시도. 일치 없음이면 null. */
function matchedSpecificity(el: Element, selectorText: string): Specificity | null {
  let best: Specificity | null = null;
  for (const part of splitSelectorList(selectorText)) {
    let matches = false;
    try {
      matches = el.matches(part);
    } catch {
      // 의사 요소 등 matches()가 받지 않는 선택자는 건너뛴다.
    }
    if (!matches) continue;
    const s = specificity(part);
    if (!best || compareSpecificity(s, best) > 0) best = s;
  }
  return best;
}

function mediaMatches(media: MediaList): boolean {
  return media.length === 0 || window.matchMedia(media.mediaText).matches;
}

export function readRules<T extends ArrayLike<unknown>>(owner: { readonly cssRules: T }): T | null {
  try {
    return owner.cssRules;
  } catch {
    // 교차 출처 시트는 cssRules 접근 시 SecurityError — 건너뛴다.
    return null;
  }
}

/** DOMirror가 의사 상태 강제·편집을 위해 주입한 `<style>` 시트인지 판정한다(INT-024). */
export function isDomirrorPseudoSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode;
  if (!owner || typeof (owner as Element).hasAttribute !== 'function') return false;
  return (owner as Element).hasAttribute(PSEUDO_MIRROR_ATTR) || (owner as Element).hasAttribute(PSEUDO_EDIT_ATTR);
}

function isCombinatorChar(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '>' || ch === '+' || ch === '~';
}

function hasTopLevelPseudoState(segment: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (ch === '\\') {
      i++;
    } else if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(' || ch === '[') {
      depth++;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && ch === ':') {
      if (segment[i + 1] === ':') {
        const name = readIdent(segment, i + 2);
        i = i + 1 + name.length;
        continue;
      }
      const name = readIdent(segment, i + 1).toLowerCase();
      const next = i + 1 + name.length;
      if (segment[next] === '(') {
        i = closingParen(segment, next);
      } else {
        if (PSEUDO_STATE_SET.has(`:${name}`)) return true;
        i = next - 1;
      }
    }
  }
  return false;
}

/**
 * 단일 선택자에서 대상 요소(subject)에 붙은 `target` 의사 클래스를 제거한 베이스 선택자를 반환한다.
 * 조상 의사 클래스·복합 다중 의사 클래스·의사 요소·`:not(:hover)` 등 오매칭 위험 선택자는 `null`을 반환한다(INT-024 FR-2·E-3).
 */
export function stripPseudoSelector(selector: string, target: PseudoState): string | null {
  const trimmed = selector.trim();
  if (!trimmed) return null;

  let depth = 0;
  let quote: string | null = null;
  let lastCombinatorEnd = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\') {
      i++;
    } else if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(' || ch === '[') {
      depth++;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && isCombinatorChar(ch)) {
      lastCombinatorEnd = i + 1;
    }
  }

  const prefix = trimmed.slice(0, lastCombinatorEnd);
  const subject = trimmed.slice(lastCombinatorEnd);
  if (!subject) return null;
  if (prefix && hasTopLevelPseudoState(prefix)) return null;

  let out = '';
  let foundTarget = false;
  depth = 0;
  quote = null;
  let i = 0;
  while (i < subject.length) {
    const ch = subject[i];
    if (ch === '\\') {
      out += subject.slice(i, i + 2);
      i += 2;
    } else if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      i++;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
    } else if (ch === '(' || ch === '[') {
      depth++;
      out += ch;
      i++;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      out += ch;
      i++;
    } else if (depth === 0 && ch === ':') {
      if (subject[i + 1] === ':') return null;
      const name = readIdent(subject, i + 1).toLowerCase();
      const next = i + 1 + name.length;
      if (subject[next] === '(') {
        const close = closingParen(subject, next);
        out += subject.slice(i, close + 1);
        i = close + 1;
      } else {
        if (LEGACY_PSEUDO_ELEMENTS.has(name)) return null;
        const token = `:${name}`;
        if (token === target) {
          foundTarget = true;
        } else if (PSEUDO_STATE_SET.has(token)) {
          return null;
        } else {
          out += subject.slice(i, next);
        }
        i = next;
      }
    } else {
      out += ch;
      i++;
    }
  }

  if (!foundTarget) return null;
  const strippedSubject = out.trim() ? out : '*';
  return `${prefix}${strippedSubject}`.trim();
}

export interface PseudoDeclaration {
  property: string;
  value: string;
  important: boolean;
}

export interface MatchedPseudoRule {
  declarations: ReadonlyArray<PseudoDeclaration>;
  specificity: Specificity;
  order: number;
}

export interface PseudoStyleSnapshot {
  authored: Map<string, string>;
  rules: MatchedPseudoRule[];
  inaccessibleSheets: number;
}

function collectStyleSheets(el: Element): CSSStyleSheet[] {
  const root = typeof el.getRootNode === 'function' ? el.getRootNode() : null;
  const isShadow =
    (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) ||
    (root !== null && root !== document && 'styleSheets' in root);
  if (isShadow && root) {
    const sr = root as ShadowRoot;
    return [...(sr.styleSheets ?? []), ...(sr.adoptedStyleSheets ?? [])];
  }
  return [...(document.styleSheets ?? []), ...(document.adoptedStyleSheets ?? [])];
}

/**
 * 선택 요소에 적용되는 대상 의사 상태(`:hover` 등) CSS 규칙과 작성값을 수집한다(INT-024 FR-2·FR-4·E-5).
 * 크로스 오리진 시트(`SecurityError`)는 순회를 멈추지 않고 `inaccessibleSheets`로 집계한다.
 */
export function readPseudoStyles(
  el: Element,
  pseudoState: PseudoState,
  properties: readonly string[],
): PseudoStyleSnapshot {
  const byProp = new Map<string, Declaration[]>(properties.map((p) => [p, []]));
  const targets = [...byProp.keys()];
  const matchedRules: MatchedPseudoRule[] = [];
  let inaccessibleSheets = 0;
  let order = 0;

  const visit = (rules: CSSRuleList | null): void => {
    if (!rules) return;
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        let bestSpec: Specificity | null = null;
        for (const part of splitSelectorList(rule.selectorText)) {
          const stripped = stripPseudoSelector(part, pseudoState);
          if (!stripped) continue;
          let matches = false;
          try {
            matches = el.matches(stripped);
          } catch {
            // matches()가 거부하는 선택자는 건너뛴다.
          }
          if (!matches) continue;
          const s = specificity(part);
          if (!bestSpec || compareSpecificity(s, bestSpec) > 0) bestSpec = s;
        }
        if (!bestSpec) continue;

        const declarations: PseudoDeclaration[] = [];
        for (let i = 0; i < rule.style.length; i++) {
          const property = rule.style.item(i);
          if (!property) continue;
          const value = rule.style.getPropertyValue(property).trim();
          if (!value) continue;
          declarations.push({
            property,
            value,
            important: rule.style.getPropertyPriority(property) === 'important',
          });
        }
        if (declarations.length === 0) continue;

        const currentOrder = order++;
        matchedRules.push({ declarations, specificity: bestSpec, order: currentOrder });

        for (const property of targets) {
          const value = rule.style.getPropertyValue(property).trim();
          if (!value) continue;
          byProp.get(property)!.push({
            value,
            important: rule.style.getPropertyPriority(property) === 'important',
            inline: false,
            specificity: bestSpec,
            order: currentOrder,
          });
        }
      } else if (rule instanceof CSSMediaRule) {
        if (mediaMatches(rule.media)) visit(readRules(rule));
      } else if (rule instanceof CSSSupportsRule) {
        if (CSS.supports(rule.conditionText)) visit(readRules(rule));
      } else if (rule instanceof CSSImportRule) {
        if (rule.styleSheet && mediaMatches(rule.media)) {
          const imported = readRules(rule.styleSheet);
          if (imported === null) inaccessibleSheets += 1;
          else visit(imported);
        }
      } else if (rule instanceof CSSGroupingRule) {
        visit(readRules(rule));
      }
    }
  };

  for (const sheet of collectStyleSheets(el)) {
    if (sheet.disabled || !mediaMatches(sheet.media) || isDomirrorPseudoSheet(sheet)) continue;
    const cssRules = readRules(sheet);
    if (cssRules === null) {
      inaccessibleSheets += 1;
      continue;
    }
    visit(cssRules);
  }

  matchedRules.sort((a, b) => compareSpecificity(a.specificity, b.specificity) || a.order - b.order);

  const authored = new Map<string, string>();
  for (const [property, declarations] of byProp) {
    const picked = pickAuthored(declarations);
    if (picked !== null) authored.set(property, picked);
  }

  return { authored, rules: matchedRules, inaccessibleSheets };
}

/** 문서의 스타일시트를 1회 순회해 `el`과 일치하고 요청 속성을 선언한 규칙을 속성별·문서 순서로 모은다(INT-018 FR-5·NFR-2). */
function collectRulesForProperties(el: Element, properties: readonly string[]): Map<string, Declaration[]> {
  const byProp = new Map<string, Declaration[]>(properties.map((p) => [p, []]));
  if (byProp.size === 0) return byProp;
  const targets = [...byProp.keys()];
  let order = 0;

  const visit = (rules: CSSRuleList | null): void => {
    if (!rules) return;
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        const matched: { property: string; value: string; important: boolean }[] = [];
        for (const property of targets) {
          const value = rule.style.getPropertyValue(property).trim();
          if (!value) continue;
          matched.push({
            property,
            value,
            important: rule.style.getPropertyPriority(property) === 'important',
          });
        }
        if (matched.length === 0) continue;
        const s = matchedSpecificity(el, rule.selectorText);
        if (!s) continue;
        const currentOrder = order++;
        for (const item of matched) {
          byProp.get(item.property)!.push({
            value: item.value,
            important: item.important,
            inline: false,
            specificity: s,
            order: currentOrder,
          });
        }
      } else if (rule instanceof CSSMediaRule) {
        if (mediaMatches(rule.media)) visit(readRules(rule));
      } else if (rule instanceof CSSSupportsRule) {
        if (CSS.supports(rule.conditionText)) visit(readRules(rule));
      } else if (rule instanceof CSSImportRule) {
        if (rule.styleSheet && mediaMatches(rule.media)) visit(readRules(rule.styleSheet));
      } else if (rule instanceof CSSGroupingRule) {
        // @layer 블록 등. 레이어 순서는 반영하지 않는다(근사).
        visit(readRules(rule));
      }
    }
  };

  const sheets = [...document.styleSheets, ...document.adoptedStyleSheets];
  for (const sheet of sheets) {
    if (sheet.disabled || !mediaMatches(sheet.media) || isDomirrorPseudoSheet(sheet)) continue;
    visit(readRules(sheet));
  }
  return byProp;
}

/** 여러 속성의 작성 원문(authored)을 스타일시트 1회 순회로 일괄 조회한다(INT-018 FR-5·NFR-2). */
export function readAuthoredMap(el: Element, properties: readonly string[]): Record<string, string | null> {
  const byProp = collectRulesForProperties(el, properties);
  const inlineStyled = el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
  const result: Record<string, string | null> = {};
  for (const [property, declarations] of byProp) {
    if (inlineStyled) {
      const value = inlineStyled.getPropertyValue(property).trim();
      if (value) {
        declarations.push({
          value,
          important: inlineStyled.getPropertyPriority(property) === 'important',
          inline: true,
          specificity: ZERO,
          order: Number.MAX_SAFE_INTEGER,
        });
      }
    }
    result[property] = pickAuthored(declarations);
  }
  return result;
}

/** 편집 전 값. 인라인 → 매칭 CSSStyleRule → getComputedStyle 순(S-16). */
export function readBefore(el: Element, property: string): BeforeValue {
  return {
    authored: readAuthoredMap(el, [property])[property] ?? null,
    computed: getComputedStyle(el).getPropertyValue(property).trim(),
  };
}
