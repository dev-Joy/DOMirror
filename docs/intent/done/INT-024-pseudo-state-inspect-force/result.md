# Result: 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집
- Intent: [INT-024](intent.md) | 완료일: 2026-12-01 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `@domirror/shared`(`PSEUDO_STATES`, `PseudoState`, `StyleChange.pseudoState`)와 `@domirror/server`(`PseudoStateSchema`, `StyleChangeInputSchema`, MCP `list_pending_changes` 설명)에 선택 필드 `pseudoState` 계약을 하위 호환으로 추가했다.
- `@domirror/extension`에 `css-read.ts` 상태 머신 스캐너(`stripPseudoSelector`·`readPseudoStyles`·크로스 오리진 누락 집계), 신규 `pseudo-state.ts`(`PseudoStateController` 복제·편집 `<style>` 주입 및 완전 정리), `applier.ts` 기본 인라인 `!important` 유예/복원, `change-log`·`edit-tracker`·`verify`·`prompt` 전파, `panel.ts`·`content.ts` 4종 토글 UI·라이프사이클 통합 및 `README.md`를 반영했다(`manifest.json`·`package.json` 변경 0건).
- Tier 3 전수 검증(`typecheck`·`oxlint` 0건·`build`·`vitest` 54파일 753건·`ego-browser` v2.2.1 브라우저 실측) 및 정합성 게이트 `필수(하드)` 2-pass `PASS`를 통과했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/shared/src/{constants,types}.ts` | 수정 | `PSEUDO_STATES` 상수, `PseudoState` 타입 및 `StyleChange.pseudoState?` 선택 필드 추가 |
| `packages/server/src/{schema,mcp}.ts` | 수정 | `PseudoStateSchema`·`StyleChangeInputSchema` 선택 필드 등록 및 MCP `list_pending_changes` 의사 클래스 반영 안내 보강 |
| `packages/server/test/http.integration.test.ts` | 수정 | `pseudoState` 포함·생략·비허용값 HTTP·MCP 통합 테스트 추가 |
| `packages/extension/src/css-read.ts` | 수정 | 상태 머신 스캐너 `stripPseudoSelector`·`readPseudoStyles`·크로스 오리진 스타일시트 누락 집계 추가 |
| `packages/extension/src/pseudo-state.ts` | 신규 | `PseudoStateController` 의사 규칙 복제 `<style>`·상태별 편집 오버라이드 `<style>` 주입 및 완전 정리 구현 |
| `packages/extension/src/applier.ts` | 수정 | 상태 활성 중 기본 인라인 `!important` 일시 유예·복원 지원 |
| `packages/extension/src/{change-log,edit-tracker,verify,prompt}.ts` | 수정 | `pseudoState` 키/저장·편집/복원 분기·전송 검증 제외·AI 프롬프트 상태 표기 전파 |
| `packages/extension/src/{panel,content}.ts` | 수정 | 4종(`:hover`·`:focus`·`:focus-visible`·`:active`) 토글 UI, 누락 경고, 변경 내역 배지 및 라이프사이클 통합 |
| `packages/extension/test/{pseudo-state,css-read,applier,change-log,edit-tracker,verify,prompt}.test.ts` | 신규/수정 | 의사 상태 컨트롤러·스캐너·인라인 유예·변경 로그·검증·프롬프트 단위 테스트 추가 |
| `README.md` | 수정 | 의사 상태 조회·강제·편집 사용법 및 크로스 오리진·조상 전파 등 알려진 한계 갱신 |
| `docs/intent/done/INT-024-pseudo-state-inspect-force/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 완료 전이 및 `result.md` 작성 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | Tier 3 자동 판정(`plan.md §1`, 3개 패키지 + 공개 계약 확장) |
| 정적 분석·린트·빌드 | Pass | `zAgent-code-tester` 원시 출력: `pnpm --filter @domirror/shared build && pnpm -r typecheck` Exit `0`, `pnpm exec oxlint .` 0 warnings / 0 errors Exit `0`, `pnpm -r build` Exit `0`, `manifest.json`·`package.json` 변경 0건 |
| 단위·통합 테스트 | Pass | `zAgent-code-tester` 원시 출력: `pnpm exec vitest run` 54 files / 753 tests Exit `0` |
| 브라우저 검증(ego→Aside→Playwright) | Pass | `zAgent-code-tester` 원시 출력: `ego-browser` v2.2.1 브라우저 실측 통과(`:hover` 강제 유지·패널 조회·편집·토글 off 복원·`:hover` 배지·`:focus`/`:focus-visible`/`:active` 전환·`deactivate` 잔류 0건·콘솔 오류 0건) |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 프로젝트 내부 구현으로 전역 배포 대상 아님) | 해당 없음 |
| 정합성 게이트 | `필수(하드)` / 근거: `① Tier 3·② 공개 계약 변경` / 방식: `2-pass` / 미검증: 해당 없음 | 오케스트레이터 게이트 판정 기록(§A 매트릭스) |
| zAgent-conformance-reviewer | PASS | 1차 `FAIL`(다중 선택 전환 시 `#renderEditor` 누락) → 루프 1/3 수정 → 2차 2-pass `PASS` ×2 |

## 잔여 리스크 및 후속
- 후속 intent 후보: 관련 분리 intent(`INT-025`, `INT-026`) 순차 진행
- 알려진 제약: CORS 미허용 외부 크로스 오리진 스타일시트 규칙과 조상 의사 상태 전파 규칙(예: `.card:hover .title`)은 방식 ② 제약으로 누락(패널 경고·`README.md` 안내) / 롤백: 해당 커밋 `git revert`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: 미기록(저장소에 `docs/works/WORKS_HISTORY.md` 부재) · 커밋/PR: - (미확정)
