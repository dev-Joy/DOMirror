# Spec: 디자인 토큰(CSS 변수) 인식과 토큰 기반 CSS 편집·전달
- Intent: [INT-018](intent.md) | Status: planned | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:11:40+09:00

## 1. 개요
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 후보 4개 중 사용자가 디자인 토큰 인식을 선택했다(intent 34행). 참고 원형은 designmode.app Design tokens 기능이다(CSS 변수 탐색, `.dark`/`[data-theme]`·미디어 쿼리·cascade layer, 라이브러리 자동 라벨, 토큰 필드 다이아몬드 배지로 교체·전역 편집·리터럴 분리).
- 문제(intent `## 문제`)
  - CSS 편집 패널에서 값을 바꾸면 리터럴 값(`#3b82f6`, `16px`)만 기록된다. 에이전트가 `var(--color-primary)` 같은 프로젝트 토큰 대신 하드코딩 값을 소스에 넣기 쉽다.
  - 페이지에 정의된 CSS 사용자 정의 속성(custom properties) 목록을 보여 주거나 토큰을 골라 넣는 기능이 없다. 사용자가 토큰 이름을 직접 찾아 입력해야 한다.
- 현재 코드 사실
  - `readBefore`(`packages/extension/src/css-read.ts:228`)는 `BeforeValue { authored, computed }`(`:5-8`)를 돌려준다. authored에는 `var(--x)` 작성 원문이 남지만 `var(` 인식·`--*` 열거 로직은 0건이다.
  - 패널 편집기(`content.ts:1116-1124` `#renderEditor`)는 `getComputedStyle` 값만 넘긴다(`:1120`). computed는 `var()`가 이미 풀린 값이라 현재 구조로는 토큰 표지를 그릴 수 없다.
  - `StyleChange`(`packages/shared/src/types.ts:33-55`)에 토큰 필드가 없다. 서버 zod 스키마(`packages/server/src/schema.ts:41-62`)는 모르는 키를 strip하므로 확장 쪽만 필드를 추가하면 서버에서 사라진다.
- 해결 방향
  - 스타일시트에서 `--*` 이름을 수집하고 선택 요소 문맥에서 해석값을 구한다. 속성 종류별 필터를 기본으로 보여 주고 전체 검색을 허용한다(intent `## 미해결 질문` 답변 ③).
  - 토큰을 고르면 `var(--토큰)`을 값으로 하는 기존 편집 경로(`#edit`)를 그대로 탄다.
  - `StyleChange`에 선택 필드 `token`을 추가해 프롬프트·`list_pending_changes`로 전달한다(intent 제약: 선택 필드 추가만).
- intent 인용 정정
  - `change-log.ts:59` `sendable` → 실제 정의는 `:61`(`:60`은 JSDoc)이며 본문은 `:61-69`다.
  - `types.ts:33-56` `StyleChange` → 실제 본문은 `:33-55`다.

## 2. 범위 (In-scope / Out-of-scope)
- In-scope
  - 토큰 수집·해석·분류 모듈 신설: `packages/extension/src/css-tokens.ts`(가칭)
  - 패널 편집기 행의 토큰 선택 UI(속성별 필터 기본 + 전체 검색)와 기존 값 토큰 표지
  - `StyleChange.token` 선택 필드(shared 타입·서버 zod 스키마·MCP 설명)
  - 변경 병합·전송·저장 복원에서 `token` 유지·갱신
  - AI 프롬프트에 토큰 이름·해석값 표기와 "리터럴 대신 토큰 사용" 자가 점검 문구
  - README MCP 도구 표(`:144`)·사용법(`:263`) 갱신, 단위 테스트 신설·갱신
- Out-of-scope (intent 39행, D-03)
  - 토큰 정의값 전역 편집(`--x` 정의 자체 변경), Figma 토큰 동기화, 프리셋 저장
  - 라이브러리 자동 라벨(Tailwind v4/shadcn/Radix/MUI/Carbon 분류 표시) — 참고 원형에는 있으나 intent 제안 결과에 없음
  - 교차 출처 스타일시트·Shadow DOM 내부 시트·요소 인라인 `style`로 정의된 토큰의 수집(이름 수집 불가. 해석은 가능)
  - `@property` 등록 정보 해석, `calc(var(--x) * 2)` 같은 복합식의 토큰 분해 전달

