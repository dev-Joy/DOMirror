# Result: 요소·코멘트 단위 스크린샷 캡처와 MCP 제공
- Intent: [INT-023](intent.md) | 완료일: 2026-12-01 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `@domirror/shared`에 스크린샷 타입·상수를 정의하고, `@domirror/server`에 인메모리 `ScreenshotStore`·`POST /screenshots` 엔드포인트·7번째 MCP 도구 `get_screenshot` 및 기존 목록 도구 선택 필드(`hasScreenshot?`)를 추가했다.
- `@domirror/extension`에 요소 캡처·크롭 유틸(`screenshot.ts`)·`worker-handler.ts`·`relay.postScreenshots`를 구현하고 `content.ts`·`service-worker.ts`에 비차단 자동 캡처·전송을 연동했으며 `manifest.json` 권한(`["activeTab", "scripting", "storage"]`)은 무변경으로 유지했다.
- `pnpm run lint`·`typecheck`·`build`·`test`(53파일 719건) 전수 Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS_WITH_NOTES`(1차 25/25·2차 20/20·신규 결함 0건)를 통과했다(커밋 `dea1f53`, `v0.1.80`).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/shared/src/{types,constants}.ts` | 수정 | 스크린샷 타입·상수 및 선택 필드(`hasScreenshot?`) 계약 정의 |
| `packages/server/src/screenshot-store.ts` | 신규 | 인메모리 `ScreenshotStore`(건수·크기 상한, 조회·삭제) 구현 |
| `packages/server/src/{schema,http,mcp,cli}.ts` | 수정 | 스크린샷 zod 스키마, `POST /screenshots` 라우트, MCP `get_screenshot` 도구 및 기존 목록 도구 `hasScreenshot?` 연동 |
| `packages/server/test/{screenshot-store.test,http.integration.test}.ts` | 신규/수정 | `ScreenshotStore` 단위 테스트 및 `POST /screenshots`·MCP 통합 테스트 추가 |
| `packages/extension/src/screenshot.ts` | 신규 | 요소 좌표 수집·캡처·크롭(`OffscreenCanvas`) 순수 유틸 구현 |
| `packages/extension/src/worker-handler.ts` | 신규 | 서비스 워커 스크린샷 캡처·비차단 전송 핸들러 분리 구현 |
| `packages/extension/src/{applier,content-preview,content,edit-tracker,message-guard,relay,service-worker}.ts` | 수정 | 변경·코멘트 전송 시 좌표 수집, 메시지 가드, `relay.postScreenshots` 및 비차단 연동 |
| `packages/extension/test/{screenshot,worker-handler,applier,message-guard,relay}.test.ts` | 신규/수정 | 캡처·크롭·워커 핸들러·릴레이·메시지 가드 단위 테스트 추가 |
| `README.md` | 수정 | `POST /screenshots`·MCP `get_screenshot` 도구 및 `hasScreenshot` 설명 반영 |
| `docs/intent/done/INT-023-element-screenshot-mcp/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 완료 전이 및 `result.md` 작성 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`zAgent-code-planner`) | 완료 | Tier 3 자동 판정(`plan.md §1`, 3개 패키지 + 공개 계약 추가) |
| 정적 분석·린트·빌드 | Pass | `zAgent-code-tester` 원시 출력: `pnpm run lint` Exit `0`(`Found 0 warnings and 0 errors. Finished in 6ms on 137 files with 96 rules using 14 threads.`), `pnpm run typecheck` Exit `0`(`@domirror/shared build` + 4개 패키지 `tsc --noEmit` 통과), `pnpm run build` Exit `0`(6개 워크스페이스 프로젝트 빌드 성공, `packages/extension/dist/{manifest.json,content.js,page-bridge.js,service-worker.js}` 생성), `git diff packages/extension/manifest.json` Exit `0`(출력 0건, 권한 `["activeTab", "scripting", "storage"]` 무변경) |
| 단위·통합 테스트 | Pass | `zAgent-code-tester` 원시 출력: `pnpm test` Exit `0`(`Test Files 53 passed (53)` / `Tests 719 passed (719)` / `Duration 649ms`) |
| 브라우저 검증(ego→Aside→Playwright) | 미수행(사유: `ego-browser` 3경로 probe `EGO_EXECUTABLE=no`, `Aside MCP` 언팩 MV3 익스텐션 로드·`activeTab` 트리거 불가, 기설정 E2E 도구 없음) | `plan.md §4` 기준 단위/모킹 테스트(53파일 719건) 및 번들 검증으로 대체 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 프로젝트 내부 구현으로 전역 배포 대상 아님) | 해당 없음 |
| 정합성 게이트 | `필수(하드)` / 근거: `① Tier 3, ② 공개 계약 변경(POST /screenshots, MCP get_screenshot)` / 방식: `2-pass` / 미검증: 해당 없음 | 오케스트레이터 게이트 판정 기록(§A 매트릭스) |
| zAgent-conformance-reviewer | PASS_WITH_NOTES | 1차 독립 검증: `PASS_WITH_NOTES`(요구 ID 25/25 PASS, 컨벤션 13/13 위반 0건) / 2차 독립 검증: `PASS_WITH_NOTES`(요구 ID 20/20 PASS, 컨벤션 13/13 위반 0건, 신규 결함 0건) — 비차단 근거: `plan.md §4`가 환경 제약 시 단위/모킹 테스트 및 번들 검증으로 대체 완료를 명시함 |

## 잔여 리스크 및 후속
- 후속 intent 후보: 관련 분리 intent(`INT-024`~`INT-026`) 순차 진행, 전체 페이지 스크롤 캡처·라벨 스크린샷 내보내기(`IDEA-20261125-02`)는 별도 검토
- 알려진 제약: 실브라우저 언팩 MV3 익스텐션 `captureVisibleTab` 실측은 환경 제약으로 미수행(단위/모킹 테스트 및 번들 검증으로 대체) / 롤백: `git revert dea1f53`

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: 미기록(저장소에 `docs/works/WORKS_HISTORY.md` 부재) · 커밋/PR: `dea1f53` (`main`, `v0.1.80`)
