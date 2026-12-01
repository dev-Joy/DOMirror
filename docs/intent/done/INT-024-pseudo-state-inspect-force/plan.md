# Plan: 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집
- Intent: [INT-024](intent.md) | Tier: 3 | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:35:54+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. 3개 패키지(`packages/shared`, `packages/server`, `packages/extension`)에 걸친 다중 모듈 기능 추가.
  2. 공유 타입(`StyleChange`, `StyleChangeInput`, `PendingChange`) 및 서버 Zod 스키마·MCP `list_pending_changes` 공개 계약 확장.
  3. Chrome MV3 익스텐션의 DOM/CSSOM 규칙 복제 주입, 인라인 스타일 충돌 조율, 패널 UI 변경이 포함되어 전체 빌드·정적 분석·단위/통합 테스트 및 브라우저 검증이 필요하다.

## 2. 실행 순서 (Steps)

### Step 1. `@domirror/shared` 의사 상태 타입·상수 추가
- **대상 파일**: `packages/shared/src/constants.ts`, `packages/shared/src/types.ts`, `packages/shared/src/index.ts`
- **작업**: `PSEUDO_STATES` 상수 배열(`':hover'`, `':focus'`, `':focus-visible'`, `':active'`)과 `PseudoState` 타입을 정의·재수출하고, `StyleChange`에 선택 필드 `pseudoState?: PseudoState`를 추가한다(기존 공통 자산 `StyleChange`·`StyleChangeInput`·`PendingChange` 확장).
- **검증**: `pnpm --filter @domirror/shared build && pnpm --filter @domirror/shared typecheck`
- **롤백**: `git checkout -- packages/shared/src/`

### Step 2. `@domirror/server` Zod 스키마 및 MCP 도구 설명 확장
- **대상 파일**: `packages/server/src/schema.ts`, `packages/server/src/mcp.ts`, `packages/server/test/http.integration.test.ts`
- **작업**: `PseudoStateSchema`를 정의해 `StyleChangeInputSchema`에 `pseudoState: PseudoStateSchema.optional()`을 추가한다. `list_pending_changes` 도구 설명에 `pseudoState` 존재 시 해당 의사 클래스 규칙에 반영하라는 안내를 추가한다. `pseudoState` 포함/생략/비허용값 케이스의 HTTP 통합 테스트를 추가한다.
- **검증**: `pnpm --filter @domirror/shared build && pnpm --filter @domirror/server typecheck && pnpm exec vitest run packages/server/test/http.integration.test.ts`
- **롤백**: `git checkout -- packages/server/`

### Step 3. `css-read.ts` 의사 클래스 선택자 매칭 및 크로스 오리진 누락 카운트
- **대상 파일**: `packages/extension/src/css-read.ts`, `packages/extension/test/css-read.test.ts`
- **작업**:
  - 괄호·문자열을 인식하는 `stripPseudoSelector(selector, target)` 구현(`:not(...)` 내부·복합 다중 의사 클래스·조상 결합자 오매칭 제외).
  - `readPseudoStyles(el, pseudoState, properties)` 구현: `document.styleSheets`/`adoptedStyleSheets`(및 ShadowRoot 시트) 순회, `readRules` `null` 반환(`SecurityError`) 시 `inaccessibleSheets` 카운트, 매칭 규칙의 선언(`important` 포함)·특이도·순서 수집 및 상태별 작성값 맵 산출.
  - `css-read.test.ts`에 `:hover`/`:focus`/`:focus-visible`/`:active`, `!important`, `@media`, 복합 선택자 제외, `SecurityError` 누락 카운트 단위 테스트 추가.
- **검증**: `pnpm exec vitest run packages/extension/test/css-read.test.ts`
- **롤백**: `git checkout -- packages/extension/src/css-read.ts packages/extension/test/css-read.test.ts`

### Step 4. `pseudo-state.ts` 강제 주입 컨트롤러 및 `applier.ts` 충돌 조율
- **대상 파일**: `packages/extension/src/pseudo-state.ts` *(신규)*, `packages/extension/src/applier.ts`, `packages/extension/test/pseudo-state.test.ts` *(신규)*, `packages/extension/test/applier.test.ts`
- **작업**:
  - `PseudoStateController` 구현: 대상 요소에 `data-domirror-pseudo-target` 부여, `<style data-domirror-pseudo-mirror>` 복제 주입, 상태별 사용자 편집용 `<style data-domirror-pseudo-edit>` 관리, ShadowRoot 주입 대응, `deactivate()`/`dispose()` 시 DOM 잔류물 0건 정리.
  - `applier.ts`에 상태 활성 중 기본 인라인 `!important` 일시 유예/복원 메서드 추가(Spec E-4: 기본 편집과 상태 편집 공존 시 우선순위 보장).
  - 단위 테스트로 강제 적용·편집 오버라이드·충돌 유예/복원·완전 정리 검증.
