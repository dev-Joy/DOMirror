---
id: INT-018
title: 디자인 토큰(CSS 변수) 인식과 토큰 기반 CSS 편집·전달
status: done
priority: P2
created: 2026-11-29
updated: 2026-11-30
updated_at: 2026-11-29T23:11:40+09:00
---

# Intent: 디자인 토큰(CSS 변수) 인식과 토큰 기반 CSS 편집·전달

## 문제 (Problem)
- CSS 편집 패널에서 값을 바꾸면 리터럴 값(`#3b82f6`, `16px`)만 기록되어, 에이전트가 프로젝트 디자인 토큰(`var(--color-primary)`, Tailwind v4·shadcn 변수) 대신 하드코딩 값을 소스에 넣기 쉽다.
- 페이지에 정의된 CSS 사용자 정의 속성(custom properties) 목록을 보여 주거나 토큰을 골라 넣는 기능이 없어, 사용자가 토큰 이름을 직접 찾아 입력해야 한다.
- 영향: 디자인 시스템·토큰 기반 앱에서 DOMirror로 스타일을 조정하는 개발자·디자이너, 변경 내역을 읽고 소스를 고치는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 선택 요소의 편집 속성에 대해 페이지에서 발견한 토큰 후보(이름·현재 해석값)를 패널에서 고를 수 있고, 고르면 `var(--토큰)` 값으로 미리보기가 적용된다.
- 기존 값이 토큰 기반이면(작성값 `var(--x)`) 패널에 토큰 표지가 보인다.
- CSS 변경 내역·AI 프롬프트·`list_pending_changes`에 적용한 토큰 이름이 전달되어, 에이전트가 리터럴 대신 토큰으로 반영할 수 있다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: 토큰·디자인 시스템 기반 React/Vue 앱 개발자·디자이너, MCP 에이전트
- 시스템: `packages/extension`(`css-read.ts`, `panel.ts`, `content.ts`, `change-log.ts`, `prompt.ts`), `packages/shared/src/types.ts`(`StyleChange` 선택 필드), `packages/server`(`schema.ts`, `mcp.ts`), `README.md`, 관련 테스트

## 제약 (Constraints)
- 기존 `StyleChange` 필드는 바꾸지 않고 선택 필드 추가만 허용(INT-012·INT-016의 선택 필드 하위호환 선례).
- 외부 의존성 0, 페이지 DOM 무침습(패널은 `<domirror-panel>` Shadow DOM).
- 교차 출처 스타일시트는 `cssRules` 접근이 막혀 토큰 수집이 불완전할 수 있다(`css-read.ts`의 규칙 수집과 같은 한계).
- 토큰 수가 많은 페이지(수백 개)에서도 패널 응답성을 유지할 상한이 필요하다(수치 미확정 → spec에서 확정).

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 후보 4개 중 사용자가 선택(디자인 토큰 인식). 출처: designmode.app Design tokens 기능(CSS 변수 탐색, `.dark`/`[data-theme]`·미디어 쿼리·cascade layer, Tailwind v4/shadcn/Radix/MUI/Carbon 자동 라벨, 토큰 필드 다이아몬드 배지로 교체·전역 편집·리터럴 분리)
- D-01: 우선순위 `P2` — 근거: 사용자 선택(2026-11-29) / 폐기 대안: `P1`
- D-02: 후보 4개를 4개 intent(INT-018~021)로 분리 — 근거: 사용자가 "고른 것마다 intent 하나"로 직접 지시. 5기준 중 ③ 영향 경계는 `content.ts`·`panel.ts`·`types.ts` 공유로 미충족이나 ①②④⑤ 충족 / 폐기 대안: 1개 병합
- D-03: designmode의 "토큰 전역 편집(정의값 자체 변경)"은 이번 범위에서 제외하고 요소 단위 토큰 적용·전달만 다룬다 — 근거: 기존 요소 단위 변경 모델 유지 / 폐기 대안: 토큰 정의 편집
- 참조: `packages/extension/src/css-read.ts:228` `readBefore`(인라인→매칭 규칙→computed, 작성값에 `var()` 문자열이 남을 수 있으나 토큰 인식 로직 없음), `css-read.ts:154` `pickAuthored`, `packages/shared/src/types.ts:33-56` `StyleChange`, `packages/extension/src/properties.ts:50` `EDITABLE_PROPERTIES`, `change-log.ts:59` `sendable`
- 범위 밖·전제: 토큰 정의값 전역 편집, Figma 토큰 동기화, 프리셋 저장 기능은 범위 밖. 전제: 대상 앱이 CSS 사용자 정의 속성으로 토큰을 노출한다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션. 재현: 토큰 기반 앱에서 요소 색상 편집 → 프롬프트·`list_pending_changes`에 리터럴만 남음
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 산출. designmode 토큰 UX(배지·교체)를 UI 참고로 대조.
- 관련 intent: INT-019, INT-020, INT-021

## 미해결 질문 (Open questions)
- [x] 토큰 후보를 어떻게 좁힐까? ① 속성 종류별 휴리스틱(색 속성엔 색 값 토큰만, 간격엔 길이 토큰만) ② 전체 토큰 검색 목록 ③ ①을 기본으로 하고 검색 허용. 권장안: ③ → 답변: ③ 속성 종류별 필터를 기본으로 보여 주고 전체 토큰 검색 허용 (2026-11-29)

## 작업 (Tasks)
- [x] T-01 [P2] 순수 함수(parseTokenRef·분류·tokenKindsFor·상수) 및 css-tokens.test.ts (Step 1)
- [x] T-02 [P2] 토큰 수집(collectTokenNames)·해석(resolveTokens) 및 AC-3 단위 테스트 (Step 2) (depends: T-01)
- [x] T-03 [P2] 공유 타입 StyleChange.token·서버 zod 스키마·MCP 설명 및 AC-7 테스트 (Step 3)
- [x] T-04 [P2] #edit 토큰 기록·recordChange/sendable/restoreStale 갱신 및 AC-4·AC-5 테스트 (Step 4) (depends: T-01, T-03)
- [x] T-05 [P2] 패널 편집기 ◆ 토큰 선택·검색 UI 및 기존 값 토큰 배지 (content.ts·panel.ts) (Step 5) (depends: T-02, T-04)
- [x] T-06 [P2] AI 프롬프트 새 값/이전 값 토큰 표기 및 푸터 지침 (prompt.ts) 및 AC-6 테스트 (Step 6) (depends: T-03)
- [x] T-07 [P2] README.md MCP 도구 표·사용법·알려진 한계 갱신 (Step 7)
- [x] T-08 [P2] 전체 검증(lint·typecheck·test·build) 및 브라우저 AC-8·AC-9 확인 (Step 8) (depends: T-05, T-06, T-07)
