# Spec: 다중 요소 선택과 같은 종류 요소 일괄 CSS 적용
- Intent: [INT-021](intent.md) | Status: planned | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:12:52+09:00

## 1. 개요
- **배경 및 문제**: 피커는 Element 1개만 넘긴다(`packages/extension/src/picker.ts:83` `createPicker(onPick: (el: Element) => void, options: PickerOptions): Picker`, 클릭 시 `onPick(event.target)` `picker.ts:169`). 세션도 단일 선택만 보관한다(`packages/extension/src/content.ts:663` `#selected: Element | null`, 편집 `#edit` `content.ts:1017-1069`가 `this.#selected` 하나에만 적용 `:1023`). 그래서 목록 항목·카드처럼 같은 종류 요소 여러 개의 스타일을 맞추려면 선택·편집을 요소 수만큼 반복해야 한다(재현: 목록 항목 5개의 `padding`을 바꾸려면 5번 선택·편집 반복).
- **원 요구·출처**: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 다중 선택·일괄 적용을 선택. 참고 기능: designmode.app 다중 선택(Shift/Cmd/Ctrl-클릭), "Select matching layers"(같은 태그·클래스), Changes 탭 일괄 적용.
- **목표**:
  1. Shift 또는 Cmd/Ctrl-클릭으로 선택 집합에 요소를 추가·제거하고, 공통 속성을 한 번 편집하면 선택된 모든 요소에 미리보기가 적용된다.
  2. "같은 요소 모두 선택"으로 같은 소스 위치(`data-domirror` 값) 요소를 한 번에 선택하고, 위치가 없으면 같은 태그+클래스로 폴백한다(intent Q1 답변 ④).
  3. 변경 내역·AI 프롬프트·MCP에는 기존 `changeKey` 병합 규칙으로 기록되어 같은 소스 위치 인스턴스는 1건이 된다.
- **다음 단계·인계 지시**: 미해결 질문은 intent 단계에서 확정 완료(Q1 → ④). 구현 착수는 사용자 명시 지시 후 4단계 파이프라인으로 진행한다. INT-012 인스턴스 탐색(`scanInstances`) 재사용 여부는 §3·§9 D-04에서 대조했다(재사용하지 않음). 관련 intent: INT-018, INT-019, INT-020.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- 피커 클릭의 수식키(Shift, Meta(Cmd), Ctrl) 판별과 "추가/토글" 콜백 분기(`picker.ts`).
- 다중 선택 집합 상태(기준 요소 1개 + 추가 요소 목록, 상한 포함)를 DOM 비의존 순수 모듈로 분리(신규 `packages/extension/src/multi-select.ts`).
- "같은 요소 모두 선택" 대상 수집: `data-domirror` 값 일치 우선, 없으면 태그+클래스 일치 폴백.
- 다중 선택 지속 강조(여러 박스) — `panel.ts` `createSelectionHighlight` 확장.
- 다중 선택 상태에서 `#edit`가 선택 집합 전체에 미리보기를 적용하고, 원복·전체 원복이 모든 요소를 되돌림(`content.ts`, 기존 `EditTracker`·`AppliedStyles` 재사용).
- 패널에 선택 수 표시, "같은 요소 모두 선택" 버튼, 다중 선택 해제 수단 추가(`panel.ts`).
- 관련 단위 테스트와 `README.md` 사용법·알려진 한계 갱신.

### Out-of-scope
- 다중 선택 상태의 코멘트·3D 레이어(exploded view)·컴포넌트 트리 동기화(트리·3D 선택은 기존대로 단일 선택으로 교체).
- Figma식 정렬·분배 버튼.
- React fiber 인스턴스 기준 선택(②, INT-012 `scanInstances` 확장) — Q1 답변에서 제외.
- 서버(`packages/server`)·`StyleChange` 계약 변경.
- 키보드 단축키(Esc 해제 등) 신설 — 기존 content.ts에 keydown 처리 없음, 패널 버튼으로 대체.

