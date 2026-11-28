# Spec: 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택
- Intent: [INT-015](intent.md) | Status: done | 작성일: 2026-11-28
- Intent updated_at: 2026-11-28T16:20:33+09:00

## 1. 개요
- **목적**: 현재 `<domirror-panel>` 위치 슬롯(`packages/extension/src/panel.ts:121-122`)이 선택 요소의 owner chain을 최대 8단계(`BRIDGE_OWNER_MAX = 8`, `packages/shared/src/constants.ts:17`) 정적 텍스트 1줄로만 표시하는 한계를 해소한다. React Anatomy 스타일의 인터랙티브 컴포넌트 트리·서브트리 집중(Isolate) UI와 화면 요소 ↔ 컴포넌트 트리 간 양방향 하이라이트·선택을 기존 `<domirror-panel>` Shadow DOM 내부 탭/슬롯으로 통합한다.
- **출처**: `IDEA-20261125-01` (승격 완료: `docs/intent/_ideas/DONE.md:12`, 대화 요청).
- **핵심 가치**: 개발자가 DevTools 전환 없이 DOMirror 오버레이 안에서 부모·자식·반복 컴포넌트 인스턴스 계층을 탐색하고, 특정 서브트리만 격리 분석하며, 화면에서 가려진 부모 래퍼 컴포넌트를 트리에서 클릭해 기존 CSS 편집·코멘트·AI 프롬프트 복사·MCP 전송 흐름(`EditSession.select`, `packages/extension/src/content.ts:528-538`)으로 즉시 연결한다.
- **인계 지시**: `intent.md` 미해결 질문 2건 확정(Q1: `<domirror-panel>` 내부 탭/슬롯 통합, Q2: React Fiber 전용·비-React 시 트리 탭 비활성화) 이후 본 명세(`spec.md`)와 계획(`plan.md`)으로 Spec/Plan Gate를 개방한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- `<domirror-panel>` Shadow DOM(`packages/extension/src/content.ts:182-244`) 내부 탭/슬롯 구조 확장(`속성` / `트리` 탭 전환, 비-React 페이지에서 `트리` 탭 비활성화).
- MAIN world(`page-bridge.ts`)에서 React Fiber 트리를 순회해 컴포넌트 계층 스냅샷(부모·자식·반복 인스턴스 수·DOM 연결 여부)을 직렬화하여 ISOLATED world(`runtime-bridge.ts`)로 전달하는 브리지 프로토콜 확장.
- 컴포넌트 트리 UI: 노드 펼침/접기, 컴포넌트 이름·반복 인스턴스 배지 표시, 노드 검색/필터 또는 새로고침, 특정 노드 기준 **서브트리 집중(Isolate)** 및 브레드크럼/전체 트리 복귀.
- **양방향 하이라이트 및 선택**:
  - **화면 → 트리**: 페이지에서 요소를 클릭(`EditSession.select`)하면 트리에서 대응 컴포넌트 노드를 자동 확장·선택·스크롤 표시.
  - **트리 → 화면(호버)**: 트리 노드에 마우스를 올리면 해당 컴포넌트의 대표 DOM 요소(또는 서브트리 영역)를 페이지 위 Shadow DOM 프리뷰 오버레이로 하이라이트.
  - **트리 → 화면(클릭)**: 트리 노드를 클릭하면 대응 DOM `Element`를 해석해 `EditSession.select(el)`을 호출, 기존 CSS 편집·코멘트·AI 프롬프트·MCP 전송 대상으로 즉시 연결.
- React Fiber 순회·트리 빌더·서브트리 필터·브리지 응답 검증 등 순수 로직의 `vitest` 단위 테스트.

### Out-of-scope
- Chrome DevTools 전용 패널 신설 및 도킹 사이드바 별도 창(`D-01`, Q1 폐기 대안).
- Vue 3 등 비-React 프레임워크의 `data-domirror-component` 기반 폴백 트리(Q2 결정: React Fiber 전용으로 한정).
- 3D 컴포넌트 레이어 분해도(`INT-014`: `docs/intent/planned/INT-014-3d-exploded-layer-view/intent.md`).
- 실시간 중첩 Props 인스펙터 및 MCP props 전송 확장(`INT-016`: `docs/intent/planned/INT-016-live-props-inspector/intent.md`).
- `packages/server` 공개 MCP 엔드포인트/스키마 변경(기존 `POST /changes`, `POST /comments` 계약 그대로 유지).
- `iframe` 및 페이지 내부 Shadow DOM 내부 컴포넌트 탐색(플랫폼 한계 유지).

