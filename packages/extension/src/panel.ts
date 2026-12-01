import { formatSourceLocation, PSEUDO_STATES, type InstanceCount, type PseudoState } from '@domirror/shared';
import { baseChangeKey, originalValue, type LocalChange } from './change-log.js';
import type { LocalContentChange } from './content-log.js';
import type { TextEditability } from './content-preview.js';
import type { BlockedReason } from './picker.js';
import { parsePickerColor } from './color.js';
import { parseTokenRef, TOKEN_LIST_MAX, tokenKindsFor, type ResolvedToken } from './css-tokens.js';
import { EDITABLE_PROPERTIES, PROPERTY_GROUP_LABELS, containerOf, hasColorPicker, type PropertyGroup } from './properties.js';
import {
  formatInstanceCount,
  formatRuntimeRef,
  LINE_UNVERIFIED,
  ownerChainText,
  precisionSuffix,
  runtimeSourceRefOf,
} from './runtime-format.js';
import type { RuntimeBridgeResult } from './runtime-bridge.js';
import type { Located, LocatedComponent } from './source-locator.js';
import { formatSentStatusSummary, type SentStatusSummary } from './status-tracker.js';
import type { VerifyItem, VerifyStatus } from './verify.js';
import { formatViewportLabel } from './viewport.js';

// 패널의 위치 표시(FR-5)·편집 필드(FR-6)·변경 목록(FR-7·8) 영역과 선택 요소 강조.
// 패널 셸(포트·전송·상태)은 content.ts에 있다.

export type LocationView =
  | { kind: 'idle' }
  | { kind: 'blocked'; reason: BlockedReason }
  | {
      kind: 'selected';
      hint: string;
      located: Located | null;
      sameSource: number;
      /** 컴포넌트 정보(있으면 이름·정의 위치·DS 여부를 함께 표시, FR-9·E-9). */
      component?: LocatedComponent | null;
      /** React DevTools hook·fiber에서 얻은 런타임 정보. 플러그인 위치가 있으면 항상 null이다(FR-6). props·instanceCount는 별도 필드다. */
      runtime?: RuntimeBridgeResult | null;
      /** 요약·마스킹된 props(로컬 전용, INT-012 FR-6). 플러그인 위치가 있어도 채워진다. */
      props?: string;
      /** 중첩 Props 인스펙터 트리가 표시 중이면 1줄 `props:` 중복 출력을 생략한다(INT-016). */
      hasPropsTree?: boolean;
      /** 같은 컴포넌트 화면 렌더 수(INT-012 FR-6). 플러그인 위치가 있어도 채워진다. */
      instanceCount?: InstanceCount;
      /** 다중 선택 UI 정보(INT-021 FR-3·FR-4·FR-7·E-9). */
      multi?: {
        count: number;
        canSelectMatching: boolean;
        notice?: string;
      };
      /** 의사 상태 강제 토글 UI 정보(INT-024 FR-1·FR-4·E-2). */
      pseudo?: {
        active: PseudoState | null;
        disabled: boolean;
        disabledReason?: string;
        inaccessibleSheets?: number;
        matchedRuleCount?: number;
      };
    };

export interface LocationHandlers {
  onSelectMatching?(): void;
  onClearMulti?(): void;
  onTogglePseudo?(state: PseudoState): void;
}

export const LOCATION_CSS = `
.loc { margin: 0 0 8px; }
.loc p { margin: 0 0 4px; word-break: break-all; }
.loc .path { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.loc .badge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 10px;
  background: #fff8c5;
  color: #6f4e00;
  font: 11px/1.6 system-ui, -apple-system, sans-serif;
}
.loc .muted { color: #59636e; }
.loc .warn { color: #9a6700; }
.loc .component { font-weight: 600; }
.loc .badge.ds { background: #1a7f37; color: #ffffff; }
.loc .multi-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 4px 0; }
.loc .multi-count { font-size: 11px; font-weight: 600; color: #0969da; }
.loc .multi-btn {
  padding: 2px 6px;
  border: 1px solid #d0d7de;
  border-radius: 4px;
  background: #f6f8fa;
  color: #1f2328;
  font: 11px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.loc .multi-btn:hover:not(:disabled) { background: #eaeef2; }
.loc .multi-btn:disabled { color: #8c959f; background: #f6f8fa; cursor: not-allowed; }
.loc .pseudo-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 4px 0; }
.loc .pseudo-btn {
  padding: 2px 6px;
  border: 1px solid #d0d7de;
  border-radius: 4px;
  background: #f6f8fa;
  color: #1f2328;
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  cursor: pointer;
}
.loc .pseudo-btn:hover:not(:disabled) { background: #eaeef2; }
.loc .pseudo-btn[aria-pressed="true"] {
  background: #0969da;
  border-color: #0969da;
  color: #ffffff;
}
.loc .pseudo-btn:disabled { color: #8c959f; background: #f6f8fa; cursor: not-allowed; }
.changes .badge.pseudo {
  display: inline-block;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 8px;
  background: #ddf4ff;
  color: #0969da;
  font: 10px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  vertical-align: middle;
}
.changes .status-summary {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 10px;
  background: #eaeef2;
  color: #1f2328;
  font: 11px/1.6 system-ui, -apple-system, sans-serif;
  font-weight: 500;
  vertical-align: middle;
}
`;

