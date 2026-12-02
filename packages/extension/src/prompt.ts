import { formatSourceLocation, type ComponentRuntimeInfo, type InstanceCount } from '@domirror/shared';
import { changeKey, originalValue, type LocalChange } from './change-log.js';
import type { LocalContentChange } from './content-log.js';
import { parseTokenRef } from './css-tokens.js';
import { formatInstanceCount, formatRuntimeRef, ownerChainText, precisionSuffix } from './runtime-format.js';
import type { Located } from './source-locator.js';

// 패널의 "AI 프롬프트 복사"가 클립보드에 넣을 한국어 마크다운을 만든다(FR-2~FR-7).
// DOM·chrome·location에 의존하지 않는 순수 함수다. 선택 요소 정보는 호출 측이 계산해 넘긴다(NFR-4).

/** 변경 내역이 없을 때 복사할 선택 요소 정보(호출 측이 #selected에서 계산). */
export interface PromptSelection {
  hint: string;
  /** `locate(el)` 결과. null이면 위치 미확인(E-6). */
  located: Located | null;
  pageUrl: string;
  /** 플러그인 위치가 없을 때 얻은 런타임 컴포넌트 정보(FR-10). 없으면 기존 출력과 같다. */
  component?: ComponentRuntimeInfo | null;
  /** 요약·마스킹된 props(로컬 전용, INT-012 FR-7). */
  props?: string;
  instanceCount?: InstanceCount;
  /** 라이브러리 컴포넌트 위치 대신 사용처 위치를 쓴 경우 원래 컴포넌트 이름(INT-013 FR-3). */
  fallbackFrom?: string;
}

/** 프롬프트용 변경 항목. props는 메모리에만 있는 값이라 저장·전송되는 LocalChange와 분리한다(NFR-4·R-8). */
export interface PromptChange extends LocalChange {
  props?: string;
}

export type PromptInput =
  | { kind: 'changes'; changes: readonly PromptChange[]; contentChanges?: readonly LocalContentChange[] }
  | { kind: 'selection'; selection: PromptSelection };

/** 프롬프트에 적는 위치 값. `LocalChange.source`와 같은 모양이다. */
type PromptSource = NonNullable<LocalChange['source']>;