## 3. 영향 시스템 · 모듈 · 데이터
> 아래 모든 `경로:라인`은 현재 워킹 트리 기준 ±0행 실측 결과다. (`intent.md` 작성 이후 `INT-013` 반영·`INBOX` 승격으로 라인이 이동한 4건은 원문 인용과 현행 ±0행 위치를 병기한다.)

| 파일 경로 (DOMirror 기준) | 현행 ±0행 근거 및 역할 | INT-015 변경 내용 |
| :--- | :--- | :--- |
| `packages/extension/src/content.ts` | `:60-96` 호스트/CSS, `:100-121` `interface Panel`(`intent.md` 인용 `:56-117`은 INT-013 `refreshCopy` 추가로 `:121`까지 확장), `:182-432` `createPanel`(슬롯 `:197-202`), `:528-538` `EditSession.select(el)`, `:975-1021` `activate`/`deactivate` | 탭 바(`속성`/`트리`)·`tree` 슬롯 및 `TREE_CSS` 주입, 비-React 페이지 트리 탭 비활성화 제어, 트리 클릭→`session.select(el)` 및 화면 선택→트리 동기화 연결, 비활성화 시 트리 상태·오버레이 정리 |
| `packages/extension/src/panel.ts` | `:98-124` `runtimeLines`, `:121-122` owner chain 1줄 렌더(`intent.md` 인용 `:91-100`은 현행 `:98-124`로 이동), `:384-439` `createSelectionHighlight` | 기존 `속성` 탭 슬롯 렌더 유지(하위 호환), 필요 시 owner chain 영역에서 트리 탭 이동 링크 또는 선택 동기화 연계 |
| `packages/extension/src/picker.ts` | `:20-23` `interface Picker`(`start`/`stop`), `:25-52` `PICKER_CSS`, `:57-79` 차단 판정(`intent.md` 인용 `:57-67`은 INT-013 `elementBlockedReason` 추가로 `:57-79`로 확장, `:25-80`은 ±0행 일치), `:83-120` 클로저 내부 `outline`/`label`/`draw()` | 외부(트리 호버)에서 특정 `Element`를 프리뷰 하이라이트/해제할 수 있는 `highlight(el: Element \| null, label?: string): void` 메서드 추가(또는 동일 Shadow DOM 내 프리뷰 오버레이 노출) |
| `packages/extension/src/page-bridge.ts` | `:21-32` `isBridgeRequest`, `:39-52` `respond(request)` (±0행 일치, DOM/함수 비포함 응답 규칙 `:50`) | `type: 'tree'`(컴포넌트 트리 스냅샷 조회) 및 `type: 'tree:mark'`(트리 노드 id → 대표 DOM 요소에 일회용 `BRIDGE_MARKER_ATTR` 마킹) 요청 디스패치 추가 |
| `packages/extension/src/runtime-bridge.ts` | `:35-40` 요청 생성, `:50-71` 응답 화이트리스트 검증, `:99-104` `cleanup()`, `:117-122` `BRIDGE_MARKER_ATTR` 마킹·제거 | `requestComponentTree()` 및 `resolveTreeNodeElement(nodeId)` 클라이언트 함수 추가, 화이트리스트 검증 및 마커 즉시 제거 보장 |
| `packages/extension/src/react-runtime.ts` | `:7-18` `FiberLike`, `:36-49` 컴포넌트 태그 상수, `:186-200` `ownerChain` | `HOST_COMPONENT = 5` 상수 추가(필요 시), 컴포넌트 Fiber 판별 유틸 재사용 |
| `packages/extension/src/devtools-hook.ts` | `:17` `FIBER_VISIT_LIMIT = 20_000`, `:45-69` `getFiberRoots` 기반 탐색 | 트리 스냅샷 생성 시 React 루트 획득 경로로 재사용 |
| `packages/extension/src/instance-count.ts` | `:13-25` `currentTreeRoot` 및 `scanInstances` | DOM 폴백 루트 탐색 및 컴포넌트별 반복 인스턴스 수 계산 로직 재사용/연계 |
| `packages/extension/src/component-tree.ts` *(신규)* | 순수 로직 모듈 (MAIN world 번들 포함) | Fiber 루트 탐색(`devtools-hook` → DOM `fiberFromNode` 폴백), 컴포넌트 트리 직렬화(`TreeNodeSnapshot`), 반복 인스턴스 집계, `FIBER_VISIT_LIMIT` 상한, 노드 ID ↔ 대표 `Element`(첫 번째 `HostComponent` `stateNode`) 해석 |
| `packages/extension/src/tree-ui.ts` *(신규)* | UI·상태 모듈 (ISOLATED world 번들 포함) | `TREE_CSS`, 순수 DOM(`textContent` 전용, `innerHTML` 금지) 트리 렌더러, 펼침/접기, 서브트리 집중(Isolate) 상태·브레드크럼·해제, 검색 필터, 선택 노드 자동 확장·스크롤, hover/click 콜백 |
| `packages/shared/src/constants.ts` | `:11-17` `BRIDGE_CHANNEL`, `BRIDGE_MARKER_ATTR`, `BRIDGE_TIMEOUT_MS = 300`, `BRIDGE_OWNER_MAX = 8` | 필요 시 트리 브리지 타임아웃/노드 상한 상수 추가(기존 상수 불변) |
| `packages/extension/package.json` | `:10-15` `@domirror/shared` 단일 런타임 의존성(±0행 일치) | 변경 없음(외부 런타임 의존성 0개 불변) |
| 참고 문서 (비수정) | `docs/intent/_ideas/DONE.md:12`(`intent.md` 인용 `INBOX.md:6`에서 승격 이동), `docs/intent/active/INT-013-react-runtime-fallback-prompt-ux/intent.md:26`(±0행 일치) | 수정 대상 아님(`INT-013`과의 병행 충돌 관리 대상) |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (패널 탭 통합 및 비-React 비활성화)**: `<domirror-panel>` Shadow DOM 상단에 `속성` / `트리` 탭 전환 UI를 제공한다. React Fiber 루트가 감지되지 않는 비-React 페이지에서는 `트리` 탭을 비활성화(클릭 불가 + 사유 툴팁/안내 표시)하고 기본 `속성` 탭만 동작한다.
- **FR-2 (컴포넌트 트리 스냅샷 생성)**: MAIN world(`page-bridge.ts` + `component-tree.ts`)는 `__REACT_DEVTOOLS_GLOBAL_HOOK__.getFiberRoots` 우선, 미가용 시 최상위 문서 DOM(`document.body` 하위)의 `fiberFromNode` → `currentTreeRoot` 폴백으로 React Fiber 루트를 찾아 사용자 컴포넌트(`FUNCTION_COMPONENT`, `CLASS_COMPONENT`, `FORWARD_REF`, `MEMO_COMPONENT`, `SIMPLE_MEMO_COMPONENT`) 계층 트리를 직렬화한다. 각 노드는 `id`, `name`, `parentId`, `childrenIds`, `instanceCount`(동일 컴포넌트 이름/타입 인스턴스 수), `hasDom`(연결된 `HTMLElement | SVGElement` 존재 여부)을 포함한다.
- **FR-3 (계층 트리 UI 탐색)**: `트리` 탭에서 부모·자식 계층을 들여쓰기 + 펼침/접기 토글로 표시한다. 반복 컴포넌트는 인스턴스 수 배지(예: `×3`, 2개 이상일 때)를 표시하며, 새로고침 버튼으로 최신 DOM/React 커밋 트리를 재조회할 수 있다.
- **FR-4 (서브트리 집중 / Isolate)**: 임의의 트리 노드에서 `집중(Focus)` 액션을 실행하면 해당 노드를 최상위 루트로 삼아 자손 서브트리만 격리 표시한다. 집중 상태에서는 상단에 현재 집중 경로(브레드크럼)와 `전체 트리 보기` 해제 버튼을 표시해 즉시 원복할 수 있다.
- **FR-5 (화면 → 트리 양방향 동기화)**: 사용자가 페이지에서 요소를 클릭(`EditSession.select(el)`)하면, 해당 요소의 가장 가까운 React 컴포넌트에 대응하는 트리 노드를 찾아 조상 노드를 자동 펼침하고 활성 선택 상태로 하이라이트·스크롤한다. 현재 서브트리 집중 중이고 선택된 요소가 집중 서브트리 밖에 있으면 전체 트리로 자동 해제(또는 해제 안내) 후 해당 노드를 표시한다.
- **FR-6 (트리 → 화면 호버 하이라이트)**: 트리 노드에 마우스를 올리면(`mouseenter`/`focus`) 해당 컴포넌트의 대표 DOM 요소를 조회해 페이지 위 Shadow DOM 프리뷰 오버레이(`picker.highlight`)로 영역과 컴포넌트 이름을 표시한다. 마우스가 벗어나면(`mouseleave`/`blur`) 프리뷰를 즉시 제거한다.
- **FR-7 (트리 → 화면 선택 및 기존 편집·코멘트·MCP 연동)**: DOM이 연결된(`hasDom: true`) 트리 노드를 클릭하면 MAIN world에서 대표 DOM 요소(`HTMLElement | SVGElement`)를 일회용 `BRIDGE_MARKER_ATTR`로 마킹하고 ISOLATED world가 `document.querySelector`로 요소를 획득·마커 즉시 제거한 뒤 `EditSession.select(el)`을 호출한다. 이로써 화면에서 가려진 부모 래퍼 컴포넌트도 즉시 CSS 편집·코멘트·AI 프롬프트 복사·MCP 전송 대상이 된다.
- **FR-8 (패널·브리지 확장성)**: 탭 전환 구조와 `page-bridge.ts` 요청 타입 디스패치는 후속 intent(`INT-014` 3D 분해도, `INT-016` 실시간 Props)가 동일 패턴으로 슬롯/메시지를 추가할 수 있도록 깔끔하게 분리한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (외부 런타임 의존성 0개)**: `packages/extension/package.json:10-15`의 `@domirror/shared` 단일 의존성 원칙과 단일 IIFE 번들 구조(`packages/extension/build.mjs:9-14`)를 유지한다. 외부 트리/UI 라이브러리를 추가하지 않는다.
- **NFR-2 (XSS 방어)**: 모든 트리 노드 이름·배지·브레드크럼·안내 문구는 `textContent`로만 주입하며 `innerHTML` 사용을 금지한다(`panel.ts:126`, `comment-ui.ts:7` 컨벤션).
- **NFR-3 (대상 페이지 무침습)**: 모든 트리 UI·프리뷰 오버레이는 `<domirror-panel>` Shadow DOM 내부에 렌더링한다. `page-bridge.ts` 응답에 DOM 노드·함수를 포함하지 않는다(`page-bridge.ts:50`). 요소 해석에 사용한 `BRIDGE_MARKER_ATTR`은 `try/finally`로 즉시 제거하며, `deactivate()` 시 Shadow 호스트·오버레이·리스너를 100% 원복한다(`content.ts:1012-1021`).
- **NFR-4 (성능 및 순회 상한)**: Fiber 순회는 `FIBER_VISIT_LIMIT = 20_000`(`devtools-hook.ts:17`) 방문 상한과 트리 스냅샷 노드 상한(예: `MAX_TREE_NODES = 2_000`)을 두어 대형 앱에서도 메인 스레드 블로킹을 방지한다. 상한 도달 시 `truncated: true` 플래그를 반환해 UI에 안내 배지를 표시한다.
- **NFR-5 (실행 환경·호환성)**: `macOS / Node.js >=22.12 / pnpm@10.26.1 / Chrome Manifest V3 / 대상 React DOM v18.2~v19.3(Zero-config)` 환경에서 `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`가 오류 없이 통과한다.

