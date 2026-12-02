# Plan: 외부 라이브러리 스타일 변경 시 CSS @layer 기반 내부 override 적용
- Intent: [INT-20261202-132804](intent.md) | Tier: 3 | 작성일: 2026-12-02
- Intent updated_at: 2026-12-02T13:40:24+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. **다중 패키지 공개 계약 변경**: `@domirror/shared` 공유 타입(`packages/shared/src/types.ts`), `@domirror/server` MCP 입력/출력 Zod 스키마(`packages/server/src/schema.ts`, `packages/server/src/mcp.ts`, `packages/server/src/protection.ts`)를 변경한다.
  2. **핵심 CSS 캐스케이드 엔진 및 런타임 감지 변경**: `@domirror/extension`의 CSSOM 파싱·우선순위 비교(`css-read.ts`), 런타임 출처 추적(`react-runtime.ts`, `content.ts`, `change-log.ts`), 내보내기(`export.ts`), 프롬프트(`prompt.ts`)에 걸친 구조적 변경이다.
  3. **전역 스킬 정책 변경**: `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`의 안전 기본값·예외 분기(E-3/E-4/E-10) 정책을 개정하므로 계약 파급과 회귀 리스크가 높다.
- **파이프라인 적용**: `zAgent-code-planner` → `zAgent-code-implementer` → `zAgent-code-tester`(전수 검증) → `zAgent-conformance-reviewer`(`필수(하드)` 2-pass).

## 2. 실행 순서 (Steps)
### Step 1. 공유 타입 및 서버 스키마·보호 영역 판정 확장 (`@domirror/shared`, `@domirror/server`)
- **대상**:
  - `packages/shared/src/types.ts:59-102` (`ChangeSource`, `CssLayerContext`, `BeforeValue`, `StyleChange`)
  - `packages/server/src/schema.ts:84-127` (`ChangeSourceSchema`, `CssLayerContextSchema`, `StyleChangeInputSchema`, `StyleChangeSchema`)
  - `packages/server/src/protection.ts:3-17` (`PROTECTED_AREA_MESSAGE`, `withProtectionWarning`)
  - `packages/server/src/mcp.ts:42-72` (`list_pending_changes` 출력 검증)
  - `packages/server/src/store.ts:8-13` (확장 필드 보존 확인)
- **작업 내용**:
  - 모든 신규 필드를 optional로 추가해 하위 호환성 보장(`source.origin`, `source.externalPackage`, `cssContext`, `BeforeValue` 레이어 메타).
  - `withProtectionWarning`이 `source.origin === 'node_modules'`인 경우 `reason: 'node_modules'`와 내부 CSS override 권장 메시지를 반환하고, `source.protected === true` 또는 패턴 매칭 시 `reason: 'pattern'`과 사용자 확인 안내 메시지를 반환하도록 분기.
- **검증**: `pnpm --filter @domirror/shared build && pnpm -r typecheck` + `vitest run packages/server/test/protection.test.ts packages/server/test/http.integration.test.ts packages/server/test/store.test.ts`.
- **롤백**: `git checkout -- packages/shared packages/server`.

### Step 2. 외부 라이브러리 출처 감지 및 전송 보존 (`@domirror/extension`)
- **대상**:
  - `packages/extension/src/react-runtime.ts:32`, `60-63`, `150-178`, `249-302`
  - `packages/extension/src/content.ts:1268-1283`
  - `packages/extension/src/change-log.ts:16-25`, `89-97`
  - `packages/extension/src/runtime-format.ts:50-57`
- **작업 내용**:
  - `react-runtime.ts`에서 `node_modules` 프레임을 `normalizeFile`이 폐기하기 전에 외부 출처(`origin: 'node_modules'`)와 패키지명(`externalPackage`, scoped `@scope/pkg` 포함)을 추출해 `RuntimeDescription`에 보존.
  - `content.ts` `#resolveChangeSource`에서 `locate(el)`이 `inherited: true`를 반환할 때도 `describeRuntime(el)`을 보조 조회해 외부 라이브러리 출처 정보를 `ChangeSource`에 병합.
  - `change-log.ts` `sendable()`이 서버 전송 페이로드에 `origin`, `externalPackage`, `cssContext`를 유지하도록 수정.