## 3. 영향 시스템 · 모듈 · 데이터
- 스타일 읽기
  - `packages/extension/src/css-read.ts:5-8` `BeforeValue`, `:154` `pickAuthored`, `:184-191` `readRules`(교차출처 SecurityError → null, `:188` 주석), `:194` `collectRuleDeclarations`(비export, CSSMediaRule·CSSSupportsRule·CSSImportRule·CSSGroupingRule 재귀), `:220` `[...document.styleSheets, ...document.adoptedStyleSheets]` 순회, `:228` `readBefore`
  - `:1-3` 주석: 캐스케이드 근사(@layer 순서·중첩 규칙·Shadow DOM 시트 미반영)
- 편집 속성 정의: `packages/extension/src/properties.ts:3` `PropertyGroup = 'color' | 'spacing' | 'size' | 'font' | 'layout'`, `:8-15` `EditableProperty`(name, group, options?, containers?), `:50-85` `EDITABLE_PROPERTIES`
  - 실제 속성: color(`color`, `background-color`), spacing(margin·padding 롱핸드 각 4개, `gap`), size(`width`, `height`), font(`font-size`, `font-weight`, `line-height`), layout(`display` 외 10개, `row-gap`·`column-gap` 포함)
- 패널: `packages/extension/src/panel.ts`
  - `:213-216` `EditorHandlers.onEdit(property, value)`, `:219-224` `renderEditor(container, values, handlers, disabled)`
  - `:249-260` select 위젯, `:262-268` text input, `:269-288` color 그룹 color picker
  - 배지 선례: `:45` `.loc .badge`, `:57` `.badge.ds`, `:84-87` DS 배지, `:92-97` `addBadge`(비export), `:150-153` "조상 위치" 배지
  - CSS 선례: `:182-189` `.editor`·`.group`·`.color-row`
- 검색 UI 선례: `packages/extension/src/tree-ui.ts:409` `searchInput.type = 'search'`, `:411` placeholder, `:399` "`textContent` 전용, `innerHTML` 0건(NFR-2)"
- 콘텐츠 스크립트: `packages/extension/src/content.ts`
  - `:89` `HOST_TAG = 'domirror-panel'`, `:274` `createPanel`, `:275` `attachShadow`, `:276-278` 패널 시트 `replaceSync`
  - `:1017` `#edit(property, raw)`, `:1034` `CSS.supports` 검증, `:1045-1061` `LocalChange` 생성(`:1052` styleProps, `:1056` `before: readBefore(el, property)`), `:1063` `tracker.edit`, `:1066` `#setLog`, `:1068` display 변경 시 재렌더
  - `:1100-1107` `#setLog`, `:1116-1124` `#renderEditor`(`:1120` computed만, `:1123` `renderEditor` 호출)
- 적용: `packages/extension/src/edit-tracker.ts:22-26` `EditTracker.edit`, `packages/extension/src/applier.ts:37-44` `applyStyle`(인라인 `!important`)
- 변경 내역: `packages/extension/src/change-log.ts`
  - `:8-17` `LocalChange`, `:24` `changeKey`, `:31` `originalValue`(`authored ?? computed`)
  - `:41-54` `recordChange`(같은 key면 최초 before·id·createdAt 유지, after 교체, `:51` styleProps 갱신)
  - `:61-69` `sendable`, `:134-137` `restoreStale`(styleProps 제거, INT-017 경로 정규화 — 미커밋 수정분 존재)
