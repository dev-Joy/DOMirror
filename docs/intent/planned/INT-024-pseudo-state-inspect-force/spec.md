# Spec: 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집
- Intent: [INT-024](intent.md) | Status: planned | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:35:54+09:00

## 1. 개요
- **배경 및 원 요구**: designmode.app v2.2.0 "inspect pseudo-states"(hover·focus·focus-visible·active 강제 미리보기) 비교 후 사용자가 선택한 기능(`INT-024`)으로, 피커 클릭 시 의사 상태가 사라져 조회·편집할 수 없던 불편과 현재 CSS 읽기가 의사 클래스 선택자 규칙을 `matches()` 실패로 건너뛰는 한계를 해결한다.
- **확정 접근 방식**: `intent.md` 미해결 질문에서 확정된 **방식 ②(의사 클래스 규칙을 임시 클래스로 복제 주입)**를 채택한다. `chrome.debugger` / CDP `CSS.forcePseudoState`를 사용하지 않으므로 익스텐션 manifest 권한 추가나 Chrome 디버거 경고 배너가 발생하지 않으며, 크로스 오리진 스타일시트 등으로 읽을 수 없는 규칙은 패널에 안내한다.
- **목표 결과**:
  1. 선택 요소에 `:hover`·`:focus`·`:focus-visible`·`:active` 상태를 패널에서 켜고 끌 수 있고, 켠 상태의 스타일이 화면에 유지된다.
  2. 상태를 켠 동안 패널에 해당 상태 규칙의 작성값·계산값이 표시되고 편집·미리보기·되돌리기가 동작한다.
  3. 상태별 편집은 변경 내역·AI 프롬프트·MCP 응답에 상태 이름이 함께 기록되어 에이전트가 해당 의사 클래스 규칙에 반영한다.
- **인계 지시 반영**: 방식 ② 확정 결과에 따라 §5(비기능 요구사항) 최상단에 manifest 권한 무변경 및 보안 영향을 명시한다.

## 2. 범위 (In-scope / Out-of-scope)

### In-scope
- 지원 의사 상태 4종: `:hover`, `:focus`, `:focus-visible`, `:active` (단일 선택 요소 대상, 한 번에 1개 상태 활성화·전환·해제).
- 같은 출처 스타일시트(`document.styleSheets` + `document.adoptedStyleSheets`, `@media`/`@supports`/`@import`/중첩 `CSSGroupingRule` 포함)에서 대상 의사 클래스 규칙 매칭·특이도 계산·작성값 조회.
- 매칭된 의사 클래스 규칙을 DOMirror 전용 임시 속성/클래스 선택자로 복제한 `<style>` 주입을 통한 상태 강제 미리보기.
- 크로스 오리진 스타일시트(`SecurityError`) 누락 건수 집계 및 패널 경고 안내.
- 상태 활성 중 속성 편집 미리보기(기본 상태 비오염), 개별/전체 되돌리기, 모든 종료·전환 경로에서의 임시 속성/클래스 및 `<style>` 완전 정리.
- 공유 타입(`@domirror/shared`), 서버 Zod 스키마 및 MCP `list_pending_changes`(`@domirror/server`), 확장 변경 로그(`changeKey`·`LocalChange`)·패널 변경 내역·AI 프롬프트(`@domirror/extension`)에 선택 필드 `pseudoState` 추가.
- `verify.ts` 전송 후 자동 검증에서 `pseudoState` 변경 항목 경계 처리.
- 단위·통합 테스트 보강 및 `README.md` 사용법·알려진 한계 갱신.

