# Spec: 3D 레이어 뷰어 UI 개편 (React Anatomy 수준)
- Intent: [INT-20261202-132805](intent.md) | Status: planned | 작성일: 2026-12-02
- Intent updated_at: 2026-12-02T13:42:38+09:00

## 1. 개요
- **목적**: `@domirror/extension`의 3D 레이어 분해도 뷰어(`packages/extension/src/exploded-view.ts`, 전체 635줄)를 React Anatomy 수준의 세련되고 직관적인 시각 표현과 탐색 경험으로 개편한다.
- **배경·문제**: 현재 구현은 순수 CSS 3D transform(`perspective: 1400px`, `transform-style: preserve-3d`, `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }`, `MAX_LAYERS = 150`)과 단순 HSL 테두리/반투명 박스(`depthPalette()`) 및 투박한 상단 툴바(`.ev-header`)로 구성되어 있어, 깊은 중첩 시 카드·라벨 겹침과 가독성 저하, 조잡한 시각 완성도가 문제다.
- **원 요구 요약**: "3d 보이는게 react anatomy 처럼 예쁘게 보이는게 아니라 너무 조잡하게 보이고 별로인데 ui도 바꾸고 싶어" (출처: 대화 요청, `INT-20261202-132804`에서 D-01로 분리된 그룹 2/2).
- **확정 방향** (`intent.md` 미해결 질문 확정 반영, 2026-12-02):
  1. **렌더링 기술**: 외부 런타임 의존성 0을 유지하며 **순수 CSS 3D Transform 고도화**로 구현한다.
  2. **핵심 UI/UX 개편 범위**: ① 비주얼 전면 개편(미니멀 글래스 레이어 카드·조화로운 깊이별 컬러링·다크 3D 캔버스) ② 호버/선택 계층 포커스 및 비관련 레이어 디밍 ③ 2D 글래스 플로팅 컨트롤 + 카메라 프리셋·부드러운 전환 ④ 접이식 컴포넌트 트리 사이드바(검색·필터·양방향 연동 탐색).
- **기존 기능 유지**: React Fiber / DOM Fallback 수집, 회전/줌/간격 조절/Reset/Refresh/Escape 닫기, Pick-to-Inspect 기능과 `createExplodedView` ↔ `content.ts` 연동 인터페이스를 하위 호환으로 유지한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- `packages/extension/src/layer-model.ts`: `RawLayerInput.parentIndex?`, `LayerNode.parentId?` 선택 필드 확장, `normalizeLayers()`의 탈락 부모 re-parent 처리, `isLayerNode()` 화이트리스트 확장, 트리/조상/자손 계산 순수 헬퍼 및 `CAMERA_PRESETS` 상수 추가.
- `packages/extension/src/layer-collect.ts`: `collectFiberLayers()`·`collectDomFallbackLayers()` DFS 스택 순회 시 직전 수집 부모의 raw 인덱스를 `parentIndex`로 기록.
- `packages/extension/src/exploded-view.ts`: `EXPLODED_VIEW_CSS` 전면 개편(`.ev-backdrop` 스코프 `--ev-*` CSS 변수), `depthPalette()` 개편, 미니멀 글래스 3D 레이어 카드, 호버/선택 계층 하이라이트·디밍, 2D 플로팅 컨트롤 + 카메라 프리셋(부드러운 전환), 접이식 컴포넌트 트리 사이드바(검색·필터·양방향 동기화).
- 단위 테스트 보강 및 신규 작성: `packages/extension/test/layer-model.test.ts`, `packages/extension/test/layer-collect.test.ts`, `packages/extension/test/exploded-view.test.ts`(신규).

### Out-of-scope
- 외부 라이브러리 스타일 변경(`skipped` 판정·CSS `@layer` override) — 형제 intent `INT-20261202-132804`에서 독립 진행.
- 3D 뷰어 외 일반 DOMirror 패널 UI·기능(`content.ts`의 일반 패널 스타일·편집 기능 등) 변경.
- WebGL/Canvas/Three.js 등 외부 3D 렌더링 라이브러리 도입(`@domirror/extension` 외부 런타임 의존성 0 유지).
- 실제 대상 DOM 요소의 실시간 픽셀 스크린샷/미리보기 캡처(순수 CSS 3D 카드·와이어프레임/글래스 표현에 집중).