- 프롬프트: `packages/extension/src/prompt.ts` `:85-87` `valueText`, `:90-93` `beforeText`, `:96-110` `changesFooter`, `:129-174` `changesPrompt`(항목 형식 `:160-166`: `- 이전 값:`/`- 새 값:` 두 줄), `:218` `buildPrompt`
- 공유 타입: `packages/shared/src/types.ts:33-55` `StyleChange`(`:46` before, `:50-51` `instanceCount?`(INT-012), `:52-53` `styleProps?`(INT-016)), `:26-31` `StyleWhitelistProps`, `:63` `PendingChange`, `:65` `StyleChangeInput`
- 서버
  - `packages/server/src/schema.ts:14` zod v4, `:20` `STYLE_PROP_MAX = 200`, `:31-39` `StyleWhitelistPropsSchema`, `:41-62` `StyleChangeInputSchema`(`:60` instanceCount, `:61` styleProps), `:64` `StyleChangeSchema`, `:74` `PendingChangeSchema`
  - `packages/server/src/mcp.ts:25-40` `list_pending_changes`(description `:29-35`, `:34` styleProps 설명, `:36` outputSchema, `:39` `listPending().map(withProtectionWarning)`)
- 문서: `README.md:144` MCP 도구 표 `list_pending_changes` 행, `:263` 사용법 5단계(속성 편집), `:299` 알려진 한계
- 테스트: vitest(루트 `vitest.config.ts` include `packages/*/test/**/*.test.ts`)
  - 확장: `packages/extension/test/{css-read,properties,change-log,prompt,edit-tracker,change-sync}.test.ts`, 헬퍼 `fake-element.ts`
  - 서버: `packages/server/test/{http.integration,store,protection}.test.ts`
  - `panel.ts`·`content.ts` 단위 테스트 없음
- 상한 상수 선례: `layer-collect.ts:39` `DOM_PROBE_LIMIT = 2_000`, `component-tree.ts:14` `MAX_TREE_NODES = 2_000`, `props-tree.ts:15` `STYLE_PROP_VALUE_MAX = 200`, `schema.ts:20` `STYLE_PROP_MAX = 200`
- 데이터: `chrome.storage.local` `domirror:changes:${origin}` 값에 `token`이 함께 저장된다(키·스키마 형태 변경 없음, 선택 필드 추가).

## 4. 기능 요구사항 (FR-n)
- FR-1 (토큰 이름 수집): `css-tokens.ts`에 `collectTokenNames(sheets, limit)`를 둔다.
  - 대상 시트는 `css-read.ts:220`과 같은 `[...document.styleSheets, ...document.adoptedStyleSheets]`다.
  - 각 `CSSStyleRule.style`의 선언 중 이름이 `--`로 시작하는 것을 모은다. `:root`·`.dark`·`[data-theme]` 등 선택자 종류는 가리지 않는다.
  - `@media`·`@supports`·`@layer`(CSSGroupingRule)·`@import` 내부를 재귀한다(`css-read.ts:194` 재귀 패턴 재사용).
  - 교차출처 시트는 `readRules`(`:184-191`)와 같은 방식으로 건너뛴다(예외 전파 0건).
  - 중복 이름은 1건으로 합치고, 고유 이름이 `TOKEN_COLLECT_MAX = 2_000`에 도달하면 수집을 멈추고 `capped: true`를 돌려준다.
- FR-2 (해석값·분류): `resolveTokens(el, names)`는 선택 요소 문맥에서 `getComputedStyle(el).getPropertyValue(name).trim()`으로 해석값을 구한다.
  - 해석값이 빈 문자열인 토큰은 목록에서 제외한다(그 요소 문맥에서 정의되지 않음 — 테마·미디어 조건 반영).
  - 분류 `kind`: `CSS.supports('color', v)`이면 `color`, 아니고 `CSS.supports('margin-top', v)`이면 `length`, 그 밖은 `other`.
- FR-3 (속성별 필터): `tokenKindsFor(property)`가 기본 필터를 정한다.
  - color 그룹 → `color`
  - spacing·size 그룹, `font-size`, `line-height`, `row-gap`, `column-gap` → `length`
  - 그 밖(`font-weight`, layout 그룹 나머지) → 필터 없음(전체)
  - `options`가 있는 select 속성(`properties.ts:8-15`)은 토큰 UI를 표시하지 않는다.
