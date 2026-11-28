---
id: INT-015
title: 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택
status: done
priority: P2
created: 2026-11-28
updated: 2026-11-29
updated_at: 2026-11-28T16:20:33+09:00
---

# Intent: 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택

## 문제 (Problem)
- 현재 `panel.ts:91-100`은 선택된 요소의 owner chain을 최대 8단계 텍스트 줄로만 표시하여, 전체 부모/자식 컴포넌트 트리를 탐색하거나 특정 서브트리만 분리해 분석하고 화면에서 가려진 부모 래퍼 컴포넌트를 CSS 편집 대상으로 직접 선택하기 어렵다.

## 제안 결과 (Proposed outcome)
- 기존 `<domirror-panel>` Shadow DOM 오버레이 내 인터랙티브 컴포넌트 트리 UI를 제공해 부모·자식·반복 컴포넌트 인스턴스 관계를 계층적으로 탐색하고, 특정 서브트리만 격리해 집중 분석할 수 있다.
- 화면 요소 ↔ 컴포넌트 트리 간 양방향 하이라이트 및 선택을 지원하여, 트리에서 부모 래퍼나 임의 컴포넌트를 클릭하면 즉시 기존 DOMirror의 CSS 편집·코멘트·MCP 전송 대상으로 연결한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror로 컴포넌트 계층을 추적하고 부모 래퍼나 특정 서브트리의 스타일을 수정하는 개발자
- 시스템: `packages/extension` (`content.ts`, `panel.ts`, `picker.ts`, `page-bridge.ts`, 신규 컴포넌트 트리 모듈), `@domirror/shared`

## 제약 (Constraints)
- 외부 런타임 의존성 0개 원칙 유지: `packages/extension`에 외부 UI/트리 라이브러리를 도입하지 않고 순수 TypeScript + Shadow DOM으로 구현한다(`packages/extension/package.json:10-15`).
- Zero-config React Fiber(`packages/extension/src/page-bridge.ts:39-52`) 기반 동작 및 대상 페이지 무침습 원칙(NFR-3) 준수.
- 플랫폼 한계: 최상위 문서 기준 동작(iframe·Shadow DOM 내부 제외, `packages/extension/src/picker.ts:57-67`).
- 진행 중인 `INT-013`이 `packages/extension/src/{content,panel,picker}.ts`를 수정 대상으로 지정하고 있어 병행 작업 시 충돌에 유의한다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: React Anatomy의 인터랙티브 컴포넌트 트리·서브트리 집중 기능과 화면 ↔ 트리 양방향 선택·부모 래퍼 편집 연동을 DOMirror 오버레이에 도입 (출처: `IDEA-20261125-01`, 대화 요청)
- D-01: 기존 `<domirror-panel>` Shadow DOM 오버레이/모달로 통합 — 근거: 기존 UX 일관성 유지 및 DevTools 전환 제거 / 폐기 대안: Chrome DevTools 전용 패널, 둘 다 지원
- D-02: `IDEA-20261125-01`을 독립 intent(`INT-015`)로 승격하고 3D 분해도(`INT-014`)·실시간 Props(`INT-016`)와 분리 — 근거: INBOX 1건=1 intent 원칙 및 단독 완료 성립 / 폐기 대안: 1개 통합 intent
- D-03: 트리 선택 요소를 기존 CSS 편집·코멘트·MCP 전송까지 바로 연결 — 근거: 부모 래퍼 직접 편집 요구 충족 / 폐기 대안: 읽기 전용 트리 탐색 한정
- D-04: 순수 TS + Shadow DOM 무의존성 유지, 우선순위 `P2` — 근거: 단일 IIFE 번들 구조 유지 / 폐기 대안: 외부 UI 라이브러리 도입
- 참조: `packages/extension/src/panel.ts:91-100`, `content.ts:56-117`, `page-bridge.ts:39-52`, `picker.ts:25-80`, `docs/intent/_ideas/INBOX.md:6`, `docs/intent/active/INT-013-react-runtime-fallback-prompt-ux/intent.md:26`
- 범위 밖·전제: Chrome DevTools 전용 패널, 3D 레이어 분해도(`INT-014`) 및 실시간 Props 인스펙터(`INT-016`)는 별도 intent로 분리
- 환경·재현: macOS / Node.js `>=22.12` / `pnpm@10.26.1` / Chrome Manifest V3 / 대상 React DOM v18.2~v19.3(Zero-config)
- 인계 지시: 미해결 질문 2건 확정(`z_skill_grill_me -i INT-015`) 후 `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 산출
- 관련 intent: INT-014, INT-016

## 미해결 질문 (Open questions)
- [x] 컴포넌트 트리 UI를 기존 `<domirror-panel>` 내부 탭/슬롯으로 통합할지, 별도 도킹 사이드바 오버레이로 펼칠지? → 답변: 기존 `<domirror-panel>` 내부 탭/슬롯으로 통합 (2026-11-28)
- [x] 트리 탐색 대상을 React Fiber 전용으로 한정할지, Vue 3 등 `data-domirror-component` 속성 기반 폴백 트리도 지원할지? → 답변: React Fiber 전용으로 한정 — 비-React 페이지에서는 트리 탭 비활성화 (2026-11-28)

## 작업 (Tasks)
- [x] T-01 [P2] (착수 시 분해 예정)
