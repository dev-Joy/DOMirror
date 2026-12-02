# Plan: 3D 레이어 뷰어 UI 개편 (React Anatomy 수준)
- Intent: [INT-20261202-132805](intent.md) | Tier: 3 | 작성일: 2026-12-02
- Intent updated_at: 2026-12-02T13:42:38+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **산정 등급**: **Tier 3 (Strict — 주요/구조적 변경)**
- **산정 근거**:
  1. **주요 프런트엔드 UI/UX 전면 개편**: `packages/extension/src/exploded-view.ts` (635줄)의 CSS 3D 스타일 시스템, 3D 레이어 카드, 호버/선택 계층 포커스·디밍, 2D 플로팅 컨트롤 + 카메라 프리셋, 접이식 컴포넌트 트리 사이드바를 전면 재설계한다.
  2. **크로스 모듈 데이터 모델·수집기 확장**: `layer-model.ts` (`LayerNode.parentId?`, `RawLayerInput.parentIndex?`, `isLayerNode` 화이트리스트, 트리·관계 헬퍼, `CAMERA_PRESETS`)와 `layer-collect.ts` (Fiber/DOM DFS 부모 추적)를 함께 변경하며, `page-bridge.ts` ↔ `runtime-bridge.ts` 직렬화 호환성을 보장해야 한다.
  3. **브라우저 검증 필수**: `<domirror-panel>` open Shadow DOM 내 CSS 3D `preserve-3d` 평탄화 여부, 2D 글래스 오버레이 렌더링, 드래그·호버·트리 연동 인터랙션 및 콘솔 에러 0건 확인이 필요해 Tier 3 DoD(전체 빌드·정적 분석·테스트 + F-E 브라우저 검증)를 적용한다.
- **제약 확인**: `@domirror/extension` 외부 런타임 의존성 0 유지, `content.ts:2157-2178` 호출부 및 `ExplodedViewOptions`/`ExplodedView` 공개 인터페이스 무변경, `DEFAULT_CAMERA`/`MAX_LAYERS`/`DRAG_THRESHOLD_PX` 기존 상수값 보존.

## 2. 실행 순서 (Steps)
1. **Step 1. 계층 데이터 모델·트리 헬퍼·카메라 프리셋 확장 (`packages/extension/src/layer-model.ts`)**
   - 작업: `RawLayerInput.parentIndex?: number | null`, `LayerNode.parentId?: string | null` 추가; `normalizeLayers()`에서 탈락 부모를 가장 가까운 생존 조상으로 re-parent(순환 방어 포함); `isLayerNode()`에 선택적 `parentId` 허용 추가; `CAMERA_PRESETS` (`isometric`, `front`, `top`, `side`) 및 `buildLayerTree()`, `getRelatedLayerIds()` 순수 함수 추가. 기존 `MAX_LAYERS = 150`, `DRAG_THRESHOLD_PX = 4`, `DEFAULT_CAMERA`, `clampCamera` 범위는 불변 유지.
   - 검증: `pnpm --filter @domirror/extension typecheck` 및 `pnpm test packages/extension/test/layer-model.test.ts` Exit 0.
   - 롤백: `git checkout -- packages/extension/src/layer-model.ts`.

2. **Step 2. Fiber / DOM Fallback 수집기 부모 인덱스 기록 (`packages/extension/src/layer-collect.ts`)**
   - 작업: `collectFiberLayers()`(`216-293`) 및 `collectDomFallbackLayers()`(`313-373`) DFS 스택 항목에 `parentRawIndex: number | null`을 유지하고, 노드가 `raw` 배열에 수집될 때 해당 `parentIndex`를 기록하고 자식 푸시 시 현재 `raw` 인덱스를 전달.
   - 검증: `pnpm test packages/extension/test/layer-collect.test.ts packages/extension/test/runtime-bridge.test.ts` Exit 0.
   - 롤백: `git checkout -- packages/extension/src/layer-collect.ts`.