- FR-4 (토큰 선택 UI): `renderEditor`의 text input·color 행 옆에 토큰 버튼(◆)을 둔다.
  - 누르면 목록이 열린다. 기본은 FR-3 필터 결과이고, 검색 입력(`type=search`)에 글자를 넣으면 전체 토큰에서 이름 부분 일치(대소문자 무시)로 찾는다.
  - 각 항목은 토큰 이름과 해석값을 보여 주고, `color`이면 색 견본을 붙인다.
  - 표시 상한 `TOKEN_LIST_MAX = 50`행이다. 넘치면 "+N개 — 검색으로 좁히세요" 1줄을 붙인다. FR-1 `capped`이면 "토큰이 많아 일부만 수집됨" 1줄을 붙인다.
  - 항목을 고르면 `handlers.onEdit(property, 'var(--이름)')`을 호출한다. 이후는 기존 `#edit`(`content.ts:1017`) 경로를 그대로 탄다(미리보기 = 인라인 `!important`).
  - 수집(FR-1)은 목록을 처음 열 때 수행한다(편집기 렌더마다 수행하지 않음).
- FR-5 (기존 값 토큰 표지): 편집기 행의 현재 작성값이 순수 토큰 참조이면(FR-6 `parseTokenRef` 성공) 행에 `◆ --이름` 배지를 표시한다.
  - 이를 위해 `#renderEditor`(`content.ts:1116-1124`)는 computed 외에 편집 속성들의 authored 값을 함께 넘긴다.
  - authored 조회는 편집기 렌더 1회당 스타일시트 순회 1회 이하로 묶는다(NFR-2). 구현 형태(다속성 일괄 조회 함수 등)는 code-planner가 확정한다.
- FR-6 (토큰 참조 판별·기록): `parseTokenRef(value): string | null`은 값 전체가 `var(--이름)` 또는 `var(--이름, 폴백)`일 때만 이름을 돌려준다.
  - `#edit`(`content.ts:1045-1061`)은 `after`에 `parseTokenRef`가 성공하면 `token: { name, value }`를 `LocalChange`에 넣는다. `value`는 적용 시점 해석값(`getComputedStyle(el).getPropertyValue(name).trim()`)이다.
  - 패널 목록 선택뿐 아니라 사용자가 `var(--x)`를 직접 입력한 경우도 같은 규칙으로 기록한다.
- FR-7 (병합 갱신): `recordChange`(`change-log.ts:41-54`)는 같은 key의 after를 교체할 때 `token`도 새 변경 값으로 교체한다. 새 after가 리터럴이면 `token`을 제거한다.
- FR-8 (전송·저장): `sendable`(`:61-69`)은 `token`을 그대로 전송한다. 저장소 복원(`restoreStale`, `:134-137`)은 `token`을 유지하되 형태가 맞지 않으면 제거한다.
- FR-9 (프롬프트): `prompt.ts`
  - `- 새 값:` 줄: `token`이 있으면 `` `var(--x)` (토큰 `--x`, 현재 해석값 `#3b82f6`) `` 형식으로 표기한다.
  - `- 이전 값:` 줄(`beforeText`, `:90-93`): authored가 순수 토큰 참조이면 토큰 이름을 함께 표기한다.
  - `changesFooter`(`:96-110`)에 "토큰이 표기된 변경은 리터럴 해석값이 아니라 토큰(`var(--x)`)으로 소스에 반영한다" 1줄을 추가한다(토큰 변경이 1건 이상일 때만).
- FR-10 (서버 계약): `StyleChange`에 `token?: { name: string; value: string }`를 추가하고(`types.ts:33-55`, 주석 "INT-018"), `StyleChangeInputSchema`(`schema.ts:41-62`)에 optional `token`을 추가한다. `list_pending_changes` description(`mcp.ts:29-35`)에 `token` 의미를 1문장 추가한다.
- FR-11 (README): `:144` `list_pending_changes` 행에 `token` 필드, `:263` 사용법에 토큰 선택·표지를 기재한다. `:299` 알려진 한계에 교차출처·Shadow DOM·인라인 정의 토큰 미수집을 기재한다.