### Out-of-scope
- `chrome.debugger` / CDP `CSS.forcePseudoState` 연동 및 `manifest.json` `debugger` 권한 추가(폐기 대안 ①).
- 조회만 지원하고 강제 미리보기를 제공하지 않는 방식(폐기 대안 ③).
- `@starting-style`, 스크롤 타임라인 등 Motion 편집.
- `:visited`, `:has()`, `:focus-within`, `:checked`, `:disabled` 등 4종 외 기타 의사 클래스 및 의사 요소(`::before`/`::after`) 편집.
- 다중 선택 요소에 대한 동시 의사 상태 강제(다중 선택 진입 시 활성 의사 상태는 자동 해제).
- 조상 요소의 의사 상태 전파 규칙(예: `.card:hover .title`에서 `.title` 선택 시) 강제.
- 크로스 오리진(CORS 미허용 외부 출처) 스타일시트 규칙 우회 읽기.
- `verify.ts`에서 의사 상태 변경 항목의 실제 페이지 반영 여부 자동 계산값 비교.

### 전제
- 대상 요소의 상태별 스타일이 페이지 CSS 규칙(같은 출처 스타일시트 또는 `adoptedStyleSheets`)으로 정의되어 있다.

## 3. 영향 시스템 · 모듈 · 데이터

### 수정 대상 모듈 (`zAgent-researcher` ±0행 검증 완료)
| 패키지 / 파일 | 참조 심볼 · 라인 | 변경 요약 |
| :--- | :--- | :--- |
| `packages/shared/src/types.ts` | `StyleChange` (`:39-63`), `PendingChange` (`:71`), `StyleChangeInput` (`:73`), `PostChangesRequest` (`:75-77`), `ContentToWorkerMessage` (`:90-95`) | `PseudoState` 타입 정의 및 `StyleChange.pseudoState?: PseudoState` 추가(공통 자산 인덱스 `docs/code-asset-index/COMPONENTS.md` 기존 타입 확장 재사용) |
| `packages/shared/src/constants.ts` · `index.ts` | `constants.ts:1-18`, `index.ts:1-4` | `PSEUDO_STATES` 상수 배열 정의 및 재수출 |
| `packages/server/src/schema.ts` | `StyleChangeInputSchema` (`:66-81`, 선택 필드 `:78-80`), `StyleChangeSchema` (`:83-85`), `PendingChangeSchema` (`:93-95`), `PostChangesRequestSchema` (`:97-99`) | `PseudoStateSchema` 추가 및 `StyleChangeInputSchema` 선택 필드로 등록 |
| `packages/server/src/mcp.ts` | `list_pending_changes` (`:30-47`, `description` `:34-42`, `outputSchema` `:43`) | `pseudoState` 필드가 있을 때 해당 의사 클래스 규칙에 반영하도록 도구 설명 보강 |
| `packages/extension/src/css-read.ts` | `LEGACY_PSEUDO_ELEMENTS` (`:23`), `splitSelectorList` (`:27-51`), `specificity` (`:92-145`, `:120-121`), `outranks` (`:147-151`), `pickAuthored` (`:154-161`), `matchedSpecificity` (`:164-178`, `:169-173`), `mediaMatches` (`:180-182`), `readRules` (`:184-191`), `collectRulesForProperties` (`:194-246`), `readAuthoredMap` (`:249-269`), `readBefore` (`:272-277`) | 의사 클래스 선택자 분해·매칭, 상태별 규칙 수집(원본 선언·우선순위 포함), `readRules` `SecurityError` 누락 시트 카운트 집계 |
| `packages/extension/src/pseudo-state.ts` *(신규)* | - | 임시 속성/클래스 부여·제거, 매칭 의사 규칙 복제 `<style>` 주입, 상태별 편집 오버라이드 `<style>` 관리, 완전 정리(`clearAll`) 캡슐화 |
| `packages/extension/src/applier.ts` | `AppliedStyles` (`:78-219`, `#byKey` `:79`, `apply` `:96-117`, `revert` `:120-125`, `markSent` `:140-154`, `releaseSent` `:166-189`, `pruneDetached` `:195-206`, `restoreAll` `:209-218`) | 기본 상태 인라인 `!important`와 상태 활성 중 상태별 편집 미리보기 간 충돌 시 기본 인라인 일시 유예·복원 지원 |
| `packages/extension/src/change-log.ts` | `LocalChange` (`:9-18`), `changeKey` (`:25-29`), `recordChange` (`:42-57`), `sendable` (`:64-72`), `settleSent` (`:81-91`), `mergeLoaded` (`:104-126`), `restoreStale` (`:138-152`), `isLocalChange` (`:154-169`) | `LocalChange.pseudoState?: PseudoState` 추가, `changeKey`에 `pseudoState` 포함, `isLocalChange` 검증 확장 |
| `packages/extension/src/edit-tracker.ts` | `EditTracker` (`:12-83`: `edit` `:22-26`, `revert` `:29-35`, `revertAll` `:38-42`, `beginSend` `:45-49`, `endSend` `:52-57`, `verifySent` `:65-68`, `pruneDetached` `:76-78`, `restoreAll` `:80-82`) | `pseudoState` 유무에 따라 기본 인라인 경로와 상태별 오버라이드 경로 분기·복원 |
| `packages/extension/src/verify.ts` | `measureReleased` (`:72-103`) | `pseudoState`가 있는 변경 항목은 기본 상태 `getComputedStyle` 비교 대상에서 제외 |
| `packages/extension/src/panel.ts` | `LocationView` (`:24-48`), `LocationHandlers` (`:50-53`), `LOCATION_CSS` (`:55-85`), `renderLocation` (`:166-239`, `.multi-bar` `:204-236`, `line('warn', ...)` `:173,193,200,235`), `EDITOR_CSS` (`:241-369`), `EditorOptions` (`:385-392`), `renderEditor` (`:395-665`), `renderChanges` (`:683-758`, `:712`), `renderVerify` (`:767-796`) | 의사 상태 4종 토글 바, 누락 스타일시트 경고 표시, 상태 활성 표시, 변경 내역 상태 배지 렌더링 |
| `packages/extension/src/content.ts` | `createPanel` (`:316-700`), `EditSession` (`:713-1670`: `select` `:877-891`, `blocked` `:893-910`, `toggle` `:913-928`, `selectMatching` `:931-967`, `dispose` `:1236-1251`, `#edit` `:1253-1330`, `readBefore` `:1310`, `#revert` `:1406-1418`, `#revertAll` `:1431-1440`, `#checkDetached` `:1443-1458`, `#renderEditor` `:1485-1518`, `#renderChanges` `:1520-1532`), `deactivate` (`:1834-1857`) | 상태 토글 핸들러 연결, 상태 활성 중 작성값/계산값 조회, 편집 시 `pseudoState` 기록, 모든 전환·종료 경로에서 상태 해제 및 DOM 정리 |
| `packages/extension/src/prompt.ts` | `PromptChange` (`:27-29`), `changesPrompt` (`:142-232`, `:174-187`), `changesPromptInput` (`:254-268`) | 상태별 변경 항목에 의사 상태 이름 표기 및 의사 클래스 규칙 반영 지시 문구 포함 |
| 테스트 · 문서 | `packages/extension/test/*`, `packages/server/test/http.integration.test.ts`, `README.md` (`:140-156`, `:261-286`, `:305-324+`) | 단위·통합 테스트 추가, 사용법 및 크로스 오리진·조상 전파 등 알려진 한계 문서화 |

