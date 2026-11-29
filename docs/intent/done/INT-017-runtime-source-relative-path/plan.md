# Plan: React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화
- Intent: [INT-017](intent.md) | Tier: 3 | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T21:39:49+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- 판정: Tier 3 (Strict). 근거는 다음 네 가지다.
  - `packages/extension` 안의 여러 모듈에 변경이 걸친다.
    - `source-path.ts` 신설, `runtime-format.ts`, `content.ts`, `change-log.ts`, `comment-log.ts`, `storage.ts`
    - 이와 함께 `README.md`가 바뀐다.
  - 저장 데이터 로드 경로(`content.ts:702-706` `mergeLoaded`)와 `changeKey`(`change-log.ts:22-24`)에 영향이 있다.
  - 경로 노출 차단은 보안·개인정보 신호다(홈 경로·OS 사용자명).
  - 패널 UI(`content.ts:328-332` 인접)에 설정 행이 추가되는데, `content.ts`·`panel.ts`는 단위 테스트가 없다. 그래서 브라우저 검증이 필수다.
- 하드 게이트 후보: 해당한다. ① Tier 3, ④ 보안(경로·사용자명 노출 차단). 서버 스키마는 변경 0건이지만 `list_pending_changes`·`list_comments` 출력의 `file` 값 형식이 바뀐다.

## 2. 실행 순서 (Steps)
- Step 1: 정규화 순수 함수 (FR-1·FR-2·E-1~E-6·E-9)
  - 할 일: `packages/extension/src/source-path.ts`에 `toProjectPath(file, root?)`를 추가한다. code-planner 판단에 따라 `normalizeRoot`도 둔다.
  - 검증: `packages/extension/test/source-path.test.ts` 신설(AC-1~AC-5). `pnpm test`
  - 롤백: 신규 파일 2개를 삭제한다.
- Step 2: 런타임 정보 경계 정규화 (FR-3·FR-7)
  - 할 일: 콘텐츠 스크립트가 런타임 브리지 결과(`ComponentRuntimeInfo`)를 받는 지점에서 `hostSource`·`definition`·`callSite`의 `file`을 정규화한다.
    - 헬퍼 `normalizeRuntimeInfo`(가칭)를 `runtime-format.ts` 또는 `source-path.ts`에 둔다.
    - `content.ts:975-978`(CSS 변경)과 `:1104-1133`(코멘트)이 정규화된 정보를 쓰는지 확인한다.
  - 검증: `runtime-format`·`prompt` 단위 테스트. `prompt.test.ts`에 런타임 fixture를 추가한다(AC-6).
  - 롤백: 헬퍼와 호출을 제거한다.
- Step 3: 3D 레이어 (FR-4)
  - 할 일: `content.ts:1340` `collectLayers` 결과의 `layer.file`을 정규화한 뒤 `exploded-view`(`:445`→`:225`)에 넘긴다.
  - 검증: AC-8 단위 테스트(정규화 헬퍼 대상).
  - 롤백: 호출을 제거한다.
- Step 4: 로드 시 정규화 (FR-5·E-8)
  - 할 일:
    - 변경 내역: `restoreStale`(`change-log.ts:133`) → `mergeLoaded`(`:99-121`) 전에 `source.file`을 정규화한다(`content.ts:702-706` 경로).
    - 코멘트: `normalizeLoaded`(`comment-log.ts:65`)에서 `source.file`과 `component`의 file을 정규화한다.
    - 루트는 주입받는다.
  - 검증: AC-7(중복 키 0건) `change-log.test.ts`·`comment-log.test.ts`
  - 롤백: 정규화 호출을 제거한다(저장 데이터는 변경되지 않았으므로 안전하다).
- Step 5: 사용자 루트 설정 (FR-6)
  - 할 일:
    - `storage.ts`에 `loadRoot`/`saveRoot`(`domirror:root:${origin}`)를 추가한다.
    - `content.ts`에 패널 "프로젝트 루트" 행을 추가한다(포트 행 `:328-332`·`:396-410` 패턴).
    - 루트 상태를 Step 2~4 호출에 주입한다. 로드 레이스(spec R-6)는 code-planner가 확정한다.
  - 검증: AC-9 단위(storage 목) + 브라우저.
  - 롤백: 키·UI 행을 제거한다(키는 남아도 무해하다).
- Step 6: 기존 테스트 정합
  - 할 일: D-S1에 따라 `react-runtime.test.ts`(`:141-142`·`:330-343`·`:361`·`:385-397`·`:437-440`)와 `layer-collect.test.ts:88`·`:110`의 페이지 월드 절대경로 단언은 유지한다. 적용 지점이 바뀐 경우에만 갱신한다.
  - 검증: `pnpm test` 전체 통과
