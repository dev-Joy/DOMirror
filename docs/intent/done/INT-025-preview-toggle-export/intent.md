---
id: INT-025
title: 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기
status: done
priority: P2
created: 2026-12-01
updated: 2026-12-01
updated_at: 2026-12-01T17:36:12+09:00
---

# Intent: 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기

## 문제 (Problem)
- 여러 변경을 만든 뒤 원래 화면과 비교하려면 "전체 되돌리기"로 내역을 지워야 해서, 내역을 유지한 채 전후를 오가며 비교할 수 없다.
- 변경 내역을 밖으로 꺼내는 방법이 클립보드 프롬프트 복사뿐이라, 작업을 보관·공유하거나 MCP 없이 다른 도구로 넘기기 어렵다.
- 영향: 변경을 검토·공유하는 개발자·디자이너.

## 제안 결과 (Proposed outcome)
- 패널 버튼 하나로 모든 스타일·콘텐츠 변경 미리보기를 일시 해제(원본 보기)하고 다시 적용(변경 보기)할 수 있으며, 그동안 내역은 유지된다.
- 변경 내역(스타일·콘텐츠)을 파일로 내려받을 수 있다(형식은 미해결 질문에서 확정).
- 토글·내보내기는 기존 전송·반영 확인 흐름에 영향을 주지 않는다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: DOMirror 사용 개발자·디자이너
- 시스템: `packages/extension`(`panel.ts`, `content.ts`, `edit-tracker.ts`, `content-preview.ts`, `applier.ts`, `prompt.ts` 직렬화 참고), 관련 테스트, `README.md`

## 제약 (Constraints)
- 서버·MCP·`@domirror/shared` 계약 변경 0 목표(익스텐션 단독 구현).
- 원본 보기 상태에서 새 편집·전송을 허용할지(또는 막을지)를 spec에서 확정해 미리보기 상태가 꼬이지 않게 한다.
- 외부 의존성 0, 파일 저장은 `Blob` 다운로드 등 브라우저 기본 API만 사용.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?" — 비교 후 사용자가 선택(⑥ 미리보기 토글·내보내기). 출처: designmode.app Changes 탭 "View Original / View Changes", Export JSON·CSS(Alt+X)
- D-01: INT-022~026 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합
- 참조: `packages/extension/src/panel.ts:683-700` `renderChanges` 헤더(전체 되돌리기 :700), `edit-tracker.ts:29-40` `revertAll`, `content-preview.ts:191`·`:327-337` 일시 해제·재적용 API, `applier.ts:166` `releaseSent`, `content.ts:570-597` `onCopy`, `Blob`·`download` 사용 0건
- 범위 밖·전제: 내보낸 파일 다시 가져오기(import), Tailwind·SCSS·JSX 형식 변환, 개별 항목 단위 토글은 범위 밖. 전제: 변경 미리보기는 인라인 `!important` 스타일과 콘텐츠 미리보기로 적용돼 있다.
- 환경·재현: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`. 재현: 변경 3건 후 원본과 비교하려면 전체 되돌리기 외 방법 없음
- 인계 지시: 미해결 질문 확정 후 `z_skill_intent_to_specplan` 실행. 콘텐츠 삭제 미리보기의 `suspendRemove`/`reapplyAllRemoved`(INT-019)를 토글에 재사용할 수 있는지 spec에서 대조.
- 관련 intent: INT-022, INT-023, INT-024, INT-026

## 미해결 질문 (Open questions)
- [x] 내보내기 형식은? ① JSON만(스타일·콘텐츠 원본 레코드, 기계 처리용) ② CSS만(셀렉터별 선언 블록, 텍스트·삭제 변경은 주석) ③ JSON+CSS 둘 다 ④ ③+현재 AI 프롬프트 마크다운 파일. 권장안: ③ (기계용·사람용 모두, 프롬프트는 기존 복사로 충분) → 답변: ③ JSON(스타일·콘텐츠 원본 레코드)+CSS(셀렉터별 선언 블록, 텍스트·삭제 변경은 주석) 둘 다 (2026-12-01)

## 작업 (Tasks)
- [x] T-01 [P2] AppliedStyles·EditTracker·PseudoStateController 미리보기 일시 해제/복원 구현 및 단위 테스트 (Step 1) (2026-12-01)
- [x] T-02 [P2] ContentPreviewer·ContentEditTracker 일괄 일시 해제/복원(INT-019 suspendRemove·reapplyAllRemoved 재사용) 구현 및 단위 테스트 (Step 2) (2026-12-01)
- [x] T-03 [P2] export.ts JSON·CSS 직렬화 및 Blob 다운로드 모듈 신설 및 단위 테스트 (Step 3) (2026-12-01)
- [x] T-04 [P2] panel.ts Changes 헤더 원본↔변경 토글·JSON·CSS 버튼 UI 및 상태 스타일 추가 (Step 4) (2026-12-01)
- [x] T-05 [P2] content.ts EditSession E-7 순서 불변식·자동 복귀 4지점·토글·내보내기 연동 (Step 5) (2026-12-01)
- [x] T-06 [P2] README.md 사용법·수동 체크리스트 갱신 및 Tier 2 전체 검증 (Step 6) (2026-12-01)

## 결과
- 완료일: 2026-12-01
- `AppliedStyles`·`EditTracker`·`PseudoStateController`·`ContentPreviewer`·`ContentEditTracker` 미리보기 일괄 일시 해제/복원, `export.ts` JSON(화이트리스트·`props` 비노출)·CSS(셀렉터 그룹화·`*/` 이스케이프)·`Blob` 다운로드, `panel.ts`·`content.ts`(E-7 순서 불변식·자동 복귀 4지점)·`README.md`를 익스텐션 단독으로 구현했다(계약·설정·외부 의존성 변경 0건).
- Tier 2 검증(`typecheck`·`oxlint` 0건·`vitest` 55파일 770건·`pnpm -r build`) Exit 0 및 정합성 게이트 `조건부-실행` 1-pass `PASS_WITH_NOTES`(요구 29/29·컨벤션 13/13 PASS, Chrome MV3 실브라우저 수동 확인 비차단 NOTE)를 통과했다.
- 상세: [result.md](result.md)