3. **Step 3. 3D 뷰어 스타일 시스템·미니멀 글래스 카드·레이아웃 개편 (`packages/extension/src/exploded-view.ts`)**
   - 작업: `EXPLODED_VIEW_CSS`를 `.ev-backdrop` 스코프 `--ev-*` CSS 변수 기반으로 전면 개편(다크 3D 캔버스, 반투명 `linear-gradient` + 미세 하이라이트 테두리 + 다층 `box-shadow` 3D 카드, 2D 글래스 플로팅 헤더/하단 도크/사이드바/툴팁 분리). `.ev-stage`·`.ev-layer`에 `backdrop-filter`·`filter`·`overflow: hidden` 미적용 엄수. `depthPalette()`를 React Anatomy 수준 깊이별 팔레트로 개편.
   - 검증: `pnpm --filter @domirror/extension typecheck` 및 `pnpm lint` Exit 0.
   - 롤백: `git checkout -- packages/extension/src/exploded-view.ts`.

4. **Step 4. 계층 포커스·디밍, 카메라 프리셋 전환, 컴포넌트 트리 사이드바 구현 (`packages/extension/src/exploded-view.ts`)**
   - 작업: `createExplodedView()` 내부에 ① 호버/선택 계층 하이라이트(`is-active`, `is-ancestor`, `is-descendant`)·비관련 디밍(`is-dimmed`) 상태 관리 ② 카메라 프리셋(`Isometric`/`Front`/`Top`/`Side`)·`Reset` 부드러운 전환(`.is-transitioning`, 드래그/휠 시 즉시 해제) ③ 접이식 트리 사이드바(접기/펼치기, 실시간 검색 필터, 양방향 호버/선택 동기화, 더블클릭/Pick 버튼으로 `onPickElement`, 검색 포커스 시 1차 `Escape` 초기화) 구현. 모든 페이지 데이터 텍스트는 `textContent`만 사용. `ExplodedViewOptions`/`ExplodedView` 인터페이스 무변경 유지.
   - 검증: `pnpm --filter @domirror/extension typecheck` 및 `pnpm --filter @domirror/extension build` Exit 0.
   - 롤백: `git checkout -- packages/extension/src/exploded-view.ts`.

5. **Step 5. 단위 테스트 보강 및 신규 작성 (`packages/extension/test/`)**
   - 작업: `layer-model.test.ts`(re-parent, 순환 방어, `isLayerNode` `parentId` 화이트리스트, `buildLayerTree`, `getRelatedLayerIds`, `CAMERA_PRESETS` 및 기존 상수 단언 보존 확인), `layer-collect.test.ts`(Fiber/DOM 중첩 및 동일 `domPath` 래퍼 `parentIndex` 검증), `exploded-view.test.ts`(신규: 팔레트·포맷·상태/호버·디밍·프리셋·검색 필터·`dispose` 정리 검증) 작성.
   - 검증: `pnpm test` 전 스위트 Exit 0.
   - 롤백: `git checkout -- packages/extension/test/layer-model.test.ts packages/extension/test/layer-collect.test.ts` 및 신규 `exploded-view.test.ts` 삭제.