const BLOCKED_TEXT: Record<BlockedReason, string> = {
  'shadow-dom': 'Shadow DOM 내부 요소는 선택할 수 없습니다.',
  iframe: 'iframe 내부 요소는 선택할 수 없습니다.',
  'root-element': '<html>/<body>는 선택할 수 없습니다. 안쪽 요소를 선택하세요.',
};

/** 선택 차단 안내 문구(상태 줄용, INT-013 FR-10). */
export function blockedMessage(reason: BlockedReason): string {
  return BLOCKED_TEXT[reason];
}

export function line(className: string, text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
}

/** 컴포넌트 줄(이름 + DS 배지, 정의 위치). 정보가 없으면 흐린 안내 1줄(E-9). */
function componentLines(component: LocatedComponent | null | undefined): HTMLParagraphElement[] {
  if (!component) return [line('muted', '컴포넌트 정보 없음')];

  const name = line('component', `컴포넌트: ${component.name}`);
  if (component.designSystem) {
    const badge = document.createElement('span');
    badge.className = 'badge ds';
    badge.textContent = 'DS';
    name.append(badge);
  }
  return [name, line('muted', `정의: ${component.source}`)];
}

function addBadge(target: HTMLElement, text: string): void {
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = text;
  target.append(badge);
}

/** 런타임 컴포넌트 정보 줄(컴포넌트·정의·호출부·계층·정확도, FR-3·FR-4·FR-7). */
function runtimeLines(runtime: RuntimeBridgeResult): HTMLParagraphElement[] {
  const info = runtime.info;
  if (!info) return [line('muted', 'React 런타임에서 컴포넌트 정보를 찾지 못했습니다.')];

  const rows: HTMLParagraphElement[] = [];
  const hostText = runtime.hostSource ? formatRuntimeRef(runtime.hostSource) : null;
  const definitionText = info.definition ? formatRuntimeRef(info.definition) : null;
  // 요소(호스트 태그) 위치가 정의 위치와 다르면 둘 다 보여 준다.
  if (hostText !== null && hostText !== definitionText) {
    const path = line('path', hostText);
    addBadge(path, '요소 위치');
    rows.push(path);
  }

  const name = line('component', `컴포넌트: ${info.name}`);
  const precision = info.definition?.precision ?? runtime.hostSource?.precision;
  // 위치 자체를 못 얻었거나 라인을 신뢰할 수 없으면 정확도를 밝힌다(FR-5).
  if (precision === undefined || precision === 'line-unverified') addBadge(name, LINE_UNVERIFIED);
  rows.push(name);

  if (definitionText !== null) rows.push(line('muted', `정의: ${definitionText}`));
  if (runtime.fallbackFrom !== undefined) rows.push(line('muted', `라이브러리 컴포넌트 ${runtime.fallbackFrom} → 사용처 위치`));
  if (info.callSite) rows.push(line('muted', `호출부: ${formatRuntimeRef(info.callSite)}`));
  const owners = ownerChainText(info.owners);
  if (owners !== null) rows.push(line('muted', `계층: ${owners}`));
  return rows;
}

/** props·인스턴스 줄(INT-012 FR-6). 값이 없으면 줄을 만들지 않는다. textContent만 사용(E-13). */
function contextLines(view: { props?: string; hasPropsTree?: boolean; instanceCount?: InstanceCount }): HTMLParagraphElement[] {
  const rows: HTMLParagraphElement[] = [];
  if (view.props !== undefined && !view.hasPropsTree) rows.push(line('muted', `props: ${view.props}`));
  if (view.instanceCount) {
    rows.push(line('muted', `인스턴스: 화면에 ${formatInstanceCount(view.instanceCount)}(같은 컴포넌트, 수정 시 함께 바뀜)`));
  }
  return rows;
}

