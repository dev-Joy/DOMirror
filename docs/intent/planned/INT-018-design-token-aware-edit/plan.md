# Plan: 디자인 토큰(CSS 변수) 인식과 토큰 기반 CSS 편집·전달
- Intent: [INT-018](intent.md) | Tier: 3 | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:11:40+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- 판정: Tier 3 (Strict). 근거는 다음 네 가지다.
  - 3개 패키지에 변경이 걸친다: `packages/extension`(`css-tokens.ts` 신설, `css-read.ts`, `panel.ts`, `content.ts`, `change-log.ts`, `prompt.ts`), `packages/shared/src/types.ts`, `packages/server/src/{schema,mcp}.ts`, 그리고 `README.md`.
  - 공개 계약 변경: `StyleChange`·`StyleChangeInputSchema`·`list_pending_changes` 출력에 선택 필드 `token`이 추가된다(하위호환 추가지만 MCP 출력 계약 변경).
  - 패널 UI(토큰 버튼·목록·검색·배지)가 추가되는데 `panel.ts`·`content.ts`는 단위 테스트가 없어 브라우저 검증이 필수다.
  - 저장 데이터(`domirror:changes:${origin}`) 복원 경로(`restoreStale`, `change-log.ts:134-137`)에 영향이 있다.
- 하드 게이트 후보: 해당한다. ① Tier 3, ② 공개 계약 변경(MCP `list_pending_changes` 출력·서버 zod 스키마 선택 필드 추가).

## 2. 실행 순서 (Steps)
- Step 1: 순수 함수 (FR-6 판별·FR-2 분류·FR-3 필터, D-S3·D-S4)
  - 할 일: `packages/extension/src/css-tokens.ts`에 `parseTokenRef`, `TokenKind`, 분류 함수, `tokenKindsFor`, 상수 `TOKEN_COLLECT_MAX = 2_000`·`TOKEN_LIST_MAX = 50`을 둔다.
  - 검증: `packages/extension/test/css-tokens.test.ts` 신설(AC-1·AC-2). `pnpm test`
  - 롤백: 신규 파일 2개 삭제.
- Step 2: 토큰 수집·해석 (FR-1·FR-2, E-1·E-2·E-8)
  - 할 일: `collectTokenNames(sheets, limit)`(교차출처 skip·그룹 규칙 재귀·중복 제거·capped)와 `resolveTokens(el, names)`를 추가한다. 재귀·교차출처 처리는 `css-read.ts:184-191`·`:194` 패턴을 재사용한다(필요 시 export 또는 공통 헬퍼 추출은 code-planner 확정).
  - 검증: AC-3 가짜 시트 단위 테스트(`fake-element.ts` 헬퍼 활용 여부 확인).
  - 롤백: 함수·테스트 제거.
- Step 3: 계약 필드 (FR-10, NFR-1·NFR-4)
  - 할 일: `packages/shared/src/types.ts:33-55` `StyleChange`에 `token?: { name: string; value: string }`(주석 INT-018) 추가. `packages/server/src/schema.ts:41-62`에 optional `token` zod 추가. `packages/server/src/mcp.ts:29-35` description에 1문장 추가.
  - 검증: AC-7 `packages/server/test/http.integration.test.ts`·`store.test.ts` 케이스 추가. `pnpm typecheck`
  - 롤백: 필드·스키마·문구 제거(선택 필드라 기존 데이터 영향 없음).
- Step 4: 기록·병합·전송·복원 (FR-6 기록·FR-7·FR-8, E-6·E-9)
  - 할 일: `content.ts:1045-1061` `#edit`에서 `after`가 순수 토큰 참조면 `token { name, value }` 기록(값 200자 상한). `change-log.ts:41-54` `recordChange`에서 `token` 교체·제거, `:61-69` `sendable` 유지, `:134-137` `restoreStale`에서 형태 검증 후 유지·제거.
  - 검증: AC-4·AC-5 `change-log.test.ts`.
  - 롤백: 호출·분기 제거.
- Step 5: 패널 UI (FR-4·FR-5, NFR-2·NFR-3)
  - 할 일: `#renderEditor`(`content.ts:1116-1124`)가 authored 값(렌더 1회당 시트 순회 1회 이하)과 토큰 공급자(목록 열 때 수집·해석)를 `renderEditor`(`panel.ts:219-224`)에 넘긴다. text·color 행(`:262-288`)에 ◆ 버튼·목록·검색·`◆ --이름` 배지(`:92-97` `addBadge` 패턴)를 추가한다. select 속성은 제외. 텍스트는 `textContent`만.
  - 검증: 브라우저 AC-8·AC-9(Step 8).
  - 롤백: UI 요소·인자 확장 제거(기존 `onEdit` 경로는 무변경).