## 5. 비기능 요구사항 (NFR-n)
- NFR-1 (하위호환): 기존 `StyleChange` 필드·타입·서버 스키마 필드는 바꾸지 않고 선택 필드 `token`만 추가한다(intent 제약, INT-012·INT-016 선례). `token`이 없는 기존 저장분·요청은 변경 전과 같게 처리된다.
- NFR-2 (응답성): 토큰 수 수백 개(최대 `TOKEN_COLLECT_MAX = 2_000`)에서도 목록 렌더는 `TOKEN_LIST_MAX = 50`행으로 제한한다. 편집기 렌더 1회당 스타일시트 순회는 1회 이하이며, 토큰 이름 수집은 목록을 열 때만 수행한다.
- NFR-3 (무침습·의존성): 외부 런타임 의존성 0건 유지. UI는 `<domirror-panel>` Shadow DOM 안에만 그리며 페이지 DOM·스타일시트를 수정하지 않는다. 텍스트는 `textContent`로만 넣는다(`innerHTML` 0건, `tree-ui.ts:399` 선례).
- NFR-4 (입력 상한): 서버 `token.name`은 `^--[A-Za-z0-9_-]+$` 형식·최대 200자, `token.value`는 최대 200자(`STYLE_PROP_MAX`)다. 확장은 전송 전 같은 상한으로 자른다.
- NFR-5 (순수 함수 분리): `parseTokenRef`·`tokenKindsFor`·분류 함수는 DOM 비의존 순수 함수로 두어 단위 테스트한다. `collectTokenNames`는 시트 배열을 주입받는다.

## 6. 인터페이스 · 데이터 스키마
- 확정
  - `StyleChange.token?: { name: string; value: string }` — `name`은 `--` 접두 토큰 이름, `value`는 기록 시점 선택 요소 문맥의 해석값.
  - 서버 zod: `token: z.object({ name: z.string().regex(/^--[A-Za-z0-9_-]+$/).max(200), value: z.string().max(STYLE_PROP_MAX) }).optional()`
  - `parseTokenRef(value: string): string | null` — 공백 허용 `^var\(\s*(--[A-Za-z0-9_-]+)\s*(,.*)?\)$`(trim 후 전체 일치)
  - 상수: `TOKEN_COLLECT_MAX = 2_000`, `TOKEN_LIST_MAX = 50`
  - 토큰 종류: `type TokenKind = 'color' | 'length' | 'other'`
- 초안(code-planner 확정)
  - `collectTokenNames(sheets: readonly CSSStyleSheet[], limit?: number): { names: string[]; capped: boolean }`
  - `resolveTokens(el: Element, names: readonly string[]): { name: string; value: string; kind: TokenKind }[]`
  - `tokenKindsFor(property: string): TokenKind | null`(null = 필터 없음)
  - `renderEditor` 인자 확장 형태(authored 맵·토큰 공급자 콜백 추가 방식), 토큰 목록 팝오버 DOM 구조·CSS
  - 다속성 authored 일괄 조회 함수(`css-read.ts` 내 `collectRuleDeclarations` 재사용 형태)
  - 수집 결과 캐시 여부와 무효화 시점

