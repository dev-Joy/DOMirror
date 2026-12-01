---
id: INT-022
title: 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달
status: done
priority: P2
created: 2026-12-01
updated: 2026-12-01
updated_at: 2026-12-01T17:26:28+09:00
---

# Intent: 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달

## 문제 (Problem)
- CSS·텍스트 변경을 어떤 화면 폭에서 만들었는지가 기록되지 않아, 에이전트는 그 값을 전역 스타일로 넣을지 특정 미디어 쿼리 안에 넣을지 판단할 근거가 없다.
- 모바일 폭에서만 고친 값이 데스크톱까지 퍼지는 잘못된 반영이 생길 수 있다.
- 영향: 반응형 화면을 조정하는 개발자·디자이너, 변경을 읽는 MCP 에이전트.

## 제안 결과 (Proposed outcome)
- 스타일·콘텐츠 변경 기록 시 당시 뷰포트 폭(px)과 브레이크포인트 구간 이름이 함께 저장된다.
- 패널 변경 내역·AI 프롬프트·`list_pending_changes`·`list_pending_content_changes` 결과에 해당 정보가 보이고, 프롬프트는 "해당 구간 미디어 쿼리에 반영"을 안내한다.
- 같은 소스 위치·속성이라도 브레이크포인트가 다르면 별개 변경으로 구분된다(중복 키 정책은 spec에서 확정).

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너, MCP 에이전트
- 시스템: `packages/shared`(타입), `packages/server`(zod 스키마·MCP 설명), `packages/extension`(`content.ts` 기록부, `change-log.ts`·`content-log.ts`, `panel.ts`, `prompt.ts`), 관련 테스트, `README.md`

## 제약 (Constraints)
- 신규 필드는 선택(optional) 필드로만 추가해 기존 클라이언트·저장 데이터와 하위 호환을 유지한다.
- 서버 zod `z.object`는 모르는 키를 버리므로 `types.ts`와 `schema.ts`를 함께 고쳐야 한다.
- 외부 의존성 0, 로컬 전용(`127.0.0.1`) 통신 유지.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까? 지금 React 기준으로 거의하고있긴해" — 비교 후 사용자가 선택(① 브레이크포인트 기록). 출처: designmode.app v2.1.0 "Responsive tags"(mobile/tablet/desktop 태그)
- D-01: INT-022~026 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계는 `types.ts`·`schema.ts`·`mcp.ts` 공유로 미충족) / 폐기 대안: 1개 병합
- D-02: 디자인 토큰(②)·텍스트 편집(③) 후보는 제외 — 근거: INT-018·INT-019로 이미 완료 / 폐기 대안: 중복 intent 생성
- 참조: `packages/shared/src/types.ts:39-63` `StyleChange`(viewport 필드 없음), `:110-117` `ContentChangeBase`, `packages/server/src/schema.ts:66-81`·`:147`, `packages/extension/src/content.ts:1301-1313`(스타일 기록 `pageUrl` 옆), `css-read.ts:180` `mediaMatches`(현재 창 `matchMedia` 판정)
- 범위 밖·전제: 패널 내 뷰포트 크기 전환(에뮬레이션)·여러 폭 동시 미리보기는 범위 밖. 전제: 사용자는 창 폭을 직접 바꿔 가며 편집한다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`. 재현: 창 폭 375px에서 `padding` 변경 후 `list_pending_changes` 결과에 폭 정보 없음
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. `css-read.ts` 미디어 규칙 판정과 기록 구간 일치 여부를 spec에서 대조.
- 관련 intent: INT-023, INT-024, INT-025, INT-026

## 미해결 질문 (Open questions)
- [x] 브레이크포인트 구간 기준은? ① 고정 구간(mobile <768 / tablet <1024 / desktop) ② 사용자가 origin별로 구간 설정 ③ 폭(px)만 기록하고 구간 판단은 에이전트에 위임 ④ ③+① 기본 구간 이름 병기. 권장안: ④ (원시값 보존 + 사람이 읽기 쉬운 이름) → 답변: ④ 폭(px) 기록 + 기본 구간 이름(mobile <768 / tablet <1024 / desktop) 병기, 구간 최종 판단은 에이전트 (2026-12-01)

## 작업 (Tasks)
- [x] T-01 [P2] 공유 타입(`Breakpoint`·`Viewport`)·서버 zod 스키마·MCP 도구 설명 및 통합 테스트 (S1~S3) (2026-12-01)
- [x] T-02 [P2] `breakpointOf`·`content.ts` 3지점 기록·`changeKey` 구간별 중복 키 정책 및 저장 복원 검증 (S4~S7) (depends: T-01) (2026-12-01)
- [x] T-03 [P2] 패널 뷰포트·구간 충돌 경고 표시, AI 프롬프트 미디어 쿼리 안내 및 `README.md` 갱신 (S8~S10) (depends: T-02) (2026-12-01)
- [x] T-04 [P2] 전체 검증(`pnpm typecheck`·`pnpm lint`·`pnpm test`·`pnpm build`) 통과 (S11) (depends: T-03) (2026-12-01)

## 결과
- 스타일·콘텐츠 변경의 뷰포트 폭(px)·브레이크포인트(`mobile`·`tablet`·`desktop`) 기록과 구간별 중복 키, 패널 배지·충돌 경고, AI 프롬프트 미디어 쿼리 안내, 서버 스키마·MCP 설명·`README.md`를 하위 호환으로 구현했다(커밋 `3590ed0`, `v0.1.79`).
- `pnpm typecheck`·`lint`·`test`(50파일 690건)·`build` Exit 0 및 정합성 게이트 `필수(하드)` 2-pass `PASS`(Pass 1 29/29·SSOT 13/13, Pass 2 반증 27건·결함 0건)로 완료했다.
- 상세: [result.md](result.md)