/** 위치 표시 영역을 `view` 상태로 다시 그린다. */
export function renderLocation(container: HTMLElement, view: LocationView, handlers?: LocationHandlers): void {
  const box = document.createElement('div');
  box.className = 'loc';

  if (view.kind === 'idle') {
    box.append(line('muted', '페이지에서 요소를 클릭해 선택하세요.'));
  } else if (view.kind === 'blocked') {
    box.append(line('warn', BLOCKED_TEXT[view.reason]));
  } else if (view.located) {
    const path = line('path', formatSourceLocation(view.located.location));
    if (view.located.inherited) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = '조상 위치';
      path.append(badge);
    }
    box.append(path);
    box.append(...componentLines(view.component));
    box.append(...contextLines(view));
    if (view.sameSource >= 2) box.append(line('muted', `같은 소스에서 나온 요소 ${view.sameSource}개`));
    box.append(line('muted', view.hint));
  } else if (view.runtime?.info) {
    // 플러그인 위치가 없고 런타임에서만 얻은 경우(FR-2·FR-7).
    box.append(...runtimeLines(view.runtime));
    box.append(...contextLines(view));
    // 컴포넌트명만 얻고 위치(파일)를 못 얻으면 전송 대상에서 빠진다는 기존 경고를 유지한다(E-1·FR-5).
    if (runtimeSourceRefOf(view.runtime) === null) {
      box.append(line('warn', '소스 위치 없음: 이 요소와 조상에 위치 속성이 없어 전송 대상에서 제외됩니다.'));
    }
    if (view.sameSource >= 2) box.append(line('muted', `같은 소스에서 나온 요소 ${view.sameSource}개`));
    box.append(line('muted', view.hint));
  } else {
    // 소스 위치가 없어도 컴포넌트 정보가 있으면 먼저 보여 주고 기존 경고를 이어 붙인다(FR-9).
    if (view.component) box.append(...componentLines(view.component));
    box.append(line('warn', '소스 위치 없음: 이 요소와 조상에 위치 속성이 없어 전송 대상에서 제외됩니다.'));
    box.append(line('muted', view.hint));
  }

  if (view.kind === 'selected' && view.multi) {
    const bar = document.createElement('div');
    bar.className = 'multi-bar';
    if (view.multi.count >= 2) {
      const count = document.createElement('span');
      count.className = 'multi-count';
      count.textContent = `${view.multi.count}개 선택됨`;
      bar.append(count);
    }
    const matchBtn = document.createElement('button');
    matchBtn.type = 'button';
    matchBtn.className = 'multi-btn';
    matchBtn.dataset.role = 'select-matching';
    matchBtn.textContent = '같은 요소 모두 선택';
    if (!view.multi.canSelectMatching) {
      matchBtn.disabled = true;
      matchBtn.title = '소스 위치나 클래스가 없는 요소에서는 사용할 수 없습니다.';
    } else {
      matchBtn.addEventListener('click', () => handlers?.onSelectMatching?.());
    }
    bar.append(matchBtn);
    if (view.multi.count >= 2) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'multi-btn';
      clearBtn.dataset.role = 'clear-multi';
      clearBtn.textContent = '선택 해제';
      clearBtn.addEventListener('click', () => handlers?.onClearMulti?.());
      bar.append(clearBtn);
    }
    box.append(bar);
    if (view.multi.notice) box.append(line('warn', view.multi.notice));
  }

  if (view.kind === 'selected' && view.pseudo) {
    const pseudoBar = document.createElement('div');
    pseudoBar.className = 'pseudo-bar';
    for (const state of PSEUDO_STATES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pseudo-btn';
      btn.dataset.pseudo = state;
      btn.textContent = state;
      btn.setAttribute('aria-pressed', String(view.pseudo.active === state));
      btn.disabled = view.pseudo.disabled;
      if (!view.pseudo.disabled) {
        btn.addEventListener('click', () => handlers?.onTogglePseudo?.(state));
      }
      pseudoBar.append(btn);
    }
    box.append(pseudoBar);
    if (view.pseudo.disabled && view.pseudo.disabledReason) {
      box.append(line('muted', view.pseudo.disabledReason));
    } else if (view.pseudo.active !== null) {
      if ((view.pseudo.inaccessibleSheets ?? 0) > 0) {
        box.append(
          line(
            'warn',
            `외부 출처 스타일시트 ${view.pseudo.inaccessibleSheets}건은 브라우저 보안 정책으로 읽을 수 없어 일부 ${view.pseudo.active} 규칙이 누락될 수 있습니다.`,
          ),
        );
      }
      if (view.pseudo.matchedRuleCount === 0) {
        box.append(
          line('muted', `${view.pseudo.active}에 매칭된 CSS 규칙이 없습니다. 새 값을 입력해 상태 스타일을 추가할 수 있습니다.`),
        );
      }
    }
  }

  container.replaceChildren(box);
}