### 수정 불필요 확인 모듈
- `packages/extension/manifest.json:1-9` (`permissions: ["activeTab", "scripting", "storage"]`, `host_permissions: ["http://127.0.0.1/*"]` 그대로 유지).
- `packages/extension/src/service-worker.ts:1-55`, `message-guard.ts:4-13`, `relay.ts:80-86` (변경 배열을 구조 그대로 중계).
- `packages/server/src/store.ts:4-38`, `packages/server/src/http.ts:92-100` (`StyleChangeInputSchema` 통과 데이터를 그대로 보관).

## 4. 기능 요구사항 (FR-n)
- **FR-1 (패널 의사 상태 토글 UI)**: 단일 요소가 선택되면 패널에 `:hover`·`:focus`·`:focus-visible`·`:active` 4개 토글 버튼을 렌더링한다. 비활성 버튼 클릭 시 해당 상태를 켜고, 이미 활성인 버튼 재클릭 시 기본 상태로 복귀하며, 다른 상태 버튼 클릭 시 이전 상태를 해제하고 새 상태로 전환한다. 다중 선택(`count > 1`) 상태에서는 토글 바를 비활성화하고 단일 선택에서만 지원됨을 안내한다.
- **FR-2 (의사 클래스 선택자 매칭 및 규칙 수집)**: `css-read.ts`는 활성 `pseudoState`가 주어지면 `document.styleSheets`와 `document.adoptedStyleSheets`(및 Shadow DOM 요소인 경우 해당 `ShadowRoot.styleSheets`/`adoptedStyleSheets`)의 `CSSStyleRule`·`CSSMediaRule`·`CSSSupportsRule`·`CSSImportRule`·중첩 `CSSGroupingRule`을 순회한다. 선택자 목록(`splitSelectorList`)의 각 선택자에서 대상 요소에 부착된 해당 `pseudoState` 토큰을 제거한 베이스 선택자로 `el.matches()`를 평가하고, 매칭된 규칙의 선언(속성·값·`!important` 여부)과 `specificity`/`outranks` 순서를 보존해 수집한다.
- **FR-3 (임시 속성/클래스 기반 상태 강제 미리보기)**: 상태 활성화 시 선택 요소에 DOMirror 전용 임시 속성(예: `data-domirror-pseudo-target="<token>"`)을 부여하고, FR-2에서 수집한 매칭 규칙 선언을 해당 임시 속성 선택자(`[data-domirror-pseudo-target="<token>"]`)로 복제한 `<style data-domirror-pseudo-mirror>` 요소를 주입한다. 포인터 이탈이나 포커스 해제 이후에도 선택 요소가 해당 상태의 시각 스타일을 유지해야 한다.
- **FR-4 (크로스 오리진 스타일시트 누락 카운트 및 패널 안내)**: `readRules()` 호출 시 `SecurityError`로 `null`이 반환된 스타일시트 수를 집계한다. 상태 활성 중 누락 건수가 1건 이상이면 패널 경고 영역(`line('warn', ...)`)에 누락 건수와 외부 출처 스타일시트 규칙 미포함 사유를 표시한다.
- **FR-5 (상태 활성 중 조회 및 상태별 편집 미리보기)**:
  - 상태 활성 중 `#renderEditor`는 해당 상태의 작성값(상태 규칙 우선, 미정의 속성은 기본 작성값 폴백)과 강제 상태가 반영된 `getComputedStyle(el)` 계산값을 표시한다.
  - 상태 활성 중 속성을 편집하면 `readBefore`는 상태 활성 시점의 기존 작성값/계산값을 기록하고, 화면 미리보기는 기본 상태 인라인 스타일을 오염시키지 않는 전용 `<style data-domirror-pseudo-edit>` 오버라이드 규칙으로 적용한다.
  - 동일 요소·동일 속성에 기본 상태 인라인 `!important` 편집값이 이미 존재할 때, 상태 활성 중에는 상태별 편집값이 우선 표시되도록 기본 인라인 해당 속성을 일시 유예하고 상태 해제 시 기본 편집값으로 복원한다.
