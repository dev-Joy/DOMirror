---
id: INT-023
title: 요소·코멘트 단위 스크린샷 캡처와 MCP 제공
status: done
priority: P2
created: 2026-12-01
updated: 2026-12-01
updated_at: 2026-12-01T17:35:34+09:00
---

# Intent: 요소·코멘트 단위 스크린샷 캡처와 MCP 제공

## 문제 (Problem)
- 에이전트는 변경 내역·코멘트를 텍스트(위치·속성·값)로만 받아, 사용자가 화면에서 본 시각적 맥락(무엇이 어떻게 어긋났는지)을 알 수 없다.
- 코멘트("이 버튼 정렬이 이상함")처럼 시각 판단이 필요한 요청에서 에이전트가 오해하거나 별도 브라우저 도구를 써야 한다.
- 영향: 코멘트·변경을 에이전트에 넘기는 개발자·디자이너, 변경을 읽는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 선택 요소 또는 코멘트 대상 요소의 영역을 잘라낸 스크린샷이 캡처되어 변경·코멘트와 연결된다.
- 에이전트가 MCP 도구로 변경·코멘트 ID 기준 스크린샷(이미지)을 받아 볼 수 있다.
- 스크린샷이 없거나 실패해도 기존 변경·코멘트 전송은 그대로 동작한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너, MCP 에이전트
- 시스템: `packages/extension`(`service-worker.ts`, `relay.ts`, `content.ts`, `comment-ui.ts`, `manifest.json`), `packages/server`(`http.ts` 라우트, 저장소, `mcp.ts` 도구), `packages/shared`(타입), 관련 테스트, `README.md`

## 제약 (Constraints)
- 스크린샷은 페이지의 사적 내용을 담을 수 있으므로 로컬 서버(`127.0.0.1`) 밖으로 보내지 않고, 메모리 보관 건수·크기 상한을 둔다(수치 spec에서 확정).
- manifest 권한 추가는 최소화한다(`captureVisibleTab`이 현재 `activeTab` 권한으로 가능한지 spec에서 확인).
- 외부 의존성 0, 기존 MCP 도구 계약은 무변경(신규 도구·선택 필드만 추가).

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?" — 비교 후 사용자가 선택(④ 요소 스크린샷 MCP). 출처: designmode.app MCP `get_screenshot({ commentId / elementId / selector })`
- D-01: INT-022~026 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합
- D-02: INBOX `IDEA-20261125-02`(라벨 스크린샷 내보내기, GitHub·Slack 첨부용)는 승격하지 않고 별도 유지 — 근거: 목적(외부 첨부)이 다르고 사용자가 승격을 지시하지 않음 / 폐기 대안: 이 intent에 병합
- 참조: 캡처·`screenshot` 코드 0건, `packages/extension/manifest.json` permissions `activeTab`·`scripting`·`storage`, `service-worker.ts:37-55` onMessage, `relay.ts:79-104` POST 경로, `packages/server/src/http.ts:160-180` 라우트, `mcp.ts:30-120` 도구 등록(현재 6개)
- 범위 밖·전제: 전체 페이지 스크롤 캡처, 이미지 주석(라벨·화살표) 그리기, 외부 서비스 업로드는 범위 밖. 전제: 대상 요소가 캡처 시점에 화면에 보인다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`. 재현: 코멘트 전송 후 `list_comments`에는 텍스트만 있음
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. 캡처 시점에 따라 서버→익스텐션 역방향 채널 필요 여부가 갈리므로 spec 첫 결정으로 다룬다.
- 관련 intent: INT-022, INT-024, INT-025, INT-026

## 미해결 질문 (Open questions)
- [x] 캡처 시점은? ① 코멘트 작성·변경 전송 시 자동 캡처 후 함께 전송 ② 패널 버튼으로 사용자가 수동 캡처 ③ 에이전트가 MCP로 요청할 때 온디맨드 캡처(서버→익스텐션 역방향 채널 신규 필요) ④ ①+② 병행. 권장안: ① (현재 익스텐션→서버 단방향 구조 유지, 구현 범위 최소) → 답변: ① 코멘트 작성·변경 전송 시 자동 캡처 후 함께 전송(익스텐션→서버 단방향 유지) (2026-12-01)

## 작업 (Tasks)
- [x] T-01 [P2] Shared 스크린샷 타입·상수 정의 (Step 1) (2026-12-01)
- [x] T-02 [P2] Server `ScreenshotStore` + `POST /screenshots` 구현 및 테스트 (Step 2) (depends: T-01) (2026-12-01)
- [x] T-03 [P2] Server MCP `get_screenshot` 도구 및 기존 도구 연동 (Step 3) (depends: T-02) (2026-12-01)
- [x] T-04 [P2] Extension 캡처·크롭 유틸 및 `relay.postScreenshots` 구현 (Step 4) (depends: T-01) (2026-12-01)
- [x] T-05 [P2] Extension `content.ts` 좌표 수집 및 `service-worker.ts` 비차단 연동 (Step 5) (depends: T-04) (2026-12-01)
- [x] T-06 [P2] `README.md` 갱신 및 전체 빌드·테스트·정합성 검증 (Step 6) (depends: T-03, T-05) (2026-12-01)

## 결과
- 완료일: 2026-12-01
- `@domirror/shared` 스크린샷 계약, 서버 `ScreenshotStore`·`POST /screenshots`·MCP `get_screenshot` 및 `hasScreenshot?` 연동, 익스텐션 요소 캡처·크롭·비차단 전송(`manifest.json` 권한 무변경)·`README.md`를 구현했다(커밋 `dea1f53`, `v0.1.80`).
- `pnpm run lint`·`typecheck`·`build`·`test`(53파일 719건) 전수 Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS_WITH_NOTES`(1차 25/25·2차 20/20·신규 결함 0건)를 통과했다.
- 상세: [result.md](result.md)