## 7. 예외 · 엣지 케이스
- E-1 교차출처 시트: 이름 수집에서 빠진다. 요소가 그 토큰을 쓰면 authored에서 `var(--x)`가 보일 수 있으나 목록에는 없을 수 있다. README 한계로 안내한다(FR-11).
- E-2 테마 문맥: `.dark`·`[data-theme]`·미디어 쿼리에서만 정의된 토큰은 선택 요소 문맥에서 해석값이 비면 제외된다(FR-2). 해석값은 현재 테마 기준이다.
- E-3 폴백 포함: `var(--x, #fff)`는 토큰 `--x`로 판별한다. `value`는 `--x`의 해석값이며 미정의면 빈 문자열 → `token.value`는 빈 값으로 기록하고 프롬프트는 "(미정의)"로 표기한다.
- E-4 복합식: `calc(var(--x) * 2)`·`var(--a) var(--b)`는 순수 참조가 아니므로 `token`을 기록하지 않고 배지도 없다. `after` 원문으로만 전달된다.
- E-5 속성 부적합 토큰: `CSS.supports(property, 'var(--x)')`는 항상 통과한다. 해석값이 속성에 맞지 않으면 브라우저가 무효 처리해 미리보기가 초기값으로 보일 수 있다. 검색으로 고른 비필터 토큰에서 발생 가능하며 차단하지 않는다.
- E-6 토큰 → 리터럴 재편집: 같은 key의 after가 리터럴로 바뀌면 `token` 제거(FR-7). 되돌리기 기준값은 `originalValue`(`change-log.ts:31`, authored 우선)라 원래 `var()` 작성값으로 복원된다.
- E-7 대량 토큰: 2_000 도달 시 `capped` 안내, 50행 초과 시 검색 유도(FR-4).
- E-8 패널 자체 시트: 패널 CSS는 Shadow root 시트라 `document.styleSheets`·`document.adoptedStyleSheets`에 없어 수집되지 않는다.
- E-9 구버전 저장분: `token` 없는 항목은 그대로 복원·전송된다. 형태가 잘못된 `token`(이름 형식 불일치 등)은 복원 시 제거한다(FR-8).
- E-10 서버 구버전: 서버가 `token`을 모르면 zod strip으로 버려진다. 확장·서버를 같은 릴리스로 배포한다(R-3).

## 8. 수용 기준 (AC-n)
- AC-1 (판별, 단위): `parseTokenRef('var(--color-primary)')` === `'--color-primary'`, `' var( --x , #fff ) '` → `'--x'`, `'calc(var(--x) * 2)'`·`'#3b82f6'`·`'var(--a) var(--b)'` → `null`.
- AC-2 (분류·필터, 단위): `#3b82f6`·`rgb(0 0 0)` → `color`, `16px`·`1rem`·`0` → `length`, `600` → `length` 아님. `tokenKindsFor('background-color')` === `'color'`, `'padding-top'`·`'font-size'` → `'length'`, `'font-weight'`·`'display'` → `null`.
- AC-3 (수집, 단위): 가짜 시트(`:root`, `.dark`, `@media` 내부, `@layer` 내부, 교차출처 throw 시트)에서 중복 없는 이름 목록을 돌려주고 예외가 없다. limit 3에서 `capped: true`, 이름 3개.
- AC-4 (기록·병합, 단위 `change-log.test.ts`): `token` 있는 변경 후 같은 key 리터럴 변경 → `token` 제거, after 교체, 최초 before 유지. 반대 방향도 `token`이 새 값으로 교체된다.
- AC-5 (전송·복원, 단위): `sendable` 결과에 `token`이 유지된다. `restoreStale`이 정상 `token`은 유지하고 `{ name: 'x' }` 같은 잘못된 형태는 제거한다.
- AC-6 (프롬프트, 단위 `prompt.test.ts`): `token` 변경의 `- 새 값:` 줄에 `--x`와 해석값이 있고 푸터 토큰 지침 1줄이 있다. 토큰 변경이 없으면 푸터 지침이 없다(기존 스냅샷 무변경). authored `var(--y)` before는 `--y`를 표기한다.
- AC-7 (서버, 단위·통합): `token` 포함 POST가 저장되고 `list_pending_changes`에 그대로 나온다. `token.name: 'color'`(접두 없음)·201자 value는 400 검증 실패다. `token` 없는 기존 요청은 기존과 같다.
- AC-8 (브라우저, 토큰 선택): `examples/react-vite`에 `:root{--color-primary:#3b82f6;--space-4:16px}`(예제 CSS 또는 테스트용 `<style>` 주입)를 둔 상태에서 요소의 `background-color` 행 ◆ 목록에 `--color-primary`만(필터) 보이고, 검색 `space`로 `--space-4`가 보인다. 선택 시 미리보기가 반영되고 변경 내역·프롬프트·`list_pending_changes`에 `token.name: '--color-primary'`가 나온다.
- AC-9 (브라우저, 표지): 작성값이 `var(--color-primary)`인 요소 선택 시 해당 행에 `◆ --color-primary` 배지가 보인다. 콘솔 에러 0건.
- AC-10 (정적·전체): `pnpm lint`·`pnpm typecheck`·`pnpm test`·`pnpm build` 모두 Exit 0.
- AC-11 (README): `:144`에 `token` 설명, `:263`에 토큰 선택·표지, `:299`에 수집 한계가 기재된다.