## 3. 영향 시스템 · 모듈 · 데이터
- **영향 사용자**: DOMirror 익스텐션의 3D 레이어 분해도 뷰어를 사용해 컴포넌트 계층을 탐색·선택하는 개발자.
- **영향 시스템**: `@domirror/extension` 3D 뷰어 및 패널 연동 모듈.
- **코드베이스 참조 (`경로:라인` 실측 검증 완료)**:

| 파일 | 라인 범위 | 역할 및 변경 영향 |
| :--- | :--- | :--- |
| `packages/extension/src/exploded-view.ts` | `14-188` | `EXPLODED_VIEW_CSS` (Shadow DOM 인라인 스타일: `.ev-backdrop`, `.ev-header`, `.ev-controls`, `.ev-viewport`, `.ev-stage`, `.ev-layer`, `.ev-layer-label`, `.ev-empty`, `.ev-tooltip`) — **전면 개편** |
| `packages/extension/src/exploded-view.ts` | `190-209` | `ExplodedViewOptions` (`190-197`), `ExplodedView` (`199-204`), `CardEntry` (`206-209`) — 공개 인터페이스 무변경 유지, 내부 `CardEntry` 확장 |
| `packages/extension/src/exploded-view.ts` | `211-227` | `depthPalette` (`211-219`), `formatTooltip` (`221-227`) — 깊이별 글래스 팔레트 및 상세 정보 포맷 개편 |
| `packages/extension/src/exploded-view.ts` | `229-635` | `createExplodedView` (상태 `230-253`, 카메라/간격/툴팁/픽 `255-302`, `renderSnapshot` `304-377`, 이벤트 `379-421`, `teardownDom` `423-440`, `refresh` `442-448`, `mountDom` `450-603`, `close` `605-611`, 반환 `613-634`) — 계층 포커스/디밍, 플로팅 컨트롤, 프리셋, 트리 사이드바 통합 |
| `packages/extension/src/layer-model.ts` | `3-48` | `LayerSourceMode` (`3`), `LayerRect` (`5-10`), `LayerNode` (`12-20`), `LayerSnapshot` (`22-27`), `CameraState` (`29-34`), `RawLayerInput` (`36-43`), `DomPathNode` (`45-48`) — `parentIndex?`, `parentId?`, `CameraPreset` 확장 |
| `packages/extension/src/layer-model.ts` | `50-76` | `MAX_LAYERS = 150` (`50`), `DRAG_THRESHOLD_PX = 4` (`51`), `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }` (`53-58`), `clampFinite` (`60-66`), `clampCamera` (`69-76`, `rotateX: -85..85`, `rotateY: -180..180`, `scale: 0.3..2.5`, `spacing: 0..80`) — **기존 상수·범위 보존**, `CAMERA_PRESETS` 별도 추가 |
| `packages/extension/src/layer-model.ts` | `79-158` | `isRectInViewport` (`79-93`), `isValidDomPath` (`95-101`), 동일 `domPath` 공유 맥락 (`105`), `normalizeLayers` (`107-158`: 필터 `115-117`, 상한 절단 `119-127`, 0-based 깊이 정규화·정렬 `133-138`, `L-${idx}` 부여 `140-155`) — `parentIndex` → 생존 조상 re-parent 및 `parentId` 부여 |
| `packages/extension/src/layer-model.ts` | `161-295` | `buildDomPath` (`161-190`), `resolveDomPath` (`193-203`), `sameDomPath` (`206-212`), `isLayerRect` (`214-229`), `isLayerNode` (`231-250`), `isLayerSnapshot` (`253-282`), `normalizeLayerSnapshot` (`285-295`) — `isLayerNode`에 선택적 `parentId` 허용 추가 및 트리/관계 계산 헬퍼 추가 |
| `packages/extension/src/layer-collect.ts` | `216-293` | `collectFiberLayers` (DFS 스택 순회 `240-281`, 수집 필드 `262-274`) — 스택 항목에 `parentRawIndex` 추적·전달 |
| `packages/extension/src/layer-collect.ts` | `313-373` | `collectDomFallbackLayers` (DFS 스택 순회 `326-369`, 수집 필드 `362-368`) — 스택 항목에 `parentRawIndex` 추적·전달 |
| `packages/extension/src/content.ts` | `65`, `182-195` (`intent.md` 원문 표기 `182-194`, 닫는 `}` 195행), `358-372`, `384-389`, `689`/`724`/`756`, `2067-2069`, `2157-2178`, `2195-2197` | `<domirror-panel>` open Shadow DOM (`358-359`), `adoptedStyleSheets`에 `EXPLODED_VIEW_CSS` 합산 주입 (`360-372`), `.btn-3d` 버튼 바인딩 (`689`/`724`/`756`), `createExplodedView` 연동 (`2157-2178`) — **호출 인터페이스 무변경 유지** |
| `packages/extension/src/page-bridge.ts` | `4`, `17-22`, `86-107`, `179-184` | MAIN world `collectFiberLayers` 실행 (`101-105`), `inspect-layers` / `inspect-layers:result` (`17-22`, `106`) — `parentId` 포함 `LayerSnapshot` 자동 전달 확인 |
| `packages/extension/src/runtime-bridge.ts` | `150`, `170-175`, `178-182`, `188-233` | `BRIDGE_LAYERS_TIMEOUT_MS = 500` (`150`), `isBridgeLayersResult` → `isLayerSnapshot` 화이트리스트 검증 (`170-175`), `requestLayerSnapshot` (`188-233`) — `isLayerNode` 확장으로 자동 호환 |
| `docs/code-asset-index/COMPONENTS.md` | 전체 60줄 | 공통 UI 자산 카탈로그 — 3D 뷰어용 재사용 UI 자산 없음 |

