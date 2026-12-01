# Plan: 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달
- Intent: [INT-022](intent.md) | Tier: 2 | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:26:28+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **Tier 2 (Standard)** — 근거:
  - 변경이 3개 패키지(`packages/shared`·`packages/server`·`packages/extension`)와 `README.md`에 걸치고, 스타일 중복 키(`change-log.ts:25-29` `changeKey`) 의미가 바뀌어 `edit-tracker`·`applier`·`content-preview`·`prompt` 소비처로 파급된다 → Tier 1(자명 변경) 아님.
  - 단, 모든 신규 필드가 optional 추가뿐이라 브레이킹 체인지·마이그레이션·아키텍처 개편이 없고, 키 변경도 viewport 없는 기존 항목은 현행 문자열 유지 → Tier 3 아님.
  - 상향 조건: §10 Q3에서 ②(구간별 미리보기 적용 보류·resize 감지)를 택하거나, `applier.ts` 원본 관리(`#originals`) 구조 변경이 필요해지면 Tier 3으로 상향 재산정.
- 정합성 게이트는 Tier와 별개로 `§A 3호 ②`(공개 계약 변경)에 따라 `필수(하드)`(§4).

## 2. 실행 순서 (Steps)
> 착수 전 spec §10 Q1~Q3 확정 필수. 기준 HEAD `69e3e26`, macOS(Darwin 25.6.0)·zsh. 원 요구 출처: designmode.app v2.1.0 "Responsive tags".

| Step | 작업 | 대상 `경로:라인` | 검증 | 롤백 |
| :--- | :--- | :--- | :--- | :--- |
| S1 | `Breakpoint`·`Viewport` 타입 정의, `StyleChange`·`ContentChangeBase`에 `viewport?` 추가 | `packages/shared/src/types.ts:39-63`, `:110-117` | `pnpm --filter @domirror/shared build` exit 0 | `git checkout -- packages/shared/src/types.ts` |
| S2 | `ViewportSchema` 정의, `StyleChangeInputSchema`·`ContentChangeCommonFields`에 optional 반영 | `packages/server/src/schema.ts:66-81`, `:147-153` | `pnpm typecheck` exit 0(`satisfies` 유지) | `git checkout -- packages/server/src/schema.ts` |
| S3 | MCP 두 도구 설명에 viewport 1문장 추가 + 통합 테스트(있음/없음 모두 200·보존) | `packages/server/src/mcp.ts:34-42`, `:94-98`, `packages/server/test/http.integration.test.ts`(선례 :319) | `pnpm test` 중 서버 테스트 Pass (AC-2) | 해당 파일 checkout |
| S4 | `breakpointOf` 순수 함수(768·1024 경계) + 단위 테스트 | 신규 `packages/extension/src/viewport.ts`(초안 위치) + 테스트 | AC-3 경계값 테스트 Pass | 신규 파일 삭제 |
| S5 | 기록 3지점에 viewport 추가(`#edit`은 1285 루프 밖 1회 계산) | `packages/extension/src/content.ts:1253`·`:1298-1314`, `:1351-1361`, `:1387-1396` | `pnpm typecheck` exit 0, AC-4 | `git checkout -- packages/extension/src/content.ts` |
| S6 | Q1·Q2 확정안대로 `changeKey`(·필요 시 `recordChange` 병합 규칙) 수정, viewport 없는 키 불변 테스트 | `packages/extension/src/change-log.ts:25-29`, `:42-57` (+Q1에서 콘텐츠 포함 시 `content-log.ts:36-40`) | change-log·edit-tracker·applier·content-log 테스트 Pass (AC-5) | 해당 파일 checkout |
| S7 | `isLocalChange`·`isLocalContentChange` 화이트리스트 여부 확인, 필요 시 viewport 형식 검사 추가 | `packages/extension/src/change-log.ts:154-169`, `content-log.ts:190-208` | storage·change-sync 테스트 Pass (AC-9) | 해당 파일 checkout |
| S8 | 패널 viewport 1줄 표시(+Q3 ③ 확정 시 충돌 경고 1줄) | `packages/extension/src/panel.ts:703-718`, `:719-755` | AC-6 | `git checkout -- packages/extension/src/panel.ts` |
| S9 | 프롬프트 항목별 폭·구간 + 미디어 쿼리 안내 | `packages/extension/src/prompt.ts:174-187`, `:189-216` | `prompt.test.ts` Pass (AC-7) | `git checkout -- packages/extension/src/prompt.ts` |
| S10 | README 도구 표·필드 문단 갱신 | `README.md:144`, `:146`, `:151`, `:153` | `rg -n "viewport" packages/server/src/mcp.ts README.md` 매치 (AC-8) | `git checkout -- README.md` |
| S11 | 전체 검증 | 루트 | `pnpm typecheck`·`pnpm lint`·`pnpm test`·`pnpm build` 모두 exit 0 (AC-1·AC-10) | 단계별 롤백 |

