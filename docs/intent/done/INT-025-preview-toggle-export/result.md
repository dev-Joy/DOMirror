# Result: 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기
- Intent: [INT-025](intent.md) | 완료일: 2026-12-01 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `AppliedStyles`/`EditTracker`의 `suspendPreview()`·`resumePreview()`(`#byKey` 한정·`#sent` 무변경·INT-024 `#suspended` 유예 스냅샷 연동), `PseudoStateController.setEditsSuspended()`, `ContentPreviewer`/`ContentEditTracker`의 `suspendAll()`·`resumeAll()`(INT-019 `suspendRemove`·`reapplyAllRemoved` 재사용, E-2+E-4 방어)로 변경 내역을 유지한 원본↔변경 미리보기 일괄 토글을 구현했다.
- 신규 `packages/extension/src/export.ts`로 JSON 화이트리스트 직렬화(`props` 비노출)·CSS 셀렉터별 그룹화/주석 `*/` 이스케이프·`Blob`/`URL.createObjectURL`/`URL.revokeObjectURL` 다운로드를 추가하고, `panel.ts`(`.changes .head` 토글·`aria-pressed`·`JSON`/`CSS` 버튼·0건 `disabled`), `content.ts`(`EditSession` E-7 순서 불변식·§10 Q1 자동 복귀 4지점 `#edit`·`#editText`·`#removeElement`·`beginSend`), `README.md`를 갱신했다(계약·설정·외부 의존성 변경 0건).
- Tier 2 검증(`typecheck`·`oxlint` 0건·`vitest` 55파일 770건·`pnpm -r build`) Exit 0 및 정합성 게이트 `조건부-실행` 1-pass `PASS_WITH_NOTES`(요구 ID 29/29 PASS·컨벤션 13/13 PASS)를 통과했다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/extension/src/{applier,edit-tracker}.ts` | 수정 | `AppliedStyles`/`EditTracker` 멱등 `suspendPreview()`·`resumePreview()`(`#byKey` 한정·`#sent` 무변경·INT-024 `#suspended` 유예 스냅샷 연동) |
| `packages/extension/src/pseudo-state.ts` | 수정 | `PseudoStateController.setEditsSuspended()` 추가(원본 보기 중 의사 상태 편집 오버라이드 일시 유예/복원) |
| `packages/extension/src/content-preview.ts` | 수정 | `ContentPreviewer`/`ContentEditTracker` `suspendAll()`·`resumeAll()` 구현(INT-019 `suspendRemove`·`reapplyAllRemoved` 재사용, E-2+E-4 방어) |
| `packages/extension/src/export.ts` | 신규 | JSON 화이트리스트 직렬화(`props` 비노출)·CSS 셀렉터별 그룹화/주석 `*/` 이스케이프·`Blob`/`URL.createObjectURL`/`URL.revokeObjectURL` 다운로드 |
| `packages/extension/src/panel.ts` | 수정 | `.changes .head` 원본↔변경 토글(`원본 보기`/`변경 보기`, `aria-pressed`)·`JSON`·`CSS` 버튼(0건 `disabled`) 추가 |
| `packages/extension/src/content.ts` | 수정 | `EditSession` E-7 순서 불변식·§10 Q1 자동 복귀 4지점(`#edit`·`#editText`·`#removeElement`·`beginSend`)·토글/내보내기 연동 |
| `packages/extension/test/{applier,edit-tracker,pseudo-state,content-preview}.test.ts` | 수정 | 스타일·의사 상태·콘텐츠 미리보기 일시 해제/복원 단위 테스트 추가 |
| `packages/extension/test/export.test.ts` | 신규 | JSON 화이트리스트(`props` 비노출)·CSS 그룹화/`*/` 이스케이프·`Blob` 다운로드 단위 테스트 작성 |
| `README.md` | 수정 | 미리보기 일괄 토글·JSON/CSS 내보내기 사용법 및 수동 확인 체크리스트 갱신 |
| `docs/intent/done/INT-025-preview-toggle-export/{intent,spec,plan,result}.md` | 이동/신규 | `planned → done` 완료 전이 및 `result.md` 작성 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | Tier 2 자동 판정(`plan.md §1`, `packages/extension` 단일 패키지 구현·계약 변경 0건) |
| 정적 분석·린트·빌드 | Pass | `zAgent-code-tester` 3차 원시 출력: `pnpm --filter @domirror/shared build && pnpm -r typecheck` Exit `0`(오류 0건), `pnpm lint` (`oxlint .`) Exit `0`(`0 warnings, 0 errors`, 141 files), `pnpm -r build` Exit `0`(6개 프로젝트 전체 성공, `[domirror] extension built`), 계약·설정(`packages/shared/`, `packages/server/`, `packages/extension/manifest.json`, `packages/extension/build.mjs`, `package.json`) 변경 0건 |
| 단위·통합 테스트 | Pass | `zAgent-code-tester` 3차 원시 출력: `pnpm test` (`vitest run`) Exit `0`(`55 passed (55)`, `770 passed (770)`) |
| 브라우저 검증(ego→Aside→Playwright) | 미수행(사유: Tier 2 범위, Chrome MV3 실브라우저 수동 확인 `plan.md §4.6` 미수행) | 비차단 NOTE로 기록 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 프로젝트 내부 구현으로 전역 배포 대상 아님) | 해당 없음 |
| 정합성 게이트 | `조건부-실행` / 근거: `저위험 조건 ①(변경 파일 >3개)·③(FR+AC >3건) 미충족` / 방식: `1-pass` / 미검증: 해당 없음 | 오케스트레이터 게이트 판정 기록(§A 매트릭스) |
| zAgent-conformance-reviewer | `PASS_WITH_NOTES` | 요구 ID 29/29 PASS, 컨벤션 13/13 PASS; 비차단 NOTE: Chrome MV3 실브라우저 수동 확인 `plan.md §4.6` 미수행 |

## 잔여 리스크 및 후속
- 후속 intent 후보: 관련 분리 intent(`INT-026`) 순차 진행
- 알려진 제약: Chrome MV3 실브라우저 수동 확인(`plan.md §4.6`) 미수행(단위 테스트·빌드로 핵심 경로 검증 완료) / 롤백: 해당 커밋 `git revert`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: 미기록(저장소에 `docs/works/WORKS_HISTORY.md` 부재) · 커밋/PR: - (미확정)
