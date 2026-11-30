# Plan: 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달
- Intent: [INT-019](intent.md) | Tier: 3 | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:12:28+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- Tier 3 (Strict)
  - 4개 패키지 경계(shared·extension·server + README)에 걸친 변경이다. 신규 파일은 약 4개, 수정 파일은 약 12개다.
  - 공개 계약이 추가된다: HTTP `POST /content-changes`, MCP 도구 2개, 공유 타입. 기존 CSS 계약은 하위호환을 지켜야 한다(spec NFR-1).
  - 대상 페이지 DOM을 바꾸는 F-E 기능이라 React 재렌더 상호작용을 브라우저에서 검증해야 한다(spec AC-12~AC-14).
- 하향 불가 사유: 공개 계약 변경(§A 3호 ②)은 Tier와 무관하게 `필수(하드)`다.

## 2. 실행 순서 (Steps)
1. 공유 타입·상수(`packages/shared/src/types.ts`·`constants.ts`)
   - spec §6 초안대로 `ContentChange` 계열 타입과 `CONTENT_CHANGES_PATH`를 추가한다. `ContentToWorkerMessage`에는 `contentChanges?`를 추가한다.
   - 검증: `pnpm typecheck` Exit 0. 기존 타입 diff 0줄(추가만).
   - 롤백: 추가분 삭제.
2. 순수 모듈 — 단어 diff(`packages/extension/src/word-diff.ts`, 가칭)
   - LCS, 토큰 상한 대체를 구현한다(spec FR-4, E-5).
   - 검증: AC-1·AC-2 단위 테스트.
   - 롤백: 파일 삭제.
3. 순수 모듈 — 콘텐츠 로그·미리보기(`content-log.ts`·텍스트/숨김 미리보기 모듈, 가칭)
   - 키·기록·병합·형태 검증·`stale` 복원(spec FR-3·FR-6·FR-9)과 텍스트 노드 미리보기·되돌리기(D-S2), 숨김 미리보기(D-S3, `applier.ts:37` 재사용 검토)를 만든다.
   - 검증: AC-3~AC-6 단위 테스트(`fake-element.ts` 확장 또는 신규 fake).
   - 롤백: 파일 삭제.
4. 저장(`storage.ts`)
   - 신규 키 `domirror:content-changes:${origin}` 로드·저장을 추가한다. `change-sync.ts` 재사용 여부는 code-planner가 판단한다.
   - 검증: `storage.test.ts`에 신규 키 테스트를 추가하고 기존 단언은 무변경.
   - 롤백: 추가 함수 삭제.
5. 서버(`schema.ts`·`store.ts` 또는 신규 `content-store.ts`·`http.ts`·`mcp.ts`)
   - discriminated union 스키마, 인메모리 저장소, `POST /content-changes` 라우트, MCP 도구 2개를 추가하고 `list_pending_changes` 설명에 1줄을 더한다(spec FR-11·FR-12·FR-14, NFR-5).
   - 검증: AC-8·AC-9 통합 테스트, 기존 `server/test/*` 무수정 통과.
   - 롤백: 추가 라우트·도구·파일 삭제.
6. 전송(`relay.ts`·`message-guard.ts`·`service-worker.ts`)
   - 콘텐츠 목록 POST와 목록별 결과 반환을 구현한다(spec FR-10, E-6·E-12).
   - 검증: AC-7 단위(`relay.test.ts`·`message-guard.test.ts`).
   - 롤백: 선택 필드 처리 제거.
7. 프롬프트(`prompt.ts`)
   - `## 텍스트·요소 삭제 변경` 절과 출처 확인 안내를 추가한다. 0건일 때 출력은 현행과 같아야 한다(spec FR-13).
   - 검증: AC-11(`prompt.test.ts` 기존 단언 무변경 + 신규 케이스).
   - 롤백: 절 생성 코드 제거.
8. UI 통합(`content.ts`·`panel.ts`)
   - 텍스트 입력란·편집 가능 판정(E-1·E-2·E-10), 삭제 버튼, 변경 내역 렌더(diff 표시), 개별·전체 되돌리기, 전송 잠금·부분 실패 상태 표시, 로드 복원을 붙인다(spec FR-1·FR-2·FR-5·FR-7·FR-8·FR-9).
   - 검증: `pnpm build` Exit 0, AC-12~AC-15 브라우저 검증.
   - 롤백: `git restore`로 두 파일 원복.