## 3. Intent 태스크 매핑
| Intent 태스크 | Step | 제안 결과 대응 |
| :--- | :--- | :--- |
| `- [ ] T-01 [P2] (착수 시 분해 예정)` | S1~S11 전체 | 폭·구간 저장(S1·S2·S4·S5), 패널·프롬프트·MCP 노출(S3·S8·S9·S10), 구간별 별개 변경(S6) |
- 착수(`planned`→`active`) 시 `zAgent-intent-manager`가 T-01을 S 묶음 기준으로 분해한다(예: 타입·스키마 / 기록·키 / 표시·문서). intent.md는 본 작업에서 수정하지 않는다.
- 인계 지시 대응: `css-read.ts` 미디어 규칙 판정과 기록 구간 일치 대조 → spec §7 E-5·E-6에 반영 완료.

## 4. 검증 계획 (DoD)
- 게이트: 필수(하드) / 근거: ② 공개 계약 변경(MCP 출력 스키마·zod 필드 추가) / 방식: 2-pass
- Tier 2 DoD: 영향 모듈 단위 테스트(`packages/extension/test/` change-log·content-log·prompt·edit-tracker·applier·content-preview·storage·change-sync·multi-select, 신규 viewport 테스트) + 서버 `http.integration.test.ts`·`store.test.ts` + `pnpm typecheck`·`pnpm lint` exit 0.
- 루트 명령 원문: `"build": "pnpm -r build"`, `"test": "vitest run"`, `"lint": "oxlint ."`, `"typecheck": "pnpm --filter @domirror/shared build && pnpm -r typecheck"`.
- 권장(선택) 브라우저 확인: 창 폭 375px에서 `padding` 변경 → `list_pending_changes`에 `viewport: { width: 375, breakpoint: 'mobile' }` 노출(intent 재현 시나리오 역검증).
- 정합성 게이트: `zAgent-code-tester` Pass 후 `zAgent-conformance-reviewer` 2-pass, `PASS` 또는 근거 있는 `PASS_WITH_NOTES`만 완료 인정.

## 5. 리스크 · 파급
- 문제·영향(intent `## 문제`): 모바일 폭 수정값이 데스크톱까지 퍼지는 오반영 — 본 작업으로 에이전트 판단 근거 제공, 최종 반영 판단은 에이전트.
- 제약: optional 필드만·외부 의존성 0·`127.0.0.1` 유지, `types.ts`·`schema.ts` 동시 수정(zod가 모르는 키를 버림).
- R-1 키 정책 파급: `changeKey` 변경이 `edit-tracker.ts:24-25`·`:33`·`:40`·`:54`, `applier.ts:96-117`, `content.ts:1321`, `prompt.ts:263`에 전파 — 같은 요소·속성의 구간별 변경 미리보기 충돌(spec §7 E-2, §10 Q3).
- R-2 zod 누락 시 필드 소실 — S2·S3 통합 테스트로 차단.
- R-3 형제 intent 충돌: D-01에 따라 INT-023~026이 `types.ts`·`schema.ts`·`mcp.ts`를 공유 — 동시 진행 시 머지 충돌, 순차 착수 권장.
- R-4 로컬 저장 검증 함수가 화이트리스트면 viewport가 복원 시 버려질 수 있음 — S7에서 확인.
- 범위 밖: 뷰포트 에뮬레이션·다중 폭 동시 미리보기, origin별 구간 설정(기각 선택지 ②), 서버 내용 기반 중복 제거.
- 기각 접근: 1개 intent 병합(D-01 폐기 대안), 폭만 기록(질문 ③ — 사람이 읽기 어려움), 고정 구간만 기록(질문 ① — 원시값 손실).

## 6. 실행 흐름
```mermaid
flowchart TD
  Q[spec §10 Q1~Q3 확정] --> S1[S1 shared 타입]
  S1 --> S2[S2 server zod]
  S2 --> S3[S3 MCP 설명·통합 테스트]
  S1 --> S4[S4 breakpointOf]
  S4 --> S5[S5 content.ts 기록 3지점]
  S5 --> S6[S6 changeKey 정책]
  S6 --> S7[S7 저장 복원 검증]
  S7 --> S8[S8 패널 표시]
  S7 --> S9[S9 프롬프트 안내]
  S3 --> S10[S10 README]
  S8 --> S11[S11 전체 검증]
  S9 --> S11
  S10 --> S11
  S11 --> T[zAgent-code-tester Pass]
  T --> R[zAgent-conformance-reviewer 2-pass]
```