## 4. 기능 요구사항 (FR-n)
- **FR-1. 계층 관계(`parentId`) 모델 확장 및 트리 순수 헬퍼**
  - `RawLayerInput`에 선택 필드 `parentIndex?: number | null`, `LayerNode`에 선택 필드 `parentId?: string | null`을 추가한다.
  - `collectFiberLayers()`와 `collectDomFallbackLayers()`는 DFS 스택 순회 시 직전 수집된 부모의 `raw` 배열 인덱스를 `parentIndex`로 기록한다(최상위 노드는 `null`).
  - `normalizeLayers()`는 뷰포트 필터링(`isRectInViewport`) 및 `MAX_LAYERS = 150` 절단으로 중간 부모가 탈락한 경우, `parentIndex` 체인을 따라 **가장 가까운 생존 조상**의 최종 `L-${idx}` ID로 `parentId`를 재연결(re-parent)하며, 생존 조상이 없으면 `null`을 부여한다.
  - `isLayerNode()` 화이트리스트 검증은 `parentId`가 `undefined`, `null`, 또는 비어 있지 않은 `string`일 때만 통과시키고 그 외 타입은 거부한다(기존 스냅샷 하위 호환 유지).
  - `layer-model.ts`에 `buildLayerTree(layers)`(루트 목록 및 `children` 매핑 생성)와 `getRelatedLayerIds(layers, targetId)`(대상 노드 + 직계 조상 ID 집합 + 직계/전체 자손 ID 집합 반환) 순수 함수를 제공한다.

- **FR-2. 미니멀 글래스 3D 레이어 카드 및 깊이별 시각 표현**
  - `EXPLODED_VIEW_CSS`를 `.ev-backdrop` 스코프 `--ev-*` CSS 커스텀 프로퍼티 체계로 재설계해 다크 3D 캔버스 배경(미세 도트/그리드 패턴 + 래디얼 비네트)과 `<domirror-panel>` 기존 스타일 간 완전 격리를 유지한다.
  - `depthPalette(depth, isReact)`를 React Anatomy 수준의 조화로운 깊이별 액센트 컬러 시스템으로 개편하고, React Fiber 컴포넌트와 DOM Fallback 노드를 색상·배지로 명확히 구분한다.
  - 3D 레이어 카드(`.ev-layer`)는 `transform-style: preserve-3d` 평탄화를 방지하기 위해 `backdrop-filter`·`filter`·`overflow: hidden`을 직접 적용하지 않으며, 반투명 `linear-gradient` 배경 + 미세 상단/테두리 하이라이트 + 다층 `box-shadow`로 미니멀 글래스 질감과 입체 깊이감을 구현한다.
  - 레이어 라벨(`.ev-layer-label`)은 간결한 필(pill) 형태로 컴포넌트명과 깊이 정보를 표기하며, 깊은 중첩에서 기본 상태의 시각 혼잡도를 줄이고 호버/선택 시 해당 계층 라벨을 최우선으로 선명하게 노출한다.

