# Plan: 실시간 중첩 Props 인스펙터 및 런타임 맥락 보강
- Intent: [INT-016](intent.md) | Tier: 3 | 작성일: 2026-11-28
- Intent updated_at: 2026-11-28T16:21:30+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **산정 등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. **다중 패키지 변경**: `packages/shared`, `packages/extension`, `packages/server` 3개 패키지에 걸친 10개 내외 파일 수정 및 신규 모듈 2종(`props-tree.ts`, `props-inspector.ts`) 추가.
  2. **공개 계약 변경**: `@domirror/shared` `StyleChange` / `StyleChangeInput` 및 `packages/server` `StyleChangeInputSchema`·`list_pending_changes` MCP 스키마에 `styleProps?` 선택 필드 추가(`AGENTS.md §A 3호 ②` 해당).
  3. **F-E Shadow DOM 인터랙션 검증 필요**: 중첩 객체·배열 펼침/접기, 수동 새로고침, 실시간 폴링 토글 및 리소스 정리 동작은 브라우저 런타임 검증이 필수.

## 2. 실행 순서 (Steps)
각 Step은 원자적 단위로 구현·검증하며, 실패 시 해당 Step 변경분만 `git checkout -- <files>`로 롤백할 수 있다. 착수 전 `INT-013` 병행 충돌 여부를 `git status`로 먼저 확인한다.

### Step 1: 공개 계약 및 서버 스키마 확장 (`packages/shared`, `packages/server`)
- **대상 파일**:
  - `packages/shared/src/types.ts` (`StyleWhitelistProps`, `StyleChange.styleProps?`)
  - `packages/server/src/schema.ts` (`StyleWhitelistPropsSchema`, `StyleChangeInputSchema`)
  - `packages/server/src/mcp.ts` (`list_pending_changes` 설명에 `styleProps` 안내 1줄 추가)
  - `packages/server/test/http.integration.test.ts` (`styleProps` 정상 보존·빈 객체/길이 초과 거부·미포함 하위 호환 테스트)
- **검증**: `pnpm typecheck` && `pnpm test packages/server/test/http.integration.test.ts`
- **롤백**: `packages/shared/src/types.ts`, `packages/server/src/{schema,mcp}.ts`, `packages/server/test/http.integration.test.ts` 복원.

### Step 2: 중첩 Props 트리 직렬화 및 화이트리스트 추출 순수 모듈 구현 (`packages/extension`)
- **대상 파일**:
  - `packages/extension/src/props-tree.ts` *(신규)*: `buildPropsTree(props)`, `extractStyleWhitelistProps(props)`, `PropsTreeNode` 타입, `diffPropsTreePaths(prev, next)` 순수 함수 구현(`props-summary.ts`의 `isSensitiveKey`·`PROPS_MASK` 재사용).
  - `packages/extension/test/props-tree.test.ts` *(신규)*: 중첩 객체/배열, 깊이(4)·키(50)·배열(20)·총노드(200) 상한, 순환 참조, 전 깊이 민감 키 getter 미호출 마스킹, Proxy/getter 예외 격리, React 요소/DOM 노드 표현, `styleProps` 화이트리스트 3키 추출·비문자열 제외·200자 절단 테스트.
- **검증**: `pnpm test packages/extension/test/props-tree.test.ts`
- **롤백**: 신규 2개 파일 삭제.

### Step 3: MAIN ↔ ISOLATED 브리지 및 변경 로그 확장 (`packages/extension`)
- **대상 파일**:
  - `packages/extension/src/runtime-inspect.ts`: `inspectFiber`에서 `propsTree`·`styleProps` 함께 반환(예외 시 기존 `props` 폴백 유지).
  - `packages/extension/src/page-bridge.ts`: 확장된 `inspect:result` 페이로드 전송 확인.
  - `packages/extension/src/runtime-bridge.ts`: `RuntimeBridgeResult`에 `propsTree?`·`styleProps?` 추가 및 `toRuntimeBridgeResult` 런타임 타입 가드 검증(형식 위반 필드만 폐기).
  - `packages/extension/src/change-log.ts`: `LocalChange` 및 `sendable(log)`에서 `styleProps` 선택 필드 보존 확인.
  - `packages/extension/test/{runtime-inspect,runtime-bridge,change-log}.test.ts`: 신규 필드 직렬화·검증·폐기·`sendable` 전달 케이스 추가.