- **검증**: `pnpm exec vitest run packages/extension/test/pseudo-state.test.ts packages/extension/test/applier.test.ts`
- **롤백**: `rm -f packages/extension/src/pseudo-state.ts packages/extension/test/pseudo-state.test.ts && git checkout -- packages/extension/src/applier.ts packages/extension/test/applier.test.ts`

### Step 5. 변경 로그·편집 트래커·검증 경계·AI 프롬프트 전파
- **대상 파일**: `packages/extension/src/change-log.ts`, `packages/extension/src/edit-tracker.ts`, `packages/extension/src/verify.ts`, `packages/extension/src/prompt.ts`, `packages/extension/test/change-log.test.ts`, `packages/extension/test/edit-tracker.test.ts`, `packages/extension/test/verify.test.ts`, `packages/extension/test/prompt.test.ts`
- **작업**:
  - `change-log.ts`: `LocalChange.pseudoState?: PseudoState`, `changeKey`에 `pseudoState` 포함(미지정 시 기존 키와 동일), `isLocalChange` 검증 확장.
  - `edit-tracker.ts`: `pseudoState` 유무에 따른 적용·되돌리기·전체 되돌리기 경로 분기.
  - `verify.ts`: `measureReleased`에서 `pseudoState` 항목을 기본 상태 비교에서 제외.
  - `prompt.ts`: `changesPrompt` 항목 직렬화에 `pseudoState` 표기 및 의사 클래스 규칙 반영 지시 추가.
  - 각 모듈 단위 테스트 추가(구버전 스토리지 하위 호환 포함).
- **검증**: `pnpm exec vitest run packages/extension/test/change-log.test.ts packages/extension/test/edit-tracker.test.ts packages/extension/test/verify.test.ts packages/extension/test/prompt.test.ts`
- **롤백**: `git checkout -- packages/extension/src/change-log.ts packages/extension/src/edit-tracker.ts packages/extension/src/verify.ts packages/extension/src/prompt.ts packages/extension/test/`

### Step 6. `panel.ts`·`content.ts` UI 및 라이프사이클 통합
- **대상 파일**: `packages/extension/src/panel.ts`, `packages/extension/src/content.ts`
- **작업**:
  - `panel.ts`: 단일 선택 시 `:hover`·`:focus`·`:focus-visible`·`:active` 토글 바 렌더링, 다중 선택 시 비활성화 안내, 크로스 오리진 누락 시트 경고(`line('warn', ...)`), `renderChanges` 상태 배지 표시.
  - `content.ts`: `EditSession`에 `PseudoStateController` 통합, 토글 클릭 시 `readPseudoStyles` → `activate` → `#renderEditor` 갱신, `#edit` 시 활성 `pseudoState` 전달, 모든 전환·종료 경로(`select`, `blocked`, `toggle`, `selectMatching`, `#checkDetached`, `dispose`, `deactivate`)에서 `deactivate()`/`dispose()` 호출 보장.
- **검증**: `pnpm --filter @domirror/shared build && pnpm -r typecheck && pnpm -r build`
- **롤백**: `git checkout -- packages/extension/src/panel.ts packages/extension/src/content.ts`

### Step 7. 문서 갱신 및 전체 검증
- **대상 파일**: `README.md` (`:140-156`, `:261-286`, `:305-324+`)
- **작업**: 사용법에 의사 상태 토글·상태별 편집 안내를 추가하고, 알려진 한계에 크로스 오리진 스타일시트 규칙 누락 및 조상 의사 상태 전파 미지원을 명시한다. 전체 정적 분석·빌드·테스트·브라우저 재현 검증을 수행한다.
- **검증**: §4 전체 검증 명령 및 브라우저 재현 시나리오 통과.
- **롤백**: `git checkout -- README.md`

## 3. Intent 태스크 매핑
- `intent.md` 현재 태스크는 `- [ ] T-01 [P2] (착수 시 분해 예정)` 1건으로 미분해 상태이다.
- 구현 착수(`planned` → `active`) 시 아래 매핑에 따라 `T-01`~`T-07`로 분해한다.