- **FR-3. 호버·선택 계층 포커스 및 비관련 레이어 디밍**
  - 사용자가 3D 레이어 카드 또는 사이드바 트리 항목을 호버하거나 선택하면 `getRelatedLayerIds()` 결과를 기준으로 대상 노드(`is-active`), 조상(`is-ancestor`), 자손(`is-descendant`)을 강조 표시하고, 그 외 비관련 레이어는 디밍(`is-dimmed`, 낮은 불투명도) 처리한다.
  - 호버가 해제되면 현재 선택된 레이어가 존재할 경우 선택 레이어 기준 포커스/디밍을 유지하고, 선택된 레이어가 없으면 모든 레이어를 기본 상태로 복원한다.
  - 활성(호버 또는 선택) 레이어의 상세 메타데이터(이름, `depth`, `width × height`, React/DOM 구분, `file` 경로)를 2D 글래스 툴팁 또는 상태 배지로 표시한다.

- **FR-4. 2D 글래스 플로팅 컨트롤 및 카메라 프리셋·부드러운 전환**
  - 기존 상단 고정 바(`.ev-header`)를 3D 스테이지 외부의 2D 오버레이 레이어로 분리해 ① 상단 플로팅 헤더(모드 배지 `React Fiber`/`DOM Fallback`, 레이어 수·`truncated` 안내, 사이드바 토글, 닫기 버튼)와 ② 하단 플로팅 컨트롤 도크(`backdrop-filter: blur(...)` 적용 가능)로 재배치한다.
  - 하단 플로팅 도크에 카메라 프리셋 버튼(`Isometric`, `Front`, `Top`, `Side` — `CAMERA_PRESETS` 상수로 정의), `Spacing` 슬라이더(`0..80`), 줌 비율 표시 및 `+/-` 또는 휠 줌 연동(`0.3..2.5`), `Reset`, `Refresh` 버튼을 배치한다.
  - 프리셋 버튼 클릭 및 `Reset` 시 `.ev-stage`에 일시적 전환 클래스(예: `.is-transitioning`)를 적용해 `transform`을 부드럽게 애니메이션하고, 마우스 드래그 회전·휠 줌 입력 시작 시 즉시 전환 클래스를 제거해 입력 지연 없이 반응한다.

- **FR-5. 접이식 컴포넌트 트리 사이드바 및 양방향 연동 탐색**
  - 뷰어 내부에 접이식(collapsible) 2D 글래스 컴포넌트 트리 사이드바를 제공한다.
  - 사이드바는 `buildLayerTree()` 결과를 들여쓰기 계층 트리로 렌더링하며, 각 항목에 접기/펼치기 토글(자식이 있는 경우), 깊이 컬러 인디케이터, 컴포넌트명, React/DOM 배지, 빠른 Inspect(Pick) 액션을 표시한다.
  - 상단 검색 입력창으로 컴포넌트명 및 `file` 경로를 대소문자 무시 부분 일치로 실시간 필터링하며(일치 노드의 조상 경로는 트리 맥락 유지를 위해 함께 노출), 일치 항목이 0건일 때 빈 상태 안내를 표시한다.
  - 양방향 연동:
    - 사이드바 항목 호버 ↔ 3D 카드 호버 및 계층 포커스/디밍 동기화.
    - 사이드바 항목 클릭 ↔ 3D 스테이지에서 해당 레이어 선택·계층 포커스 고정(모달을 즉시 닫지 않아 3D 위치 확인 가능).
    - 사이드바 항목 더블클릭 또는 항목 내 Pick/Inspect 버튼 클릭 ↔ `resolveDomPath()`로 실제 DOM 요소를 찾아 `onPickElement(element)` 호출 후 뷰어 닫기.
    - 3D 카드 클릭(드래그 거리 `<= DRAG_THRESHOLD_PX`) ↔ 기존과 동일하게 `onPickElement(element)` 호출 후 뷰어 닫기.