- **검증**: `vitest run packages/extension/test/react-runtime.test.ts packages/extension/test/source-locator.test.ts packages/extension/test/change-log.test.ts packages/extension/test/runtime-format.test.ts`.
- **롤백**: `git checkout -- packages/extension/src/react-runtime.ts packages/extension/src/content.ts packages/extension/src/change-log.ts packages/extension/src/runtime-format.ts`.

### Step 3. CSS `@layer` 선언 순서 수집 및 캐스케이드 엔진 구현 (`@domirror/extension`)
- **대상**:
  - `packages/extension/src/css-read.ts:3`, `11-27`, `158-172`, `373-467`, `470-553`
- **작업 내용**:
  - `CSSLayerStatementRule`·`CSSLayerBlockRule`(중첩·익명 포함) 순회 및 문서 전역 레이어 우선순위 맵(`documentLayers`, `layerRank`) 구축(jsdom/구형 환경 덕 타이핑 가드 + cross-origin `SecurityError` 안전 무시).
  - `collectRulesForProperties` 및 `readPseudoStyles`에서 `CSSLayerBlockRule` 재귀 탐색 및 각 `Declaration`에 `layerName`, `layerRank`, `unlayered` 기록.
  - `outranks`를 CSS Cascade Level 5 규격(normal: unlayered > 후순위 레이어 > 선순위 레이어 / `!important`: 선순위 레이어 > 후순위 레이어 > unlayered)으로 갱신하고, `readBefore`·변경 레코드에 `CssLayerContext` 산출 함수 제공.
- **검증**: `vitest run packages/extension/test/css-read.test.ts packages/extension/test/css-tokens.test.ts` (신규 `@layer` 선언 순서·중첩·익명·unlayered·`!important` 역전 케이스 추가).
- **롤백**: `git checkout -- packages/extension/src/css-read.ts packages/extension/test/css-read.test.ts`.

### Step 4. `@layer` 인식 CSS 내보내기 및 프롬프트 보강 (`@domirror/extension`)
- **대상**:
  - `packages/extension/src/export.ts:7-65`, `116-185`
  - `packages/extension/src/prompt.ts:60-73`, `156-264`, `313-316`
  - `packages/extension/src/content.ts:1718-1730`
- **작업 내용**:
  - `serializeChangesCss`가 기존 `@layer` 존재 + layered 대상 변경은 `@layer <existing>, domirror-override;` 선언 및 `@layer domirror-override { ... }` 블록으로 출력하고, `@layer` 미존재 또는 `winningUnlayered: true`(Emotion 등) 대상은 unlayered override 블록으로 분리 출력하도록 구현.
  - `serializeChangesJson` 및 `prompt.ts`에 외부 라이브러리 출처(`origin`, `externalPackage`)와 `cssContext` 정보를 반영.
- **검증**: `vitest run packages/extension/test/export.test.ts packages/extension/test/prompt.test.ts`.
- **롤백**: `git checkout -- packages/extension/src/export.ts packages/extension/src/prompt.ts packages/extension/src/content.ts`.

### Step 5. 전역 스킬 `z_skill_domirror` 정책 개정 (코드와 명확한 경계 분리)
- **대상**:
  - `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:21-23`, `28-35`, `44-49`, `55-64`, `68-80`
