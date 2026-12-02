---
id: INT-026
title: 변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구
status: done
priority: P2
created: 2026-12-01
updated: 2026-12-02
updated_at: 2026-12-01T17:50:47+09:00
---

# Intent: 변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구

## 문제 (Problem)
- 변경·코멘트 상태가 `pending/applied`(코멘트 `open/resolved`) 2단계뿐이라, 에이전트가 지금 처리 중인 항목을 사용자가 알 수 없고 여러 에이전트·세션이 같은 항목을 중복 처리할 수 있다.
- 사용자가 "에이전트에 보내기"를 눌러도 에이전트는 그 시점을 알 수 없어, 사용자가 매번 에이전트에게 "가져가라"고 따로 말해야 한다.
- 영향: 화면 편집과 에이전트 반영을 오가는 개발자, MCP 에이전트, zAgentSet `z_skill_domirror`(INT-003) 연동.

## 제안 결과 (Proposed outcome)
- 스타일 변경·콘텐츠 변경·코멘트에 "처리 중" 상태가 추가되고, 에이전트가 MCP 도구로 상태를 바꿀 수 있다.
- 패널 변경 내역·코멘트 목록에 처리 중/완료 상태가 보인다.
- 에이전트가 MCP 대기 도구를 호출하면 사용자가 "에이전트에 보내기"를 누를 때(또는 제한 시간 경과 시) 새 묶음 정보와 함께 반환된다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자, MCP 에이전트, zAgentSet `z_skill_domirror` 사용자
- 시스템: `packages/shared`(`types.ts` status 유니온), `packages/server`(`schema.ts` zod enum, 저장소, `mcp.ts` 도구), `packages/extension`(`content.ts` 전송, `panel.ts`·`comment-ui.ts` 상태 표시, 서버 상태 조회 경로), 관련 테스트, `README.md`

## 제약 (Constraints)
- 기존 MCP 도구(`mark_changes_applied`·`mark_comments_resolved`·`mark_content_changes_applied`)와 기존 status 값은 유지해 INT-003 스킬 등 기존 사용처가 깨지지 않아야 한다(공개 계약 변경 — §A 필수(하드) 후보).
- 대기 도구는 상한 시간이 있는 long-poll로 하고 백그라운드 상시 감시는 하지 않는다.
- 외부 의존성 0, 로컬 전용(`127.0.0.1`) 유지.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?" — 비교 후 사용자가 선택(⑦ 상태 3단계·핸드오프). 출처: designmode.app MCP `set_change_status`(todo/in_progress/resolved), "Send to Agent" 핸드오프 신호, `wait_for_handoff`(최대 20초, sessionId·after 커서)
- D-01: INT-022~026 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합
- 참조: `packages/shared/src/types.ts:62`·`:116`·`:150` status 유니온, `packages/server/src/schema.ts:84`·`:135`·`:176-186` zod enum, `mcp.ts:31-106` 도구 6개(wait·poll 0건), `packages/extension/src/content.ts:481-554` `onSend`, `service-worker.ts:37-55`, `comment-log.ts:8` 로컬 전송 상태(`CommentSendState`)
- 범위 밖·전제: 다중 사용자·원격 세션, 클라우드 중계, 에이전트 존재(presence) 표시는 범위 밖. 전제: MCP 클라이언트가 수십 초 걸리는 도구 호출을 허용한다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 로컬 서버 `127.0.0.1:47321`, 기준 HEAD `69e3e26`. 재현: 전송 후 에이전트가 `list_pending_changes`를 직접 호출하기 전까지 아무 일도 없음
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. spec에서 INT-003 `z_skill_domirror` 흐름(pending 조회→반영→applied)과의 호환성을 대조.
- 관련 intent: INT-022, INT-023, INT-024, INT-025

## 미해결 질문 (Open questions)
- [x] 대기 도구의 반환 조건과 제한 시간은? ① "에이전트에 보내기" 신호만 기다림, 최대 20초 ② 신호 또는 새 pending 항목 도착 시 반환, 최대 20초 ③ ②와 같되 제한 시간을 도구 인자로 받음(상한 60초). 권장안: ③ (명시 신호 우선, 클라이언트 타임아웃 차이 흡수) → 답변: ③ '에이전트에 보내기' 신호 또는 새 pending 항목 도착 시 반환, 제한 시간은 도구 인자(상한 60초) (2026-12-01)
- [x] 상태 변경 도구 형태는? ① 통합 도구 `set_status({kind, ids, status})` 신규 + 기존 mark 도구 유지 ② 종류별 `mark_*_in_progress` 도구 3개 추가. 권장안: ① (도구 수 증가 최소, 기존 도구 하위 호환) → 답변: ① 통합 도구 `set_status({kind, ids, status})` 신규 + 기존 `mark_*` 도구 3개 유지 (2026-12-01)

## 작업 (Tasks)
- [x] T-01 [P2] (착수 시 분해 예정) (2026-12-02)

## 결과
- 완료일: 2026-12-02
- `@domirror/shared` 상태 3단계·`StatusResponse` 계약, `@domirror/server` 3개 저장소 `setStatus`·`HandoffHub`·`GET /status`·MCP `set_status`/`wait_for_handoff`, `@domirror/extension` `status-tracker.ts`·5초 폴링·헤드 요약 배지·코멘트 상태 표시 및 `README.md`를 구현했다(커밋 `62191a6`, `v0.1.84`, 32개 파일 +1481/-58, 기존 6개 MCP 도구·INT-003 호환 무변경).
- Tier 3 검증(`typecheck`·`oxlint` 0건·`vitest` 59파일 809건·`pnpm build`) Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS_WITH_NOTES`(1차 요구 46/46·컨벤션 13/13, 2차 반증 16건·신규 결함 0건, AC-9 MV3 언팩 브라우저 로드 불가 비차단 NOTE)를 통과했다.
- 상세: [result.md](result.md)