## 6. 인터페이스 · 데이터 스키마
> 아래 스키마는 **초안(구현 단계 `code-planner` 확정 대상)**이며, `packages/server` 공개 MCP 계약(`StyleChange`, `ScreenComment`)은 변경하지 않는다.

### 6.1 브리지 메시지 프로토콜 확장 (`page-bridge.ts` ↔ `runtime-bridge.ts`, 채널 `BRIDGE_CHANNEL = 'domirror:bridge'`)
```ts
// [초안] 트리 스냅샷 요청 / 응답
export interface TreeSnapshotRequest {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree';
  id: string;
  /** 선택된 요소가 있으면 해당 요소의 가장 가까운 컴포넌트 노드 ID도 함께 반환 */
  selectedMarker?: string;
}

export interface TreeNodeSnapshot {
  id: string;            // 스냅샷 내 결정적 또는 순번 기반 노드 ID (예: "n0", "n1")
  name: string;          // componentName(fiber)
  parentId: string | null;
  childrenIds: string[];
  instanceCount: number; // 동일 컴포넌트 타입의 현재 커밋 트리 내 인스턴스 수
  hasDom: boolean;       // 하위에 연결된 HostComponent(HTMLElement | SVGElement) 존재 여부
}

export interface TreeSnapshotResponse {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:result';
  id: string;
  supported: boolean;          // React Fiber 루트 감지 여부 (false면 비-React)
  rootIds: string[];
  nodes: TreeNodeSnapshot[];
  selectedNodeId: string | null;
  truncated: boolean;          // 방문/노드 상한 도달 여부
}

// [초안] 트리 노드 → DOM Element 마킹 요청 / 응답
export interface TreeMarkRequest {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:mark';
  id: string;
  nodeId: string;
  marker: string;              // 일회용 BRIDGE_MARKER_ATTR 값
}

export interface TreeMarkResponse {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:mark:result';
  id: string;
  found: boolean;              // 대표 DOM 요소에 마커 부착 성공 여부
  reason?: 'stale-snapshot' | 'no-dom' | 'disconnected' | 'blocked';
}
```

