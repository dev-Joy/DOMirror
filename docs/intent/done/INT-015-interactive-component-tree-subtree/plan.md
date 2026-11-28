# Plan: 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택
- Intent: [INT-015](intent.md) | Tier: 3 | 작성일: 2026-11-28
- Intent updated_at: 2026-11-28T16:20:33+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. `packages/extension/src/` 내 핵심 런타임·UI·오버레이 모듈 다수(`content.ts`, `panel.ts`, `picker.ts`, `page-bridge.ts`, `runtime-bridge.ts`, `react-runtime.ts`) 수정 및 신규 모듈 2개(`component-tree.ts`, `tree-ui.ts`) 추가.
  2. MAIN ↔ ISOLATED world 브리지 메시지 프로토콜 신규 타입(`tree`, `tree:mark`) 확장.
  3. `<domirror-panel>` Shadow DOM 내부 탭 구조·인터랙티브 트리·서브트리 집중·양방향 DOM 하이라이트라는 주요 F-E UI 기능 추가로, 단위 테스트 외에 실제 React 페이지 브라우저 검증(콘솔 에러 0건·렌더링·양방향 인터랙션)이 필수다.

## 2. 실행 순서 (Steps)
> 구현 착수 전 `INT-013`의 워킹 트리 상태(`content.ts`, `panel.ts`, `picker.ts`)를 확인해 충돌을 방지한다.

| Step | 대상 파일 | 작업 내용 | 단위 검증 | 롤백 |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `packages/extension/src/react-runtime.ts`, `packages/extension/src/component-tree.ts` *(신규)*, `packages/extension/test/component-tree.test.ts` *(신규)* | `HOST_COMPONENT = 5` 상수 및 React Fiber 트리 순회·직렬화(`buildComponentTree`), 반복 인스턴스 집계, `FIBER_VISIT_LIMIT`/`MAX_TREE_NODES` 상한, 대표 DOM `Element` 탐색(`resolvePrimaryHostElement`) 순수 모듈 구현 및 단위 테스트 작성 | `pnpm test -- packages/extension/test/component-tree.test.ts` | 신규 파일 삭제 + `react-runtime.ts` 원복 |
| **2** | `packages/extension/src/page-bridge.ts`, `packages/extension/src/runtime-bridge.ts`, `packages/shared/src/constants.ts` *(필요 시)*, `packages/extension/test/runtime-bridge.test.ts` | MAIN world `page-bridge.ts`에 `tree`·`tree:mark` 요청 핸들러와 최신 스냅샷 노드 맵 추가(DOM/함수 비포함 응답 준수), ISOLATED world `runtime-bridge.ts`에 `requestComponentTree`·`resolveTreeNodeElement`(화이트리스트 검증·`BRIDGE_MARKER_ATTR` 즉시 제거) 추가 및 단위 테스트 보강 | `pnpm test -- packages/extension/test/runtime-bridge.test.ts` | 2~3개 파일 `git checkout` |
| **3** | `packages/extension/src/picker.ts`, `packages/extension/test/picker.test.ts` | `Picker` 인터페이스(`:20-23`)에 외부 호버 프리뷰 `highlight(el: Element \| null, label?: string): void` 추가 및 기존 차단 규칙(`:57-79`) 재사용 확인 | `pnpm test -- packages/extension/test/picker.test.ts` | `picker.ts` 원복 |
| **4** | `packages/extension/src/tree-ui.ts` *(신규)*, `packages/extension/test/tree-ui.test.ts` *(신규)* | `TREE_CSS` 및 순수 TS + `textContent` 기반 컴포넌트 트리 UI(`renderTree`, 펼침/접기, 인스턴스 배지 `×N`, 서브트리 집중/브레드크럼/해제, 선택 노드 조상 자동 확장, `hasDom: false` 비선택 처리) 및 상태 전이 순수 로직 단위 테스트 작성 | `pnpm test -- packages/extension/test/tree-ui.test.ts` | 신규 파일 삭제 |
| **5** | `packages/extension/src/content.ts`, `packages/extension/src/panel.ts` | `createPanel`(`content.ts:182-244`)에 `속성`/`트리` 탭 바·`tree` 슬롯·`TREE_CSS` 통합, 비-React 페이지 `트리` 탭 비활성화, `EditSession.select(el)`(`:528-538`) ↔ 트리 선택 양방향 동기화, 트리 호버 → `picker.highlight`, 트리 클릭 → `resolveTreeNodeElement` → `session.select(el)`, `deactivate()` 정리 연결 | `pnpm lint && pnpm typecheck && pnpm build` | `content.ts`·`panel.ts` 원복 |
| **6** | 전체 워크스페이스 + React 예제 앱 | 전체 정적 분석·단위 테스트·빌드 실행 및 실제 React DOM(v18.2~v19.3) 페이지에서 브라우저 검증(AC-1~AC-7, 콘솔 에러 0건, `deactivate()` 후 DOM 무잔여 확인) | `pnpm lint && pnpm typecheck && pnpm test && pnpm build` + 브라우저 검증 | 결함 Step으로 회귀 |