export const EDITOR_CSS = `
.editor { margin: 8px 0 0; }
.editor .group { margin: 6px 0 2px; color: #59636e; font-size: 12px; font-weight: 600; }
.editor .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; }
.editor label, .editor .field { display: flex; flex-direction: column; min-width: 0; font-size: 11px; color: #59636e; }
.editor .prop-head { display: flex; align-items: center; gap: 4px; min-width: 0; }
.editor .prop-name { flex: none; }
.editor .token-badge {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 5px;
  border-radius: 8px;
  background: #ddf4ff;
  color: #0969da;
  font: 10px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
}
.editor .token-badge[hidden] { display: none; }
.editor input { box-sizing: border-box; width: 100%; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.editor select { box-sizing: border-box; width: 100%; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.editor .input-row, .editor .color-row { display: flex; gap: 4px; align-items: center; }
.editor .input-row input[type="text"], .editor .color-row input[type="text"] { flex: 1; min-width: 0; }
.editor input[type="color"] { flex: none; width: 28px; padding: 0; }
.editor .token-btn {
  flex: none;
  padding: 0 5px;
  line-height: 1.5;
  font-size: 11px;
  color: #0969da;
  background: #f6f8fa;
  border: 1px solid #d0d7de;
  border-radius: 4px;
  cursor: pointer;
}
.editor .token-btn:hover:not(:disabled) { background: #ddf4ff; border-color: #54aeff; }
.editor .token-popover {
  grid-column: 1 / -1;
  margin: 2px 0 4px;
  padding: 6px;
  background: #ffffff;
  border: 1px solid #d0d7de;
  border-radius: 6px;
  box-shadow: 0 2px 6px rgba(31, 35, 40, 0.12);
}
.editor .token-search {
  box-sizing: border-box;
  width: 100%;
  margin: 0 0 4px;
  padding: 3px 6px;
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
}
.editor .token-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 180px;
  overflow-y: auto;
}
.editor .token-opt {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 4px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #1f2328;
  border-radius: 4px;
}
.editor .token-opt:hover { background: #eaeef2; }
.editor .token-swatch {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid rgba(31, 35, 40, 0.2);
}
.editor .token-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.editor .token-val { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #59636e; }
.editor .token-empty { padding: 4px; font-size: 11px; color: #59636e; }
.editor .token-note { margin: 4px 0 0; font-size: 10px; color: #59636e; }
.editor .token-note[hidden] { display: none; }
.editor .content-section { display: flex; flex-direction: column; gap: 4px; margin: 0 0 6px; }
.editor .content-section .muted { margin: 0; font-size: 11px; color: #59636e; }
.editor .remove-btn {
  align-self: flex-start;
  padding: 2px 8px;
  border: 1px solid #cf222e;
  border-radius: 4px;
  background: #ffffff;
  color: #cf222e;
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.editor .remove-btn:hover:not(:disabled) { background: #ffebe9; }
.editor .remove-btn:disabled { border-color: #d0d7de; color: #8c959f; background: #f6f8fa; cursor: not-allowed; }
.changes { margin: 10px 0 0; padding-top: 8px; border-top: 1px solid #d0d4da; }
.changes .head { display: flex; flex-wrap: wrap; gap: 4px; justify-content: space-between; align-items: center; margin: 0 0 6px; font-weight: 600; }
.changes .head-actions { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.changes .toggle-preview[aria-pressed="true"] { background: #ddf4ff; border-color: #54aeff; color: #0969da; }
.changes ul { list-style: none; margin: 0; padding: 0; }
.changes li { display: flex; gap: 6px; align-items: flex-start; padding: 4px 0; border-bottom: 1px solid #eaeef2; }
.changes li .body { flex: 1; min-width: 0; }
.changes li p { margin: 0; word-break: break-all; }
.changes .path { font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: #59636e; }
.changes .diff { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.changes .diff-del { text-decoration: line-through; background: #ffebe9; color: #82071e; padding: 0 2px; border-radius: 2px; }
.changes .diff-ins { text-decoration: none; background: #dafbe1; color: #116329; padding: 0 2px; border-radius: 2px; }
.changes .content-remove { font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: #cf222e; }
.changes .warn { color: #9a6700; font-size: 11px; }
.changes .muted { color: #59636e; }
.changes button { font: inherit; font-size: 12px; cursor: pointer; }
.verify .ok { color: #1a7f37; font-size: 11px; }
.editor input:disabled, .editor select:disabled, .editor .token-btn:disabled, .changes button:disabled { cursor: progress; }
.selected-outline {
  position: fixed;
  box-sizing: border-box;
  border: 2px solid #bf3989;
  pointer-events: none;
  z-index: 2147483645;
}
.selected-outline.secondary {
  border: 2px dashed #0969da;
  background: rgb(9 105 218 / 0.04);
}
.selected-outline[hidden] { display: none; }
`;

export interface EditorHandlers {
  /** 입력 확정(Enter·포커스 이동) 시 호출된다. */
  onEdit(property: string, value: string): void;
  /** 텍스트 직접 편집(input) 시 호출된다(INT-019 FR-1). */
  onEditText?(value: string): void;
  /** 선택 요소 삭제(숨김 미리보기) 클릭 시 호출된다(INT-019 FR-4). */
  onRemove?(): void;
}

export interface TokenProviderResult {
  tokens: ResolvedToken[];
  capped: boolean;
}

export interface EditorOptions {
  /** 속성별 현재 작성 원문(authored). 순수 토큰 참조면 `◆ --이름` 배지를 표시한다(INT-018 FR-5). */
  authored?: Readonly<Record<string, string | null>>;
  /** 목록을 처음 열 때 1회 지연 호출해 토큰 목록을 공급한다(INT-018 FR-4·NFR-2). */
  loadTokens?: () => TokenProviderResult;
  /** 선택 요소의 텍스트 편집 가능 여부 및 삭제(숨김) 상태(INT-019 FR-1·FR-4). */
  content?: { text: TextEditability; removed: boolean };
}

