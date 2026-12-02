---
id: INT-20261202-132805
title: 3D 레이어 뷰어 UI 개편 (React Anatomy 수준)
status: planned
priority: P2
created: 2026-12-02
updated: 2026-12-02
updated_at: 2026-12-02T13:42:38+09:00
---

# Intent: 3D 레이어 뷰어 UI 개편 (React Anatomy 수준)

## 문제 (Problem)
- 현재 3D 레이어 분해도 뷰어(`packages/extension/src/exploded-view.ts`, 전체 635줄)가 React Anatomy처럼 깔끔하고 세련되게 보이지 않고, 조잡해 보여 시각적 완성도와 사용성이 떨어진다.
- 현재 구현은 순수 CSS 3D transform(`perspective: 1400px`, `transform-style: preserve-3d`, `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }`, `MAX_LAYERS = 150`)과 단순 HSL 테두리/반투명 박스(`depthPalette()`)로 렌더링되어, 깊은 중첩 시 겹침·가독성 저하와 투박한 툴바/카드 스타일 문제가 있다.

## 제안 결과 (Proposed outcome)
- 3D 레이어 뷰어 UI를 React Anatomy 수준의 세련되고 직관적인 시각 표현(레이어 카드 스타일, 깊이감·조명/그림자·선택/호버 피드백, 깔끔한 컨트롤/툴바/인스펙터 레이아웃)으로 개편한다.
- 기존 핵심 기능(React Fiber / DOM Fallback 수집, 회전/줌/간격 조절/Reset/Refresh/Escape 닫기, Pick-to-Inspect)을 유지하면서 시각적 품질과 탐색 경험을 크게 향상한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 익스텐션의 3D 레이어 분해도 뷰어를 사용해 컴포넌트 계층을 탐색·선택하는 개발자
- 시스템: `@domirror/extension` 3D 뷰어 및 패널 연동 모듈

## 제약 (Constraints)
- `<domirror-panel>` open Shadow DOM 격리 환경(`packages/extension/src/content.ts:65`, `182-194`, `2157-2178`) 내에서 호스트 페이지 스타일과 충돌 없이 동작해야 한다.
- `@domirror/extension` 외부 런타임 의존성 0 및 `build.mjs` Vite IIFE 번들 구조 유지 여부(외부 3D 라이브러리 도입 여부는 미해결 질문에서 확정).

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: MUI같은 라이브러리일경우 너가 skipped 판정내려서 수정을 안하던데 외부 라이브러리의 스타일 변경이 꼭 필요하다면 내부 css에서 override하도록 css를 만들어서 적용해야해. 이떄 필요한 게 css layer야. 고려해줘 그리고 3d 보이는게 react anatomy 처럼 예쁘게 보이는게 아니라 너무 조잡하게 보이고 별로인데 ui도 바꾸고 싶어 (출처: 대화 요청) (공통 — INT-20261202-132804)
- D-01: 분해 — 그룹 2/2: 3D 레이어 뷰어 UI 개편 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계 분리·④ 의존 0·⑤ AC 독립 검증 / 폐기 대안: 외부 라이브러리 CSS @layer override와 단일 intent 묶음
- 참조: `packages/extension/src/exploded-view.ts:14-188` (`EXPLODED_VIEW_CSS` Shadow DOM 인라인 스타일)
- 참조: `packages/extension/src/exploded-view.ts:211-219` (`depthPalette` HSL 깊이별 팔레트)
- 참조: `packages/extension/src/exploded-view.ts:229-635` (`createExplodedView` 모달 마운트·카메라 인터랙션·Pick-to-Inspect)
- 참조: `packages/extension/src/layer-model.ts:50-58` (`MAX_LAYERS = 150`, `DRAG_THRESHOLD_PX = 4`, `DEFAULT_CAMERA = { rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 }`)
- 참조: `packages/extension/src/layer-model.ts:69-76` (`clampCamera` `rotateX: -85..85`, `rotateY: -180..180`, `scale: 0.3..2.5`, `spacing: 0..80`)
- 참조: `packages/extension/src/layer-model.ts:107-158` (`normalizeLayers` 뷰포트 교차 필터·상한 150개 절단)
- 참조: `packages/extension/src/layer-collect.ts:216-373` (`collectFiberLayers`, `collectDomFallbackLayers`)
- 참조: `packages/extension/src/content.ts:65`, `182-194`, `359`, `369`, `384-389`, `2157-2178` (Shadow DOM CSS 주입, `.btn-3d` 버튼, `createExplodedView` 연동)
- 참조: `packages/extension/src/page-bridge.ts:4`, `101` (MAIN world `collectFiberLayers` 실행)
- 범위 밖·전제: 외부 라이브러리 스타일 변경(skipped·CSS @layer override)은 형제 intent에서 독립 진행; 3D 뷰어 외 일반 DOMirror 패널 기능은 변경하지 않음
- 환경·재현: DOMirror 모노레포 v0.1.84 (Node >=22.12, pnpm@10.26.1, TypeScript 7.0.2, Vite 8.3.8, Vitest 5.1.0, oxlint 1.93.0, @domirror/extension 외부 런타임 의존성 0) (공통 — INT-20261202-132804)
- 인계 지시: spec/plan 작성 시 React Anatomy의 핵심 시각 요소(레이어 스택 표현, 깊이 구분, 선택/호버 하이라이트, 컨트롤 UI 배치)를 벤치마크해 구체적 UI/UX 명세와 렌더링 방식(CSS 3D 고도화 vs Canvas/WebGL)을 확정할 것
- 관련 intent: INT-20261202-132804

## 미해결 질문 (Open questions)
- [x] 렌더링 기술 제약: 기존 순수 CSS 3D Transform(외부 런타임 의존성 0)을 고도화할 것인가, 아니면 Canvas/WebGL(예: Three.js 등) 도입도 허용할 것인가? → 답변: 순수 CSS 3D Transform 고도화 (외부 의존성 0 유지) (2026-12-02)
- [x] React Anatomy 벤치마크 핵심 요소: 어떤 시각·UX 개선을 최우선으로 원하는가? (예: 유리/네온/미니멀 카드 비주얼·깊이별 컬러링, 실제 요소 미리보기/와이어프레임 표현, 좌/우 트리 사이드바·필터·검색 추가, 부드러운 카메라 프리셋/애니메이션 등) → 답변: 비주얼 전면 개편 + 호버/선택 포커스·디밍 + 플로팅 컨트롤 + 컴포넌트 트리 사이드바 (미니멀 글래스 레이어 카드, 계층 하이라이트·디밍, 트리 연동 탐색, 카메라 프리셋 통합) (2026-12-02)

## 작업 (Tasks)
- [ ] T-01 [P2] (착수 시 분해 예정)
