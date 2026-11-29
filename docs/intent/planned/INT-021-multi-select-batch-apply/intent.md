---
id: INT-021
title: 다중 요소 선택과 같은 종류 요소 일괄 CSS 적용
status: planned
priority: P2
created: 2026-11-29
updated: 2026-11-29
updated_at: 2026-11-29T23:12:52+09:00
---

# Intent: 다중 요소 선택과 같은 종류 요소 일괄 CSS 적용

## 문제 (Problem)
- 피커는 한 번에 요소 하나만 선택하므로, 목록 항목·카드처럼 같은 종류 요소 여러 개의 스타일을 맞추려면 하나씩 같은 편집을 반복해야 한다.
- 같은 컴포넌트 인스턴스 수는 표시되지만(INT-012), 그 인스턴스들에 변경을 함께 미리 보거나 한 번에 적용하는 기능은 없다.
- 영향: 반복 요소가 많은 화면을 조정하는 개발자·디자이너, 변경을 읽는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- Shift(또는 Cmd/Ctrl)-클릭으로 여러 요소를 선택하고, 공통 속성을 한 번 편집하면 선택된 모든 요소에 미리보기가 적용된다.
- "같은 요소 모두 선택"(기준은 미해결 질문에서 확정)으로 같은 종류 요소를 한 번에 선택할 수 있다.
- 변경 내역·AI 프롬프트·MCP에는 소스 위치별로 중복 없이 기록되어(같은 소스 위치 인스턴스는 1건) 에이전트가 소스를 한 번만 고친다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너, MCP 에이전트
- 시스템: `packages/extension`(`picker.ts`, `content.ts`, `panel.ts`, `overlay.ts`, `change-log.ts`, `instance-count.ts`, `prompt.ts`), 관련 테스트, `README.md`

## 제약 (Constraints)
- 기존 단일 선택 동작(일반 클릭)은 바뀌지 않아야 한다.
- 변경 내역 중복 키는 `changeKey`(`source`+`selectorHint`+`property`) 기준이므로, 같은 소스 위치에서 렌더된 요소들은 1건으로 합쳐져야 한다.
- 서버·`StyleChange` 계약 변경 0 목표(필요 시 선택 필드만 추가).
- 외부 의존성 0, 선택 요소 수 상한 필요(수치 spec에서 확정).

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 선택(다중 선택·일괄 적용). 출처: designmode.app 다중 선택(Shift/Cmd/Ctrl-클릭), "Select matching layers"(같은 태그·클래스), Changes 탭 일괄 적용
- D-01: 우선순위 `P2` — 근거: 사용자 선택(2026-11-29) / 폐기 대안: `P1`
- D-02: INT-018~021 4개 분리 — 근거: 사용자 직접 지시(③ 영향 경계는 `content.ts`·`panel.ts` 공유로 미충족) / 폐기 대안: 1개 병합
- 참조: `packages/extension/src/picker.ts:83` `createPicker(onPick)`(단일 요소 콜백), `content.ts:1281` 피커→`current.select(el)` 연결, `instance-count.ts:38` `scanInstances`(INT-012 fiber 인스턴스 탐색), `change-log.ts:22` `changeKey`, `:39` `recordChange`
- 범위 밖·전제: 다중 선택 상태의 코멘트·3D 레이어·트리 동기화, Figma식 정렬·분배 버튼은 범위 밖. 전제: 일괄 적용 대상의 소스 위치는 요소별로 다를 수 있다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션. 재현: 목록 항목 5개의 `padding`을 바꾸려면 5번 선택·편집 반복
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. INT-012 인스턴스 탐색 재사용 여부를 spec에서 대조.
- 관련 intent: INT-018, INT-019, INT-020

## 미해결 질문 (Open questions)
- [x] "같은 요소 모두 선택"의 기준은? ① 같은 태그+클래스(designmode 방식, 프레임워크 무관) ② 같은 컴포넌트 인스턴스(INT-012 fiber 기준, React 전용) ③ 같은 소스 위치(`data-domirror` 값) ④ ③ 우선, 없으면 ①로 폴백. 권장안: ④ (소스 위치가 같으면 에이전트 수정도 1건) → 답변: ④ 같은 소스 위치(`data-domirror`) 우선, 위치가 없으면 같은 태그+클래스로 폴백 (2026-11-29)

## 작업 (Tasks)
- [ ] T-01 [P2] (착수 시 분해 예정)