- **검증**: `pnpm test packages/extension/test/runtime-inspect.test.ts packages/extension/test/runtime-bridge.test.ts packages/extension/test/change-log.test.ts`
- **롤백**: Step 3 수정 파일 복원.

### Step 4: Shadow DOM 중첩 Props 인스펙터 UI 및 실시간 폴링 컨트롤러 구현 (`packages/extension`)
- **대상 파일**:
  - `packages/extension/src/props-inspector.ts` *(신규)*: 순수 TS + Shadow DOM 기반 트리 렌더러(`textContent` 전용, 펼침/접기 상태 `expandedPaths` 유지, 변경값 하이라이트, `INSPECTOR_CSS`), 수동 새로고침 버튼·실시간(Live) 토글 UI, 실시간 폴링 컨트롤러(`1000ms` 주기, `document.hidden` 스킵, `!el.isConnected` 중단).
  - `packages/extension/test/props-inspector.test.ts` *(신규)*: 폴링 컨트롤러 수명주기·펼침 경로 유지·변경 키 diff 순수 로직 단위 테스트.
  - `packages/extension/src/panel.ts`: `<domirror-panel>`에 Props 인스펙터 섹션 슬롯 및 스타일 통합.
  - `packages/extension/src/content.ts`: `EditSession`에 수동 새로고침·실시간 토글 핸들러 연결, `select`/`dispose`/`visibilitychange` 시 폴링 정리, `#edit` 시 `styleProps` 부착 및 최신 스냅샷 `props` 요약 연동.
- **검증**: `pnpm test packages/extension/test/props-inspector.test.ts` && `pnpm --filter @domirror/extension build`
- **롤백**: `props-inspector.ts`·테스트 삭제 및 `panel.ts`·`content.ts` 복원.

### Step 5: 프롬프트 회귀 검증 및 전체 정적·단위·통합·빌드 검증
- **대상 파일**:
  - `packages/extension/test/prompt.test.ts`: 최신 스냅샷 props 반영 및 `PROPS_CHECK_ITEM` 1회 출력(중복 0건) 회귀 테스트 보강.