- **FR-6 (상태별 변경 기록 분리)**: `change-log.ts`의 `LocalChange`에 `pseudoState?: PseudoState`를 추가하고 `changeKey()`가 `pseudoState`를 포함하도록 확장한다(`pseudoState`가 `undefined`이면 기존 키와 100% 동일). 같은 요소·같은 속성의 기본 상태 편집과 `:hover` 편집은 독립 항목으로 저장·병합·전송된다.
- **FR-7 (되돌리기 및 완전한 상태 정리)**:
  - 상태별 변경 항목 개별 되돌리기 시 상태 오버라이드 `<style>`에서 해당 속성 선언만 제거해 원래 상태 규칙(FR-3)으로 되돌린다. 전체 되돌리기 시 기본 편집과 상태별 편집을 모두 원복한다.
  - 상태 토글 해제, 다른 요소 선택(`select`), 선택 차단/해제(`blocked`), 다중 선택 전환(`toggle`/`selectMatching`), 요소 DOM 이탈(`#checkDetached`), 세션 종료(`dispose`/`deactivate`) 시 임시 속성 및 주입 `<style>` 요소를 DOM에서 완전히 제거한다.
- **FR-8 (공유 타입·서버 스키마·MCP·패널·프롬프트 전파)**:
  - `packages/shared/src/types.ts`의 `StyleChange`와 `packages/server/src/schema.ts`의 `StyleChangeInputSchema`에 선택 필드 `pseudoState`를 추가한다.
  - `packages/server/src/mcp.ts`의 `list_pending_changes` 설명에 `pseudoState`가 존재하면 해당 의사 클래스 규칙(예: `:hover`, `:focus-visible`)에 반영하도록 안내를 추가한다.
  - `packages/extension/src/panel.ts`의 `renderChanges`는 `pseudoState`가 있는 항목에 상태 배지(예: `:hover`)를 표시한다.
  - `packages/extension/src/prompt.ts`의 `changesPrompt`는 `pseudoState`가 있는 항목에 상태 이름을 포함해 직렬화한다.