## 3. 영향 시스템 · 모듈 · 데이터
인용 경로·라인은 현재 워킹트리(미커밋 변경 포함) 실측값이다. **정정**: intent `- 참조:`의 `content.ts:1281`→실측 `:1351`, `change-log.ts:22`→`:24`, `:39`→`:41`(INT-017 등 미커밋 변경으로 드리프트). `picker.ts:83`, `instance-count.ts:38`은 일치.

| 모듈 | 위치 | 현재 사실 | 변경 |
| :--- | :--- | :--- | :--- |
| 피커 | `packages/extension/src/picker.ts:83` | `createPicker(onPick, options)`, Element 1개 콜백 | `PickerOptions`(`:9-18`)에 `onMultiPick?` 추가 |
| 피커 클릭 | `picker.ts:162-170` | `button !== 0` 무시, `altKey`이면 `onAltPick`(`:166`), 차단 시 `onBlocked`, 아니면 `onPick` | Alt 분기 뒤 Shift/Meta/Ctrl 분기 추가 |
| 피커 이벤트 | `picker.ts:57`, `:188-205`, `:206-224` | `SUPPRESSED_EVENTS`(pointerdown/mousedown/pointerup/mouseup/dblclick/auxclick) capture 차단, `start`/`stop` | 변경 없음(수식키 클릭 기본 동작도 이미 차단됨) |
| 피커 API | `picker.ts:20-25`, `:225-234` | `start`/`stop`/`highlight(el, label?)` 단일 | 변경 없음 |
| 세션 연결 | `packages/extension/src/content.ts:1351` | `createPicker((el) => current.select(el), {...})`, 옵션 `:1352-1356`(`onAltPick` `:1355`) | `onMultiPick: (el) => current.toggle(el)` 추가 |
| 기타 select 호출 | `content.ts:1390`(트리), `:1426`(exploded view) | `session.select(...)` | 단일 선택으로 교체(다중 집합 초기화) |
| 세션 | `content.ts:643` `class EditSession`, `:663` `#selected`, `:780-782` `selectedElement()`, `:784-796` `select(el)` | 단일 선택 | `#multi`(다중 집합) 추가, `toggle(el)`·`selectMatching()`·`clearMulti()` 추가 |
| 선택 해제 | `content.ts:798-813` `blocked(reason)` | `#selected = null`, `#highlight.set(null)` | 다중 집합도 초기화 |
| 편집 | `content.ts:1017-1069` `#edit`, `:1063` `this.#tracker.edit(this.#log, el, change)` | 단일 요소 | 선택 집합 각 요소에 `tracker.edit` 반복 |
| 원복 | `content.ts:1071` `#revert`, `:1082` `#revertAll`, `:1014` `restoreAll()` | key 단위 원복 | 변경 없음(key별로 여러 요소 보관됨) |
| 편집기 렌더 | `content.ts:1116-1124` `#renderEditor` | 단일 요소 computed 값 | 기준 요소 값 표시 유지 |
| 적용기 | `packages/extension/src/applier.ts:37` `applyStyle`, `:46` `restoreStyle`, `:62` `elements: Map<StyledElement, ElementState>`, `:96` `AppliedStyles.apply` | key 하나에 여러 요소 지원 | 재사용(변경 없음) |
| 추적기 | `packages/extension/src/edit-tracker.ts:25` `EditTracker.edit` → `recordChange` | 같은 소스 여러 요소 지원(`test/edit-tracker.test.ts:112`) | 재사용(변경 없음) |
| 변경 키 | `packages/extension/src/change-log.ts:24` `changeKey`, `:25-27` | 자기 위치: `file:line:col|property`, 조상/위치 없음: `where|selectorHint|property` | 변경 없음 |
| 변경 기록 | `change-log.ts:41` `recordChange(log, next, active)`, `:47-52` | 같은 key면 최초 before·id 유지, after 갱신 | 변경 없음 |
| 전송 필터 | `change-log.ts:61` `sendable` | source null 항목 제외 | 변경 없음 |
| 공유 타입 | `packages/shared/src/types.ts:33-55` `StyleChange`, `:65` `StyleChangeInput`, `:21-24` `InstanceCount` | — | 변경 없음 |
| 소스 위치 | `packages/shared/src/constants.ts:1` `DOMIRROR_ATTR = 'data-domirror'`, `packages/shared/src/location.ts:11` `formatSourceLocation`, `:16` `parseSourceLocation` | 값 형식 `파일:라인:컬럼` | 변경 없음 |
| 위치 헬퍼 | `packages/extension/src/source-locator.ts:44` `locate`, `:75` `sameSourceSelector`, `:81` `countSameSource`, `:86` `selectorHint`(클래스 3개, `:38` `HINT_MAX_CLASSES`) | 같은 소스 선택자 생성 가능, 태그+클래스 헬퍼 없음 | 재사용 + 태그+클래스 매칭은 `multi-select.ts`에 신규 |
| 선택 강조 | `packages/extension/src/panel.ts:395` `createSelectionHighlight(root)`, 인터페이스 `:386-389`, rAF 추적 `:404-423`; 생성 `content.ts:694`, set `:786` | `.selected-outline` 1개 | 다중 박스 `setMany(els)` 추가 |
| 패널 위치 | `panel.ts:139-175` `renderLocation`, `:21` `LocationView`, `:158`/`:168` "같은 소스에서 나온 요소 N개", `:129-137` `contextLines`(`:133` 인스턴스) | — | 선택 수·"같은 요소 모두 선택"·"선택 해제" 버튼 추가 |
| 패널 편집기 | `panel.ts:219` `renderEditor`, `:213-216` `EditorHandlers.onEdit`, `:310` `renderChanges`, `:355` `renderVerify` | — | 변경 없음 |
| 프롬프트 | `packages/extension/src/prompt.ts:129-174` `changesPrompt`(`:155` "병합·중복 제거를 하지 않는다"), `:196` `changesPromptInput`, `:176` `selectionPrompt`, `:218` `buildPrompt` | 내역 순서대로 출력 | 변경 없음(내역이 이미 `changeKey`로 병합됨) |
| 인스턴스 탐색 | `packages/extension/src/instance-count.ts:38` `scanInstances(component, limit)`, 반환 `:27-32` `InstanceScan`; 호출 `runtime-inspect.ts:22`, import `page-bridge.ts:8`(MAIN world) | fiber 계수만, Element 목록 없음, ISOLATED와 브리지 메시지로만 교신 | 재사용 안 함(D-04) |
| 전송 경로 | `content.ts:439-470` `onSend`, `:918` `EditSession.collect`, `service-worker.ts:41`, `relay.ts:76-82` POST `/changes`, 서버 `packages/server/src/http.ts:90` `handlePostChanges`, `schema.ts:78-80` | 배열 길이 상한 없음 | 변경 없음 |
| 문서 | `README.md:257` `## 사용법`, `:262` 선택, `:263` 편집, `:269` Alt+클릭, `:308` 키보드 한계, `:313` 같은 소스 여러 요소, `:321` 수동 확인 체크리스트 | — | 다중 선택 사용법·한계·체크리스트 추가 |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (수식키 다중 선택)**: 피커 활성 상태에서 Shift, Meta(Cmd), Ctrl 중 하나를 누른 채 왼쪽 클릭하면 `onMultiPick(target)`을 호출한다. Alt 클릭(`onAltPick`, `picker.ts:166`)이 우선하며, 차단 요소는 기존대로 `onBlocked`로 간다. 수식키 없는 일반 클릭은 기존 `onPick`(단일 선택 교체)과 동일하게 동작한다.
- **FR-2 (토글 의미)**: `toggle(el)`은 선택 집합에 없는 요소를 추가하고 있는 요소를 제거한다. 선택이 비어 있으면 해당 요소를 기준 요소로 단일 선택한다. 기준 요소를 제거하면 남은 요소 중 가장 먼저 추가된 요소가 기준이 되고, 모두 제거되면 선택 없음 상태가 된다.
- **FR-3 (같은 요소 모두 선택)**: 패널 버튼으로 기준 요소와 같은 종류의 요소를 문서에서 모두 선택한다. 기준: ① 기준 요소 자신에 `data-domirror` 값이 있으면 같은 값을 가진 요소(`sameSourceSelector`, `source-locator.ts:75`), ② 없으면 같은 태그명 + 같은 클래스 집합(순서 무관, 완전 일치)을 가진 요소. DOMirror 자체 UI(`isOwn`)·차단 대상 요소는 제외한다. 결과는 기존 집합을 대체하며 기준 요소를 유지한다.
- **FR-4 (선택 수 상한)**: 선택 집합은 `MAX_MULTI_SELECT = 50`개를 넘지 않는다. 토글로 상한을 넘기려 하면 추가하지 않고 패널에 안내한다. FR-3 결과가 상한을 넘으면 문서 순서 앞쪽 50개(기준 요소 포함)만 선택하고 "N개 중 50개 선택" 안내를 표시한다.
- **FR-5 (일괄 미리보기 적용)**: 선택 요소가 2개 이상일 때 속성 편집 1회는 선택 집합의 모든 요소에 각각 `LocalChange`를 만들어 `EditTracker.edit`(`edit-tracker.ts:25`)로 적용한다. 각 요소의 `before`는 그 요소 자신의 값이다. 같은 소스 위치(자기 위치) 요소들은 `changeKey`(`change-log.ts:24`)로 1건으로 합쳐지고, 위치가 다른 요소는 위치별로 1건씩 기록된다.
- **FR-6 (원복)**: 변경 항목 원복(`#revert`)·전체 원복(`#revertAll`)·세션 종료(`restoreAll`)는 일괄 적용된 모든 요소의 인라인 스타일을 원래대로 되돌린다.
- **FR-7 (다중 강조·패널 표시)**: 선택된 모든 요소에 지속 강조 박스를 표시하고(기준 요소는 구분 스타일), 패널에 "N개 선택됨"과 "선택 해제" 버튼을 표시한다. 편집기 값은 기준 요소의 computed 값을 보여준다.
- **FR-8 (단일 선택 경로 불변)**: 일반 클릭·컴포넌트 트리 선택(`content.ts:1390`)·exploded view 선택(`content.ts:1426`)은 다중 집합을 비우고 단일 선택으로 교체한다. 다중 선택 중에도 코멘트·런타임 정보·props 인스펙터는 기준 요소 기준으로만 동작한다.
- **FR-9 (기록·전송 계약 불변)**: 변경 내역·AI 프롬프트(`changesPrompt`)·MCP 전송은 기존 경로를 그대로 쓰며 `StyleChange`·서버 스키마 필드를 추가하지 않는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (외부 의존성 0)**: `packages/extension/package.json`에 런타임 의존성을 추가하지 않는다.
- **NFR-2 (성능)**: FR-3 수집은 `querySelectorAll` 1회 + 필터로 끝내고, 선택·강조 대상은 상한 50개로 제한한다. 강조 박스는 기존 rAF 추적 루프 1개에서 함께 갱신한다(요소별 별도 rAF 금지).
- **NFR-3 (테스트 가능성)**: 선택 집합 상태 전이(추가·토글·상한·기준 승계)와 매칭 판정(같은 소스/태그+클래스)은 DOM 비의존 순수 함수로 `multi-select.ts`에 두고 vitest로 검증한다(content.ts는 단위 테스트 없음).
- **NFR-4 (계약 무변경)**: `packages/shared`·`packages/server` diff 0건.
- **NFR-5 (환경)**: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션(Manifest V3). 검증 명령은 루트 `package.json` scripts(`vitest run`, `oxlint .`, `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `pnpm -r build`).

## 6. 인터페이스 · 데이터 스키마
### 6.1 피커 옵션 *(확정)*
```ts
// packages/extension/src/picker.ts PickerOptions(:9-18) 확장
interface PickerOptions {
  // ...기존 overlayRoot, isOwn, onBlocked, onAltPick?
  /** Shift/Meta/Ctrl + 클릭. 미지정이면 일반 onPick으로 처리 */
  onMultiPick?: (el: Element) => void;
}
```
판정: `event.altKey && onAltPick` → Alt 처리, 그 외 `(event.shiftKey || event.metaKey || event.ctrlKey) && onMultiPick` → 차단 검사 후 `onMultiPick`.

### 6.2 다중 선택 순수 모듈 *(초안 — `packages/extension/src/multi-select.ts`)*
```ts
export const MAX_MULTI_SELECT = 50;

export interface MultiSelection<T> {
  readonly anchor: T | null;
  readonly items: readonly T[]; // anchor 포함, 추가 순서
}

export type ToggleResult<T> =
  | { kind: 'ok'; selection: MultiSelection<T> }
  | { kind: 'limit'; selection: MultiSelection<T> };

export function toggleSelection<T>(sel: MultiSelection<T>, item: T, max?: number): ToggleResult<T>;
export function replaceSelection<T>(anchor: T, matches: readonly T[], max?: number): { selection: MultiSelection<T>; total: number };

/** 매칭 키: data-domirror 값이 있으면 'src:'+값, 없으면 'tag:'+tagName+'|'+정렬된 클래스 */
export function matchKey(tagName: string, classList: readonly string[], sourceAttr: string | null): string;
```

### 6.3 세션·강조 *(초안)*
- `EditSession`: `toggle(el: Element)`, `selectMatching()`, `clearMulti()`, 내부 `#multi: MultiSelection<Element>`. `#selected`는 항상 `#multi.anchor`와 같다.
- `SelectionHighlight`(`panel.ts:386-389`): `setMany(els: readonly Element[], anchor: Element | null)` 추가, 기존 `set(el)`은 `setMany(el ? [el] : [], el)`과 동치.

### 6.4 용어
- **기준 요소(anchor)**: 편집기 값·런타임 정보·코멘트의 대상이 되는 선택 요소 1개.
- **선택 집합**: 기준 요소 포함 일괄 적용 대상 요소 목록.
- **기각 접근**: fiber 인스턴스 기준 선택(Q1 ②), 다중 선택 전용 변경 필드(`StyleChange.targets` 등).

## 7. 예외 · 엣지 케이스
- **E-1 (Alt+Shift 동시)**: Alt가 우선해 간격 보기로 처리한다.
- **E-2 (macOS Ctrl+클릭)**: `contextmenu` 또는 `button !== 0`으로 들어오면 기존 `button !== 0` 무시 규칙에 따라 선택하지 않는다(미확인 — 브라우저 검증에서 확인, Shift/Cmd로 대체 가능하므로 차단 요인 아님).
- **E-3 (차단 요소)**: 수식키 클릭이라도 `elementBlockedReason` 대상이면 `onBlocked`로 처리하고 집합을 바꾸지 않는다.
- **E-4 (DOM에서 제거된 요소)**: 편집·강조 시 `!el.isConnected` 요소는 집합에서 제외한다. 기준 요소가 제거되면 FR-2 승계 규칙을 따른다.
- **E-5 (값이 다른 요소들)**: 요소마다 현재 값이 달라도 편집은 같은 새 값을 모두에 적용하고, `before`는 요소별로 기록한다. 같은 소스 key로 병합될 때는 `recordChange` 규칙대로 최초 기록의 `before`가 유지된다.
- **E-6 (조상 위치·위치 없음 요소)**: `changeKey`가 `where|selectorHint|property`라 `selectorHint`(id·클래스 3개)가 다르면 별도 건이 된다. 위치 없음 항목은 `sendable`(`change-log.ts:61`)에서 제외되어 MCP로 가지 않는다(기존 동작 유지).
- **E-7 (상한 초과)**: FR-4 — 추가 거부 또는 앞쪽 50개만 선택 + 안내.
- **E-8 (보호 영역)**: 보호된 소스 위치(`protected`) 요소는 기존 단일 편집과 같은 가드를 요소별로 적용하고, 가드에 걸린 요소는 적용에서 제외한다.
- **E-9 (클래스 없는 요소 폴백)**: 태그+빈 클래스 집합으로 매칭하면 과다 선택되므로, 위치도 클래스도 없는 기준 요소에서는 "같은 요소 모두 선택"을 비활성화한다.

## 8. 수용 기준 (AC-n)
- **AC-1**: `multi-select.test.ts`에서 토글 추가·제거, 빈 집합 첫 토글 시 기준 설정, 기준 제거 시 승계, 모두 제거 시 null, 상한 50 초과 시 `kind: 'limit'`, `replaceSelection`의 50개 절단·`total` 반환이 통과한다.
- **AC-2**: `multi-select.test.ts`에서 `matchKey`가 같은 `data-domirror` 값이면 일치, 값이 없을 때 같은 태그+클래스(순서 무관)면 일치, 클래스가 하나라도 다르면 불일치를 반환한다.
- **AC-3**: `picker.test.ts`에서 Shift/Meta/Ctrl 클릭은 `onMultiPick`, 일반 클릭은 `onPick`, Alt(+Shift) 클릭은 `onAltPick`, 차단 요소 수식키 클릭은 `onBlocked`를 호출한다.
- **AC-4**: `edit-tracker.test.ts`(또는 `change-log.test.ts`)에서 같은 소스 위치 요소 5개에 같은 속성을 적용하면 내역 1건, 위치가 다른 요소 2개는 2건이 되고, 원복 시 5개 요소의 인라인 스타일이 모두 원래대로 돌아온다.
- **AC-5 (브라우저)**: 데모 앱에서 ① 일반 클릭 단일 선택 동작 불변, ② Shift/Cmd 클릭으로 3개 선택 후 `padding` 1회 편집 시 3개 모두 미리보기 반영, ③ "같은 요소 모두 선택"으로 같은 소스 목록 항목 전부 선택, ④ 변경 내역에 같은 소스 1건, ⑤ 전체 원복 후 잔류 인라인 스타일 0건, ⑥ 콘솔 에러 0건.
- **AC-6**: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` Exit 0, `packages/shared`·`packages/server` diff 0건, extension 런타임 의존성 추가 0건.
- **AC-7**: `README.md`에 다중 선택·같은 요소 모두 선택 사용법, 상한 50, 수동 확인 체크리스트 항목이 추가된다.

## 9. 가정과 리스크
### 결정 기록 (Decisions)
- **D-01** (intent 승계): 우선순위 `P2` — 근거: 사용자 선택(2026-11-29) / 폐기 대안: `P1`.
- **D-02** (intent 승계): INT-018~021 4개 분리 — 근거: 사용자 직접 지시 / 폐기 대안: 1개 병합.
- **D-03** (intent Q1): "같은 요소 모두 선택" 기준 = `data-domirror` 우선, 없으면 태그+클래스 폴백 — 근거: 소스 위치가 같으면 에이전트 수정도 1건 / 폐기 대안: ① 단독, ② fiber 인스턴스, ③ 단독.
- **D-04** (spec): INT-012 `scanInstances` 재사용하지 않음 — 근거: MAIN world fiber 계수만 하고 Element 목록을 반환하지 않으며 ISOLATED와 브리지 메시지로만 교신(`instance-count.ts:38`, `page-bridge.ts:8`), 기준 ③/①은 content script에서 DOM 질의로 충분 / 폐기 대안: 브리지 계약 확장.
- **D-05** (spec): 선택 수 상한 `MAX_MULTI_SELECT = 50` — 근거: intent "수치 spec에서 확정", 강조 박스·편집 반복 비용 제한, 목록·카드 화면 실사용 규모 / 폐기 대안: 무제한, `MAX_LAYERS`(150) 수준.
- **D-06** (spec): 변경 기록은 기존 `changeKey` 병합에 맡기고 프롬프트·서버를 건드리지 않음 — 근거: intent 제약 "서버·`StyleChange` 계약 변경 0 목표", `AppliedStyles`(`applier.ts:62`)가 이미 key당 여러 요소 보관 / 폐기 대안: 다중 대상 전용 필드 추가.

### 가정
- 같은 `data-domirror` 값 요소는 같은 소스 위치에서 렌더된 것으로 본다(`countSameSource` `source-locator.ts:81`과 같은 전제).
- 일괄 적용 대상의 소스 위치는 요소별로 다를 수 있다(intent 전제) — 위치별 1건씩 기록된다.

### 리스크
- **R-1 (INT-017 병행 충돌)**: INT-017이 `active`이며 `content.ts`·`change-log.ts` 등이 미커밋 수정 상태다. 착수 전 INT-017 마감·커밋 여부를 확인하고, 신규 로직은 `multi-select.ts`로 분리해 `content.ts` diff를 줄인다. 라인 번호는 착수 시 재확인한다.
- **R-2 (단일 선택 회귀)**: `select`/`blocked`/트리·3D 선택 경로가 다중 집합 초기화를 누락하면 이전 선택이 남는다. → FR-8과 AC-5 ①로 확인.
- **R-3 (편집 반복 비용)**: 50개 × `getComputedStyle`/적용. → 상한과 `isConnected` 필터로 제한.
- **R-4 (macOS Ctrl+클릭)**: 이벤트 형태 미확인(E-2). → 브라우저 검증에서 확인하고 한계를 README에 기록.
- **R-5 (content.ts 단위 테스트 공백)**: 상태 전이·매칭을 순수 모듈로 분리하고 통합 동작은 브라우저 검증으로 커버.

### 인계 충실성 11범주 대조표
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경` `- 원 요구:` | §1 원 요구·출처(원문 인용) | §2 Step 목표 | 통과 |
| ② 문제·영향 | `## 문제` | §1 배경·재현 | §5 리스크 | 통과 |
| ③ 제안 결과 | `## 제안 결과` | §4 FR-1~FR-9, §8 AC-1~AC-7 | §3 태스크 매핑 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템`, `- 참조:` | §3 실측 표 + 라인 정정 주석 | §2 Step별 대상 파일 | 통과 |
| ⑤ 제약 | `## 제약` | §5 NFR-1~5, §7 E-1~E-9, FR-8·FR-9 | §4 불변 계약 점검, §5 | 통과 |
| ⑥ 결정 `D-n` | `- D-01`, `- D-02`, Q1 답변 | §9 D-01~D-06 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 Out-of-scope, §9 가정 | §5 범위 경계 | 통과 |
| ⑧ 용어·기각 접근 | Q1 선택지·D 폐기 대안 | §6.4 용어·기각 접근 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` | §1 재현, §5 NFR-5 | §4 DoD 명령 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`(1건 완료), `## 제약` 상한 수치 | §9 D-05·가정·리스크, §10 0건 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`, `- 관련 intent:` | §1 다음 단계(INT-012 대조 결과 포함) | §3, §6 | 통과 |

- **모의 독해 판정**: 통과 — 새 세션이 `spec.md`·`plan.md`만으로 대상 파일·인터페이스·상한·검증 명령을 파악해 구현과 Tier 3 검증을 완결할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