- **검증**: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` (환경: macOS / Node.js `>=22.12` / `pnpm@10.26.1`), `packages/extension/package.json` 외부 런타임 의존성 0개 확인.
- **롤백**: 테스트 수정분 복원.

### Step 6: 브라우저 런타임 검증 및 `§A` 2-pass 정합성 검증
- **대상**: Chrome Manifest V3 익스텐션 빌드 산출물(`packages/extension/dist`) + React DOM v18.2~v19.3 데모 앱.
- **검증**:
  1. `code-tester` 브라우저 검증(`ego-browser` → `Aside MCP` → Playwright 순 폴백): 중첩 펼침/접기, 수동 새로고침, 실시간 토글 자동 갱신·펼침 상태 유지, 콘솔 에러 0건, 패널 종료 시 `data-domirror-probe`·타이머 잔류 0건 확인.
  2. `conformance-reviewer` 2-pass 검증(1차 순방향 → 2차 반증 전용)으로 `spec.md` FR-1~FR-6 / AC-1~AC-7 충족 확인.

## 3. Intent 태스크 매핑
`(intent.md에 세부 태스크 미분해 — T-01을 아래 구현 Step으로 매핑)`

| Intent 태스크 | 우선순위 | 매핑 Step | 산출물 / 완료 기준 |
| :--- | :--- | :--- | :--- |
| `T-01` (착수 시 분해 예정) | P2 | Step 1 ~ Step 6 | `@domirror/shared`·`packages/server` 화이트리스트 계약, `props-tree.ts`·`props-inspector.ts`, 브리지·패널·세션 통합, 전 테스트·빌드·브라우저·2-pass 검증 통과 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A 기록 4필드)**:
  `게이트: 필수(하드) / 근거: ① Tier 3 및 ② 공개 계약 변경(@domirror/shared StyleChange·packages/server MCP 스키마) / 방식: 2-pass`
- **정적 분석 · 타입 · 빌드 · 단위/통합 테스트** (환경: Node.js `>=22.12`, `pnpm@10.26.1`):
  - `pnpm typecheck` (Exit 0)
  - `pnpm lint` (`oxlint .`, Exit 0)
  - `pnpm test` (`vitest run` — 기존 테스트 + `props-tree.test.ts`, `props-inspector.test.ts`, `http.integration.test.ts`, `runtime-bridge.test.ts`, `runtime-inspect.test.ts`, `change-log.test.ts`, `prompt.test.ts` 전수 Pass)
  - `pnpm build` (`pnpm -r build` — IIFE 번들 포함 Exit 0)
- **브라우저 검증 (Tier 3 F-E 필수)**:
  - 우선순위: `ego-browser` → `Aside MCP` → 프로젝트 E2E(Playwright).
  - 시나리오: AC-6(중첩 펼침/접기, 수동 새로고침, 실시간 토글 ON/OFF, 상태 변경 자동 반영, 콘솔 에러 0건, 패널 종료 후 잔류 마커 0건).
- **불변 계약 점검**:
  - `packages/extension/package.json:10-15` 외부 런타임 의존성 0개 유지.
  - `PROPS_CHECK_ITEM`(`prompt.ts:82`) 중복 출력 0건.
  - 민감 키 getter 미호출 마스킹 및 `ScreenComment`/`chrome.storage` props 미유입 확인.

## 5. 리스크 · 파급
- **`INT-013` 병행 수정 충돌**: `INT-013`이 `active` 상태로 `content.ts`, `panel.ts`, `runtime-bridge.ts`, `prompt.ts`, `change-log.ts`, `packages/shared/src/types.ts`, `packages/server/src/{schema,mcp}.ts`를 수정 대상으로 가진다. 착수 전 `INT-013` 마감/커밋 상태를 확인하고, 신규 기능을 `props-tree.ts`·`props-inspector.ts`로 분리해 기존 파일 diff를 최소화한다.
- **`INT-012` D-06(Q4) 부분 개정 파급**: 화이트리스트 3키(`variant`·`size`·`className`)만 `StyleChange.styleProps`로 MCP 전송을 허용하므로, 비화이트리스트 키가 실수로 서버에 전달되거나 `StyleChangeInputSchema`에서 strip되지 않도록 양방향 통합 테스트로 고정한다.
- **실시간 폴링 성능·누수**: 기본 OFF로 두고 ON 상태에서만 `1000ms` 폴링을 수행하며, `inflight` 중첩 방지·`document.hidden` 스킵·`!el.isConnected`/선택 변경/`dispose()` 즉시 해제로 대상 페이지 무침습(NFR-3)을 보장한다.
- **범위 경계 유지**: Props 값 쓰기(Write)·State/Hooks 편집, Chrome DevTools 전용 패널, 외부 트리 뷰어 도입, `INT-014`(3D 분해도)·`INT-015`(컴포넌트 트리) 기능은 본 계획에 포함하지 않는다.
- **자산 인덱스 참고**: `docs/code-asset-index/COMPONENTS.md`가 `2026-11-18` 기준(이전 intent 미반영)이므로 구현 시 실제 소스 파일(`packages/shared/src/types.ts`, `packages/extension/src/props-summary.ts`)을 SSOT로 참조한다.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["착수 전 점검: INT-013 충돌 및 git status 확인"] --> S1["Step 1: shared StyleChange + server zod/MCP 스키마 확장"]
    S1 --> S2["Step 2: props-tree.ts 직렬화·마스킹·화이트리스트 구현 및 단위 테스트"]
    S2 --> S3["Step 3: runtime-inspect · page-bridge · runtime-bridge · change-log 확장"]
    S3 --> S4["Step 4: props-inspector.ts Shadow DOM UI · 실시간 토글 · panel/content 통합"]
    S4 --> S5["Step 5: prompt 회귀 + typecheck/lint/test/build 전체 검증"]
    S5 --> S6["Step 6: Tier 3 브라우저 검증(ego-browser 우선) + §A 2-pass 정합성 검증"]
    S6 --> DONE["완료 보고 및 INT-016 done 전이 준비"]
```