/** 마크다운 인라인 코드. 값에 든 가장 긴 연속 백틱보다 1개 긴 펜스를 쓴다(E-2). */
function inlineCode(value: string): string {
  // 여러 줄 값은 목록 항목을 깨뜨리므로 한 줄로 눌러 적는다.
  const flat = value.replace(/\r?\n/g, ' ');
  let longest = 0;
  for (const run of flat.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  // 백틱이 없으면 1개, 있으면 그 연속 길이+1개라 값 안의 백틱과 겹치지 않는다(spec §6 초안 형식 유지).
  const fence = '`'.repeat(longest + 1);
  // 값이 백틱으로 시작·끝나면 펜스와 붙어 마크다운이 깨지므로 양쪽에 공백을 둔다(E-2).
  const pad = flat.startsWith('`') || flat.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${flat}${pad}${fence}`;
}

// 경로는 `source.file`을 그대로 쓴다(절대 경로·홈 경로 조합 금지, NFR-2).
function where(source: PromptSource | null): string {
  if (!source) return '위치 미확인';
  const path = inlineCode(formatSourceLocation(source));
  // 런타임 위치면 정확도를 백틱 밖에 덧붙인다(INT-013 FR-9). 플러그인 위치는 출력 불변.
  return `${source.inherited ? `${path} (조상 위치)` : path}${precisionSuffix(source.precision)}`;
}

/** 이름·정의 위치·호출부 위치·계층 줄(FR-10). 정확도가 낮으면 `라인 미확인`이 붙는다(FR-5). */
function componentLines(component: ComponentRuntimeInfo | null | undefined, fallbackFrom?: string): string[] {
  if (!component) return [];
  const parts: string[] = [];
  if (component.definition) parts.push(`정의: ${inlineCode(formatRuntimeRef(component.definition))}`);
  if (component.callSite) parts.push(`호출부: ${inlineCode(formatRuntimeRef(component.callSite))}`);
  const lines = [parts.length > 0 ? `- 컴포넌트: ${component.name} (${parts.join(' / ')})` : `- 컴포넌트: ${component.name}`];
  // 라이브러리 위치 대신 사용처 위치를 적었음을 밝힌다(INT-013 FR-3).
  if (fallbackFrom !== undefined) {
    lines.push(`- 위치 폴백: 라이브러리 컴포넌트 ${inlineCode(fallbackFrom)} → 사용처 위치(가장 가까운 프로젝트 컴포넌트)`);
  }
  const owners = ownerChainText(component.owners);
  if (owners !== null) lines.push(`- 계층: ${owners}`);
  return lines;
}

/** props·인스턴스 줄(INT-012 FR-7). 값이 없으면 줄을 만들지 않는다. */
function contextLines(props: string | undefined, instanceCount: InstanceCount | undefined): string[] {
  const lines: string[] = [];
  if (props !== undefined) lines.push(`- props: ${props}`);
  if (instanceCount) lines.push(`- 인스턴스: ${formatInstanceCount(instanceCount)}(같은 컴포넌트, 수정 시 함께 바뀜)`);
  return lines;
}

/** props 줄이 있을 때만 자가 점검에 붙이는 항목(INT-012 FR-12, 문구 확정). */
const PROPS_CHECK_ITEM = '- [ ] 변경 스타일이 props(variant·size·className 등) 조건부인지 확인하고 해당 분기만 수정할지 판단했다.';
/** 토큰 변경이 1건 이상일 때만 자가 점검에 붙이는 항목(INT-018 FR-9). */
const TOKEN_CHECK_ITEM = '- [ ] 토큰이 표기된 변경은 리터럴 해석값이 아니라 토큰(`var(--x)`)으로 소스에 반영했다.';
/** 뷰포트가 표기된 스타일 변경이 1건 이상일 때만 자가 점검에 붙이는 항목(INT-022). */
const VIEWPORT_CHECK_ITEM =
  '- [ ] `뷰포트`가 표기된 스타일 변경은 전역 대신 해당 구간 미디어 쿼리(프로젝트 브레이크포인트 기준)에 반영할지 판단했다.';
/** 의사 상태가 표기된 스타일 변경이 1건 이상일 때만 자가 점검에 붙이는 항목(INT-024 FR-8). */
const PSEUDO_STATE_CHECK_ITEM =
  '- [ ] `의사 상태`가 표기된 변경은 기본 규칙이 아닌 해당 의사 클래스 규칙(`:hover`·`:focus`·`:focus-visible`·`:active`)에 반영했다.';
/** 외부 라이브러리(node_modules) 출처 변경이 1건 이상일 때만 자가 점검에 붙이는 항목. */
const EXTERNAL_OVERRIDE_CHECK_ITEM =
  '- [ ] 외부 라이브러리(`node_modules`) 출처 변경은 `node_modules` 원본을 수정하지 않고 프로젝트 내부 CSS override(`@layer` 최후순위 또는 엔트리 마지막 import)로 반영했다.';

/** 새 값: 값 삭제(빈 문자열)는 `(빈 값)`으로, 토큰 변경은 토큰 이름·해석값을 함께 표기한다(E-3·INT-018 FR-9). */
function valueText(c: Pick<LocalChange, 'after' | 'token'>): string {
  if (c.after.trim() === '') return '(빈 값)';
  if (!c.token) return inlineCode(c.after);
  const resolved = c.token.value.trim() ? inlineCode(c.token.value.trim()) : '(미정의)';
  return `${inlineCode(c.after)} (토큰 ${inlineCode(c.token.name)}, 현재 해석값 ${resolved})`;
}

/** 이전 값: 작성 원문이 없으면 계산값 표시를, 순수 토큰 참조면 토큰 이름을 덧붙인다(FR-5·INT-018 FR-9). */
function beforeText(c: LocalChange): string {
  const value = inlineCode(originalValue(c));
  if (c.before.authored === null) return `${value} (계산값)`;
  const tokenName = parseTokenRef(c.before.authored);
  return tokenName !== null ? `${value} (토큰 ${inlineCode(tokenName)})` : value;
}

/** 프롬프트 말미의 자가 점검·반영 확인 섹션. 항목이 있을 때만 붙인다(FR-1·FR-3, D-S1). */
function changesFooter(
  count: number,
  propsCheck = false,
  tokenCheck = false,
  viewportCheck = false,
  pseudoStateCheck = false,
  externalOriginCheck = false,
): string[] {
  return [
    '',
    '## 자가 점검',
    `- [ ] 위 ${count}개 항목이 가리키는 선언에서 바꾼 것은 해당 속성뿐이다(다른 속성·요소 변경 0건).`,
    '- [ ] 각 항목의 새 값이 화면에 적용된 값(`after`)과 같다(`#fff`와 `rgb()`처럼 표기가 다른 값은 정규화해 비교).',
    '- [ ] 요청과 무관한 파일·포맷·네이밍 변경이 0건이다(`git diff`로 확인).',
    ...(propsCheck ? [PROPS_CHECK_ITEM] : []),
    ...(tokenCheck ? [TOKEN_CHECK_ITEM] : []),
    ...(viewportCheck ? [VIEWPORT_CHECK_ITEM] : []),
    ...(pseudoStateCheck ? [PSEUDO_STATE_CHECK_ITEM] : []),
    ...(externalOriginCheck ? [EXTERNAL_OVERRIDE_CHECK_ITEM] : []),
    '',
    '## 반영 확인',
    '- 브라우저 확인 도구가 있으면(예: chrome-devtools-mcp): 이 익스텐션이 설치되지 않은 별도 브라우저에서 위에 적힌 페이지 URL을 새로 열고, 각 항목 요소의 계산값을 `after`와 비교해 어긋난 항목을 보고해 주세요.',
    '- 편집한 탭에는 보낸 값이 인라인 `!important`로 남아 있어, 같은 탭에서 비교하면 반영에 실패해도 일치로 보입니다.',
    '- 브라우저 확인 도구가 없으면: 페이지를 새로고침한 뒤 각 항목이 요청대로 바뀌었는지 사용자가 직접 확인하도록 안내해 주세요.',
  ];
}