## 9. 가정과 리스크
- 결정(intent)
  - D-01: 우선순위 `P2`. 폐기 대안 `P1`.
  - D-02: 후보 4개를 INT-018~021로 분리(사용자 지시). ③ 영향 경계(`content.ts`·`panel.ts`·`types.ts` 공유)는 미충족. 폐기 대안 1개 병합.
  - D-03: 토큰 전역 편집(정의값 변경) 제외, 요소 단위 토큰 적용·전달만. 폐기 대안 토큰 정의 편집.
  - Q1 답변: 속성 종류별 필터를 기본으로 보여 주고 전체 토큰 검색 허용(③, 2026-11-29).
- 결정(spec)
  - D-S1: 응답성 상한 `TOKEN_COLLECT_MAX = 2_000`(수집), `TOKEN_LIST_MAX = 50`(표시)로 확정한다(intent 제약 "수치 미확정 → spec에서 확정").
    - 근거: `DOM_PROBE_LIMIT`·`MAX_TREE_NODES` 2_000 선례, 패널 폭에서 50행이면 검색 유도가 자연스럽다.
    - 폐기 대안: 상한 없음(대형 디자인 시스템에서 렌더 지연), 가상 스크롤(복잡도 대비 이득 작음).
  - D-S2: 전달 필드는 `token: { name, value }` 객체 하나다. `after`는 `var(--x)` 원문을 유지한다.
    - 근거: 에이전트는 `after`만으로도 토큰을 알 수 있으나, 해석값이 있어야 리터럴과 대조·검증할 수 있다. 기존 필드 무변경(NFR-1).
    - 폐기 대안: `after`에 해석값 저장 + 토큰 별도(미리보기·되돌리기 경로와 불일치), `beforeToken`/`afterToken` 2필드(before는 authored로 이미 전달됨).
  - D-S3: 토큰 판별은 "값 전체가 단일 `var()`"인 경우로 한정한다. 복합식은 `after` 원문으로만 전달한다(E-4).
    - 근거: 단일 이름 매핑이 명확하고 오탐 0. 폐기 대안: 첫 `var()` 추출(복합식 의미 왜곡).
  - D-S4: 분류는 `CSS.supports` 기반(color → length 순)이다. 근거: 외부 의존성 0, 브라우저 파서 그대로 사용. 폐기 대안: 정규식 파싱(색 함수·단위 누락 위험).
  - D-S5: 토큰 이름 수집은 스타일시트 스캔만 한다(인라인 정의 토큰 미수집). 근거: `css-read.ts` 순회 패턴 재사용, `getComputedStyle` 열거의 커스텀 속성 포함 여부는 브라우저 의존(A-2). 폐기 대안: 조상 인라인 style 순회.
- 가정
  - A-1: 대상 앱이 CSS 사용자 정의 속성으로 토큰을 노출한다(intent 39행 전제).
  - A-2: Chrome `CSSStyleRule.style`의 인덱스 열거에 `--*` 선언이 포함된다(익스텐션 대상 Chrome).
  - A-3: `examples/react-vite`·`examples/vue-vite`에는 토큰 정의가 확인되지 않았다(`examples/*/src` grep `--` 0건). 브라우저 검증에 토큰 주입이 필요하다.
