---
id: INT-20261202-132804
title: 외부 라이브러리 스타일 변경 시 CSS @layer 기반 내부 override 적용
status: active
priority: P2
created: 2026-12-02
updated: 2026-12-02
updated_at: 2026-12-02T13:40:24+09:00
---

# Intent: 외부 라이브러리 스타일 변경 시 CSS @layer 기반 내부 override 적용

## 문제 (Problem)
- MUI 같은 외부 라이브러리 컴포넌트의 스타일 변경이 필요할 때, 현재 흐름에서 `skipped` 판정을 내려 실제 수정이 반영되지 않는다.
- 구체적으로 `z_skill_domirror`(`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:21-23`, `44-49`, `57-64`)가 E-3(`before.authored === null`), E-4(`source.inherited === true`), E-10(`warning.code === 'protected-area'`)을 모두 자동 반영에서 제외하고 `skipped` 처리하며, `@domirror/extension`의 `packages/extension/src/css-read.ts:3`, `509-512`는 `@layer` 캐스케이드 순서를 계산하지 않고 `packages/extension/src/export.ts:116-185`도 `@layer` 래핑 없이 단순 CSS 블록만 생성한다.

## 제안 결과 (Proposed outcome)
- 외부 라이브러리(MUI 등) 컴포넌트 스타일 변경이 꼭 필요한 경우, 원본 라이브러리를 수정하거나 무조건 `skipped`로 버리지 않고 프로젝트 내부 CSS에서 `@layer`를 고려한 override CSS를 생성·적용할 수 있게 한다.
- DOMirror의 보호 영역/라이브러리 감지(`packages/server/src/protection.ts:3-17`, `packages/extension/src/react-runtime.ts:249-302`, `packages/extension/src/source-locator.ts:44-58`), CSS 읽기/내보내기(`packages/extension/src/css-read.ts:470-553`, `packages/extension/src/export.ts:116-185`, `packages/extension/src/prompt.ts:60-73`), 그리고 `z_skill_domirror` 반영 정책 간 역할을 명확히 정의해 외부 라이브러리 스타일 override가 안전하고 예측 가능하게 동작하도록 한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: MUI 등 외부 UI 라이브러리를 사용하는 프로젝트에서 DOMirror로 스타일 변경을 반영하려는 개발자 및 AI 에이전트
- 시스템: `@domirror/extension`, `@domirror/server`, `@domirror/plugin`, 전역 스킬 `z_skill_domirror`