/** 선택 모드 말미 섹션. 선택 모드에는 `after`가 없어 값 비교 문구를 쓰지 않는다(FR-2·FR-4, D-S4). */
function selectionFooter(propsCheck = false): string[] {
  return [
    '',
    '## 자가 점검',
    '- [ ] 선택한 요소에 해당하는 코드만 수정했다(다른 요소·속성 변경 0건).',
    '- [ ] 바꾼 값이 요청한 변경과 같다(값 표기·단위 차이는 요청 기준으로 맞췄다).',
    '- [ ] 요청과 무관한 파일·포맷·네이밍 변경이 0건이다(`git diff`로 확인).',
    ...(propsCheck ? [PROPS_CHECK_ITEM] : []),
    '',
    '## 반영 확인',
    '- 브라우저 확인 도구가 있으면(예: chrome-devtools-mcp): 이 익스텐션이 설치되지 않은 별도 브라우저에서 위에 적힌 페이지 URL을 새로 열어, 화면이 요청대로 바뀌었는지 확인해 주세요.',
    '- 편집한 탭에는 보낸 값이 인라인 `!important`로 남아 있어, 같은 탭에서 비교하면 반영에 실패해도 일치로 보입니다.',
    '- 브라우저 확인 도구가 없으면: 페이지를 새로고침한 뒤 요청한 변경이 화면에 반영되었는지 사용자가 직접 확인하도록 안내해 주세요.',
  ];
}

/** 텍스트 변경 시 출처 확인 안내(INT-019 FR-13). */
const CONTENT_SOURCE_NOTE = '텍스트는 props·i18n 리소스·상수에서 올 수 있으므로 출처를 확인해 반영해 주세요.';