- **FR-9 (전송 후 자동 검증 `verify.ts` 경계)**: `verify.ts`의 `measureReleased`는 `pseudoState`가 설정된 변경 항목을 기본 상태 `getComputedStyle` 비교 대상에서 제외하여 거짓 미반영 오탐을 방지한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (권한 및 보안 — 인계 지시 최우선 명시)**: `packages/extension/manifest.json`의 권한(`"permissions": ["activeTab", "scripting", "storage"]`, `"host_permissions": ["http://127.0.0.1/*"]`)은 **일체 변경하지 않는다**. `debugger` 권한을 추가하지 않으며 Chrome 디버거 경고 배너를 발생시키지 않는다.
- **NFR-2 (하위 호환성)**: `pseudoState`는 모든 공개·내부 계약(`StyleChange`, `StyleChangeInput`, `PendingChange`, `LocalChange`, `StyleChangeInputSchema`)에서 선택 필드(`optional`)로 정의한다. `pseudoState`가 없는 기존 요청·저장 데이터·MCP 응답은 기존과 동일하게 동작한다.
- **NFR-3 (외부 의존성 0)**: 런타임·개발용 신규 npm 패키지를 추가하지 않는다.
- **NFR-4 (DOM 격리 및 무잔류)**: 페이지 주입 요소는 `data-domirror-pseudo-mirror` / `data-domirror-pseudo-edit` 및 `data-domirror-pseudo-target` 전용 속성으로 식별해 페이지 기존 `class`·`style` 속성을 임의로 덮어쓰지 않으며, 해제·종료 시 DOM 잔류물 0건을 보장한다.
- **NFR-5 (성능 및 안전성)**: `readRules()`의 `SecurityError` 예외 처리 패턴을 유지해 외부 출처 스타일시트가 있어도 런타임 예외가 발생하지 않아야 한다.
- **NFR-6 (환경·재현 기준)**: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`. 재현 시나리오: `:hover` 시 배경색이 바뀌는 버튼을 선택했을 때 기본 상태 값만 보이던 문제가, 패널에서 `:hover` 토글을 켜면 hover 배경색이 화면과 패널에 표시되고 편집·되돌리기·해제가 정상 동작해야 한다.

## 6. 인터페이스 · 데이터 스키마

### 확정 계약 (`@domirror/shared` · `@domirror/server`)
```ts
// packages/shared/src/constants.ts
export const PSEUDO_STATES = [
  ':hover',
  ':focus',
  ':focus-visible',
  ':active',
] as const;

// packages/shared/src/types.ts
export type PseudoState = (typeof PSEUDO_STATES)[number];

export interface StyleChange {
  // 기존 필드 불변 ...
  /** 편집 대상 의사 상태 (생략 시 기본 상태) */
  pseudoState?: PseudoState;
}
```

```ts
// packages/server/src/schema.ts
export const PseudoStateSchema = z.enum([
  ':hover',
  ':focus',
  ':focus-visible',
  ':active',
]);