- Step 6: 프롬프트 (FR-9)
  - 할 일: `prompt.ts` `:160-166` 새 값 줄, `:90-93` `beforeText`, `:96-110` `changesFooter`(토큰 변경 1건 이상일 때만 지침 1줄)을 갱신한다.
  - 검증: AC-6 `prompt.test.ts`(기존 스냅샷 무변경 확인).
  - 롤백: 표기 분기 제거.
- Step 7: README (FR-11)
  - 할 일: `README.md:144`(`token` 필드), `:263`(토큰 선택·표지), `:299`(교차출처·Shadow DOM·인라인 정의 토큰 미수집)를 갱신한다.
  - 검증: AC-11 grep(`rg -n "token" README.md`)·육안.
- Step 8: 전체 검증
  - 할 일: `pnpm lint`(`oxlint .`)·`pnpm typecheck`·`pnpm test`(`vitest run`)·`pnpm build`(`pnpm -r build`) 실행 후 브라우저 AC-8·AC-9.
  - 검증: §4 DoD

## 3. Intent 태스크 매핑
- intent `## 작업`은 `T-01 [P2] (착수 시 분해 예정)` 1건이다. 이 plan의 Step 1~8이 T-01의 분해다.
  - T-01 ↔ Step 1~8 (FR-1~FR-11, AC-1~AC-11)
- 착수 시 intent-manager가 필요하면 Step 단위로 `T-02`~를 분해한다. 이 문서는 intent.md를 수정하지 않는다.

## 4. 검증 계획 (DoD)
- 단위(vitest, 루트 `vitest.config.ts` include `packages/*/test/**/*.test.ts`)
  - 신규: `packages/extension/test/css-tokens.test.ts`(AC-1~AC-3).
  - 갱신: `change-log.test.ts`(AC-4·AC-5), `prompt.test.ts`(AC-6), `packages/server/test/http.integration.test.ts`·`store.test.ts`(AC-7).
  - 기존 테스트(`css-read`, `properties`, `edit-tracker`, `change-sync`, `protection` 등) 전부 통과, 기존 단언 변경 0건(NFR-1).
- 정적: `pnpm lint`·`pnpm typecheck`·`pnpm build` 모두 Exit 0(AC-10).
- 브라우저(Tier 3, `ego-browser` → `Aside MCP` → Playwright 폴백)
  - 환경: macOS Chrome, `examples/react-vite` + 서버(`list_pending_changes` 확인). 예제에 토큰이 없으므로(spec A-3) `:root{--color-primary:#3b82f6;--space-4:16px}`를 주입한다(예제 CSS 추가 여부는 code-planner 확정, 미추가 시 테스트 중 `<style>` 주입).
  - 시나리오: AC-8(필터·검색·선택·전달), AC-9(배지). 콘솔 에러 0건.
- 게이트: 필수(하드) / 근거: ① Tier 3, ② 공개 계약 변경(`StyleChange.token`·`list_pending_changes` 출력 선택 필드 추가) / 방식: 2-pass

## 5. 리스크 · 파급
- 패널 단위 테스트 부재(R-1): 순수 함수 분리(Step 1·2)와 브라우저 AC-8·AC-9로 완화.
- authored 조회 성능(R-2): 렌더 1회당 시트 순회 1회 이하. code-planner가 다속성 일괄 조회 형태를 확정한다.
- 서버 strip에 의한 `token` 유실(R-3, E-10): 확장·서버 동시 배포, AC-7.
- INT-017 미커밋 수정과의 라인 드리프트(R-4): `change-log.ts`·`content.ts`·`prompt.ts`가 INT-017(active) 작업 중이다. INT-017 완료·커밋 후 착수를 권장하며, 착수 시 code-planner가 `경로:라인`을 재확인한다.
- INT-019~021 공유 파일(R-5, D-02): `content.ts`·`panel.ts`·`types.ts` 충돌 방지를 위해 병렬 착수 금지·순차 머지.
- 범위 밖 유지: 토큰 정의 전역 편집(D-03), 라이브러리 자동 라벨, Figma 동기화, 프리셋, 복합식 토큰 분해(D-S3).
- 결정 연계: intent D-01~D-03·Q1, spec D-S1~D-S5.

## 6. 실행 흐름
```mermaid
flowchart TD
  A[Step 1 parseTokenRef·분류·tokenKindsFor + css-tokens.test] --> B[Step 2 collectTokenNames·resolveTokens AC-3]
  B --> T1{pnpm test}
  T1 --> C[Step 3 StyleChange.token·zod·mcp 설명 AC-7]
  C --> D[Step 4 #edit 기록·recordChange·sendable·restoreStale AC-4·AC-5]
  D --> E[Step 5 패널 ◆ 버튼·목록·검색·배지]
  E --> F[Step 6 프롬프트 새 값·이전 값·푸터 AC-6]
  F --> G[Step 7 README 144·263·299]
  G --> H[Step 8 lint·typecheck·test·build + 브라우저 AC-8·AC-9]
  H --> K["conformance-reviewer 2-pass 필수(하드)"]
```