- **작업 내용**:
  - S3 대조 규칙 및 예외 처리 표(E-3, E-4, E-10) 개정:
    - `node_modules` 출처(`warning.reason === 'node_modules'` 또는 `source.origin === 'node_modules'`): `node_modules` 원본 수정 금지 + **자동 내부 CSS override** 적용(기존 `@layer` 감지 시 최후순위 `domirror-override`, 미사용 또는 `winningUnlayered: true` 시 전용 override CSS 파일 생성 및 엔트리 마지막 import, Emotion 명시도 보강·`!important` 역전 주의).
    - `designSystem` 패턴(`warning.reason === 'pattern'`): **사용자 확인(HITL) 후** 적용.
    - 비라이브러리 모호 케이스(E-3/E-4/E-5/E-9): 기존 안전 `skipped` 유지.
  - 보고 형식에 `applied (override)` 및 생성·수정한 override 파일·`@layer`명 표기 추가.
- **검증**: `SKILL.md` 규칙 정합성 검토(E-1~E-10 충돌 없음, `mark_changes_applied` 조건 일치, DOMirror 코드 스키마 필드명 일치).
- **롤백**: 스킬 파일 git/수동 원복(변경 전 내용 기준).

### Step 6. 문서 동기화 및 모노레포 전수 검증
- **대상**:
  - `README.md:333`, `345-346`
  - `@domirror/plugin` 회귀 확인(`packages/plugin/test/*.test.ts` — 무변경 계약 검증)
- **작업 내용**:
  - `README.md:333`의 `@layer` 미반영 안내를 실제 지원 범위로 갱신하고, `345-346`의 보호 영역 설명에 외부 라이브러리(`node_modules`) 내부 override vs 내부 디자인 시스템(`designSystem`) 확인 후 적용 정책을 반영.
  - `@domirror/extension/package.json`의 외부 런타임 의존성 0 확인 및 전체 빌드·타입체크·린트·테스트 실행.
- **검증**:
  - `pnpm --filter @domirror/shared build && pnpm -r typecheck`
  - `oxlint .`
  - `vitest run`
  - `pnpm -r build`
- **롤백**: `git checkout -- README.md`.

## 3. Intent 태스크 매핑
- `intent.md` 현재 상태: `- [ ] T-01 [P2] (착수 시 분해 예정)` (단일 플레이스홀더 태스크, `active` 전이 시 아래 매핑으로 원자적 분해 예정)

| `intent.md` 태스크 | 대응 `plan.md` Step | 대응 `spec.md` FR / AC |
| :--- | :--- | :--- |
| `T-01` (착수 시 `T-01`~`T-06` 분해 예정) | Step 1 (공유 타입·서버 스키마·보호 판정) | FR-1, FR-4 / AC-1, AC-2 |
| `T-01` (착수 시 분해 예정) | Step 2 (익스텐션 외부 출처 감지·전송) | FR-1 / AC-1 |
| `T-01` (착수 시 분해 예정) | Step 3 (CSS `@layer` 캐스케이드 엔진) | FR-2 / AC-3 |
| `T-01` (착수 시 분해 예정) | Step 4 (`@layer` 인식 CSS 내보내기·프롬프트) | FR-3 / AC-4 |
| `T-01` (착수 시 분해 예정) | Step 5 (`z_skill_domirror` 정책 개정) | FR-5, FR-6 / AC-5 |
| `T-01` (착수 시 분해 예정) | Step 6 (`README.md` 동기화·전수 검증) | NFR-1~5 / AC-6 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A SSOT)**:
  `게이트: 필수(하드) / 근거: ① Tier 3·② 공개 계약(공유 타입·MCP 스키마)·스킬 정책 변경 / 방식: 2-pass`
- **정적 분석 · 타입체크 · 빌드 (Exit 0 필수)**:
  - `pnpm --filter @domirror/shared build && pnpm -r typecheck`
  - `oxlint .`
  - `pnpm -r build`
- **단위 · 통합 테스트 (Exit 0 필수)**:
  - `vitest run` (기존 전 스위트 통과 + 신규 테스트 추가: `css-read.test.ts`, `export.test.ts`, `prompt.test.ts`, `react-runtime.test.ts`, `change-log.test.ts`, `protection.test.ts`, `http.integration.test.ts`, `packages/plugin/test/*` 무회귀)