// StyleChangeInputSchema 내 선택 필드 추가
pseudoState: PseudoStateSchema.optional(),
```

### 확정 계약 (`packages/extension/src/change-log.ts`)
- `LocalChange`에 `pseudoState?: PseudoState` 추가.
- `changeKey(c)` 규칙: `pseudoState`가 없으면 기존 키 반환값과 100% 동일하고, `pseudoState`가 있으면 구분자 뒤에 `c.pseudoState`를 결합해 기본 상태 키와 충돌하지 않게 분리한다.
- `isLocalChange(v)`는 `v.pseudoState === undefined || PSEUDO_STATES.includes(v.pseudoState)`를 검증한다.

### 초안 내부 인터페이스 (`packages/extension/src/css-read.ts` · `pseudo-state.ts`)
```ts
// css-read.ts (초안)
export interface MatchedPseudoRule {
  declarations: ReadonlyArray<{ property: string; value: string; important: boolean }>;
  specificity: Specificity;
  order: number;
}

export interface PseudoStyleSnapshot {
  authored: Map<string, string>;
  rules: MatchedPseudoRule[];
  inaccessibleSheets: number;
}

export function stripPseudoSelector(
  selector: string,
  target: PseudoState,
): string | null;

export function readPseudoStyles(
  el: Element,
  pseudoState: PseudoState,
  properties: ReadonlyArray<string>,
): PseudoStyleSnapshot;

// pseudo-state.ts (초안)
export interface ActivePseudoState {
  element: Element;
  state: PseudoState;
  inaccessibleSheets: number;
  matchedRuleCount: number;
}

export class PseudoStateController {
  activate(el: Element, state: PseudoState, snapshot: PseudoStyleSnapshot): ActivePseudoState;
  deactivate(): void;
  setEdit(el: Element, state: PseudoState, property: string, value: string): void;
  removeEdit(el: Element, state: PseudoState, property: string): void;
  clearEdits(): void;
  getActive(): ActivePseudoState | null;
  dispose(): void;
}
```

## 7. 예외 · 엣지 케이스
- **E-1 (크로스 오리진 스타일시트 `SecurityError`)**: `readRules()`가 `null`을 반환해도 순회를 중단하지 않고 `inaccessibleSheets`를 증가시켜 패널 경고로 알린다.
- **E-2 (매칭 의사 규칙 0건)**: 선택 요소에 해당 상태 CSS 규칙이 없어도 상태 토글은 활성화되며(신규 상태별 스타일 추가 편집 허용), 패널에는 기본 작성값/계산값을 표시하고 매칭 규칙이 없음을 안내한다.
- **E-3 (복합·함수형 의사 선택자)**:
  - `.btn:hover` → 대상 요소 자체의 `:hover` 제거 후 `.btn`으로 `el.matches()` 성공 시 매칭.
  - `.btn:hover:focus` → 다른 의사 클래스(`:focus`)가 함께 요구되므로 단일 상태(`:hover`) 강제 시에는 매칭에서 제외해 오탐을 방지한다.
  - `.card:hover .title` → 결합자(` `, `>`, `+`, `~`) 이전 조상에 붙은 의사 클래스는 1차 범위 밖으로 매칭 제외한다.
  - `:not(:hover)` → 부정 의사 클래스 내부의 대상 토큰은 제거하지 않고 매칭 제외한다.
- **E-4 (기본 인라인 `!important`와 상태별 편집 충돌)**: 기본 상태에서 `color: red`를 편집해 인라인 `!important`가 붙은 요소에 `:hover`를 켜고 `color: blue`를 편집하면, 상태 활성 중 `applier.ts`가 해당 속성의 기본 인라인을 일시 유예(스냅샷 유지)해 `<style data-domirror-pseudo-edit>`의 `blue`가 보이도록 하고, `:hover` 해제 시 즉시 `red`(기본 편집값)로 복원한다.
- **E-5 (Shadow DOM 및 `adoptedStyleSheets`)**: 선택 요소의 `el.getRootNode()`가 `ShadowRoot`인 경우 해당 루트의 `styleSheets`/`adoptedStyleSheets`를 읽고, 복제 `<style>` 역시 해당 `ShadowRoot`에 주입·정리한다.
- **E-6 (DOM 이탈 및 SPA 내비게이션)**: `#checkDetached` 시점에 활성 요소가 `!element.isConnected`이면 즉시 `deactivate()`를 호출해 문서 `<head>`에 남은 `<style>`을 정리한다.
- **E-7 (다중 선택 전환)**: 의사 상태 활성 중 `toggle`/`selectMatching`으로 다중 선택에 진입하면 먼저 `deactivate()`로 상태를 해제한다.
- **E-8 (스토리지 구버전 데이터 복원)**: `chrome.storage`에서 `pseudoState` 없는 기존 `LocalChange`를 불러올 때 `mergeLoaded`/`isLocalChange`가 오류 없이 통과하고, 비허용 `pseudoState` 문자열은 거부한다.
- **E-9 (원본 규칙 `!important` 보존)**: 복제 대상 규칙 선언에 `!important`가 있으면 복제 `<style>`에도 `!important`를 유지해 페이지 기본 규칙을 정확히 덮어쓴다.