| Intent 태스크 | Plan Step | 핵심 산출물 |
| :--- | :--- | :--- |
| `T-01` (착수 시 `T-01`~`T-02` 분해) | Step 1 ~ Step 2 | `@domirror/shared` 타입·상수, `@domirror/server` Zod 스키마·MCP 설명·통합 테스트 |
| `T-01` (착수 시 `T-03`~`T-04` 분해) | Step 3 ~ Step 4 | `css-read.ts` 의사 규칙 수집·누락 카운트, `pseudo-state.ts` 강제 주입, `applier.ts` 충돌 조율 |
| `T-01` (착수 시 `T-05` 분해) | Step 5 | `change-log.ts`·`edit-tracker.ts`·`verify.ts`·`prompt.ts` 전파 및 단위 테스트 |
| `T-01` (착수 시 `T-06`~`T-07` 분해) | Step 6 ~ Step 7 | `panel.ts`·`content.ts` UI/라이프사이클 통합, `README.md`, 전체 빌드·브라우저 검증 |

## 4. 검증 계획 (DoD)
- `게이트: 필수(하드) / 근거: ① Tier 3·② 공개 계약 변경 / 방식: 2-pass`
- **정적 분석 · 타입체크 · 빌드** (모두 Exit 0):
  - `pnpm --filter @domirror/shared build && pnpm -r typecheck`
  - `oxlint .`
  - `pnpm -r build`
- **단위 · 통합 테스트** (모두 Exit 0):
  - `vitest run` (기존 테스트 전수 통과 + Step 2~5 신규 테스트 통과)
- **제약 준수 확인**:
  - `git diff packages/extension/manifest.json` 변경 0건(`debugger` 권한 미추가).
  - 루트 및 각 `package.json` 신규 외부 의존성 0건.
- **브라우저 검증 (Tier 3 F-E, 우선순위: `ego-browser` → `Aside MCP` → 프로젝트 E2E)**:
  - 환경·재현 기준(macOS Darwin 25.6.0, Chrome MV3, 기준 HEAD `69e3e26`): `:hover` 시 배경색이 바뀌는 버튼이 있는 예제 페이지에서 익스텐션 활성화 → 버튼 선택 → `:hover` 토글 on → hover 배경색 화면 유지 및 패널 작성값/계산값 확인 → 배경색 편집 → `:hover` 토글 off 시 기본 상태 복원 및 변경 내역 `:hover` 배지 확인 → `deactivate` 시 DOM 잔류 `<style>`·임시 속성 0건 및 콘솔 에러 0건 확인.

## 5. 리스크 · 파급
- **공유 파일 충돌(`INT-022`, `INT-023`, `INT-025`, `INT-026`)**: 형제 intent들도 `panel.ts`·`content.ts`·`css-read.ts`를 공유할 수 있다. 강제 주입과 편집 오버라이드 로직을 신규 파일 `pseudo-state.ts`로 분리해 충돌 면적을 최소화한다.
- **선택자 파싱 회귀**: `css-read.ts` 기존 `readAuthoredMap`/`readBefore` 경로를 건드리지 않고 의사 상태 전용 함수(`readPseudoStyles`)를 병렬 추가해 기본 상태 동작 회귀를 차단한다.
- **기본 인라인 `!important` 충돌**: `applier.ts`의 일시 유예/복원 로직 누락 시 상태 해제 후 기본 편집값이 사라질 수 있으므로, 교차 시나리오 단위 테스트를 필수 통과 조건으로 둔다.
- **크로스 오리진 한계**: 외부 CDN 스타일시트 규칙은 브라우저 보안 정책상 복제할 수 없으므로(방식 ② 채택 시 수용한 제약, 폐기 대안 ① CDP 대비 트레이드오프), 누락 시트 카운트 경고와 `README.md` 알려진 한계로 투명하게 안내한다.
- **롤백 전략**: 각 Step 단위로 독립 커밋 또는 `git checkout` 복구가 가능하며, `pseudoState`가 선택 필드이므로 서버/클라이언트 부분 롤백 시에도 기존 계약이 깨지지 않는다.

## 6. 실행 흐름
```mermaid
flowchart TD
    S1["Step 1: @domirror/shared 타입·상수 추가"] --> S2["Step 2: @domirror/server Zod 스키마·MCP 설명"]
    S1 --> S3["Step 3: css-read.ts 의사 규칙 매칭·누락 카운트"]
    S3 --> S4["Step 4: pseudo-state.ts 주입·applier.ts 충돌 조율"]
    S1 --> S5["Step 5: change-log·edit-tracker·verify·prompt 전파"]
    S4 --> S6["Step 6: panel.ts·content.ts UI·라이프사이클 통합"]
    S5 --> S6
    S2 --> S7["Step 7: README.md 갱신 및 Tier 3 전체 검증"]
    S6 --> S7
    S7 --> G["정합성 게이트 2-pass (zAgent-conformance-reviewer)"]
```
