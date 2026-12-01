# Result: 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달
- Intent: [INT-022](intent.md) | 완료일: 2026-12-01 | Tier: 2 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `@domirror/shared`에 `Breakpoint`·`Viewport` 타입과 선택 필드 `viewport?`를 추가하고, 서버 zod 스키마(`ViewportSchema`)·MCP 도구 설명(`list_pending_changes`·`list_pending_content_changes`)·`README.md`를 하위 호환으로 확장했다.
- 익스텐션에 `viewport.ts`(`breakpointOf`·`currentViewport`·`isValidViewport`·`formatViewportLabel`)를 신설해 스타일·텍스트·삭제 3지점 기록, 스타일 구간별 중복 키(`|@<breakpoint>`)·최초값 유지, 저장 복원 정제, 패널 `<breakpoint> · <width>px` 및 타 구간 충돌 경고, AI 프롬프트 미디어 쿼리 안내를 구현했다.
- `pnpm typecheck`·`lint`·`test`(50파일 690건)·`build` 전수 Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS`(Pass 1 29/29·SSOT 13/13, Pass 2 반증 27건·결함 0건)를 통과했다(커밋 `3590ed0`, `v0.1.79`).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/shared/src/types.ts` | 수정 | `Breakpoint`·`Viewport` 타입 정의 및 `StyleChange`·`ContentChangeBase`에 선택 필드 `viewport?` 추가 |
| `packages/server/src/schema.ts` | 수정 | `ViewportSchema` 추가 및 `StyleChangeInputSchema`·`ContentChangeCommonFields` optional 반영 |
| `packages/server/src/mcp.ts` | 수정 | `list_pending_changes`·`list_pending_content_changes` 설명에 `viewport` 안내 추가 |
| `packages/server/test/http.integration.test.ts` | 수정 | 스타일·콘텐츠 `viewport` 전달·보존 통합 테스트 2건 추가 |
| `packages/extension/src/viewport.ts` | 신규 | `breakpointOf`·`currentViewport`·`isValidViewport`·`formatViewportLabel` 순수 유틸 모듈 신설 |
| `packages/extension/src/content.ts` | 수정 | `#edit`·`#editText`·`#removeElement` 3지점 변경 기록에 `viewport` 저장 |
| `packages/extension/src/change-log.ts` | 수정 | `baseChangeKey`·`changeKey`(`|@<breakpoint>`) 구간 분리, `recordChange` 최초값 유지, `mergeLoaded`/`restoreStale` 정제 |
| `packages/extension/src/content-log.ts` | 수정 | `contentChangeKey` 불변 유지 및 `mergeLoadedContent`/`restoreStaleContent` `viewport` 정제 |
| `packages/extension/src/panel.ts` | 수정 | `findBreakpointConflictKeys`, `<breakpoint> · <width>px` 표시 및 타 구간 충돌 경고 1줄 추가 |
| `packages/extension/src/prompt.ts` | 수정 | `- 뷰포트: <breakpoint> (<width>px)`, 스타일 미디어 쿼리 안내 및 `VIEWPORT_CHECK_ITEM` 추가 |
| `packages/extension/test/viewport.test.ts` | 신규 | `breakpointOf` 경계값 및 뷰포트 유틸 단위 테스트 신설 |
| `packages/extension/test/{change-log,content-log,prompt}.test.ts` | 수정 | 구간별 중복 키·저장 복원 정제·프롬프트 뷰포트 안내 단위 테스트 보강 |
| `README.md` | 수정 | 144·146·151·153행 `viewport` 필드 및 MCP 도구 설명 반영 |
| `docs/intent/done/INT-022-viewport-breakpoint-tag/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 완료 전이 및 `result.md` 작성 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | Tier 2 자동 판정(`zAgent-code-planner`·`zAgent-code-tester` 교차 검증 일치) |
| 정적 분석·린트·빌드 | Pass | `zAgent-code-tester` 원시 출력: `pnpm typecheck` Exit `0`(4개 패키지 `tsc --noEmit`), `pnpm lint`(`oxlint .`) Exit `0`(131 files, 0 warnings, 0 errors), `pnpm build`(`pnpm -r build`) Exit `0`(6개 워크스페이스), `rg -n "viewport" packages/server/src/mcp.ts README.md` Exit `0`(6건 매치) |
| 단위·통합 테스트 | Pass | `zAgent-code-tester` 원시 출력: `pnpm test`(`vitest run`) Exit `0`(50 test files / 690 tests passed) |
| 브라우저 검증(ego→Aside→Playwright) | 미수행(사유: Chrome Extension Shadow DOM 패널 배지 변경으로 독립 웹 앱 개발 서버 대상 아님) | `plan.md §4` 기준 단위·DOM 스텁·통합 테스트 690건 및 익스텐션 빌드로 검증 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 프로젝트 내부 구현으로 전역 배포 대상 아님) | 해당 없음 |
| 정합성 게이트 | `필수(하드)` / 근거: `② 공개 계약 변경(MCP 출력 스키마·zod 필드 추가)` / 방식: `2-pass` / 미검증: 해당 없음 | 오케스트레이터 게이트 판정 기록(§A 매트릭스) |
| zAgent-conformance-reviewer | PASS | Pass 1: `PASS`(요구 ID 29/29, 컨벤션 SSOT 13/13) / Pass 2: `PASS`(반증 시도 27건, 신규 결함 0건) |

## 잔여 리스크 및 후속
- 후속 intent 후보: 패널 내 뷰포트 크기 전환(에뮬레이션)·여러 폭 동시 미리보기, 관련 분리 intent(`INT-023`~`INT-026`) 순차 진행
- 알려진 제약: Chrome Extension Shadow DOM 실브라우저 렌더링 수동 확인은 미수행(단위·DOM 스텁·빌드로 검증) / 롤백: `git revert 3590ed0`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: 미기록(저장소에 `docs/works/WORKS_HISTORY.md` 부재) · 커밋/PR: `3590ed0` (`main`, `v0.1.79`)