- **브라우저 / UI 검증 (Tier 3 기준)**:
  - `@domirror/extension`이 브라우저 CSSOM(`CSSLayerStatementRule`, `CSSLayerBlockRule`)에 의존하므로, 가능한 경우 실제 브라우저(`ego-browser` → `Aside MCP` → `Playwright` 순)에서 `@layer` 포함 페이지(Tailwind/MUI 패턴) 대상 `before.authored` 및 CSS 내보내기 스모크 검증 수행(브라우저 미가용 시 사유 보고 및 jsdom/CSSOM 단위 테스트 증거로 보완).
- **제약 및 정책 체크**:
  - `@domirror/extension` 외부 런타임 의존성 0 확인.
  - `node_modules` 원본 수정 0건, `@domirror/plugin` 기존 계약 무회귀 확인.
  - `z_skill_domirror` 정책과 DOMirror MCP 스키마 필드명(`origin`, `externalPackage`, `cssContext`, `warning.reason`) 1:1 일치 확인.

## 5. 리스크 · 파급
| 리스크 / 파급 항목 | 영향 범위 | 완화 및 대응 전략 |
| :--- | :--- | :--- |
| Emotion unlayered `<style data-emotion>`이 `@layer`를 무조건 이기는 CSS 명세 특성 | MUI 기본 설정 사용자 | `winningUnlayered: true` 감지 시 `@layer` 래핑을 비활성화하고 전용 unlayered override 파일(엔트리 마지막 import) + 안전한 명시도 보강 적용 |
| `!important`의 `@layer` 역전 우선순위 | `!important`를 사용하는 외부 라이브러리 | `css-read.ts` `outranks`에 CSS Cascade Level 5 역전 규칙 구현 + `z_skill_domirror`에 역전 경고·대응 규칙 명시 |
| `locate(el)` `inherited: true`로 인한 `node_modules` 출처 은폐 | 빌드 플러그인 + 외부 UI 라이브러리 혼용 앱 | `content.ts` `#resolveChangeSource`에서 `inherited: true` 시 `describeRuntime(el)` 보조 조회로 외부 출처 복원 |
| 구형/테스트 환경(jsdom)의 `CSSLayerBlockRule` 미정의 | Vitest 단위 테스트·구형 브라우저 | `typeof CSSLayerBlockRule !== 'undefined'` + 덕 타이핑 가드 및 `packages/extension/test/css-tokens.test.ts:110` 스타일 mock 활용 |
| 전역 스킬(`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`)과 저장소 코드의 분리 배포 | 에이전트 실행 환경 | Step 1~4 코드/스키마 확정 후 Step 5 스킬을 동일 필드명으로 동기화하고, `zAgent-conformance-reviewer` 2-pass로 양쪽 계약 대조 |
| 형제 intent(`INT-20261202-132805` 3D 뷰어 UI 개편)와의 충돌 방지 | `@domirror/extension` | 3D 뷰어 UI 파일은 일절 수정하지 않으며(`Out-of-scope`), `content.ts` 수정은 `#resolveChangeSource`·CSS export 호출부로 최소화 |

## 6. 실행 흐름
```mermaid
flowchart TD
    S1["Step 1: @domirror/shared & @domirror/server\n공유 타입·Zod 스키마·protection 분기"]
    S2["Step 2: @domirror/extension\n외부 라이브러리 출처 감지 및 전송 보존"]
    S3["Step 3: @domirror/extension\nCSS @layer 순서 수집 및 캐스케이드 엔진"]
    S4["Step 4: @domirror/extension\n@layer 인식 CSS Export 및 Prompt 보강"]
    S5["Step 5: 전역 스킬 z_skill_domirror\nnode_modules 자동 override vs designSystem 확인 정책"]
    S6["Step 6: README.md 동기화 및 전수 검증\ntypecheck · oxlint · vitest · build"]
    CR["zAgent-conformance-reviewer\n필수(하드) 2-pass 정합성 검증"]

    S1 --> S2
    S1 --> S3
    S2 --> S4
    S3 --> S4
    S4 --> S5
    S5 --> S6
    S6 --> CR
```