### 6.2 `Picker` 인터페이스 확장 (`packages/extension/src/picker.ts`)
```ts
// [초안] 기존 Picker(:20-23)에 외부 호버 프리뷰 메서드 추가
export interface Picker {
  start(): void;
  stop(): void;
  highlight(el: Element | null, label?: string): void;
}
```

### 6.3 트리 UI 상태 (`packages/extension/src/tree-ui.ts`)
```ts
// [초안]
export interface TreeViewState {
  supported: boolean;
  rootIds: string[];
  nodesById: ReadonlyMap<string, TreeNodeSnapshot>;
  expandedIds: Set<string>;
  selectedNodeId: string | null;
  focusedRootId: string | null; // 서브트리 집중(Isolate) 대상 노드 ID
  truncated: boolean;
}
```

## 7. 예외 · 엣지 케이스
- **E-1 (비-React 페이지)**: React Fiber 루트를 찾지 못하면 `supported: false`를 반환한다. `트리` 탭은 비활성화(`disabled`) 상태를 유지하고 기존 `속성` 탭은 정상 동작한다.
- **E-2 (`null` 반환 / DOM 없는 컴포넌트)**: `hasDom: false` 노드는 트리에서 탐색·펼침/접기·서브트리 집중은 가능하지만 클릭 선택은 비활성(`DOM 없음` 배지 또는 비선택 처리)하고 `EditSession.select`를 호출하지 않는다.
- **E-3 (다중 DOM 자식 / Fragment 래퍼 컴포넌트)**: 부모 래퍼가 여러 Host DOM 자식을 반환할 때, `child`/`sibling` DFS로 처음 만나는 `isConnected && (HTMLElement | SVGElement)`를 대표 DOM 요소로 선택한다(호버·클릭 일관성 유지).
- **E-4 (스냅샷 이후 React 리렌더로 Fiber 스테일화)**: `tree:mark` 요청 시 이전 스냅샷의 `WeakRef`/캐시된 Fiber의 `stateNode`가 분리(`!el.isConnected`)되었거나 만료된 경우 `found: false, reason: 'stale-snapshot'`을 반환하고 UI가 자동으로 트리 스냅샷 재조회를 안내/수행한다.
- **E-5 (최상위 문서 제약 — `iframe`·Shadow DOM·`html`/`body`)**: `picker.ts:57-79`의 차단 규칙(`iframe`, `shadow-dom`, `root-element`)을 트리 선택 경로에도 동일 적용한다. `html`/`body`가 대표 요소로 잡히면 `reason: 'blocked'`로 차단하고 편집 대상으로 진입하지 않는다.
- **E-6 (대형 컴포넌트 트리 상한 도달)**: `FIBER_VISIT_LIMIT = 20_000` 또는 `MAX_TREE_NODES = 2_000` 초과 시 순회를 중단하고 `truncated: true`와 함께 부분 트리를 안전하게 반환하며, UI 상단에 `일부 노드 생략됨` 안내를 표시한다.
- **E-7 (호버 요청 경합 / 타임아웃)**: 트리 노드 위를 빠르게 이동할 때 `tree:mark` 요청이 중첩되면 `runtime-bridge.ts`의 단일 in-flight/최신 요청 우선 규칙으로 이전 응답을 폐기하고, 타임아웃(`BRIDGE_TIMEOUT_MS` 또는 트리 전용 타임아웃) 시 마커가 남지 않도록 `cleanup()`을 보장한다.
- **E-8 (DOMirror 자체 `<domirror-panel>` 요소 배제)**: DOM 폴백 루트 탐색 시 `data-domirror` 호스트 내부는 탐색에서 제외한다.