function changesPrompt(
  changes: readonly PromptChange[],
  contentChanges: readonly LocalContentChange[] = [],
): string {
  const lines = [
    '# 화면 스타일 변경 반영 요청',
    '',
    '아래 CSS 변경을 소스 코드에 반영해 주세요.',
    '',
    '- 위치는 Vite 루트 기준 상대 경로(`파일:줄:열`)이며 요소 여는 태그 `<`를 가리킵니다.',
    '- 편집 후 소스가 바뀌어 줄이 어긋났을 수 있습니다. `요소`와 `이전 값`으로 대조한 뒤 반영하세요.',
  ];
  const allSources = [...changes.map((c) => c.source), ...contentChanges.map((c) => c.source)];
  // 조건부 안내는 해당 항목이 있을 때만 넣는다(FR-6·AC-2).
  if (allSources.some((s) => s?.inherited === true)) {
    lines.push('- `(조상 위치)`는 해당 요소에 위치 표시가 없어 가장 가까운 조상 요소의 위치를 적은 것입니다.');
  }
  if (allSources.some((s) => s === null)) {
    lines.push('- `위치 미확인` 항목은 `요소` 요약과 값으로 소스를 직접 찾아 주세요.');
  }
  if (allSources.some((s) => s?.precision !== undefined)) {
    lines.push(
      '- `(React 런타임 위치)`·`(라인 미확인)` 항목은 빌드 플러그인 없이 React 런타임에서 얻은 위치입니다. `(라인 미확인)`은 줄이 수십 행 어긋날 수 있으니 파일·컴포넌트 이름과 `요소`로 확인한 뒤 반영하세요.',
    );
  }
  const hasStyleViewport = changes.some((c) => c.viewport !== undefined);
  if (hasStyleViewport) {
    lines.push(
      '- `뷰포트`는 변경 기록 시점의 화면 폭(`window.innerWidth`)과 기본 구간(`mobile` <768 / `tablet` <1024 / `desktop`)입니다. 전역 스타일 대신 해당 구간 미디어 쿼리에 반영할지 판단하세요(768/1024는 기본값이며 프로젝트의 실제 브레이크포인트가 우선입니다).',
    );
  }
  const hasPseudoState = changes.some((c) => c.pseudoState !== undefined);
  if (hasPseudoState) {
    lines.push(
      '- `의사 상태`가 표기된 항목은 기본 스타일이 아니라 해당 의사 클래스 규칙(`:hover`·`:focus`·`:focus-visible`·`:active`)에 반영하세요.',
    );
  }
  const hasExternalOrigin = allSources.some((s) => s?.origin === 'node_modules');
  if (hasExternalOrigin) {
    lines.push(
      '- `외부 라이브러리(node_modules)` 출처 항목은 `node_modules` 원본을 수정하지 말고 프로젝트 내부 CSS override로 반영하세요.',
    );
  }
  const hasCssContext = changes.some((c) => c.cssContext !== undefined);
  if (hasCssContext) {
    lines.push(
      '- `CSS @layer`가 표기된 항목은 문서 레이어 순서를 고려해 기존 `@layer` 최후순위(`domirror-override`) 또는 unlayered 승리 시 엔트리 마지막 unlayered override 파일에 배치하세요.',
    );
  }
  const allUrls = [...changes.map((c) => c.pageUrl), ...contentChanges.map((c) => c.pageUrl)];
  const urls = new Set(allUrls);
  // 모두 같은 페이지면 머리에 1번만, 다르면 항목마다 적는다(FR-7).
  const commonUrl = urls.size === 1 ? allUrls[0] : null;
  if (commonUrl !== null) lines.push(`- 페이지: ${commonUrl}`);

  // 순서는 내역 순서를 따르고 병합·중복 제거를 하지 않는다(FR-2·E-8).
  for (const [index, c] of changes.entries()) {
    const heading = c.pseudoState ? `### ${index + 1}. \`${c.property}\` (${c.pseudoState})` : `### ${index + 1}. \`${c.property}\``;
    const extraLines: string[] = [];
    if (c.source?.origin === 'node_modules') {
      const pkgText = c.source.externalPackage ? `, 패키지 ${inlineCode(c.source.externalPackage)}` : '';
      extraLines.push(`- 출처: 외부 라이브러리 (\`node_modules\`${pkgText}) — 원본 수정 금지, 내부 CSS override 적용`);
    }
    if (c.cssContext) {
      const layerList = c.cssContext.documentLayers.length > 0 ? c.cssContext.documentLayers.join(', ') : '(없음)';
      const winningText = c.cssContext.winningUnlayered
        ? 'unlayered'
        : c.cssContext.winningLayer !== null
          ? inlineCode(c.cssContext.winningLayer)
          : 'layered';
      const impText = c.cssContext.winningImportant ? ' (!important)' : '';
      extraLines.push(`- CSS @layer: 문서 레이어 [${layerList}] / 승리 규칙: ${winningText}${impText}`);
    }
    lines.push(
      '',
      heading,
      `- 위치: ${where(c.source)}`,
      ...extraLines,
      ...componentLines(c.component, c.fallbackFrom),
      ...contextLines(c.props, c.instanceCount),
      `- 요소: ${inlineCode(c.selectorHint)}`,
      ...(c.pseudoState ? [`- 의사 상태: ${inlineCode(c.pseudoState)}`] : []),
      `- 이전 값: ${beforeText(c)}`,
      `- 새 값: ${valueText(c)}`,
    );
    if (c.viewport) lines.push(`- 뷰포트: ${c.viewport.breakpoint} (${c.viewport.width}px)`);
    if (c.stale) lines.push('- 주의: 페이지 표시가 바뀌었을 수 있음. 새로고침·HMR로 요소가 교체되었을 수 있습니다.');
    if (commonUrl === null) lines.push(`- 페이지: ${c.pageUrl}`);
  }

  if (contentChanges.length > 0) {
    lines.push('', '## 텍스트·요소 삭제 변경', '', CONTENT_SOURCE_NOTE);
    for (const [index, c] of contentChanges.entries()) {
      const loc = c.source ? where(c.source) : '(위치 없음)';
      if (c.kind === 'text') {
        lines.push(
          '',
          `### ${index + 1}. 텍스트 변경`,
          `- 위치: ${loc}`,
          ...componentLines(c.component, c.fallbackFrom),
          `- 요소: ${inlineCode(c.selectorHint)}`,
          `- 이전 텍스트: ${inlineCode(c.before)}`,
          `- 새 텍스트: ${c.after.trim() === '' ? '(빈 값)' : inlineCode(c.after)}`,
        );
      } else {
        const target = c.textPreview ? `<${c.tag}> "${c.textPreview}"` : `<${c.tag}>`;
        lines.push(
          '',
          `### ${index + 1}. 요소 삭제`,
          `- 위치: ${loc}`,
          ...componentLines(c.component, c.fallbackFrom),
          `- 요소: ${inlineCode(c.selectorHint)}`,
          `- 삭제 대상: ${target}`,
        );
      }
      if (c.viewport) lines.push(`- 뷰포트: ${c.viewport.breakpoint} (${c.viewport.width}px)`);
      if (c.stale) lines.push('- 주의: 페이지 표시가 바뀌었을 수 있음. 새로고침·HMR로 요소가 교체되었을 수 있습니다.');
      if (commonUrl === null) lines.push(`- 페이지: ${c.pageUrl}`);
    }
  }

  // 자가 점검·반영 확인은 항목이 있을 때만 붙인다(FR-5·E-1).
  // props 줄이 1개 이상이면 props 조건부 자가 점검 항목을 1번만 붙인다(INT-012 FR-12·E-16).
  const totalCount = changes.length + contentChanges.length;
  if (totalCount > 0) {
    lines.push(
      ...changesFooter(
        totalCount,
        changes.some((c) => c.props !== undefined),
        changes.some((c) => c.token !== undefined),
        hasStyleViewport,
        hasPseudoState,
        hasExternalOrigin,
      ),
    );
  }
  return lines.join('\n');
}