## 8. 수용 기준 (AC-n)
- **AC-1 (상태 강제 및 패널 조회)**: `:hover` 배경색 규칙이 있는 버튼을 선택해 패널에서 `:hover`를 켜면 마우스를 떼도 버튼에 `:hover` 배경색이 유지되고 패널 작성값·계산값이 `:hover` 값으로 표시된다. `:focus`·`:focus-visible`·`:active`도 동일하게 전환·조회된다.
- **AC-2 (상태 해제 및 완전 복원)**: 활성 상태 토글 해제, 다른 요소 선택, 다중 선택 전환, 익스텐션 `deactivate`/`dispose` 후 페이지 DOM에 `data-domirror-pseudo-target` 속성과 `data-domirror-pseudo-*` `<style>` 요소가 0건이며 페이지 원래 스타일로 복원된다.
- **AC-3 (상태별 편집 독립성·되돌리기)**: 같은 요소의 `background-color`를 기본 상태와 `:hover`에서 각각 편집하면 변경 내역에 2건이 독립 기록되며, `:hover`를 끄면 `:hover` 편집값이 기본 상태에 남지 않고 기본 편집값(또는 원본)이 유지된다. 개별 되돌리기 시 해당 상태 변경만 원복된다.
- **AC-4 (크로스 오리진 누락 안내)**: `SecurityError`가 발생하는 스타일시트가 1개 이상일 때 예외 없이 동작하고 패널 경고에 누락 스타일시트 수가 표시된다.
- **AC-5 (계약 전파 및 하위 호환)**: `pseudoState` 포함 `StyleChange`가 `POST /changes` → Zod 검증 → `list_pending_changes` MCP 응답까지 유실 없이 전달되고 AI 프롬프트에 상태명이 포함된다. `pseudoState` 생략 기존 요청도 기존과 동일하게 통과한다.
- **AC-6 (권한 무변경·외부 의존성 0)**: `packages/extension/manifest.json`의 `permissions`/`host_permissions`에 변경이 없고(`debugger` 미추가), 어떤 `package.json`에도 신규 외부 의존성이 추가되지 않는다.
- **AC-7 (자동 검증 경계 및 품질 게이트)**: `pseudoState` 항목은 `verify.ts` 기본 상태 비교에서 거짓 실패를 일으키지 않으며, `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `pnpm -r build`, `oxlint .`, `vitest run`이 모두 Exit 0으로 통과한다.

## 9. 가정과 리스크
- **확정 결정 기록**:
  - `D-01` (`intent.md`): `INT-022`~`INT-026` 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합.
  - `intent.md` 미해결 질문 확정: 상태 강제 방식 **② 의사 클래스 규칙을 임시 클래스로 복제 주입(manifest 권한 추가 없음, 누락 규칙은 패널 안내)** 채택 / 폐기 대안: ① CDP `CSS.forcePseudoState`(`debugger` 권한·경고 배너), ③ 조회 전용(강제 없음).
- **기술 리스크 및 완화**:
  - *복합 선택자 파싱 오탐*: 괄호 중첩(`:is()`, `:not()`)이나 속성 선택자 내부 콜론(`[data-x=":hover"]`)을 단순 정규식으로 치환하면 깨질 수 있으므로, 기존 `splitSelectorList`(`css-read.ts:27-51`) 수준의 괄호·문자열 상태 머신 파서로 안전하게 토큰을 분리한다.
  - *기본 인라인 `!important` 충돌*: E-4 정책에 따라 `applier.ts`에 일시 유예/복원 메서드를 두고 단위 테스트로 교차 시나리오(기본 편집 → 상태 편집 → 상태 해제 → 기본 되돌리기)를 검증한다.
  - *형제 intent(`INT-022`, `INT-023`, `INT-025`, `INT-026`) 병행 충돌*: `panel.ts`·`content.ts`·`css-read.ts`에 변경이 집중되므로 신규 상태 강제 로직을 `pseudo-state.ts`로 분리해 기존 파일 변경 폭을 최소화한다.

### 인계 충실성 대조표 (11범주)
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` (`designmode.app v2.2.0 "inspect pseudo-states"`) | §1 | §2 | 통과 |
| ② 문제·영향 | `## 문제` (피커 클릭 시 상태 소실, `matches()` 실패) | §1·§2 | §5 | 통과 |
| ③ 제안 결과 | `## 제안 결과` (`:hover`·`:focus`·`:focus-visible`·`:active` 강제·조회·편집·MCP 기록) | §4 (FR-1~9)·§8 (AC-1~7) | §3 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향` + `- 참조:` (`css-read.ts:23,:120-121,:169-173,:92-178`, `manifest.json:7-8`, `chrome.debugger` 0건) | §3 | §2 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (권한 무변경, 선택 필드 하위 호환, 완전 복원, 외부 의존성 0) | §5 (NFR-1~4)·§7 | §5 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:` + 미해결 질문 확정 답변 ② (폐기 대안 ①·③) | §9 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (`@starting-style`·Motion·`:visited`·`:has()` 제외, 같은 출처 CSS 전제) | §2 | §5 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `:hover`·`:focus`·`:focus-visible`·`:active`, 방식 ② 채택 / ①·③ 기각 | §6·§7 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (macOS Darwin 25.6.0, zsh, Chrome MV3, HEAD `69e3e26`, hover 버튼 재현) | §5 (NFR-6)·§9 | §2·§4 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문` (1건 확정 완료) · `## 제약` | §9·§10 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (방식에 따른 권한·보안 영향 spec 제약 섹션 최상단 명시) | §1·§5 (NFR-1)·§9 | §3·§6 | 통과 |

- **충실성 검증 요약**: `경로:라인` ±0행 재실존 확인 통과 / 원문 보존(수치·명령·`경로:라인`·버전 `v2.2.0`·`Darwin 25.6.0`·`69e3e26`) 통과 / **새 세션 모의 독해 판정**: 통과 — 본 `spec.md`와 `plan.md`만으로 별도 대화 이력 없이 설계·구현·검증을 독립 착수할 수 있다.

## 10. 미해결 질문 (Open questions)
- `intent.md` 미해결 질문(상태 강제 방식)은 `② 의사 클래스 규칙을 임시 클래스로 복제 주입(manifest 권한 추가 없음, 누락 규칙은 패널 안내)`으로 확정 완료되었으며, `PseudoState` 표기(`':hover' | ':focus' | ':focus-visible' | ':active'`), 단일 활성 상태 모델, 다중 선택 시 자동 해제, `verify.ts` 제외 경계는 본 명세(§2·§4·§6·§7)에 확정 반영되었다.
- 없음
