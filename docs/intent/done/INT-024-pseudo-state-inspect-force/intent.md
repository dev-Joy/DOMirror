---
id: INT-024
title: 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집
status: done
priority: P2
created: 2026-12-01
updated: 2026-12-01
updated_at: 2026-12-01T17:35:54+09:00
---

# Intent: 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집

## 문제 (Problem)
- 버튼 hover·포커스 링처럼 상태별 스타일은 피커로 요소를 클릭하는 순간 상태가 바뀌거나 사라져서 조회·편집할 수 없다.
- 현재 CSS 읽기는 의사 클래스 선택자 규칙을 `matches()` 실패로 건너뛰어 상태별 작성값이 패널에 나오지 않는다.
- 영향: 인터랙션 스타일을 조정하는 개발자·디자이너, 변경을 읽는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 선택 요소에 `:hover`·`:focus`·`:focus-visible`·`:active` 상태를 패널에서 켜고 끌 수 있고, 켠 상태의 스타일이 화면에 유지된다.
- 상태를 켠 동안 패널에 해당 상태 규칙의 작성값·계산값이 보이고 편집·미리보기·되돌리기가 된다.
- 상태별 편집은 변경 내역·AI 프롬프트·MCP에 상태 이름이 함께 기록되어 에이전트가 해당 의사 클래스 규칙에 반영한다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너, MCP 에이전트
- 시스템: `packages/extension`(`css-read.ts`, `applier.ts`, `panel.ts`, `content.ts`, `prompt.ts`, 필요 시 `service-worker.ts`·`manifest.json`), `packages/shared`(타입), `packages/server`(zod 스키마), 관련 테스트, `README.md`

## 제약 (Constraints)
- `chrome.debugger`(CDP `CSS.forcePseudoState`)를 쓰면 manifest `debugger` 권한과 브라우저 경고 배너가 생기므로 방식 선택을 미해결 질문에서 확정한다.
- 상태 정보는 선택 필드로 추가해 기존 계약과 하위 호환을 유지하고, 상태를 끄면 페이지 원래 동작으로 완전히 복원돼야 한다.
- 외부 의존성 0.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?" — 비교 후 사용자가 선택(⑤ 의사 상태 조회·강제). 출처: designmode.app v2.2.0 "inspect pseudo-states"(hover·focus·focus-visible·active, 강제 미리보기)
- D-01: INT-022~026 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합
- 참조: `packages/extension/src/css-read.ts:23`·`:120`(의사 요소만 처리), `:170-172`(의사 클래스 규칙 `matches()` 실패 시 건너뜀), `:110-180`(규칙 매칭·specificity), `chrome.debugger`·`forcePseudoState` 사용 0건, manifest에 `debugger` 권한 없음
- 범위 밖·전제: `@starting-style`·스크롤 타임라인 등 Motion 편집, `:visited`·`:has()` 등 기타 의사 클래스는 범위 밖. 전제: 상태 스타일이 페이지 CSS 규칙(같은 출처 스타일시트)으로 정의돼 있다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`. 재현: hover 시 배경색이 바뀌는 버튼을 선택하면 패널에 기본 상태 값만 표시
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. 방식에 따라 권한·보안 영향이 달라지므로 spec 제약 섹션에 권한 변경 여부를 먼저 명시한다.
- 관련 intent: INT-022, INT-023, INT-025, INT-026

## 미해결 질문 (Open questions)
- [x] 상태 강제 방식은? ① CDP `CSS.forcePseudoState`(정확, `debugger` 권한·경고 배너 발생) ② 의사 클래스 규칙을 복제해 임시 클래스로 주입(권한 추가 없음, 크로스 오리진 스타일시트 등 일부 누락 가능) ③ 조회만 하고 강제는 하지 않음. 권장안: ② (권한·경고 없이 로컬 개발 대상 대부분 커버, 누락 시 패널 안내) → 답변: ② 의사 클래스 규칙을 임시 클래스로 복제 주입(manifest 권한 추가 없음, 누락 규칙은 패널 안내) (2026-12-01)

## 작업 (Tasks)
- [x] T-01 [P2] @domirror/shared 의사 상태 타입·상수 추가 (Step 1) (2026-12-01)
- [x] T-02 [P2] @domirror/server Zod 스키마 및 MCP 도구 설명·통합 테스트 확장 (Step 2) (2026-12-01)
- [x] T-03 [P2] css-read.ts 의사 클래스 선택자 매칭·규칙 수집·크로스 오리진 누락 카운트 (Step 3) (2026-12-01)
- [x] T-04 [P2] pseudo-state.ts 강제 주입 컨트롤러 및 applier.ts 인라인 충돌 유예/복원 (Step 4) (2026-12-01)
- [x] T-05 [P2] change-log·edit-tracker·verify·prompt 전파 및 단위 테스트 (Step 5) (2026-12-01)
- [x] T-06 [P2] panel.ts·content.ts UI 및 라이프사이클 통합 (Step 6) (2026-12-01)
- [x] T-07 [P2] README.md 갱신 및 Tier 3 전체·브라우저 검증 (Step 7) (2026-12-01)

## 결과
- 완료일: 2026-12-01
- `@domirror/shared`·`@domirror/server` 선택 필드 `pseudoState` 계약 및 MCP 설명 확장, `@domirror/extension` 상태 머신 스캐너·`PseudoStateController` 복제 주입·`applier` 인라인 유예/복원·4종 토글 UI/라이프사이클·`README.md`를 구현했다(`manifest.json`·`package.json` 무변경).
- Tier 3 전수 검증(`typecheck`·`oxlint` 0건·`build`·`vitest` 54파일 753건·`ego-browser` v2.2.1 브라우저 실측) Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS`를 통과했다.
- 상세: [result.md](result.md)