## 8. 수용 기준 (AC-n)
- **AC-1 (탭 통합 & 비-React 비활성화)**: React v18.2~v19.3 페이지에서 `<domirror-panel>` 내부에 `속성`·`트리` 탭이 표시되며, 비-React 페이지에서는 `트리` 탭이 비활성화되고 기존 `속성` 탭이 회귀 없이 동작한다.
- **AC-2 (트리 탐색 & 반복 인스턴스 표시)**: `트리` 탭을 열면 React 컴포넌트 부모·자식 계층이 표시되고 노드 펼침/접기가 동작하며, 2회 이상 렌더된 반복 컴포넌트에 인스턴스 수 배지(`×N`)가 표시된다.
- **AC-3 (서브트리 집중 & 해제)**: 임의 노드에서 `집중`을 선택하면 해당 노드를 루트로 한 자손 서브트리만 격리 표시되고, 상단 브레드크럼/해제 버튼으로 전체 트리로 복귀할 수 있다.
- **AC-4 (화면 → 트리 동기화)**: 페이지에서 요소를 클릭하면 `트리` 탭에서 해당 요소의 최근접 컴포넌트 노드가 자동 확장·선택된다.
- **AC-5 (트리 → 화면 호버 & 클릭 편집 연동)**: 트리 노드에 호버하면 페이지 위 해당 컴포넌트 영역이 하이라이트되고 벗어나면 사라진다. `hasDom: true`인 부모 래퍼 노드를 클릭하면 `EditSession.select(el)`이 호출되어 `속성` 탭의 CSS 편집·코멘트·AI 프롬프트 복사·MCP 전송 대상으로 즉시 연결된다.
- **AC-6 (엣지·무침습·무의존성 검증)**: `hasDom: false` 노드 클릭 시 오류 없이 안전 처리되고, 대형 트리 상한(`FIBER_VISIT_LIMIT`)·스냅샷 만료(`stale-snapshot`)가 단위 테스트로 검증된다. `deactivate()` 후 대상 페이지 DOM에 `data-domirror-probe` 및 `<domirror-panel>` 잔여물이 0건이며, `packages/extension/package.json`의 외부 런타임 의존성은 0개를 유지한다.
- **AC-7 (품질 게이트 통과)**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`가 모두 Exit Code 0으로 통과하고, React 페이지 브라우저 검증에서 콘솔 에러 0건·정상 렌더링을 확인한다.

## 9. 가정과 리스크
### 가정
- **A-1**: `INT-013`(현재 `active`이나 워킹 트리에 핵심 변경 반영됨)의 `content.ts`, `panel.ts`, `picker.ts` 변경분이 먼저 정리·유지된 상태에서 `INT-015` 구현이 진행된다.
- **A-2**: React v18.2~v19.3 페이지에서 `__REACT_DEVTOOLS_GLOBAL_HOOK__` 또는 DOM `__reactFiber$` 키 중 하나 이상을 통해 Fiber 루트에 접근 가능하다(Zero-config 전제).
- **A-3**: `tree:mark` 노드 참조는 MAIN world 메모리 내 `Map<string, FiberLike>`(최신 스냅샷 1개만 보관, 재조회/비활성화 시 교체·초기화)로 관리해 메모리 누수를 방지한다.

### 결정 요약 (`intent.md` 인계)
- **D-01**: 기존 `<domirror-panel>` Shadow DOM 내부 탭/슬롯으로 통합(Q1 확정) — 폐기 대안: Chrome DevTools 전용 패널, 별도 도킹 사이드바, 둘 다 지원.
- **D-02**: `IDEA-20261125-01`을 독립 `INT-015`로 승격하고 `INT-014`(3D 분해도)·`INT-016`(실시간 Props)과 분리 — 폐기 대안: 1개 통합 intent.
- **D-03**: 트리 클릭 요소를 `EditSession.select(el)`로 기존 CSS 편집·코멘트·MCP 전송까지 즉시 연결 — 폐기 대안: 읽기 전용 트리 탐색 한정.
- **D-04**: 순수 TS + Shadow DOM 무의존성 유지, 우선순위 `P2`, React Fiber 전용(Q2 확정) — 폐기 대안: 외부 UI 라이브러리 도입, 비-React 속성 폴백 트리.

### 리스크
- **R-1 (`INT-013` 충돌)**: `content.ts`·`panel.ts`·`picker.ts`가 `INT-013`과 겹친다. 구현 착수 전 `git status`와 `INT-013` 완료 여부를 확인한다.
- **R-2 (패널 너비 300px 제약)**: `.panel` 기본 너비 `300px`(`content.ts:75`)에서 깊은 컴포넌트 트리는 가로 오버플로가 발생할 수 있다 → `트리` 탭 내부 가로 스크롤 또는 컴팩트 들여쓰기(10~12px) + `text-overflow: ellipsis`로 완화한다.
- **R-3 (호버 빈번 호출 시 브리지 왕복 지연)**: 마우스 이동마다 `tree:mark` 왕복이 발생하면 지연·깜빡임이 생길 수 있다 → 짧은 디바운스/rAF 스로틀링과 최신 요청 ID 대조로 완화한다.

### 맥락 인벤토리 11범주 대조표 (인계 충실성 게이트)
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :---: |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` (`- 원 요구:`, `IDEA-20261125-01`) | §1 개요 | §2 실행 순서 | 완료 |
| ② 문제·영향 | `## 문제` (`panel.ts` owner chain 8단계 텍스트 한계) | §1 개요, §2 범위 | §5 리스크·파급 | 완료 |
| ③ 제안 결과 | `## 제안 결과` (트리 탐색·서브트리 집중·양방향 선택·편집 연동) | §4 FR-1~8, §8 AC-1~7 | §3 Intent 태스크 매핑 | 완료 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` (실측 ±0행 보정 병기) | §3 영향 시스템·모듈·데이터 | §2 실행 순서 | 완료 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (무의존성 0개·Zero-config Fiber·NFR-3·최상위 문서·`INT-013` 충돌) | §5 NFR-1~5, §7 E-1~8 | §5 리스크·파급 | 완료 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01`~`- D-04` + Q1·Q2 확정 답변 | §9 결정 요약 | §5 리스크·파급 | 완료 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (DevTools 패널·`INT-014`·`INT-016`) | §2 Out-of-scope | §5 리스크·파급 | 완료 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01`~`- D-04` 폐기 대안, Q1·Q2 확정 용어 | §6 인터페이스·스키마, §7 예외 | §5 리스크·파급 | 완료 |
| ⑨ 환경·재현 | `- 환경·재현:` (`macOS / Node.js >=22.12 / pnpm@10.26.1 / Chrome MV3 / React v18.2~v19.3`) | §5 NFR-5, §9 가정 | §2 실행 순서, §4 검증 계획 | 완료 |
| ⑩ 미확정·가정 | `## 미해결 질문` (2/2 `[x]` 완료), `## 제약` | §9 가정·리스크, §10 미해결 질문 | §5 리스크·파급 | 완료 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`, `- 관련 intent: INT-014, INT-016` | §1 개요, §9 모의 독해 | §3 태스크 매핑, §6 실행 흐름 | 완료 |

- **모의 독해 판정 (새 세션 복원)**: 통과 — 본 `spec.md`와 `plan.md`만으로 대상 파일(`경로:라인` ±0행), 브리지 메시지 스키마, UI 탭·서브트리·양방향 선택 요구사항, 제약(무의존성·NFR-3·XSS) 및 검증 명령어까지 외부 대화 맥락 없이 독립 실행 가능하다.

## 10. 미해결 질문 (Open questions)
- 없음