- **FR-6. 기존 핵심 인터랙션 및 공개 인터페이스 하위 호환 유지**
  - `ExplodedViewOptions` (`packages/extension/src/exploded-view.ts:190-197`) 및 `ExplodedView` (`199-204`) 시그니처를 변경 없이 유지해 `packages/extension/src/content.ts:2157-2178` 호출부를 무수정 호환한다.
  - `MAX_LAYERS = 150`, `DRAG_THRESHOLD_PX = 4`, `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }`, `clampCamera()` 범위(`rotateX: -85..85`, `rotateY: -180..180`, `scale: 0.3..2.5`, `spacing: 0..80`)를 변경하지 않는다.
  - `open()`, `close()`, `isOpen()`, `dispose()`, `Refresh`, `Escape` 닫기(검색 입력창에 검색어가 있는 상태에서 `Escape` 1회 입력 시 검색어 초기화·포커스 해제, 그 외에는 뷰어 닫기), `onOpenChange`, `onBlockedOrMissing` 동작을 유지한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1. 외부 런타임 의존성 0 및 번들 무결성**: `@domirror/extension`은 `@domirror/shared: "workspace:*"` 외 외부 런타임 의존성을 추가하지 않으며, `packages/extension/build.mjs` (Vite 8.3.8 IIFE 3엔트리: `content.ts`, `service-worker.ts`, `page-bridge.ts`, `target: 'es2022'`) 빌드가 경고/오류 없이 완료되어야 한다.
- **NFR-2. Shadow DOM 스타일 격리**: `<domirror-panel>` open Shadow DOM(`packages/extension/src/content.ts:358-372`) 내에서 모든 3D 뷰어 스타일은 `.ev-backdrop` 하위 선택자와 `--ev-*` CSS 변수로 한정해 호스트 페이지 및 기존 `PANEL_CSS`에 부작용이 없어야 한다.
- **NFR-3. CSS 3D 평탄화 방지 및 성능**: `.ev-stage` 및 `.ev-layer`에 `backdrop-filter`·`filter`·`overflow: hidden`을 직접 적용하지 않는다(2D 오버레이인 플로팅 컨트롤·사이드바·툴팁에만 `backdrop-filter` 허용). `MAX_LAYERS = 150` 상한 상태에서 호버/선택/드래그 회전 시 DOM 재생성 없이 클래스 토글과 `transform` 업데이트만으로 반응해야 한다.
- **NFR-4. 보안 및 XSS 방지**: 대상 페이지에서 수집된 `layer.name`, `layer.file` 문자열은 반드시 `textContent`로만 DOM에 주입하며, `runtime-bridge.ts`의 `isLayerSnapshot` / `isLayerNode` 화이트리스트 검증을 우회하지 않는다.
- **NFR-5. 키보드·접근성 및 메모리 누수 방지**: 모달 루트에 `role="dialog"`, `aria-modal="true"`를 부여하고 모든 아이콘/프리셋 버튼에 `aria-label`·`title`을 제공한다. `close()` 및 `dispose()` 호출 시 등록된 모든 `window`·DOM 이벤트 리스너와 내부 참조(`Map`/타이머)를 누수 없이 해제한다.

## 6. 인터페이스 · 데이터 스키마
### 확정 (기존 공개 인터페이스 — 변경 없음)
- `ExplodedViewOptions` (`packages/extension/src/exploded-view.ts:190-197`): `overlayRoot`, `collectLayers`, `getSelectedElement`, `onPickElement`, `onOpenChange`, `onBlockedOrMissing?`
- `ExplodedView` (`packages/extension/src/exploded-view.ts:199-204`): `open()`, `close()`, `isOpen()`, `dispose()`
- 기존 상수 (`packages/extension/src/layer-model.ts:50-58`): `MAX_LAYERS = 150`, `DRAG_THRESHOLD_PX = 4`, `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }`
- `clampCamera` 범위 (`packages/extension/src/layer-model.ts:69-76`): `rotateX: -85..85`, `rotateY: -180..180`, `scale: 0.3..2.5`, `spacing: 0..80`