- Step 7: README (FR-9)
  - 할 일: `README.md:292`·`:302`의 상충을 해소한다. 휴리스틱·루트 설정·`~/` 마스킹·홈 외 절대경로 유지를 기재한다.
  - 검증: AC-13 육안·grep
- Step 8: 전체 검증
  - 할 일: `pnpm lint`(`oxlint .`)·`pnpm typecheck`·`pnpm test`(`vitest run`)·`pnpm build`(`pnpm -r build`)를 실행한다. 이어서 브라우저 AC-9~AC-11을 확인한다.
  - 검증: §4 DoD

## 3. Intent 태스크 매핑
- intent `## 작업`은 `T-01 [P1] (착수 시 분해 예정)` 1건이다. 이 plan의 Step 1~8이 T-01의 분해다.
  - T-01 ↔ Step 1~8 (FR-1~FR-9, AC-1~AC-13)
- 착수 시 intent-manager가 필요하면 Step 단위로 `T-02`~를 분해한다. 이 문서는 intent.md를 수정하지 않는다.

## 4. 검증 계획 (DoD)
- 단위(vitest, 루트 `vitest.config.ts` include `packages/*/test/**/*.test.ts`)
  - 신규 AC: AC-1~AC-8.
  - 기존 테스트 `extension/test/{react-runtime,layer-collect,prompt,change-log,comment-log,runtime-format}.test.ts`와 서버 테스트는 통과해야 한다. 단언 변경은 D-S1 귀결 범위로 한정한다(NFR-1·NFR-4).
- 정적: `pnpm lint`(`oxlint .`)·`pnpm typecheck`·`pnpm build`(`pnpm -r build`)가 모두 Exit 0이다.
- 브라우저(Tier 3, `ego-browser` → `Aside MCP` → Playwright 폴백)
  - 환경: macOS Chrome, `examples/react-vite`, 플러그인 켬과 끔 두 가지.
  - 시나리오: AC-9~AC-11. 콘솔 에러 0건.
  - CRA 실측은 저장소에 대상이 없어 선택 사항이다(spec R-1). 미수행 시 사유를 보고한다.
- 게이트: 필수(하드) / 근거: ① Tier 3, ④ 보안(홈 경로·OS 사용자명 노출 차단) / 방식: 2-pass

## 5. 리스크 · 파급
- 휴리스틱 오탐(spec E-1·E-2, R-2)
  - 모노레포와 중첩 `src`가 대상이다.
  - 파급: AI가 파일을 잘못 연다.
  - 대응: 루트 설정(Step 5)과 README 안내(Step 7).
- `changeKey` 혼재(R-3)
  - 로드 정규화(Step 4)를 `mergeLoaded` 앞에 둔다. 순서가 어긋나면 중복 항목이 생긴다.
  - 대응: AC-7.
- 플러그인 회귀(NFR-1): 상대경로는 그대로 통과하므로 위험은 낮다. AC-5·AC-10으로 확인한다.
- 루트 로드 레이스(R-6): 로드 완료 전 이벤트는 휴리스틱만 적용된다. code-planner가 경계를 확정한다.
- 실측 부재(R-1): CRA 절대경로 형식은 가정이다. 단위 테스트로 형식을 고정한다.
- 범위 밖 유지
  - 서버(`schema.ts`·`mcp.ts`·`cli.ts`·`protection.ts`), 플러그인(`paths.ts`), Vue `__file`(INT-004 `spec.md:264`)은 변경하지 않는다.
  - 서버 cwd 방식은 폐기 대안이다(intent D-03).
- 결정 연계: intent D-01~D-04, spec D-S1~D-S4.

## 6. 실행 흐름
```mermaid
flowchart TD
  A[Step 1 toProjectPath 순수 함수 + source-path.test] --> T1{pnpm test}
  T1 --> B[Step 2 런타임 정보 경계 정규화 + prompt 런타임 fixture]
  B --> C[Step 3 3D 레이어 file 정규화]
  C --> D[Step 4 로드 시 정규화 mergeLoaded 전·normalizeLoaded]
  D --> T2{pnpm test AC-6~AC-8}
  T2 --> E[Step 5 루트 설정 storage·패널 행·주입]
  E --> F[Step 6 기존 테스트 정합]
  F --> G[Step 7 README 292·302]
  G --> H[Step 8 lint·typecheck·test·build + 브라우저 플러그인 켬/끔]
  H --> K["conformance-reviewer 2-pass 필수(하드)"]
```