6. **Step 6. 전체 빌드·정적 분석·브라우저 검증 및 정합성 리뷰**
   - 작업: 모노레포 전체 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` 실행 후 브라우저 검증(`ego-browser` → `Aside MCP` → `Playwright` 폴백 순)으로 3D 렌더링(`preserve-3d` 평탄화 없음), Shadow DOM 스타일 격리, 호버/디밍, 프리셋 전환, 트리 검색/연동, Pick-to-Inspect, 콘솔 에러 0건을 확인하고 `zAgent-conformance-reviewer` 2-pass 정합성 검증을 수행.
   - 검증: 전 명령 Exit 0 + 브라우저 콘솔 에러 0건 + 정합성 리뷰 `PASS`(또는 비차단 근거 `PASS_WITH_NOTES`).
   - 롤백: 검증 실패 항목은 루프 예산(합산 최대 3회) 내에서 원인 Step으로 회귀 수정.

## 3. Intent 태스크 매핑
| Intent 태스크 | 상태 | 매핑 Step | 비고 |
| :--- | :--- | :--- | :--- |
| `T-01 [P2]` (착수 시 분해 예정) | `[ ]` | Step 1 ~ Step 6 전체 | 구현 착수(`planned` → `active`) 시 Step 1~6 기준으로 원자적 태스크(`T-01`~`T-06`) 분해 예정 |

## 4. 검증 계획 (DoD)
- **정합성 게이트**: `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass`
- **정적 분석·타입·빌드 (Tier 3 전수)**:
  - `pnpm typecheck` (`pnpm --filter @domirror/shared build && pnpm -r typecheck`, `TypeScript 7.0.2`) — Exit 0
  - `pnpm lint` (`oxlint .`, `oxlint 1.93.0`) — Exit 0
  - `pnpm build` (`pnpm -r build`, `Vite 8.3.8` IIFE 3엔트리) — Exit 0
- **단위 테스트**:
  - `pnpm test` (`vitest run`, `Vitest 5.1.0`, `vitest.config.ts:12` Node 환경) — `layer-model.test.ts`, `layer-collect.test.ts`, `runtime-bridge.test.ts`, 신규 `exploded-view.test.ts` 포함 전체 통과 (Exit 0)
- **브라우저 검증 (F-E Tier 3 필수)**:
  - 도구 우선순위: `ego-browser` → `Aside MCP` → 프로젝트 E2E(`Playwright`) 순 폴백.
  - 확인 항목: 콘솔 에러 0건, Shadow DOM 스타일 격리, `preserve-3d` 3D 입체 렌더링(평탄화 없음), 호버/선택 계층 하이라이트·디밍, 카메라 프리셋 부드러운 전환 및 드래그/휠 무지연, 트리 사이드바 검색·접기/펼치기·양방향 동기화, Pick-to-Inspect 및 `Escape` 닫기.
- **의존성·회귀 체크**:
  - `packages/extension/package.json`에 외부 런타임 의존성 0건 유지(`@domirror/shared: "workspace:*"`만 존재).
  - `packages/extension/src/content.ts`의 `createExplodedView` 호출부(`2157-2178`) 무변경 호환.

## 5. 리스크 · 파급
- **CSS 3D `preserve-3d` 평탄화 파급**: 3D 스테이지(`.ev-stage`)나 카드(`.ev-layer`)에 `backdrop-filter`, `filter`, `overflow: hidden`이 유입되면 3D 스택이 평면화됨 → 2D 오버레이 레이어와 3D 스테이지 컨테이너를 분리하고 Step 3·Step 6에서 CSS 검사 및 브라우저 육안/DOM 검증으로 차단.
- **브리지 직렬화 거부 파급**: `runtime-bridge.ts:170-175`의 `isBridgeLayersResult`가 `isLayerSnapshot` → `isLayerNode`를 호출하므로 `isLayerNode` 갱신 누락 시 `page-bridge.ts`의 Fiber 스냅샷이 전부 거절되어 DOM Fallback으로 강등될 수 있음 → Step 1에서 `isLayerNode` 화이트리스트를 동시 확장하고 Step 2에서 `runtime-bridge.test.ts`로 검증.
- **형제 intent(`INT-20261202-132804`) 간섭 없음**: `INT-20261202-132804`(외부 라이브러리 스타일 변경·CSS `@layer` override)와는 수정 파일 경계가 완전히 분리되어 병렬/순차 어느 순서로 진행해도 충돌하지 않는다.
- **일반 DOMirror 패널 회귀**: `EXPLODED_VIEW_CSS`가 `content.ts:360-372`에서 `PANEL_CSS`와 함께 `adoptedStyleSheets`에 합산되므로 전역/루트 선택자 오염 시 일반 패널이 깨질 수 있음 → 모든 3D 뷰어 스타일을 `.ev-backdrop` 스코프 및 `--ev-*` 변수로 엄격히 격리.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["Spec/Plan Gate 통과 (Tier 3)"] --> S1["Step 1: layer-model.ts 확장\n(parentId, re-parent, 트리 헬퍼, CAMERA_PRESETS)"]
    S1 --> S2["Step 2: layer-collect.ts\n(Fiber/DOM DFS parentIndex 기록)"]
    S2 --> S3["Step 3: exploded-view.ts CSS/비주얼\n(미니멀 글래스 카드, 다크 캔버스, preserve-3d 격리)"]
    S3 --> S4["Step 4: exploded-view.ts 인터랙션\n(계층 포커스/디밍, 플로팅 컨트롤·프리셋, 트리 사이드바)"]
    S4 --> S5["Step 5: 단위 테스트 보강·신규\n(layer-model, layer-collect, exploded-view)"]
    S5 --> S6["Step 6: 전체 검증\n(typecheck, lint, test, build, 브라우저 검증)"]
    S6 --> R["zAgent-conformance-reviewer\n(필수(하드) 2-pass)"]
    R -->|PASS / PASS_WITH_NOTES| DONE["완료 보고 및 done 전이 대기"]
    R -->|FAIL (합산 3회 한도)| S1
```