## 3. Intent 태스크 매핑
- `(intent.md에 태스크 미분해 — T-01 [P2] (착수 시 분해 예정))`
- 구현 착수 시 아래 매핑으로 `T-01`을 세분화하거나 단계별 추적 기준으로 사용한다:
  - **Step 1~2** → `FR-2`, `NFR-3`, `NFR-4`, `AC-6` (Fiber 트리 순회·브리지 프로토콜)
  - **Step 3** → `FR-6`, `E-5`, `AC-5` (외부 호버 하이라이트 API)
  - **Step 4** → `FR-3`, `FR-4`, `NFR-1`, `NFR-2`, `AC-2`, `AC-3` (트리 UI·서브트리 집중)
  - **Step 5** → `FR-1`, `FR-5`, `FR-7`, `FR-8`, `AC-1`, `AC-4`, `AC-5` (패널 탭 통합·양방향 선택·편집/코멘트/MCP 연동)
  - **Step 6** → `NFR-5`, `AC-6`, `AC-7` (전체 회귀 검증·브라우저 검증)

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A 기록 4필드 SSOT)**:
  - `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass`
- **자동 검증 명령어** (`macOS / Node.js >=22.12 / pnpm@10.26.1`, `DOMirror/` 루트):
  1. 린트: `pnpm lint` (`oxlint .`) — Exit Code 0
  2. 타입체크: `pnpm typecheck` (`pnpm --filter @domirror/shared build && pnpm -r typecheck`) — Exit Code 0
  3. 단위 테스트: `pnpm test` (`vitest run`) — 기존 테스트 전체 + 신규 `component-tree.test.ts`·`tree-ui.test.ts`·`runtime-bridge.test.ts` 전수 Pass
  4. 프로덕션 빌드: `pnpm build` (`pnpm -r build`, 단일 IIFE 번들 `packages/extension/dist/{content,service-worker,page-bridge}.js` 생성) — Exit Code 0
- **브라우저 검증 (Tier 3 F-E 필수)**:
  - 우선순위: `ego-browser` → `Aside MCP` → `Playwright` 순으로 React 페이지(v18.2~v19.3) 및 비-React 페이지에서 AC-1~AC-6 실동작 확인:
    - 콘솔 에러 0건, `<domirror-panel>` 내부 `속성`/`트리` 탭 정상 렌더링
    - 비-React 페이지 `트리` 탭 비활성화
    - 트리 펼침/접기·인스턴스 배지·서브트리 집중/해제
    - 화면 클릭 → 트리 선택 동기화, 트리 호버 → 화면 프리뷰, 트리 부모 래퍼 클릭 → CSS 편집·코멘트·MCP 전송 대상 연결
    - `deactivate()` 후 대상 페이지 DOM에 `<domirror-panel>`·`data-domirror-probe` 잔여물 0건
- **정합성 검증**: `code-tester` Pass 이후 `conformance-reviewer` 2-pass(1차 순방향 → 2차 반증 전용) `PASS` 또는 비차단 근거 1줄 `PASS_WITH_NOTES` 확보.

## 5. 리스크 · 파급
| 리스크 / 파급 | 영향 대상 | 완화 전략 |
| :--- | :--- | :--- |
| **`INT-013` 병행 충돌** | `content.ts`, `panel.ts`, `picker.ts` | 구현 착수 전 `INT-013` 완료·커밋 상태 확인, 기존 `refreshCopy`·`elementBlockedReason`·`fallbackFrom` 계약 보존 |
| **`.panel` 300px 너비 가로 오버플로** | `tree-ui.ts`, `content.ts:75` | 컴팩트 들여쓰기(10~12px) + 노드 이름 말줄임(`ellipsis`) + 트리 컨테이너 내부 스크롤 적용 |
| **대형 React 트리 메인 스레드 지연** | `component-tree.ts`, `page-bridge.ts` | `FIBER_VISIT_LIMIT = 20_000` + `MAX_TREE_NODES = 2_000` 하드 캡 및 `truncated: true` 안내 |
| **트리 호버 시 `tree:mark` 경합·마커 잔여** | `runtime-bridge.ts`, `page-bridge.ts` | 최신 요청 ID 대조 + `try/finally` 마커 즉시 제거 + 짧은 rAF/디바운스 |
| **후속 intent(`INT-014`·`INT-016`) 확장 충돌** | `content.ts` 탭 바, `page-bridge.ts` 디스패치 | 탭 목록과 브리지 `type` 분기를 선언적 테이블/분리 핸들러로 구성해 후속 확장 시 최소 수정 유지 |
| **범위 외 침범 방지** | `packages/server`, DevTools, 비-React 폴백 | `D-01`~`D-04`·Q1~Q2 결정 준수, 서버 공개 스키마 및 외부 런타임 의존성 0개 유지 |

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["착수 전: INT-013 워킹 트리 확인"] --> S1["Step 1: component-tree.ts 순수 Fiber 트리/대표 DOM 탐색 + 단위 테스트"]
    S1 --> S2["Step 2: page-bridge.ts / runtime-bridge.ts 프로토콜 확장(tree, tree:mark) + 테스트"]
    S2 --> S3["Step 3: picker.ts highlight() 외부 호버 API 추가 + 테스트"]
    S3 --> S4["Step 4: tree-ui.ts Shadow DOM 트리·서브트리 집중 UI + 테스트"]
    S4 --> S5["Step 5: content.ts / panel.ts 탭 통합·양방향 선택·편집/코멘트/MCP 연결"]
    S5 --> S6["Step 6: pnpm lint / typecheck / test / build + 브라우저 검증(Tier 3)"]
    S6 --> S7["conformance-reviewer 2-pass 정합성 검증 (필수 하드)"]
```
