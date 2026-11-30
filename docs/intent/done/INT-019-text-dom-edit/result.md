# Result: 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달
- Intent: [INT-019](intent.md) | 완료일: 2026-11-30 | Tier: 3 | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- 기존 CSS 변경 계약(`StyleChange`, `POST /changes`, `list_pending_changes`)의 하위호환을 유지하면서 텍스트 편집(`text`)·요소 삭제(`remove`)를 별도 목록 계약(`ContentChange`)으로 확장했다.
- 단어 단위 LCS 기반 `wordDiff`(200×200 상한)와 `content-log.ts`·`content-preview.ts`(`nodeValue` 직접 갱신·`display: none !important` 숨김 미리보기 및 E-7 `suspendRemove`/`reapplyAllRemoved`)를 순수 모듈로 구현하고, `domirror:content-changes:${origin}` 저장 및 `ChangeSync` 재사용으로 탭·새로고침 간 상태를 유지했다.
- 로컬 서버에 `POST /content-changes`, `ContentChangeStore`, MCP 도구 `list_pending_content_changes`·`mark_content_changes_applied`를 추가하고, 익스텐션 `relay.ts` `sendAllChanges`(E-6 부분 실패 처리)·`prompt.ts` `## 텍스트·요소 삭제 변경` 절·`panel.ts`/`content.ts` UI 통합 및 `README.md`(AC-16)를 반영했다.
- 검증: `pnpm lint`·`typecheck`·`build` Exit 0, `pnpm test` 48파일 648테스트 통과, Chrome CDP 브라우저 검증(AC-12~AC-15, CSS/Vue 무회귀, 콘솔 에러 0건), 정합성 게이트 `필수(하드)` 2-pass + E-7 수정 1회 후 재판정 `PASS`.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/shared/src/{types,constants}.ts` | 수정 | `ContentChange`(`text`·`remove`) 별도 목록 계약 및 상수 추가(기존 `StyleChange` 하위호환 유지) |
| `packages/extension/src/word-diff.ts` | 신규 | 단어 단위 LCS `wordDiff`(200×200 상한 폴백) 순수 모듈 |
| `packages/extension/src/content-log.ts` | 신규 | 텍스트·삭제 변경 내역 기록·중복 병합·되돌리기 관리 모듈 |
| `packages/extension/src/content-preview.ts` | 신규 | `nodeValue` 텍스트 미리보기·`display: none !important` 숨김 미리보기 및 E-7 `suspendRemove`/`reapplyAllRemoved` |
| `packages/extension/src/{storage,change-sync}.ts` | 수정 | `domirror:content-changes:${origin}` 저장 및 `ChangeSync` 재사용 확장 |
| `packages/extension/src/{relay,service-worker,message-guard}.ts` | 수정 | `sendAllChanges`(E-6 부분 실패 처리) 및 `POST /content-changes` 메시지 경유·가드 추가 |
| `packages/extension/src/prompt.ts` | 수정 | AI 프롬프트 `## 텍스트·요소 삭제 변경` 절 추가 |
| `packages/extension/src/{panel,content}.ts` | 수정 | 패널 텍스트 편집·요소 삭제(숨김) UI 통합 및 미리보기·되돌리기·전송·프롬프트 연동 |
| `packages/server/src/content-store.ts` | 신규 | `ContentChangeStore` 구현 |
| `packages/server/src/{schema,http,mcp,cli,protection}.ts` | 수정 | `POST /content-changes` 엔드포인트, MCP `list_pending_content_changes`·`mark_content_changes_applied` 도구 및 스키마·보호 경고 연동 |
| `README.md` | 수정 | AC-16 기준 텍스트·요소 삭제 편집 및 신규 MCP 도구 문서 반영 |
| `packages/extension/test/{word-diff,content-log,content-preview}.test.ts` 외 테스트 | 신규/수정 | 신규 순수 모듈·저장·전송·프롬프트·메시지 가드 및 서버 HTTP/Store 통합 테스트 추가 |
| `docs/intent/done/INT-019-text-dom-edit/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 전이, T-01~T-04 완료 체크 및 결과 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 정적 분석·린트·빌드 | Pass | `pnpm lint` Exit 0, `pnpm typecheck` Exit 0, `pnpm build` Exit 0 |
| 단위·통합 테스트 | Pass | `pnpm test` 48파일 648테스트 통과 |
| 브라우저 검증(Chrome CDP) | Pass | AC-12~AC-15 확인, CSS/Vue 무회귀, 콘솔 에러 0건 |
| 정합성 게이트 (§A 기록 4필드) | PASS | `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass / 판정: PASS` (2-pass + E-7 `suspendRemove`/`reapplyAllRemoved` 수정 1회 후 재판정 `PASS`) |

## 잔여 리스크 및 후속
- `z_skill_domirror` 스킬 갱신(별도 저장소 zAgentSet): 신규 MCP 도구(`list_pending_content_changes`, `mark_content_changes_applied`) 연동은 별도 저장소 후속 작업.
- 요소 순서 변경·복제: INT-019 범위 밖 후속 과제.
- 반영 확인(`releaseSent`) 콘텐츠 확장: CSS 외 텍스트·삭제 변경의 반영 확인 연동은 후속 과제.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