## 제약 (Constraints)
- `node_modules` 내 외부 라이브러리 원본 파일 직접 수정 금지(내부 CSS override로 해결).
- 기존 일반(비라이브러리) 컴포넌트의 직접 소스 수정 및 안전 기본값 정책을 훼손하지 않을 것.
- `@domirror/extension` 외부 런타임 의존성 0 정책 유지.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: MUI같은 라이브러리일경우 너가 skipped 판정내려서 수정을 안하던데 외부 라이브러리의 스타일 변경이 꼭 필요하다면 내부 css에서 override하도록 css를 만들어서 적용해야해. 이떄 필요한 게 css layer야. 고려해줘 그리고 3d 보이는게 react anatomy 처럼 예쁘게 보이는게 아니라 너무 조잡하게 보이고 별로인데 ui도 바꾸고 싶어 (출처: 대화 요청)
- D-01: 분해 — 그룹 1/2: 외부 라이브러리(MUI 등) CSS @layer 내부 override 적용 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계 분리·④ 의존 0·⑤ AC 독립 검증 / 폐기 대안: 3D 뷰어 UI 개편과 단일 intent 묶음
- 참조: `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:21-23` (안전 기본값 skip·E-10 제외)
- 참조: `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:44-49` (S3 대조 규칙 E-3/E-4/E-9 skipped)
- 참조: `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:57-64` (예외 처리 표 E-3~E-10)
- 참조: `packages/plugin/src/paths.ts:17-27` (`toRelativeFile` — `node_modules` null 반환)
- 참조: `packages/plugin/src/core.ts:12-23`, `34-41` (`protectedPatterns`, `createTransformer`)
- 참조: `packages/plugin/src/design-system.ts:41-55` (`createDesignSystemMatcher`)
- 참조: `packages/extension/src/source-locator.ts:44-58` (`locate` — `Located.protected`)
- 참조: `packages/extension/src/react-runtime.ts:60-63`, `150-178`, `249-302` (`NOISE_FRAME`, `normalizeFile`, `ancestorSourceRef`, `describeRuntime`, `fallbackFrom`)
- 참조: `packages/extension/src/prompt.ts:60-73`, `156-264`, `313-316` (`componentLines`, `buildPrompt`)
- 참조: `packages/extension/src/css-read.ts:3`, `470-553` (`collectRulesForProperties`, `readAuthoredMap`, `readBefore`, `@layer` 순서 미반영)
- 참조: `packages/extension/src/export.ts:116-185` (`serializeChangesJson`, `serializeChangesCss`)
- 참조: `packages/server/src/protection.ts:3-17` (`PROTECTED_AREA_MESSAGE`, `withProtectionWarning`)
- 참조: `packages/server/src/mcp.ts:42-72`, `133-158` (`list_pending_changes`, `list_pending_content_changes`)
- 참조: `packages/server/src/path-resolver.ts:11-23`, `87-120` (`IGNORED_DIRS`, `resolvedFile` 탐색)
- 참조: `README.md:333` (`before.authored` `@layer` 순서 미반영 명시)
- 참조: `packages/extension/test/css-tokens.test.ts:92` (`@layer` 내부 토큰 순회 테스트)
- 범위 밖·전제: 외부 라이브러리 원본(node_modules) 직접 패치 제외; 3D 레이어 뷰어 UI 개편은 형제 intent에서 독립 진행
- 환경·재현: DOMirror 모노레포 v0.1.84 (Node >=22.12, pnpm@10.26.1, TypeScript 7.0.2, Vite 8.3.8, Vitest 5.1.0, oxlint 1.93.0, @domirror/extension 외부 런타임 의존성 0)
- 인계 지시: spec/plan 작성 시 z_skill_domirror 스킬 정책 변경과 DOMirror 코드(@domirror/extension·@domirror/server) 변경 경계를 분리하고, MUI(Emotion/CSS-in-JS)·Tailwind 등 외부 스타일 우선순위와 CSS @layer 선언 순서 충돌 전략을 구체화할 것
- 관련 intent: INT-20261202-132805

## 미해결 질문 (Open questions)
- [x] 적용 범위: 외부 라이브러리 CSS @layer override를 어느 계층까지 지원할 것인가? (예: z_skill_domirror 반영 규칙만 vs @domirror/extension CSS 내보내기·@layer 읽기·MCP 메타데이터까지 포함) → 답변: 풀스택 지원 (스킬 + 익스텐션 + MCP 서버) (2026-12-02)
- [x] override CSS 생성 위치 및 @layer 네이밍/순서 규칙: 기존 프로젝트에 @layer 선언이 없는 경우와 이미 있는 경우(예: Tailwind/MUI enableCssLayer) 각각 어떤 파일·레이어명으로 생성·주입할 것인가? → 답변: 기존 @layer 감지 후 최후순위(최고 우선순위) 레이어 배치 (@layer 미사용 프로젝트는 전용 override CSS 파일을 엔트리 마지막에 import) (2026-12-02)
- [x] 적용 트리거 조건: 외부 라이브러리/보호 영역 변경을 항상 자동 override 적용할 것인가, 아니면 사용자 확인(또는 특정 플래그/옵션) 후 override할 것인가? → 답변: 외부 라이브러리(node_modules)는 자동 내부 override, 내부 디자인 시스템(designSystem 패턴)은 확인 후 적용 (2026-12-02)

## 작업 (Tasks)
- [ ] T-01 [P2] 공유 타입(@domirror/shared) 및 서버 스키마·보호 영역 판정(@domirror/server) 확장
- [ ] T-02 [P2] 익스텐션 외부 라이브러리 출처 감지 및 전송 보존(@domirror/extension) (depends: T-01)
- [ ] T-03 [P2] CSS @layer 선언 순서 수집 및 캐스케이드 엔진 구현(@domirror/extension) (depends: T-01)
- [ ] T-04 [P2] @layer 인식 CSS 내보내기 및 프롬프트 보강(@domirror/extension) (depends: T-02, T-03)
- [ ] T-05 [P2] 전역 스킬 z_skill_domirror 정책 개정 (depends: T-04)
- [ ] T-06 [P2] README.md 동기화 및 모노레포 전수 검증 (depends: T-05)