- 리스크
  - R-1: `panel.ts`·`content.ts` 단위 테스트 부재. 완화: 판별·분류·수집을 순수 함수로 분리(NFR-5), AC-8·AC-9 브라우저 검증.
  - R-2: authored 일괄 조회 성능. 현재 패널은 속성별 `readBefore`를 호출하지 않는다. 완화: 렌더 1회당 순회 1회(FR-5·NFR-2), code-planner가 구현 형태 확정.
  - R-3: 서버 zod strip으로 확장·서버 버전 불일치 시 `token` 유실. 완화: 같은 릴리스 배포, AC-7.
  - R-4: INT-017(active) 미커밋 수정이 `change-log.ts`·`content.ts`·`prompt.ts`에 있어 `경로:라인`이 드리프트할 수 있다. 완화: 착수 시 code-planner가 라인 재확인, INT-017 완료·커밋 후 착수 권장.
  - R-5: INT-019~021이 `content.ts`·`panel.ts`·`types.ts`를 공유한다(D-02). 완화: 병렬 착수 금지, 순차 머지.
- 11범주 대조표

| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:`(34행) | §1 | §3 | 반영 |
| ② 문제·영향 | `## 문제`(14~16행) | §1·§2 | §5 | 반영 |
| ③ 제안 결과 | `## 제안 결과`(19~21행) | §4 FR-1~11·§8 AC-1~11 | §2 Step 1~8·§3 | 반영 |
| ④ 영향 시스템·`경로:라인` | `## 영향`(24~25행)·`- 참조:`(38행) | §3(재실존 확인, 정정 2건 §1) | §2 | 반영 |
| ⑤ 제약·불변 계약 | `## 제약`(28~31행) | §5 NFR-1~5·§6·§9 D-S1 | §5 | 반영 |
| ⑥ 결정 D-n·폐기 대안 | D-01~D-03(35~37행)·Q1(45행) | §9 결정·D-S1~D-S5 | §5 | 반영 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:`(39행) | §2 Out-of-scope·§9 A-1 | §5 | 반영 |
| ⑧ 용어·기각 접근 | designmode 기능 목록(34행)·D-03 폐기 대안 | §1·§2(자동 라벨 제외)·§9 D-S 폐기 대안 | §5 | 반영 |
| ⑨ 환경·재현 | `- 환경·재현:`(40행) | §9 A-3·§8 AC-8 | §4 | 반영 |
| ⑩ 미확정·가정 | 제약 31행(상한 미확정)·`## 미해결 질문`(1/1 `[x]`) | §9 D-S1·가정·§10 | §5 | 반영 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`(41행, designmode 토큰 UX 대조)·관련 intent(42행) | §1·§4 FR-4·FR-5(◆ 배지·교체)·§9 R-5 | §3·§6 | 반영 |

- 재실존: §3 `경로:라인`은 researcher가 작업 트리 현재 상태에서 ±0행으로 확인한 값이다. `properties.ts:50-85` 속성 이름과 `change-log.ts` `restoreStale` 위치는 추가로 직접 확인했다. intent 인용 드리프트 2건은 §1에 정정했다.
- 원문 보존: `#3b82f6`, `16px`, `var(--color-primary)`, `css-read.ts:228`·`:154`, `properties.ts:50`, `types.ts` `StyleChange`, macOS(Darwin 25.6.0)·zsh·Chrome 익스텐션을 intent 원문 그대로 옮겼다.
- 인계 지시 대조(designmode 토큰 UX): 다이아몬드 배지 → FR-5 `◆ --이름`, 토큰으로 교체 → FR-4, 리터럴 분리 → FR-7(리터럴 재편집 시 `token` 제거), 전역 편집 → D-03 범위 밖.
- 모의 독해: 통과. 새 세션은 §3·§4·§6·§8과 plan §2만으로 Step 1부터 착수할 수 있다. 남은 구현 판단(§6 초안 시그니처, authored 일괄 조회 형태, 팝오버 DOM)은 code-planner 확정 항목으로 명시했다.

## 10. 미해결 질문 (Open questions)
- [x] 토큰 후보를 어떻게 좁힐까 → 속성 종류별 필터를 기본으로 보여 주고 전체 토큰 검색 허용(intent.md 45행, 2026-11-29). FR-3·FR-4에 반영했다.
- [x] 응답성 상한 수치(intent 제약 31행 "spec에서 확정") → `TOKEN_COLLECT_MAX = 2_000`, `TOKEN_LIST_MAX = 50`으로 확정(D-S1). FR-1·FR-4·NFR-2에 반영했다.