9. 문서(`README.md`)
   - MCP 도구 표, `ContentChange` 필드, 사용법, 알려진 한계를 갱신한다(spec AC-16).
   - 검증: 링크·표 렌더 육안 확인.
   - 롤백: 해당 절 원복.

## 3. Intent 태스크 매핑
- intent `T-01 [P2] (착수 시 분해 예정)` → 착수 시 `intent-manager`가 아래처럼 분해하는 것을 권장한다.
  - T-01 공유 계약 + 서버(Step 1·5) — 원 요구의 MCP 전달 부분(intent 21행)
  - T-02 diff·콘텐츠 로그·미리보기 순수 모듈 + 저장(Step 2·3·4) — intent 19~20행
  - T-03 전송·프롬프트(Step 6·7) — intent 21행
  - T-04 패널 UI 통합 + README(Step 8·9) — intent 19~20행
- 원 요구 출처(designmode.app 비교, intent 34행)는 spec §1에 보존했다.

## 4. 검증 계획 (DoD)
- 단위(vitest, 루트 `vitest.config.ts` include `packages/*/test/**/*.test.ts`)
  - 신규: AC-1~AC-7, AC-11, AC-15(가능 범위).
  - 기존: `extension/test/*`·`server/test/*`·`shared/test/*`·`plugin/test/*` 전체 통과. 단언 변경은 `list_pending_changes` 설명 문구 1줄로 한정한다(spec NFR-1·AC-10).
- 통합: `server/test/http.integration.test.ts`에 AC-8·AC-9 케이스를 추가한다.
- 정적: `pnpm lint`(`oxlint .`)·`pnpm typecheck`(`pnpm --filter @domirror/shared build && pnpm -r typecheck`)·`pnpm build`(`pnpm -r build`)·`pnpm test`(`vitest run`) 모두 Exit 0.
- 브라우저(Tier 3, `ego-browser` → `Aside MCP` → Playwright 폴백)
  - 환경: macOS Chrome, `examples/react-vite`(필수), `examples/vue-vite`(텍스트 편집 무회귀 확인).
  - 시나리오: AC-12~AC-15, 콘솔 에러 0건. CSS 편집·보내기·반영 확인 기존 흐름 무회귀 1회.
- 게이트: 필수(하드) / 근거: ① Tier 3, ② 공개 계약 변경(HTTP `POST /content-changes`·MCP 도구 2개 신설) / 방식: 2-pass

## 5. 리스크 · 파급
- 계약 파급
  - 기존 소비자(`z_skill_domirror`, 기존 MCP 클라이언트)는 `list_pending_changes`만 읽으므로 영향이 없다(spec D-S1). 텍스트·삭제는 신규 도구를 아는 에이전트만 처리한다(spec A-2). 스킬 갱신은 후속이다(spec D-S5).
  - 구버전 서버 + 신버전 확장은 `/content-changes`에서 404가 나므로 부분 실패 표시로 처리한다(spec E-6).
- 페이지 안전성: React 재렌더 덮어씀(spec R-1)과 `display` 관리 충돌(spec R-2). DOM 노드 추가·제거는 금지한다(spec NFR-2).
- 테스트 공백: `content.ts`·`panel.ts`는 단위 테스트가 없다(spec R-3). 순수 모듈로 분리하고 브라우저 검증으로 보완한다.
- 범위 밖·전제: 순서 변경·복제·브레이크포인트·스크린샷·export, 반영 확인 확장(spec D-S4)은 하지 않는다. 대상 요소에 소스 위치가 있어야 전송된다.
- 기각 접근: `StyleChange`에 `kind` 추가, `contenteditable`, `textContent` 대입, 실제 `remove()`(spec D-S1~D-S3 폐기 대안).
- 미확정: 요청당 항목 상한 값, `change-sync.ts` 재사용, R-2 감지 범위는 code-planner가 확정한다.

## 6. 실행 흐름
```mermaid
flowchart TD
  A[Spec/Plan Gate 개방] --> B{사용자 구현 지시?}
  B -- 아니오 --> Z[대기]
  B -- 예 --> C[intent-manager: planned→active, T-01~T-04 분해]
  C --> D[code-planner: Tier 3 설계·미확정 3건 확정]
  D --> E[code-implementer: Step 1~9]
  E --> F[code-tester: lint·typecheck·build·test + 브라우저 AC-12~15]
  F -- 실패(합산 ≤3) --> E
  F -- Pass --> G[conformance-reviewer 2-pass: 필수(하드) ①②]
  G -- FAIL --> E
  G -- PASS --> H[result.md 작성 → done 전이]
```