/** 선택 요소의 편집 필드를 그린다. `values`는 속성별 현재 값(계산값). null이면 선택 없음. `disabled`면 전송 중 잠금으로 입력 필드를 비활성화한다. */
export function renderEditor(
  container: HTMLElement,
  values: Readonly<Record<string, string>> | null,
  handlers: EditorHandlers,
  disabled = false,
  options?: EditorOptions,
): void {
  if (!values) {
    container.replaceChildren();
    return;
  }
  const box = document.createElement('div');
  box.className = 'editor';

  if (options?.content) {
    const { text, removed } = options.content;
    box.append(line('group', '텍스트 · 구조'));
    const section = document.createElement('div');
    section.className = 'content-section';

    const textLabel = document.createElement('label');
    textLabel.textContent = '텍스트';
    const textInput = document.createElement('input');
    textInput.type = 'text';
    textInput.dataset.role = 'content-text';
    textInput.spellcheck = false;
    if (text.editable) {
      textInput.value = text.text;
      textInput.disabled = disabled;
      textInput.addEventListener('input', () => handlers.onEditText?.(textInput.value));
    } else {
      textInput.value = '';
      textInput.disabled = true;
    }
    textLabel.append(textInput);
    section.append(textLabel);
    if (!text.editable) {
      section.append(line('muted', text.reason));
    }

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-btn';
    removeBtn.dataset.role = 'content-remove';
    removeBtn.textContent = removed ? '삭제됨' : '요소 삭제';
    removeBtn.disabled = disabled || removed;
    if (!removed) {
      removeBtn.addEventListener('click', () => handlers.onRemove?.());
    }
    section.append(removeBtn);
    box.append(section);
  }

  let grid: HTMLDivElement | null = null;
  let group: PropertyGroup | null = null;
  let cachedTokens: TokenProviderResult | null = null;
  let activePopover: { el: HTMLDivElement; property: string } | null = null;

  const closePopover = (): void => {
    if (activePopover) {
      activePopover.el.remove();
      activePopover = null;
    }
  };
  const getTokens = (): TokenProviderResult => {
    if (!cachedTokens) cachedTokens = options?.loadTokens ? options.loadTokens() : { tokens: [], capped: false };
    return cachedTokens;
  };

  // 컨테이너 조건 속성은 선택 요소 display가 해당 종류일 때만 그린다(FR-5·FR-6).
  const layoutContainer = containerOf(values.display);
  const visible = EDITABLE_PROPERTIES.filter(
    (p) => !p.containers || (layoutContainer !== null && p.containers.includes(layoutContainer)),
  );
  for (const p of visible) {
    const { name, group: g, options: selectOptions } = p;
    if (g !== group || !grid) {
      group = g;
      box.append(line('group', PROPERTY_GROUP_LABELS[g]));
      grid = document.createElement('div');
      grid.className = 'grid';
      box.append(grid);
    }
    const current = values[name] ?? '';
    if (selectOptions) {
      // 키워드 선택지는 select로 그리고, 선택지에 없는 현재 값은 맨 앞에 둔다(FR-7·FR-10).
      const label = document.createElement('label');
      label.textContent = name;
      const select = document.createElement('select');
      select.dataset.property = name;
      select.disabled = disabled;
      if (!selectOptions.includes(current)) select.append(new Option(current, current));
      for (const v of selectOptions) select.append(new Option(v, v));
      select.value = current;
      select.addEventListener('change', () => handlers.onEdit(name, select.value));
      label.append(select);
      grid.append(label);
      continue;
    }

    const field = document.createElement('div');
    field.className = 'field';

    const head = document.createElement('div');
    head.className = 'prop-head';
    const propName = document.createElement('span');
    propName.className = 'prop-name';
    propName.textContent = name;
    const badge = document.createElement('span');
    badge.className = 'token-badge';
    badge.hidden = true;
    head.append(propName, badge);

    const updateBadge = (rawValue: string | null | undefined): void => {
      const tokenName = rawValue ? parseTokenRef(rawValue) : null;
      if (tokenName) {
        badge.textContent = `◆ ${tokenName}`;
        badge.title = tokenName;
        badge.hidden = false;
      } else {
        badge.textContent = '';
        badge.hidden = true;
      }
    };
    updateBadge(options?.authored?.[name]);

    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.property = name;
    input.value = current;
    input.spellcheck = false;
    input.disabled = disabled;
    input.addEventListener('change', () => {
      updateBadge(input.value);
      handlers.onEdit(name, input.value);
    });

    const isColor = hasColorPicker(p);
    const row = document.createElement('div');
    row.className = isColor ? 'input-row color-row' : 'input-row';
    row.append(input);

    let picker: HTMLInputElement | null = null;
    if (isColor) {
      // 색 필드는 텍스트 입력 옆에 피커를 둔다. 변환 불가 값은 #000000(FR-1~FR-3·FR-10).
      const parsed = parsePickerColor(current);
      picker = document.createElement('input');
      picker.type = 'color';
      picker.dataset.property = name;
      picker.value = parsed?.hex ?? '#000000';
      picker.disabled = disabled;
      if (parsed && parsed.alpha < 1) picker.title = '알파 값은 텍스트로 편집하세요(피커는 불투명 색만 지원)';
      // Q-1=(a): 피커 확정(change) 시에만 반영한다.
      picker.addEventListener('change', () => {
        input.value = picker!.value;
        updateBadge(null);
        handlers.onEdit(name, picker!.value);
      });
      row.append(picker);
    }

    if (options?.loadTokens) {
      const tokenBtn = document.createElement('button');
      tokenBtn.type = 'button';
      tokenBtn.className = 'token-btn';
      tokenBtn.dataset.tokenTrigger = name;
      tokenBtn.textContent = '◆';
      tokenBtn.title = '디자인 토큰 선택';
      tokenBtn.disabled = disabled;
      tokenBtn.addEventListener('click', () => {
        if (activePopover?.property === name) {
          closePopover();
          return;
        }
        closePopover();

        const popover = document.createElement('div');
        popover.className = 'token-popover';

        const search = document.createElement('input');
        search.type = 'search';
        search.className = 'token-search';
        search.placeholder = '토큰 검색 (--...)';
        search.spellcheck = false;

        const list = document.createElement('ul');
        list.className = 'token-list';

        const note = document.createElement('p');
        note.className = 'token-note';
        note.hidden = true;

        const renderList = (query: string): void => {
          const { tokens, capped } = getTokens();
          const q = query.trim().toLowerCase();
          const kind = tokenKindsFor(name);
          const matched = q
            ? tokens.filter((t) => t.name.toLowerCase().includes(q))
            : kind
              ? tokens.filter((t) => t.kind === kind)
              : tokens;
          const shown = matched.slice(0, TOKEN_LIST_MAX);

          list.replaceChildren();
          if (shown.length === 0) {
            const empty = document.createElement('li');
            empty.className = 'token-empty';
            empty.textContent = '일치하는 토큰이 없습니다.';
            list.append(empty);
          } else {
            for (const t of shown) {
              const li = document.createElement('li');
              const opt = document.createElement('button');
              opt.type = 'button';
              opt.className = 'token-opt';
              if (t.kind === 'color') {
                const swatch = document.createElement('span');
                swatch.className = 'token-swatch';
                swatch.style.backgroundColor = t.value;
                opt.append(swatch);
              }
              const optName = document.createElement('span');
              optName.className = 'token-name';
              optName.textContent = t.name;
              const optVal = document.createElement('span');
              optVal.className = 'token-val';
              optVal.textContent = t.value;
              opt.append(optName, optVal);
              opt.addEventListener('click', () => {
                const ref = `var(${t.name})`;
                input.value = ref;
                updateBadge(ref);
                if (picker) picker.value = parsePickerColor(t.value)?.hex ?? '#000000';
                closePopover();
                handlers.onEdit(name, ref);
              });
              li.append(opt);
              list.append(li);
            }
          }

          const notes: string[] = [];
          if (matched.length > TOKEN_LIST_MAX) notes.push(`+${matched.length - TOKEN_LIST_MAX}개 — 검색으로 좁히세요`);
          if (capped) notes.push('토큰이 많아 일부만 수집됨');
          note.textContent = notes.join(' · ');
          note.hidden = notes.length === 0;
        };

        search.addEventListener('input', () => renderList(search.value));
        popover.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            closePopover();
            tokenBtn.focus();
          }
        });

        popover.append(search, list, note);
        renderList('');
        field.after(popover);
        activePopover = { el: popover, property: name };
        search.focus();
      });
      row.append(tokenBtn);
    }

    field.append(head, row);
    grid.append(field);
  }
  container.replaceChildren(box);
}