### 초안 (신규 확장 스키마 — 구현 시 `layer-model.ts` 확정)
```ts
// RawLayerInput 확장 (packages/extension/src/layer-model.ts)
export interface RawLayerInput {
  name: string;
  depth: number;
  rect: LayerRect;
  domPath: DomPathNode[];
  isReact: boolean;
  file?: string;
  parentIndex?: number | null; // DFS 수집 시 raw 배열 기준 부모 인덱스
}

// LayerNode 확장 (packages/extension/src/layer-model.ts)
export interface LayerNode {
  id: string;
  name: string;
  depth: number;
  rect: LayerRect;
  domPath: DomPathNode[];
  isReact: boolean;
  file?: string;
  parentId?: string | null; // normalizeLayers 후 생존 부모 ID (없으면 null)
}

// 카메라 프리셋 (packages/extension/src/layer-model.ts)
export type CameraPresetId = 'isometric' | 'front' | 'top' | 'side';
export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  camera: Pick<CameraState, 'rotateX' | 'rotateY' | 'scale'>;
}

// 트리/관계 헬퍼 (packages/extension/src/layer-model.ts)
export interface LayerTreeNode {
  layer: LayerNode;
  children: LayerTreeNode[];
}
export interface RelatedLayerIds {
  targetId: string;
  ancestorIds: ReadonlySet<string>;
  descendantIds: ReadonlySet<string>;
}
export function buildLayerTree(layers: readonly LayerNode[]): LayerTreeNode[];
export function getRelatedLayerIds(layers: readonly LayerNode[], targetId: string): RelatedLayerIds;
```

## 7. 예외 · 엣지 케이스
- **부모 탈락 시 고아 노드 방지**: 뷰포트 밖 필터링 또는 `MAX_LAYERS = 150` 절단으로 중간 부모가 제거된 경우, `normalizeLayers()`는 `parentIndex` 체인을 순회해 가장 가까운 생존 조상에 re-parent하며 순환 참조(방어적 `visited` 집합 체크)나 존재하지 않는 `parentId`를 남기지 않는다.
- **동일 `domPath` 공유 React 래퍼 중첩**: `layer-model.ts:105` 및 `layer-collect.test.ts:109-110`처럼 여러 React 래퍼 컴포넌트가 동일 DOM 노드를 감싸 `domPath`가 같더라도, DFS `parentIndex` 기반 `parentId`로 정확한 부모-자식 계층을 유지하며 선택 동기화 시 `layer.id`를 기본 키로 사용한다.
- **레거시/외부 스냅샷(`parentId` 미포함)**: `parentId`가 `undefined`인 스냅샷이 들어와도 `isLayerNode()`가 정상 통과시키며, `buildLayerTree()`는 해당 노드를 최상위(루트) 목록으로 안전하게 폴백 렌더링한다.
- **빈 스냅샷 / 0개 레이어**: 수집 결과가 비어 있거나 모든 노드가 뷰포트 밖으로 필터링되면 3D 스테이지에 빈 상태 메시지(`.ev-empty`)를 표시하고 사이드바에도 빈 상태 안내를 노출하며 크래시하지 않는다.
- **대량 레이어(`MAX_LAYERS = 150`, `truncated: true`)**: 상단 플로팅 헤더에 잘림(`truncated`) 안내 배지를 표시하고, 호버/검색 시 모든 DOM을 재구성하지 않고 클래스·표시 상태만 갱신한다.
- **좁은 뷰포트(예: 너비 < 900px)**: 사이드바가 3D 뷰포트를 과도하게 가리지 않도록 기본 접힘 또는 오버레이 슬라이드 동작을 제공하고 토글 버튼으로 언제든 열고 닫을 수 있게 한다.
- **검색 입력 중 단축키 충돌**: 검색 `<input>`에 포커스가 있을 때 `Escape` 입력 시 1차로 검색어 초기화/포커스 해제를 수행하고 뷰어를 즉시 닫지 않으며, 일반 상태의 `Escape`는 즉시 뷰어를 닫는다.
- **Pick 대상 DOM 소실**: 뷰어 열린 사이 호스트 페이지 DOM이 변경되어 `resolveDomPath()`가 `null`을 반환하면 `onBlockedOrMissing` 콜백을 호출해 안전하게 처리한다.

