---
id: INT-019
title: 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달
status: done
priority: P2
created: 2026-11-29
updated: 2026-11-30
updated_at: 2026-11-29T23:12:28+09:00
---

# Intent: 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달

## 문제 (Problem)
- DOMirror 변경 내역은 CSS 속성 변경(`StyleChange`: `property`·`before`·`after`)만 담을 수 있어, 화면에서 문구를 고치거나 요소 순서를 바꾸는 수정은 코멘트로 말로만 전달해야 한다.
- 문구 수정·요소 순서 변경·복제·삭제는 디자인 리뷰에서 자주 나오는 요청인데, 소스 위치와 함께 정확한 전후 값을 에이전트에 넘길 방법이 없다.
- 영향: 화면 위에서 문구·구조를 다듬는 개발자·디자이너·기획자, 변경을 읽고 소스를 고치는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 선택 요소의 텍스트를 화면에서 직접 고치면 전후 텍스트(단어 단위 차이)가 소스 위치와 함께 변경 내역에 기록된다.
- 범위에 포함된 DOM 조작(미해결 질문에서 확정)을 화면에서 미리 보고, 되돌리기가 가능하다.
- 텍스트·DOM 변경이 AI 프롬프트와 MCP(`list_pending_changes` 또는 신규 도구)로 전달되고 반영 완료 표시가 가능하다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너·기획자, MCP 에이전트
- 시스템: `packages/shared/src/types.ts`(변경 종류 확장), `packages/extension`(`content.ts`, `panel.ts`, `change-log.ts`, `applier.ts`, `prompt.ts`, `storage.ts`), `packages/server`(`schema.ts`, `mcp.ts`), `README.md`, 관련 테스트

## 제약 (Constraints)
- 기존 CSS 변경 계약(`StyleChange`, `POST /changes`, `list_pending_changes` 응답)은 하위호환을 유지해야 한다(기존 에이전트·zAgentSet `z_skill_domirror` 스킬이 이 형식을 읽음).
- React가 관리하는 DOM을 직접 바꾸면 재렌더 시 덮어써지거나 React 조정(reconciliation) 오류가 날 수 있어, 미리보기는 되돌리기 가능하고 페이지 동작을 깨지 않아야 한다.
- 텍스트가 props·i18n 리소스·상수에서 오는 경우 소스 위치가 JSX 리터럴이 아닐 수 있다 — 에이전트가 판단하도록 위치·전후 값만 전달한다(기존 "반영 방법은 에이전트 판단" 원칙).
- 외부 의존성 0.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 선택(텍스트·DOM 편집). 출처: designmode.app Changes 탭(style·text·DOM·breakpoint 변경 추적, 단어 단위 텍스트 diff, Layers 드래그 재정렬·복제·삭제)
- D-01: 우선순위 `P2` — 근거: 사용자 선택(2026-11-29) / 폐기 대안: `P1`
- D-02: INT-018~021 4개 분리 — 근거: 사용자 직접 지시(③ 영향 경계는 `content.ts`·`types.ts` 공유로 미충족) / 폐기 대안: 1개 병합
- D-03: 변경 계약은 기존 CSS 변경을 깨지 않는 확장(변경 종류 구분 필드 또는 별도 목록)으로 한다 — 근거: 기존 소비자 하위호환 / 폐기 대안: `StyleChange` 형식 교체
- 참조: `packages/shared/src/types.ts:33-65` `StyleChange`·`PendingChange`·`StyleChangeInput`(CSS 전용 형태), `packages/extension/src/change-log.ts:22` `changeKey`(`source`+`selectorHint`+`property` 키), `applier.ts:37` `applyStyle`/`:46` `restoreStyle`(스타일 전용), `packages/server/src/mcp.ts:25-69` 도구 4개, `packages/server/src/schema.ts`(121줄, 변경 검증)
- 범위 밖·전제: 브레이크포인트 태그·스크린샷·export 형식(Tailwind/JSX)은 범위 밖. 전제: 대상 요소에 플러그인 또는 React 런타임 소스 위치가 있다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션. 재현: 버튼 문구를 바꾸려면 코멘트로만 요청 가능
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. 계약 변경이 있으므로 spec에 하위호환 AC 명시.
- 관련 intent: INT-018, INT-020, INT-021

## 미해결 질문 (Open questions)
- [x] 이번 범위의 DOM 조작은 어디까지? ① 텍스트 편집만 ② 텍스트 + 요소 삭제(숨김 미리보기) ③ 텍스트 + 삭제 + 순서 변경·복제. 권장안: ② (React 재렌더 충돌 위험이 낮은 것부터) → 답변: ② 텍스트 편집 + 요소 삭제(숨김 미리보기), 순서 변경·복제는 후속 (2026-11-29)

## 작업 (Tasks)
- [x] T-01 [P2] 공유 계약 + 서버(Step 1·5)
- [x] T-02 [P2] diff·콘텐츠 로그·미리보기 순수 모듈 + 저장(Step 2·3·4)
- [x] T-03 [P2] 전송·프롬프트(Step 6·7)
- [x] T-04 [P2] 패널 UI 통합 + README(Step 8·9)
