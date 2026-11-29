---
id: INT-016
title: 실시간 중첩 Props 인스펙터 및 런타임 맥락 보강
status: done
priority: P2
created: 2026-11-28
updated: 2026-11-29
updated_at: 2026-11-28T16:21:30+09:00
---

# Intent: 실시간 중첩 Props 인스펙터 및 런타임 맥락 보강

## 문제 (Problem)
- 현재 `page-bridge.ts:39-52`가 React Fiber props 요약을 조회할 수 있으나, 중첩 객체·배열을 대화형으로 펼치고 실시간 변화를 확인하는 Props 인스펙터 UI가 없어 컴포넌트 상태와 스타일 조건부 props(`variant`, `size`, `className` 등) 맥락을 파악하기 어렵다.

## 제안 결과 (Proposed outcome)
- 기존 `<domirror-panel>` Shadow DOM 오버레이에서 선택된 React 컴포넌트의 실시간 props(중첩 객체·배열 펼침/접기 포함)를 Zero-config로 즉시 검사한다.
- 검사된 props 맥락을 기존 DOMirror CSS 편집·코멘트·AI 프롬프트/MCP 전송 흐름과 자연스럽게 연계해 조건부 스타일 수정 정확도를 높인다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror로 React 컴포넌트의 props와 조건부 스타일 맥락을 확인하며 수정하는 개발자
- 시스템: `packages/extension` (`content.ts`, `panel.ts`, `page-bridge.ts`, `runtime-bridge.ts`, `runtime-format.ts`, `prompt.ts`, 신규 Props 인스펙터 모듈), `@domirror/shared`

## 제약 (Constraints)
- 외부 런타임 의존성 0개 원칙 유지: `packages/extension`에 외부 JSON/트리 뷰어 라이브러리를 도입하지 않고 순수 TypeScript + Shadow DOM으로 구현한다(`packages/extension/package.json:10-15`).
- Zero-config React Fiber 기반 동작, 민감 키 마스킹(`INT-012` 규약 준수), 순환 참조·대형 객체 직렬화로 인한 UI 프리징 방지 및 대상 페이지 무침습 원칙(NFR-3) 준수.
- 진행 중인 `INT-013`이 `packages/extension/src/{content,panel,picker}.ts`를 수정 대상으로 지정하고 있어 병행 작업 시 충돌에 유의한다.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: React Anatomy의 실시간 중첩 Props 검사 기능을 DOMirror 오버레이에 도입하고 기존 props 맥락 보강(`INT-012` 후속)과 통합 (출처: `IDEA-20261125-03`, 대화 요청)
- D-01: 기존 `<domirror-panel>` Shadow DOM 오버레이/모달로 통합 — 근거: 기존 UX 일관성 유지 및 DevTools 전환 제거 / 폐기 대안: Chrome DevTools 전용 패널, 둘 다 지원
- D-02: `IDEA-20261125-03`을 독립 intent(`INT-016`)로 승격하고 3D 분해도(`INT-014`)·트리(`INT-015`)와 분리 — 근거: INBOX 1건=1 intent 원칙 및 단독 완료 성립 / 폐기 대안: 1개 통합 intent
- D-03: 기존 CSS 편집·코멘트·MCP 전송 흐름과 연계 — 근거: 스타일 조건부 props 맥락 활용 / 폐기 대안: 단순 읽기 전용 단절 뷰어
- D-04: 순수 TS + Shadow DOM 무의존성 유지, 우선순위 `P2` — 근거: 단일 IIFE 번들 구조 유지 / 폐기 대안: 외부 라이브러리 도입
- 참조: `packages/extension/src/page-bridge.ts:39-52`, `content.ts:56-117`, `panel.ts:18-100`, `docs/intent/_ideas/INBOX.md:8`, `docs/intent/active/INT-013-react-runtime-fallback-prompt-ux/intent.md:26`
- 범위 밖·전제: Props 값 직접 수정(Write)·React State/Hooks 편집은 범위 밖, 3D 분해도(`INT-014`) 및 트리 패널(`INT-015`)은 별도 intent로 분리
- 환경·재현: macOS / Node.js `>=22.12` / `pnpm@10.26.1` / Chrome Manifest V3 / 대상 React DOM v18.2~v19.3(Zero-config)
- 인계 지시: 미해결 질문 2건 확정(`z_skill_grill_me -i INT-016`) 후 `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 산출
- 관련 intent: INT-014, INT-015

## 미해결 질문 (Open questions)
- [x] 실시간 Props 갱신 방식을 선택 시점 스냅샷 + 수동 새로고침으로 할지, 렌더/폴링 기반 자동 실시간 갱신으로 할지(및 중첩 깊이·배열 길이 상한)? → 답변: 선택 시점 스냅샷 + 수동 새로고침 + 선택적 실시간 토글 (깊이/배열 안전 상한 적용) (2026-11-28)
- [x] 검사한 Props 요약을 기존 AI 프롬프트 자가 점검 및 MCP 변경 payload(`IDEA-20261125-03` 화이트리스트 props 전송 맥락)에 함께 포함할지? → 답변: AI 프롬프트 자가 점검 1줄 + 스타일 화이트리스트 props(`variant`·`size`·`className`) MCP 선택 필드 전송 모두 포함 (2026-11-28)

## 작업 (Tasks)
- [x] T-01 [P2] (착수 시 분해 예정)

## 결과 (Outcome)
- 순수 TypeScript + Shadow DOM 기반 실시간 중첩 Props 인스펙터(`packages/extension/src/props-tree.ts`, `props-inspector.ts`)를 `<domirror-panel>`에 통합하고, 깊이·항목 수·노드 수 안전 상한과 민감 키 마스킹 직렬화(`props-summary.ts`, `runtime-inspect.ts`, `runtime-bridge.ts`), 수동 새로고침 및 선택적 실시간 토글(`panel.ts`, `content.ts`)을 구현했다(외부 런타임 의존성 0).
- 기존 AI 프롬프트 자가 점검 1줄을 유지하고 스타일 화이트리스트 props(`variant`·`size`·`className`)를 선택 필드 `styleProps`로 MCP 변경 payload(`packages/shared/src/types.ts`, `packages/extension/src/{change-log,change-sync}.ts`, `packages/server/src/{schema,mcp}.ts`)에 하위 호환 연계했다.
- `typecheck`·`lint`·`test`(42 files, 565 tests)·`build` Exit 0, §A 2-pass 정합성 검증 `PASS_WITH_NOTES`(비차단 NOTE: AC-6 브라우저 도구 3단계 미가용으로 실브라우저 검증 미수행). 완료일 2026-11-29.
