---
id: INT-020
title: CSS 편집 패널 속성 확장 — 테두리·모서리·그림자·투명도
status: done
priority: P2
created: 2026-11-29
updated: 2026-11-30
updated_at: 2026-11-29T23:10:49+09:00
---

# Intent: CSS 편집 패널 속성 확장 — 테두리·모서리·그림자·투명도

## 문제 (Problem)
- 편집 패널 속성이 색상·간격·크기·글꼴·레이아웃 5그룹(`PropertyGroup`)뿐이어서, 디자인 리뷰에서 흔한 테두리·모서리 둥글기·그림자·투명도 수정을 패널에서 할 수 없다.
- 이런 수정은 코멘트로만 전달되어 전후 값이 정확히 남지 않는다.
- 영향: DOMirror로 스타일을 조정하는 개발자·디자이너, 변경을 읽는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 패널에 테두리(`border-width`·`border-style`·`border-color`), 모서리(`border-radius`), 효과(`box-shadow`, `opacity`) 그룹이 추가되어 편집·미리보기·되돌리기가 된다.
- 추가 속성 변경이 기존 CSS 변경 흐름(변경 내역·AI 프롬프트·`list_pending_changes`·반영 확인)을 그대로 탄다.
- 색상 속성(`border-color`)에는 기존 컬러 피커가 붙는다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너, MCP 에이전트
- 시스템: `packages/extension`(`properties.ts`, `panel.ts`, `color.ts`, `verify.ts`), 관련 테스트, `README.md`

## 제약 (Constraints)
- 기존 `StyleChange` 계약·서버 변경 0(속성 이름은 자유 문자열로 이미 전달 가능).
- 기존 속성 정의 패턴(`EditableProperty`의 `group`·`options`·`containers`)을 재사용한다(INT-009 선례).
- 외부 의존성 0.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 선택(편집 속성 확장). 출처: designmode.app Design 패널(Appearance 투명도·모서리, Stroke 테두리, Effects 그림자)
- D-01: 우선순위 `P2` — 근거: 사용자 선택(2026-11-29) / 폐기 대안: `P1`
- D-02: INT-018~021 4개 분리 — 근거: 사용자 직접 지시(③ 영향 경계는 `panel.ts` 공유로 미충족) / 폐기 대안: 1개 병합
- D-03: 범위는 테두리·모서리·그림자·투명도로 한정, 크기 조절 핸들·position/transform·gradient·motion은 제외 — 근거: 기존 패턴 안에서 끝나는 저위험 확장 / 폐기 대안: designmode Design 패널 전체 이식
- 참조: `packages/extension/src/properties.ts:3` `PropertyGroup`(5그룹), `:17` `PROPERTY_GROUP_LABELS`, `:50-84` `EDITABLE_PROPERTIES`, INT-009(컬러 피커·레이아웃 속성 추가 선례)
- 범위 밖·전제: 크기 조절 핸들, position·transform, gradient·filter·motion, 모서리별·면별 세분 편집 UI는 범위 밖(필요 시 후속).
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션. 재현: 카드 요소 선택 → 패널에 `border-radius`·`box-shadow` 항목 없음
- 인계 지시: `z_skill_intent_to_specplan` 실행. INT-009 spec 속성 추가 방식을 대조.
- 관련 intent: INT-018, INT-019, INT-021

## 미해결 질문 (Open questions)
- 없음

## 작업 (Tasks)
- [x] T-01 [P2] 속성 정의·피커 판정과 단위 테스트 (properties.ts, panel.ts, properties.test.ts)
- [x] T-02 [P2] README 그룹 문구 갱신 (README.md)
- [x] T-03 [P2] 빌드·브라우저 실측 (AC-5~AC-7)