function selectionPrompt(selection: PromptSelection): string {
  const { located, hint, pageUrl } = selection;
  const source: PromptSource | null = located ? { ...located.location, inherited: located.inherited } : null;
  // 위치가 없으면 경로 안내를 붙이지 않는다(E-6).
  const location = source ? `${where(source)} (Vite 루트 기준 상대 경로, 여는 태그 \`<\` 위치)` : where(null);
  return [
    '# 화면 요소 위치',
    '',
    '아래 요소에 대한 수정 요청을 이어서 적겠습니다. 소스에서 이 요소를 찾아 요청을 반영해 주세요.',
    '',
    `- 위치: ${location}`,
    ...componentLines(selection.component, selection.fallbackFrom),
    ...contextLines(selection.props, selection.instanceCount),
    `- 요소: ${inlineCode(hint)}`,
    `- 페이지: ${pageUrl}`,
    ...selectionFooter(selection.props !== undefined),
  ].join('\n');
}

/** 변경 내역 복사 입력(FR-12). 내역이 0건이면 null. props는 changeKey로 붙인다(메모리 전용). */
export function changesPromptInput(
  log: readonly LocalChange[],
  propsByKey: ReadonlyMap<string, string>,
  contentLog: readonly LocalContentChange[] = [],
): PromptInput | null {
  if (log.length === 0 && contentLog.length === 0) return null;
  return {
    kind: 'changes',
    changes: log.map((c) => {
      const props = propsByKey.get(changeKey(c));
      return props === undefined ? c : { ...c, props };
    }),
    ...(contentLog.length > 0 ? { contentChanges: contentLog } : {}),
  };
}

/** 복사 성공 상태 문구(FR-13). 위치 미확인 N건은 changes 모드에만 적는다. */
export function copyStatusText(input: PromptInput): string {
  if (input.kind === 'selection') return '프롬프트를 복사했습니다: 선택 요소 위치';
  const content = input.contentChanges ?? [];
  const total = input.changes.length + content.length;
  const missing =
    input.changes.filter((c) => c.source === null).length + content.filter((c) => c.source === null).length;
  return `프롬프트를 복사했습니다: 변경 ${total}건(위치 미확인 ${missing}건)`;
}

/** 한국어 마크다운 구현 프롬프트(FR-2~FR-7). 빈 내역이어도 머리만 돌려준다. */
export function buildPrompt(input: PromptInput): string {
  if (input.kind === 'selection') return selectionPrompt(input.selection);
  return changesPrompt(input.changes, input.contentChanges);
}
