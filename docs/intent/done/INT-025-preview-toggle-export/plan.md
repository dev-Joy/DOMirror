# Plan: 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기
- Intent: [INT-025](intent.md) | Tier: 2 | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:36:12+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 2 (Standard)**
- **근거**:
  - 단일 패키지(`packages/extension`) 내 6개 소스 파일(`applier.ts`, `edit-tracker.ts`, `content-preview.ts`, `export.ts` 신규, `panel.ts`, `content.ts`) + 테스트 4개 + `README.md` 수정으로 국소 변경을 초과하나, `@domirror/shared`·`packages/server`·MCP·`manifest.json` 계약 변경이 0건이고 아키텍처 전면 개편·파괴적 변경이 없다.
  - DOM 인라인 스타일과 콘텐츠 삭제 미리보기 간 E-7 순서 불변식 및 상태 전이 검증이 필요하므로 Tier 1(단순/경미)이 아닌 Tier 2(모듈 단위 테스트 + 타겟 타입/린트 + 빌드)로 산정한다.

## 2. 실행 순서 (Steps)
> 기준 환경: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`.

| Step | 작업 내용 | 대상 파일 | 검증 방법 | 롤백 |
| :--- | :--- | :--- | :--- | :--- |
| **Step 1** | `ElementState`(`applier.ts:52-57`)에 `after` 보관 추가, `AppliedStyles`(`applier.ts:78-219`) 및 `EditTracker`(`edit-tracker.ts:12-83`)에 멱등 `suspendPreview()`/`resumePreview()` 구현 및 단위 테스트 추가 | `packages/extension/src/applier.ts`, `packages/extension/src/edit-tracker.ts`, `packages/extension/test/applier.test.ts`, `packages/extension/test/edit-tracker.test.ts` | `vitest run packages/extension/test/applier.test.ts packages/extension/test/edit-tracker.test.ts` | 해당 파일 `git checkout` |
| **Step 2** | `TextElementState`(`content-preview.ts:110-113`)에 `after` 보관 추가, `ContentPreviewer`(`:124-297`)·`ContentEditTracker`(`:303-379`)에 기존 `suspendRemove`(`:191-196`)·`reapplyAllRemoved`(`:212-220`, `:372-374`)를 재사용하는 멱등 `suspendAll()`/`resumeAll()` 구현 및 단위 테스트 추가 | `packages/extension/src/content-preview.ts`, `packages/extension/test/content-preview.test.ts` | `vitest run packages/extension/test/content-preview.test.ts` | 해당 파일 `git checkout` |
| **Step 3** | JSON(스타일·콘텐츠 원본 레코드, `props` 비노출)·CSS(셀렉터별 선언 블록, 텍스트·삭제 주석 + `*/` 이스케이프) 직렬화 및 `Blob`·`URL.createObjectURL`·`URL.revokeObjectURL` 다운로드 모듈 신설 및 단위 테스트 작성 | `packages/extension/src/export.ts` (신규), `packages/extension/test/export.test.ts` (신규) | `vitest run packages/extension/test/export.test.ts` | 신규 파일 2개 삭제 |
| **Step 4** | `ChangesHandlers`(`panel.ts:667-671`)·`renderChanges`(`:683-758`)·`.changes .head`(`:342`, `:698-700`)에 원본↔변경 토글 버튼 및 JSON/CSS 내보내기 버튼과 `disabled`·`aria-pressed`·줄바꿈 스타일 추가 | `packages/extension/src/panel.ts` | `pnpm --filter @domirror/extension typecheck` (또는 `tsc --noEmit`), `oxlint .` | `git checkout packages/extension/src/panel.ts` |
| **Step 5** | `EditSession`(`content.ts`)에 `#previewSuspended` 상태, E-7 순서 불변식(`:1248-1250`, `:1436-1439`)을 지키는 `#togglePreview()`, `#exportChanges(format)` 추가, `#renderChanges`(`:1520-1532`) 바인딩 및 `spec.md §10` 확정 정책(원본 보기 중 편집·전송 처리, `#sent` 범위) 반영 | `packages/extension/src/content.ts` | `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `pnpm -r build` | `git checkout packages/extension/src/content.ts` |
| **Step 6** | `README.md` 사용법(`:261-287`)·수동 확인 체크리스트(`:330-352`) 갱신 및 전체 정적 분석·단위 테스트·빌드 실행 | `README.md` | `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `oxlint .`, `vitest run`, `pnpm -r build` | `git checkout README.md` |

## 3. Intent 태스크 매핑
- `intent.md`에 현재 단일 플레이스홀더 태스크 `- [ ] T-01 [P2] (착수 시 분해 예정)`만 존재하므로, 착수(`planned` → `active`) 시 아래와 같이 매핑·분해한다.

| Intent 태스크 | Plan Step | 대응 FR / AC |
| :--- | :--- | :--- |
| `T-01 [P2] (착수 시 분해 예정)` → 착수 시 `T-01`~`T-06` 분해 권장 | Step 1~2 (미리보기 토글 코어) | FR-1 / AC-1, AC-2 |
| (분해 후) 내보내기 직렬화·다운로드 | Step 3 | FR-3, FR-4, FR-5 / AC-3, AC-4, AC-5 |
| (분해 후) 패널 UI·세션 연동 | Step 4~5 | FR-2, FR-5, FR-6 / AC-1, AC-2, AC-6 |
| (분해 후) 문서·전체 검증 | Step 6 | FR-6 / AC-7 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (`~/.zAgentSet/prompts/AGENTS.md §A` SSOT)**:
  `게이트: 조건부-실행 / 근거: 저위험 조건 ①(변경 파일 >3개)·③(FR+AC >3건) 미충족 / 방식: 1-pass`
- **Tier 2 완료 조건**:
  1. 타입 체크: `pnpm --filter @domirror/shared build && pnpm -r typecheck` (Exit 0)
  2. 정적 분석(린트): `oxlint .` (Exit 0)
  3. 단위 테스트: `vitest run` — 신규/수정 테스트(`applier.test.ts`, `edit-tracker.test.ts`, `content-preview.test.ts`, `export.test.ts`) 포함 전체 통과 (Exit 0)
  4. 빌드: `pnpm -r build` (익스텐션 `node build.mjs` IIFE 번들 성공, Exit 0)
  5. 계약 무변경 확인: `git diff --name-only`에 `packages/shared/`, `packages/server/`, `packages/extension/manifest.json` 변경 0건
  6. 수동 확인(Chrome MV3 익스텐션 로드 시): 변경 3건(스타일+텍스트+삭제) 적용 → 원본 보기/변경 보기 왕복 → JSON·CSS 파일 다운로드 내용 확인 → 기존 전송·반영 확인·전체 되돌리기 정상 동작

## 5. 리스크 · 파급
- **E-7 순서 위반으로 인한 `display` 원복 오염**: `suspendRemove` → 스타일 해제(원본 보기) / 스타일 재적용 → `reapplyAllRemoved`(변경 보기) 순서를 단위 테스트(스타일+삭제 동일 요소 결합 케이스)로 고정해 회귀를 차단한다.
- **`spec.md §10` 미확정 정책 2건**: ① 원본 보기 중 새 편집·전송 동작 ② `#sent` 포함 여부. 구현 착수 전 `z_skill_grill_me`로 확정해야 Step 1·Step 5 분기가 고정된다.
- **패널 헤더 레이아웃 깨짐**: `.changes .head`(`panel.ts:342`)에 버튼이 4개로 늘어나므로 `flex-wrap: wrap` 및 `gap` 조정으로 좁은 패널 너비에서도 깨지지 않게 방어한다.
- **메모리 전용 `props` 유출 방지**: `export.ts`에서 화이트리스트 필드 매핑으로 `LocalChange`를 변환해 `props`(`change-log.ts:14`, `content.ts:746`)가 JSON/CSS 어디에도 포함되지 않도록 보장한다.
- **관련 intent 파급 (`INT-022`, `INT-023`, `INT-024`, `INT-026`, `D-01`)**: `panel.ts`·`content.ts` 일부를 공유하나 독립 섹션/핸들러로 분리되므로 본 계획 단독 완료·머지 가능.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["Spec/Plan Gate 통과 및 §10 미해결 질문 2건 확정"] --> S1["Step 1: AppliedStyles · EditTracker suspend/resume + 테스트"]
    S0 --> S2["Step 2: ContentPreviewer · ContentEditTracker suspendAll/resumeAll + 테스트"]
    S0 --> S3["Step 3: export.ts JSON · CSS 직렬화 및 Blob 다운로드 + 테스트"]
    S1 --> S5["Step 5: content.ts EditSession 토글 · 내보내기 연동 (E-7 순서)"]
    S2 --> S5
    S3 --> S5
    S4["Step 4: panel.ts Changes 헤더 토글 · JSON · CSS 버튼 UI"] --> S5
    S0 --> S4
    S5 --> S6["Step 6: README.md 갱신 및 typecheck · oxlint · vitest · build"]
    S6 --> G["§A 정합성 검증 (조건부-실행, 1-pass) 후 완료 보고"]
```