## 8. 수용 기준 (AC-n)
- **AC-1 (계층 모델·하위 호환)**: `collectFiberLayers()`와 `collectDomFallbackLayers()`가 중첩 계층에 `parentIndex`를 기록하고, `normalizeLayers()`가 탈락 부모를 가장 가까운 생존 조상으로 re-parent해 유효한 `parentId`를 부여한다. 기존 `layer-model.test.ts` (`DEFAULT_CAMERA`, `MAX_LAYERS`, `DRAG_THRESHOLD_PX` 단언 포함), `layer-collect.test.ts`, `runtime-bridge.test.ts`가 모두 통과하고 신규 `parentId`/트리/관계 단위 테스트가 통과한다.
- **AC-2 (미니멀 글래스 3D 비주얼 & `preserve-3d` 무결성)**: 3D 뷰어 오픈 시 다크 캔버스 위에 미니멀 글래스 레이어 카드(반투명 그라데이션·미세 하이라이트 테두리·다층 그림자)가 `transform-style: preserve-3d` 평탄화 없이 입체 스택으로 렌더링되고, `.ev-stage`·`.ev-layer`에 `backdrop-filter`·`filter`·`overflow: hidden`이 적용되지 않으며 호스트 페이지 및 `<domirror-panel>` 기존 UI와 스타일 충돌이 없다.
- **AC-3 (호버·선택 계층 포커스 및 디밍)**: 3D 카드 또는 트리 항목 호버/선택 시 대상·조상·자손 레이어가 하이라이트되고 비관련 레이어가 디밍되며, 호버 해제 시 선택 상태 유지 또는 기본 상태 복원이 정상 동작한다.
- **AC-4 (플로팅 컨트롤·카메라 프리셋·전환)**: 2D 글래스 플로팅 헤더·하단 도크에 카메라 프리셋(`Isometric`, `Front`, `Top`, `Side`), Spacing 슬라이더, 줌 표시/제어, Reset, Refresh, 사이드바 토글, Close가 배치되며, 프리셋/Reset 클릭 시 부드러운 전환이 동작하고 드래그 회전/휠 줌 중에는 전환 지연 없이 즉시 반응한다.
- **AC-5 (컴포넌트 트리 사이드바 & 양방향 연동)**: 접이식 트리 사이드바가 계층 트리·접기/펼치기·실시간 검색 필터를 제공하며, 트리 호버 ↔ 3D 하이라이트/디밍, 트리 클릭 ↔ 3D 선택 포커스, 트리 더블클릭(또는 Pick 버튼) 및 3D 카드 클릭 ↔ `onPickElement` 호출 및 닫기가 정상 동작한다.
- **AC-6 (빌드·정적 분석·브라우저 검증)**: 외부 런타임 의존성 0이 유지되고 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`가 모두 Exit 0으로 통과하며, 브라우저 검증에서 콘솔 에러 0건 및 정상 렌더링·인터랙션이 확인된다.

## 9. 가정과 리스크
- **가정**:
  - `packages/extension/src/content.ts:360-372`가 `EXPLODED_VIEW_CSS`를 `adoptedStyleSheets`로 Shadow DOM에 주입하는 구조는 유지된다.
  - `packages/extension/src/page-bridge.ts:100-107`와 `runtime-bridge.ts:170-175`의 `postMessage` 채널은 `LayerNode.parentId?: string | null`을 추가 직렬화 설정 없이 JSON 구조화 복제로 전달한다.
  - `vitest.config.ts:12`가 Node 환경이므로 `exploded-view.test.ts`는 경량 DOM/문서 스텁 또는 순수 헬퍼 분리 테스트로 작성한다.
- **리스크 및 완화**:
  - **CSS 3D 평탄화 리스크**: 3D 컨텍스트 내부 요소에 `backdrop-filter`/`filter`/`overflow: hidden`이 들어가면 브라우저가 `preserve-3d`를 `flat`으로 강등시킨다 → 2D 오버레이(플로팅 컨트롤·사이드바·툴팁)와 3D 스테이지 DOM 컨테이너를 물리적으로 분리하고 스타일 리뷰 및 브라우저 검증에서 실측 확인.
  - **중첩 라벨 가독성 저하**: 150개 레이어 동시 표시 시 라벨이 서로 겹칠 수 있음 → 기본 상태 라벨 밀도/투명도 절제 및 호버·선택 계층 우선 표시(`z-index`/불투명도 강조) 적용.
  - **버전 표기 차이**: `intent.md:42` 원문은 `DOMirror 모노레포 v0.1.84`로 기록되어 있으나 현행 루트 `package.json:1-23` 버전은 `"0.1.85"`임 → 원문 보존과 현행 버전 병기로 추적성 확보.

### 인계 충실성 11범주 대조표
| # | 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 원 요구 | `intent.md:30` | `spec.md §1` 원문 인용 및 `INT-20261202-132804` 분리 출처 반영 | `plan.md §1`, `§3` 반영 | 통과 |
| 2 | 배경·동기 | `intent.md:14-15, 30` | `spec.md §1` 배경·문제 반영 | `plan.md §1` 반영 | 통과 |
| 3 | 문제·현상 | `intent.md:14-15` | `spec.md §1` (`exploded-view.ts` 635줄, `perspective: 1400px`, `preserve-3d`, `DEFAULT_CAMERA`, `MAX_LAYERS = 150`, `depthPalette()`) 반영 | `plan.md §1`, `§2` 반영 | 통과 |
| 4 | 제안 결과 | `intent.md:18-19, 47-48` | `spec.md §1`, `§4 (FR-1~FR-6)`, `§8 (AC-1~AC-6)` 반영 | `plan.md §2 (Step 1~6)`, `§4` 반영 | 통과 |
| 5 | 영향 사용자·시스템 | `intent.md:22-23` | `spec.md §3` 사용자·시스템 반영 | `plan.md §1`, `§5` 반영 | 통과 |
| 6 | 제약 | `intent.md:26-27, 47` | `spec.md §2`, `§5 (NFR-1~NFR-3)` Shadow DOM 격리·외부 런타임 의존성 0·순수 CSS 3D 반영 | `plan.md §1`, `§4`, `§5` 반영 | 통과 |
| 7 | 결정 기록(`D-n`) | `intent.md:31, 47-48` | `spec.md §1`, `§2`, `§4` (D-01 분리 결정 및 확정 질문 2건 반영) | `plan.md §1`, `§2` 반영 | 통과 |
| 8 | 참조(`경로:라인`) | `intent.md:32-40` | `spec.md §3` 전 경로 ±0행 실측 검증 표 반영 (`content.ts:182-194` 원문 + `182-195` 실측 병기) | `plan.md §2`, `§5` 반영 | 통과 |
| 9 | 범위 밖·전제 | `intent.md:41` | `spec.md §2 Out-of-scope` (`INT-20261202-132804` 외부 라이브러리 CSS `@layer` override 분리, 일반 패널 미변경) 반영 | `plan.md §5` 반영 | 통과 |
| 10 | 환경·재현 | `intent.md:42` | `spec.md §5`, `§9` (`DOMirror 모노레포 v0.1.84` 원문 보존 + 현행 `package.json` `"0.1.85"` 병기, `Node >=22.12`, `pnpm@10.26.1`, `TypeScript 7.0.2`, `Vite 8.3.8`, `Vitest 5.1.0`, `oxlint 1.93.0`, 외부 런타임 의존성 0) 반영 | `plan.md §4` 실행 명령·환경 반영 | 통과 |
| 11 | 인계 지시·관련 intent | `intent.md:43-44` | `spec.md §1`, `§2`, `§4` React Anatomy 벤치마크·CSS 3D 확정 및 `INT-20261202-132804` 명시 | `plan.md §2`, `§5` 반영 | 통과 |

- **모의 독해 판정**: 통과 — 새 세션이 본 `spec.md`와 `plan.md`만으로 데이터 모델 확장(`parentId`), 3D 미니멀 글래스 UI/UX 개편, 테스트·브라우저 검증 및 정합성 게이트까지 추가 컨텍스트 없이 즉시 실행 가능하다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