export type ExportFormat = 'json' | 'css';

export interface ChangesHandlers {
  onRevert(id: string): void;
  onRevertAll(): void;
  onRevertContent?(id: string): void;
  onTogglePreview?(): void;
  onExport?(format: ExportFormat): void;
}

export function button(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function conflictGroupKey(c: Pick<LocalChange, 'source' | 'selectorHint' | 'property' | 'pseudoState'>): string {
  const base = baseChangeKey(c);
  return c.pseudoState ? `${base}|${c.pseudoState}` : base;
}

/** 같은 요소·같은 속성·같은 의사 상태에 서로 다른 브레이크포인트 구간 항목이 2개 이상 있는 키 집합을 구한다(INT-022·INT-024). */
export function findBreakpointConflictKeys(log: readonly LocalChange[]): Set<string> {
  const bucketsByBase = new Map<string, Set<string>>();
  for (const c of log) {
    const base = conflictGroupKey(c);
    let buckets = bucketsByBase.get(base);
    if (!buckets) {
      buckets = new Set<string>();
      bucketsByBase.set(base, buckets);
    }
    buckets.add(c.viewport?.breakpoint ?? '');
  }
  const conflicts = new Set<string>();
  for (const [base, buckets] of bucketsByBase) {
    if (buckets.size >= 2) conflicts.add(base);
  }
  return conflicts;
}

/** 변경 목록(원본↔변경 토글·내보내기·개별·전체 되돌리기). `disabled`면 전송 중 잠금으로 토글·되돌리기 버튼을 비활성화한다. */
export function renderChanges(
  container: HTMLElement,
  log: readonly LocalChange[],
  handlers: ChangesHandlers,
  disabled = false,
  contentLog: readonly LocalContentChange[] = [],
  previewSuspended = false,
  sentStatus: SentStatusSummary | null = null,
): void {
  const total = log.length + contentLog.length;
  const statusText = formatSentStatusSummary(sentStatus);
  if (total === 0 && !handlers.onTogglePreview && !handlers.onExport && statusText === null) {
    container.replaceChildren();
    return;
  }
  const box = document.createElement('div');
  box.className = 'changes';

  const head = document.createElement('p');
  head.className = 'head';
  const actions = document.createElement('span');
  actions.className = 'head-actions';
  if (handlers.onTogglePreview) {
    const toggleBtn = button(
      previewSuspended ? '변경 보기' : '원본 보기',
      () => handlers.onTogglePreview?.(),
      disabled || total === 0,
    );
    toggleBtn.className = 'toggle-preview';
    toggleBtn.dataset.role = 'toggle-preview';
    toggleBtn.setAttribute?.('aria-pressed', String(previewSuspended));
    actions.append(toggleBtn);
  }
  if (handlers.onExport) {
    const jsonBtn = button('JSON', () => handlers.onExport?.('json'), total === 0);
    jsonBtn.dataset.role = 'export-json';
    const cssBtn = button('CSS', () => handlers.onExport?.('css'), total === 0);
    cssBtn.dataset.role = 'export-css';
    actions.append(jsonBtn, cssBtn);
  }
  actions.append(button('전체 되돌리기', () => handlers.onRevertAll(), disabled || total === 0));
  const titleWrap = document.createElement('span');
  titleWrap.append(`변경 내역 ${total}건`);
  if (statusText !== null) {
    const badge = document.createElement('span');
    badge.className = 'status-summary';
    badge.dataset.role = 'sent-status-summary';
    badge.textContent = statusText;
    titleWrap.append(badge);
  }
  head.append(titleWrap, actions);

  if (total === 0) {
    box.append(head);
    container.replaceChildren(box);
    return;
  }

  const conflictKeys = findBreakpointConflictKeys(log);
  const list = document.createElement('ul');
  for (const c of log) {
    const item = document.createElement('li');
    item.dataset.id = c.id;
    const body = document.createElement('div');
    body.className = 'body';
    const where = c.source
      ? `${formatSourceLocation(c.source)}${c.source.inherited ? ' (조상 위치)' : ''}${precisionSuffix(c.source.precision)}`
      : '소스 위치 없음 — 전송 제외';
    body.append(line(c.source ? 'path' : 'path warn', where));
    const diffLine = line('diff', `${c.property}: ${originalValue(c)} → ${c.after}`);
    if (c.pseudoState) {
      const badge = document.createElement('span');
      badge.className = 'badge pseudo';
      badge.textContent = c.pseudoState;
      diffLine.append(badge);
    }
    body.append(diffLine);
    if (originalValue(c) === c.after.trim()) body.append(line('muted', '같은 소스의 다른 요소는 원래 값과 다르게 편집되어 있음'));
    body.append(line('muted', c.selectorHint));
    if (c.viewport) body.append(line('muted', formatViewportLabel(c.viewport)));
    if (conflictKeys.has(conflictGroupKey(c))) {
      body.append(line('warn', '다른 구간 변경과 같은 속성 — 화면 미리보기는 마지막 적용값만 보임'));
    }
    if (c.stale) body.append(line('warn', '페이지 표시가 사라졌을 수 있음(새로고침·HMR·재활성화로 요소가 바뀜)'));
    item.append(body, button('되돌리기', () => handlers.onRevert(c.id), disabled));
    list.append(item);
  }
  for (const c of contentLog) {
    const item = document.createElement('li');
    item.dataset.id = c.id;
    item.dataset.kind = c.kind;
    const body = document.createElement('div');
    body.className = 'body';
    const where = c.source
      ? `${formatSourceLocation(c.source)}${c.source.inherited ? ' (조상 위치)' : ''}${precisionSuffix(c.source.precision)}`
      : '(위치 없음) — 전송 제외';
    body.append(line(c.source ? 'path' : 'path warn', where));
    if (c.kind === 'text') {
      const diffP = document.createElement('p');
      diffP.className = 'diff';
      for (const part of c.diff) {
        if (part.op === 'delete') {
          const del = document.createElement('del');
          del.className = 'diff-del';
          del.textContent = part.text;
          diffP.append(del);
        } else if (part.op === 'insert') {
          const ins = document.createElement('ins');
          ins.className = 'diff-ins';
          ins.textContent = part.text;
          diffP.append(ins);
        } else {
          diffP.append(document.createTextNode(part.text));
        }
      }
      body.append(diffP);
    } else {
      body.append(line('content-remove', `요소 삭제: <${c.tag}>${c.textPreview ? ` "${c.textPreview}"` : ''}`));
    }
    body.append(line('muted', c.selectorHint));
    if (c.viewport) body.append(line('muted', formatViewportLabel(c.viewport)));
    if (c.stale) body.append(line('warn', '페이지 표시가 사라졌을 수 있음(새로고침·HMR·재활성화로 요소가 바뀜)'));
    item.append(body, button('되돌리기', () => handlers.onRevertContent?.(c.id), disabled));
    list.append(item);
  }
  box.append(head, list);
  container.replaceChildren(box);
}

export const VERIFY_STATUS_LABELS: Record<VerifyStatus, string> = {
  match: '일치',
  mismatch: '불일치',
  unverifiable: '확인 불가',
};

/** 반영 확인 결과 목록(FR-5). 항목별로 위치·속성과 보낸 값·확인 값·판정을 보여준다. 비어 있으면 영역을 비운다. */
export function renderVerify(container: HTMLElement, items: readonly VerifyItem[]): void {
  if (items.length === 0) {
    container.replaceChildren();
    return;
  }
  const box = document.createElement('div');
  box.className = 'changes verify';

  const head = document.createElement('p');
  head.className = 'head';
  head.append(`반영 확인 ${items.length}건`);

  const list = document.createElement('ul');
  for (const item of items) {
    const entry = document.createElement('li');
    const body = document.createElement('div');
    body.className = 'body';
    const where = `${formatSourceLocation(item.info.source)}${item.info.source.inherited ? ' (조상 위치)' : ''}`;
    body.append(line('path', where));
    body.append(line('diff', `${item.property}: ${item.after}`));
    // 요소마다 확인 값이 다를 수 있어 서로 다른 값만 모아 보여준다. 확인 불가(빈 값)면 —.
    const actuals = [...new Set(item.elements.map((e) => e.actual).filter((value) => value !== ''))];
    body.append(line('diff', `확인 값: ${actuals.length > 0 ? actuals.join(', ') : '—'}`));
    body.append(line(item.status === 'match' ? 'ok' : item.status === 'mismatch' ? 'warn' : 'muted', VERIFY_STATUS_LABELS[item.status]));
    entry.append(body);
    list.append(entry);
  }
  box.append(head, list);
  container.replaceChildren(box);
}

export interface SelectionHighlight {
  set(el: Element | null): void;
  setMany(els: readonly Element[], anchor: Element | null): void;
  dispose(): void;
}

/**
 * 선택 요소의 지속 강조. hover 윤곽선(picker)과 다른 색·채움 없음으로 구분하며, 패널 Shadow root 안에만 그린다.
 * 편집·스크롤·레이아웃 변화에 따라가도록 선택 중에는 단일 rAF 루프에서 모든 강조 박스의 위치를 맞춘다(NFR-2).
 */
export function createSelectionHighlight(root: ShadowRoot): SelectionHighlight {
  const pool: HTMLDivElement[] = [];
  let entries: Array<{ el: Element; box: HTMLDivElement; last: string }> = [];
  let frame = 0;

  const draw = (): void => {
    frame = 0;
    if (entries.length === 0) return;
    for (const entry of entries) {
      if (!entry.el.isConnected) {
        entry.box.hidden = true;
        entry.last = '';
      } else {
        const r = entry.el.getBoundingClientRect();
        const next = `${r.left},${r.top},${r.width},${r.height}`;
        if (next !== entry.last) {
          entry.last = next;
          entry.box.style.left = `${r.left}px`;
          entry.box.style.top = `${r.top}px`;
          entry.box.style.width = `${r.width}px`;
          entry.box.style.height = `${r.height}px`;
        }
        entry.box.hidden = false;
      }
    }
    frame = requestAnimationFrame(draw);
  };

  const setMany = (els: readonly Element[], anchor: Element | null): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    entries = [];
    for (let i = 0; i < els.length; i += 1) {
      const el = els[i];
      let box = pool[i];
      if (!box) {
        box = document.createElement('div');
        box.hidden = true;
        root.append(box);
        pool.push(box);
      }
      box.className = el === anchor ? 'selected-outline' : 'selected-outline secondary';
      entries.push({ el, box, last: '' });
    }
    for (let i = els.length; i < pool.length; i += 1) {
      pool[i].hidden = true;
    }
    if (entries.length > 0) draw();
  };

  return {
    set(el) {
      setMany(el ? [el] : [], el);
    },
    setMany,
    dispose() {
      entries = [];
      cancelAnimationFrame(frame);
      frame = 0;
      for (const box of pool) box.remove();
      pool.length = 0;
    },
  };
}
