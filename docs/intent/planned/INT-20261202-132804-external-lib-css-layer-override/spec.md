# Spec: 외부 라이브러리 스타일 변경 시 CSS @layer 기반 내부 override 적용
- Intent: [INT-20261202-132804](intent.md) | Status: planned | 작성일: 2026-12-02
- Intent updated_at: 2026-12-02T13:40:24+09:00

## 1. 개요
- **원 요구·출처**: MUI 같은 외부 라이브러리 컴포넌트 스타일 변경 시 현재 흐름에서 `skipped` 판정으로 수정이 누락되는 문제를 해소하고, 외부 라이브러리 스타일 변경이 꼭 필요할 때 `node_modules` 원본을 수정하지 않고 프로젝트 내부 CSS에서 `@layer`를 고려한 override CSS를 생성·적용할 수 있게 한다. (출처: 대화 요청 — `INT-20261202-132804`, 형제 `INT-20261202-132805`와 분리)
- **배경 및 핵심 문제**:
  1. `z_skill_domirror`(`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md:21-23`, `44-49`, `57-64`)가 E-3(`before.authored === null`), E-4(`source.inherited === true`), E-10(`warning.code === 'protected-area'`)을 구분 없이 모두 `skipped` 처리한다.
  2. 빌드 플러그인(`packages/plugin/src/paths.ts:17-27`, `packages/plugin/src/core.ts:34-41`)이 `node_modules` 파일에 `data-domirror`를 주입하지 않아, 확장 프로그램(`packages/extension/src/content.ts:1268-1283`, `packages/extension/src/source-locator.ts:44-58`)이 프로젝트 조상 요소의 `data-domirror`를 상속(`inherited: true, protected: false`)하며 런타임 출처를 조회하지 않는다. 플러그인 미사용 시에도 `packages/extension/src/react-runtime.ts:150-178`, `249-302`가 `source.file`을 사용처 파일로 폴백하고 `packages/extension/src/change-log.ts:89-97`(`sendable`)이 `fallbackFrom`을 제거해 서버 `packages/server/src/protection.ts:7-17`의 `reason: 'node_modules'` 판정이 실제로 작동하지 않는다.
  3. `packages/extension/src/css-read.ts:3`, `470-553`이 `CSSLayerBlockRule`·`CSSLayerStatementRule` 및 `@layer` 캐스케이드 순서를 계산하지 못하고, `packages/extension/src/export.ts:116-185`(`serializeChangesCss`)도 `@layer` 래핑이나 레이어 순서 선언 없이 평면 CSS 블록만 생성한다.
- **확정된 아키텍처 방향 및 경계 분리**:
  - **풀스택 지원(확정)**: DOMirror 코드베이스(`@domirror/shared`·`@domirror/extension`·`@domirror/server`)는 **관측·메타데이터·`@layer` 계산·내보내기 계층**을, 전역 스킬 `z_skill_domirror`는 **소스 반영·override 파일 생성/주입 정책 계층**을 담당하도록 경계를 명확히 분리한다.
  - **레이어 배치(확정)**: 프로젝트에 기존 `@layer` 선언이 감지되면 최후순위(최고 우선순위) 레이어(`domirror-override`)에 배치하고, `@layer` 미사용 프로젝트(또는 unlayered 외부 스타일 대상)는 전용 override CSS 파일을 생성해 엔트리 포인트 마지막에 import한다.
  - **트리거 분리(확정)**: 외부 라이브러리(`node_modules`) 출처 변경은 **자동 내부 CSS override**를 적용하고, 내부 디자인 시스템(`designSystem` 패턴) 변경은 **사용자 확인(HITL) 후** 적용한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- **DOMirror 코드베이스 (`@domirror/shared`, `@domirror/extension`, `@domirror/server`)**:
  1. 공유 타입·MCP 스키마 확장: 외부 라이브러리 출처(`origin` / `externalPackage`), 문서 내 `@layer` 선언 순서 및 대상 속성의 레이어 메타데이터(`cssContext`) 정의(`@domirror/shared`, `@domirror/server`).
  2. 외부 라이브러리 출처 감지 및 보존: `locate(el)`이 `inherited: true`를 반환하거나 `react-runtime.ts`가 `node_modules` 프레임을 폴백할 때도 `node_modules` 출처 메타데이터를 손실 없이 수집·전송(`content.ts`, `react-runtime.ts`, `change-log.ts`)해 서버 `withProtectionWarning`이 `reason: 'node_modules'`를 정확히 판정하도록 개선.
  3. CSS `@layer` 캐스케이드 계산: `css-read.ts`에서 `CSSLayerStatementRule`·`CSSLayerBlockRule`(중첩·익명·unlayered 포함) 순회 및 CSS Cascade Level 5 규칙(일반 선언: unlayered > 후순위 레이어 > 선순위 레이어 / `!important` 선언: 선순위 레이어 > 후순위 레이어 > unlayered)을 반영한 `before.authored` 판정 및 문서 `@layer` 순서 수집.
  4. `@layer` 인식 CSS 내보내기 및 프롬프트 보강: `export.ts`(`serializeChangesCss`, `serializeChangesJson`)와 `prompt.ts`에 외부 라이브러리 override 가이드 및 `@layer` 래핑/선언 순서 출력 지원.
  5. 문서 동기화: `README.md:333`, `345-346`의 `@layer` 미반영 안내 및 보호 영역/override 동작 설명 최신화.
- **전역 스킬 정책 (`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`)**:
  1. E-3(`before.authored === null`), E-4(`source.inherited === true`), E-10(`warning.code === 'protected-area'`)의 일괄 `skipped` 정책을 세분화해, 외부 라이브러리(`node_modules`) 자동 내부 CSS override 분기와 내부 디자인 시스템(`designSystem` 패턴) 사용자 확인(HITL) 분기를 명문화.
  2. MUI(Emotion unlayered `<style data-emotion>` vs MUI `enableCssLayer` `@layer mui`)·Tailwind(`@layer theme, base, components, utilities`) 등 외부 스타일 우선순위 충돌 대응 및 `@layer` 선언 순서/전용 override CSS import 규칙 정의.

### Out-of-scope
- `node_modules` 내 외부 라이브러리 원본 파일 직접 패치·수정(patch-package 등 포함).
- `@domirror/plugin`의 `node_modules` 변환/속성 주입 변경(`packages/plugin/src/paths.ts:17-27`, `packages/plugin/src/core.ts:34-41`의 `node_modules` 스킵 및 `data-domirror-protected` 기존 계약은 유지 — 변경 불필요 경계).
- 3D 레이어 뷰어 UI 개편(형제 intent `INT-20261202-132805`에서 독립 진행).
- 일반(비라이브러리·비보호) 프로젝트 컴포넌트의 기존 직접 소스 수정 흐름 및 모호 케이스 안전 `skipped` 기본값 변경.
- 대상 프로젝트의 빌드 설정(예: MUI `StyledEngineProvider enableCssLayer` 강제 활성화) 자동 개조.

## 3. 영향 시스템 · 모듈 · 데이터
### DOMirror 코드베이스 (관측 · 계산 · MCP 노출 계층)
| 패키지 / 파일 | 확인된 `경로:라인` (±0행 검증 완료) | 현재 상태 및 변경 역할 |
| :--- | :--- | :--- |
| `@domirror/shared` | `packages/shared/src/constants.ts:1-4` | `DOMIRROR_ATTR`, `DOMIRROR_COMPONENT_ATTR`, `DOMIRROR_DS_ATTR`, `DOMIRROR_PROTECTED_ATTR` 유지(재사용 자산: `docs/code-asset-index/COMPONENTS.md`) |
| `@domirror/shared` | `packages/shared/src/types.ts:59-87`, `89-93`, `95-100`, `102`, `140-173`, `204-214` | `StyleChange`, `ProtectedAreaWarning`, `PendingChange`, `StyleChangeInput`, `ComponentRuntimeInfo` — 외부 라이브러리 출처·`@layer` 컨텍스트 옵션 필드 확장 |
| `@domirror/extension` | `packages/extension/src/source-locator.ts:23-29`, `31-34`, `44-58`, `64-72` | `Located`, `LocatedComponent`, `locate`, `locateComponent` — `inherited`/`protected` 계약 유지 및 런타임 출처 결합 지점 확인 |
| `@domirror/extension` | `packages/extension/src/react-runtime.ts:32`, `60-63`, `150-178`, `249-269`, `277-302` | `NOISE_FRAME`, `WEBPACK_BUNDLE_FRAME`, `normalizeFile`(`node_modules` null), `ancestorSourceRef`, `describeRuntime`, `fallbackFrom` — `node_modules` 프레임 폐기 전 외부 패키지/경로 출처 메타 추출 |
| `@domirror/extension` | `packages/extension/src/content.ts:1268-1283`, `1718-1730` | `#resolveChangeSource`(`locate(el)` 성공 시 `runtime` 미조회 갭 해소 — `inherited: true`일 때 런타임 외부 출처 보조 조회), CSS 내보내기 호출부 |
| `@domirror/extension` | `packages/extension/src/change-log.ts:16-25`, `89-97` | `LocalChange`, `sendable()` — 서버 전송 시 외부 출처·`@layer` 메타데이터 보존 |
| `@domirror/extension` | `packages/extension/src/runtime-format.ts:50-57` | `runtimeChangeSource` — 외부 출처 필드 매핑 일관화 |
| `@domirror/extension` | `packages/extension/src/css-read.ts:3`, `11-14`, `19-27`, `158-162`, `165-172`, `373-467`, `442-444`, `470-522`, `509-512`, `525-545`, `548-553` | `@layer` 순서 미반영 주석 해소, `Declaration`·`outranks`·`pickAuthored`·`collectRulesForProperties`·`readPseudoStyles`·`readAuthoredMap`·`readBefore`에 `CSSLayerStatementRule`/`CSSLayerBlockRule` 순회 및 레이어 캐스케이드 비교 구현 |
| `@domirror/extension` | `packages/extension/src/export.ts:7-65`, `116-133`, `136-138`, `141-185` | `ExportMeta`·`ExportPayload`·`serializeChangesJson`·`escapeCssComment`·`serializeChangesCss` — `@layer` 순서 선언 및 최후순위 레이어 래핑 / unlayered 분리 출력 |
| `@domirror/extension` | `packages/extension/src/prompt.ts:60-73`, `156-264`, `313-316` | `componentLines`, `changesPrompt`, `buildPrompt` — 외부 라이브러리 출처 및 `@layer` 컨텍스트 안내 출력 |
| `@domirror/server` | `packages/server/src/schema.ts:84-91`, `93-110`, `112-114`, `116-120`, `122-127`, `219-234` | `ChangeSourceSchema`, `StyleChangeInputSchema`, `StyleChangeSchema`, `ProtectedAreaWarningSchema`, `PendingChangeSchema`, `PendingContentChangeSchema` — 공유 타입 확장분 Zod 스키마 동기화 |
| `@domirror/server` | `packages/server/src/protection.ts:3-17` | `PROTECTED_AREA_MESSAGE`, `withProtectionWarning` — `source.file`뿐 아니라 외부 출처 메타(`origin: 'node_modules'`) 기반으로 `reason: 'node_modules'` 정확 판정 및 override 안내 메시지 구분 |
| `@domirror/server` | `packages/server/src/mcp.ts:42-72`, `133-158` | `list_pending_changes`, `list_pending_content_changes` — 확장된 `warning`·외부 출처·`@layer` 컨텍스트 반환 |
| `@domirror/server` | `packages/server/src/path-resolver.ts:11-23`, `87-130`, `133-146` | `IGNORED_DIRS`, `resolveSourceFile`(`intent.md:46` 인용 `87-120` 포함 전체 `87-130`), `withResolvedPath` — 기존 동작 유지 및 `node_modules` 미탐색 계약 검증 |
| `@domirror/server` | `packages/server/src/store.ts:8-13` | `ChangeStore.upsert` — 확장 필드 무손실 저장 확인 |
| `@domirror/plugin` (무변경 경계) | `packages/plugin/src/paths.ts:17-27`, `packages/plugin/src/core.ts:12-23`, `26-31`, `34-41`, `packages/plugin/src/design-system.ts:41-55`, `packages/plugin/src/injectors/react.ts:145`, `packages/plugin/src/injectors/vue.ts:168` | 기존 `node_modules` 미주입(`toRelativeFile === null`) 및 `data-domirror-protected` 주입 계약 유지(회귀 테스트로 검증) |
| 문서 / 기존 테스트 | `README.md:333`, `345-346`, `packages/extension/test/css-tokens.test.ts:92`, `110` | `@layer` 지원 및 외부 라이브러리 override 동작 문서화, `@layer` mock 패턴 참조 |

### 전역 스킬 정책 (반영 · override 실행 계층)
| 파일 | 확인된 `경로:라인` (±0행 검증 완료) | 변경 역할 |
| :--- | :--- | :--- |
| `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md` | `21-23`, `28-35`, `44-49`, `55-64`, `68-80` | S3 대조 규칙·예외 처리 표(E-3/E-4/E-10)·보고 형식 개정: `node_modules` 자동 내부 CSS override vs `designSystem` 확인 후 적용 분기, `@layer`/unlayered 우선순위 충돌 전략 명문화 |

## 4. 기능 요구사항 (FR-n)
### A. DOMirror 코드베이스 (`@domirror/shared`, `@domirror/extension`, `@domirror/server`)
- **FR-1 (외부 라이브러리 출처 감지 및 보존)**:
  - `@domirror/extension`은 선택된 DOM 요소가 `node_modules` 외부 라이브러리 컴포넌트에서 렌더된 경우, 빌드 플러그인 사용 여부(`locate(el)`의 `inherited: true` 포함)와 무관하게 `react-runtime.ts`의 fiber/스택 정보로부터 외부 출처 메타(`origin: 'node_modules'`, 가능 시 `externalPackage`, 예: `@mui/material`)를 추출한다.
  - `change-log.ts`(`sendable`)은 서버 전송 페이로드에 외부 출처 메타를 유지하고, `packages/server/src/protection.ts`의 `withProtectionWarning`은 `source.file` 경로 패턴뿐 아니라 외부 출처 메타(`origin === 'node_modules'`)로도 `warning: { code: 'protected-area', reason: 'node_modules', ... }`를 생성한다.
  - 내부 디자인 시스템(`data-domirror-protected` / `designSystem` 패턴)은 기존대로 `reason: 'pattern'`으로 구분한다.
- **FR-2 (CSS `@layer` 선언 순서 수집 및 캐스케이드 정확 계산)**:
  - `packages/extension/src/css-read.ts`는 문서 내 모든 접근 가능한 스타일시트를 순회하며 `CSSLayerStatementRule`과 `CSSLayerBlockRule`(중첩 레이어 `a.b`, 익명 레이어 포함)을 문서 등장 순으로 정규화해 최상위/전체 레이어 우선순위 인덱스(`layerOrder: string[]`)를 산출한다.
  - `collectRulesForProperties` 및 `readPseudoStyles`는 `CSSLayerBlockRule` 내부 규칙을 재귀 순회하고, 각 `Declaration`에 레이어 정보(`layerName: string | null`, `layerRank: number`, `unlayered: boolean`)를 기록한다.
  - `outranks(a, b)`는 CSS Cascade Level 5 규격에 따라 다음 우선순위를 적용한다:
    1. `!important` 여부 분리: `!important`가 normal보다 항상 우선.
    2. **Normal 선언**: `unlayered` > 높은 `layerRank`(나중에 선언된 레이어) > 낮은 `layerRank`(먼저 선언된 레이어) > 높은 명시도(specificity) > 나중 소스 순서.
    3. **`!important` 선언**: 낮은 `layerRank`(먼저 선언된 레이어) > 높은 `layerRank`(나중에 선언된 레이어) > `unlayered` > 높은 명시도 > 나중 소스 순서.
  - `before.authored` 및 변경별 `cssContext`에 승리 규칙의 레이어 정보(`winningLayer: string | null`, `winningUnlayered: boolean`, `winningImportant: boolean`, `documentLayers: string[]`)를 포함해 노출한다.
- **FR-3 (`@layer` 인식 CSS 내보내기 및 프롬프트 출력)**:
  - `packages/extension/src/export.ts`의 `serializeChangesCss`는 변경 목록에 `@layer` 컨텍스트가 존재할 때:
    - 문서에 기존 `@layer`가 존재하고 대상 변경이 layered 규칙(또는 `@layer` 기반 override 대상)이면, 최상단에 `@layer <existing-layers>, domirror-override;` 순서 선언(필요 시)과 `@layer domirror-override { ... }` 래핑 블록을 생성한다.
    - 문서에 `@layer`가 없거나 대상 속성의 승리 규칙이 unlayered(예: Emotion `<style data-emotion>`)인 변경은 `@layer` 밖에 별도 unlayered override 블록(설명 주석 포함)으로 분리 출력한다.
  - `serializeChangesJson`과 `packages/extension/src/prompt.ts`(`changesPrompt`, `buildPrompt`)는 외부 라이브러리 출처(`origin`, `externalPackage`)와 `@layer` 컨텍스트(`documentLayers`, `winningLayer`, `winningUnlayered`)를 누락 없이 포함한다.
- **FR-4 (MCP 스키마·응답 확장 및 하위 호환)**:
  - `packages/shared/src/types.ts`와 `packages/server/src/schema.ts`에 신규 필드를 모두 **선택적(optional)**으로 추가해 기존 클라이언트/익스텐션 버전과 100% 하위 호환을 유지한다.
  - `list_pending_changes`는 `warning`(`reason: 'node_modules' | 'pattern'`)과 `cssContext`·`source.origin`을 그대로 반환하고, `reason: 'node_modules'` 메시지는 원본 수정 금지 + 내부 CSS override 권장 취지를 명확히 전달한다.

### B. 전역 스킬 정책 (`z_skill_domirror`)
- **FR-5 (외부 라이브러리 vs 내부 디자인 시스템 분기 정책)**:
  - `z_skill_domirror` S3 대조 및 예외 처리(E-3, E-4, E-10)를 다음 3갈래로 명확히 분기한다:
    1. **외부 라이브러리 (`warning.reason === 'node_modules'` 또는 `source.origin === 'node_modules'`)**: `node_modules` 원본 파일 수정은 금지하고, **자동으로 프로젝트 내부 CSS override를 생성·적용**한다(E-3 `before.authored === null`·E-4 `source.inherited === true`가 외부 라이브러리에서 기인한 경우에도 무조건 `skipped`하지 않고 내부 override 경로로 처리).
    2. **내부 디자인 시스템 (`warning.reason === 'pattern'`)**: 자동 수정하지 않고 **사용자 확인(HITL) 후** 승인된 방식(직접 수정 또는 내부 override)으로 적용한다. 미승인/거부 시 `skipped` 유지.
    3. **일반(비보호) 모호 케이스**: 외부 라이브러리 출처가 아닌 순수 E-3(실제 소스 대조 불가)·E-4(상속 위치 불명확)·E-5·E-9는 기존 안전 기본값(`skipped`)을 유지한다.
- **FR-6 (CSS `@layer` 및 외부 스타일 우선순위 충돌 전략)**:
  - `z_skill_domirror`가 외부 라이브러리 내부 override CSS를 생성·주입할 때 대상 프로젝트의 스타일 스택을 판별해 아래 전략을 적용한다:
    1. **기존 `@layer` 감지 + 대상 속성이 layered인 경우 (예: Tailwind v4 `@layer theme, base, components, utilities`, MUI `enableCssLayer` `@layer mui`)**:
       - 기존 `@layer` 선언 순서를 확인해 최후순위(최고 우선순위) 커스텀 레이어 `domirror-override`를 배치한다(예: 글로벌 엔트리 CSS 최상단 `@layer ..., domirror-override;` 선언 후 `@layer domirror-override { ... }`에 규칙 작성).
    2. **기존 `@layer` 미사용 프로젝트인 경우**:
       - 전용 override CSS 파일(프로젝트 스타일 관례 경로, 예: `src/styles/domirror-overrides.css`)을 생성·갱신하고 앱 엔트리 포인트의 **마지막**에 `import`한다(라이브러리 CSS/스타일 import 이후).
    3. **대상 속성이 unlayered 외부 스타일(예: 기본 MUI Emotion `<style data-emotion>`의 런타임 삽입 스타일)에 의해 승리한 경우**:
       - CSS Cascade Level 5상 `@layer` 내부 규칙은 unlayered normal 선언을 이길 수 없으므로, `@layer`로 감싸지 않고 **전용 unlayered override CSS 파일(엔트리 마지막 import)**에 배치한다.
       - Emotion `<style data-emotion>`이 런타임에 `<head>` 말미에 삽입되어 소스 순서에서 이길 수 있으므로, 안전한 명시도 보강(예: 프로젝트 래퍼 스코프 셀렉터 또는 클래스 반복 `.MuiButton-root.MuiButton-root`)을 우선 적용하고 `!important`는 불가피한 경우(대상 승리 규칙이 `!important`인 경우 등)에만 제한적으로 사용한다.
    4. **`!important` 충돌 규칙**: 대상 승리 규칙이 `@layer` 내부 `!important`인 경우, 최후순위 레이어의 `!important`보다 선순위 레이어의 `!important`가 이기는 CSS 역전 규칙을 고려해 unlayered `!important`가 아닌 선순위 레이어 또는 타겟 스코프 인라인/override 전략을 안내·적용한다.
  - 반영 완료된 내부 override 변경 항목은 `code-tester` 검증 통과 후 `mark_changes_applied`로 처리하고, 보고 형식에 `applied (override)` 구분과 생성·수정한 override 파일·레이어명을 명시한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (외부 런타임 의존성 0 유지)**: `@domirror/extension`은 외부 런타임 의존성 0 제약을 엄격히 유지한다(표준 DOM CSSOM API `CSSLayerBlockRule`, `CSSLayerStatementRule`, `CSSGroupingRule`만 사용).
- **NFR-2 (하위 호환성)**: 기존 `StyleChangeInput`, `PendingChange`, `ExportPayload` 소비자 및 플러그인(`@domirror/plugin`)의 기존 동작·속성 계약을 깨지 않는다. 신규 필드는 모두 optional이다.
- **NFR-3 (보안·불변 계약)**: `node_modules` 내 외부 라이브러리 원본 파일은 어떠한 경우에도 수정하지 않는다. 일반 컴포넌트의 기존 직접 수정 및 모호 케이스 안전 `skipped` 기본값을 훼손하지 않는다.
- **NFR-4 (성능 및 크로스오리진 안전성)**: `css-read.ts`의 `@layer` 순회는 기존 스타일시트 1회 패스 내에서 수행하며, cross-origin `cssRules` 접근 시 발생하는 `SecurityError`를 기존과 동일하게 안전 무시한다.
- **NFR-5 (환경 및 품질 게이트)**:
  - `intent.md:50` 환경 원문: `DOMirror 모노레포 v0.1.84 (Node >=22.12, pnpm@10.26.1, TypeScript 7.0.2, Vite 8.3.8, Vitest 5.1.0, oxlint 1.93.0, @domirror/extension 외부 런타임 의존성 0)` (실측 루트 `package.json:3` 현재 버전: `"0.1.85"`).
  - 모든 변경은 `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `oxlint .`, `vitest run`, `pnpm -r build` 전부 Exit 0을 통과해야 한다.

## 6. 인터페이스 · 데이터 스키마
> 구분: 기존 타입/스키마는 **확정(실존)**, 신규 추가 필드는 **초안(구현 시 `zAgent-code-planner` 확정)**.

### 6.1 공유 타입 (`packages/shared/src/types.ts`) — 초안
```ts
// 기존 ChangeSource(확정) 확장 — 모두 optional로 하위 호환 유지
export interface ChangeSource {
  file: string;
  line: number;
  column?: number;
  inherited?: boolean;
  protected?: boolean;
  // [신규 초안] 외부 라이브러리 출처 메타
  origin?: 'project' | 'node_modules';
  externalPackage?: string; // 예: '@mui/material', 'antd'
}

// [신규 초안] 변경 대상 요소의 CSS @layer 컨텍스트
export interface CssLayerContext {
  documentLayers: string[];       // 문서에서 감지된 최상위 @layer 선언 순서 (우선순위 오름차순)
  winningLayer: string | null;    // 대표/속성별 승리 규칙의 레이어명 (unlayered면 null)
  winningUnlayered: boolean;      // 승리 규칙이 unlayered인지 여부 (Emotion 등 판별용)
  winningImportant?: boolean;     // 승리 규칙에 !important 포함 여부
}
```
- `StyleChange` (`packages/shared/src/types.ts:59-87`): `cssContext?: CssLayerContext` (또는 속성별 레이어 정보를 `BeforeValue`에 optional로 추가: `layer?: string | null`, `unlayered?: boolean`, `important?: boolean`).
- `ProtectedAreaWarning` (`packages/shared/src/types.ts:89-93`, 확정):
  ```ts
  export interface ProtectedAreaWarning {
    code: 'protected-area';
    reason: 'pattern' | 'node_modules';
    message: string;
  }
  ```
  - `reason: 'node_modules'`와 `reason: 'pattern'`의 기존 유니온 타입은 유지하고, `packages/server/src/protection.ts:3-17`에서 `reason`별 메시지를 구분한다(`node_modules`: 원본 수정 금지 + 내부 CSS `@layer`/override 적용 안내 / `pattern`: 내부 디자인 시스템 — 사용자 확인 후 적용 안내).

### 6.2 서버 Zod 스키마 (`packages/server/src/schema.ts`) — 초안
- `ChangeSourceSchema` (`packages/server/src/schema.ts:84-91`): `origin: z.enum(['project', 'node_modules']).optional()`, `externalPackage: z.string().optional()` 추가.
- `CssLayerContextSchema` 신설 및 `StyleChangeInputSchema` (`93-110`), `StyleChangeSchema` (`112-114`)에 `cssContext: CssLayerContextSchema.optional()` 추가.
- `BeforeValue` 스키마에 `layer: z.string().nullable().optional()`, `unlayered: z.boolean().optional()`, `important: z.boolean().optional()` optional 추가.

### 6.3 `@domirror/extension` CSS Export 규약 (`packages/extension/src/export.ts`) — 초안
- **기존 `@layer` 존재 + layered 대상**:
  ```css
  /* DOMirror overrides — @layer order */
  @layer theme, base, components, utilities, mui, domirror-override;

  @layer domirror-override {
    /* source: @mui/material (node_modules) — internal override */
    .MuiButton-root {
      background-color: #2563eb;
    }
  }
  ```
- **기존 `@layer` 없음 또는 unlayered 승리 대상(예: Emotion `<style data-emotion>`)**:
  ```css
  /* DOMirror overrides — unlayered (import last in entry; target won by unlayered rule) */
  .MuiButton-root.MuiButton-root {
    background-color: #2563eb;
  }
  ```

### 6.4 `z_skill_domirror` 반영 결정 매트릭스 (`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`) — 초안
| 조건 | 처리 정책 | `mark_changes_applied` |
| :--- | :--- | :--- |
| 일반 컴포넌트 (정상 소스 대조) | 기존 직접 소스 수정 | 검증 통과 시 반영 |
| 외부 라이브러리 (`warning.reason === 'node_modules'` 또는 `source.origin === 'node_modules'`) | **자동 내부 CSS override** (원본 `node_modules` 수정 금지; 기존 `@layer` 최후순위 `domirror-override` 또는 unlayered 전용 파일 엔트리 마지막 import) | 검증 통과 시 반영 (`applied (override)`) |
| 내부 디자인 시스템 (`warning.reason === 'pattern'`) | **사용자 확인(HITL) 후** 승인 시 적용(미승인 시 `skipped`) | 승인+검증 통과 시 반영 |
| 기타 E-3/E-4/E-5/E-9 (비라이브러리 모호 케이스) | 기존 안전 기본값 `skipped` 유지 | 미호출 |

## 7. 예외 · 엣지 케이스
1. **기본 MUI Emotion (unlayered `<style data-emotion>` 런타임 삽입)**:
   - `@layer domirror-override` 안에 작성하면 CSS 명세상 unlayered 스타일에 무조건 패배한다. `winningUnlayered: true`를 감지해 unlayered 전용 override 파일(엔트리 마지막 import) + 안전한 명시도 보강으로 처리한다.
2. **MUI `enableCssLayer: true` + Tailwind v4 혼용**:
   - 문서 내 `@layer theme, base, components, utilities, mui;` 순서가 이미 선언된 경우, `domirror-override`를 반드시 기존 레이어 목록의 **맨 뒤**에 선언해야 한다.
3. **`!important` 선언의 `@layer` 역전 규칙**:
   - CSS Cascade Level 5에서 `!important`는 레이어 우선순위가 역전된다(먼저 선언된 레이어의 `!important`가 나중 레이어의 `!important`를 이김). `css-read.ts`의 `outranks`가 이를 정확히 반영해야 하며, `z_skill_domirror`는 외부 라이브러리가 `!important`를 쓰는 경우 이를 감지해 경고 또는 대응 전략을 적용한다.
4. **중첩 `@layer`(`@layer a.b`, `@layer a { @layer b {} }`) 및 익명 `@layer { ... }`**:
   - 각 익명 레이어는 고유 내부 키(예: `__anon_0`, `__anon_1`)로 독립 순위를 부여하고, 중첩 레이어는 부모 레이어 하위 순서로 정규화해 `outranks`에서 일관되게 비교한다.
5. **빌드 플러그인 사용 중 외부 라이브러리 요소 클릭 (`inherited: true, protected: false`)**:
   - 프로젝트 컴포넌트가 `<Button>`(MUI)을 감싸고 있어 `locate(el)`이 부모의 `data-domirror`를 상속할 때, `content.ts`가 `describeRuntime(el)`을 보조 조회해 실제 요소가 `node_modules` 출처임을 놓치지 않아야 한다.
6. **React가 아닌 프레임워크(Vue 등) 또는 런타임 정보 부재**:
   - React fiber가 없어도 클래스명/스타일시트 출처 등 런타임 없는 환경에서 예외를 던지지 않고 기존 `locate(el)` 결과로 안전 폴백한다(외부 출처 미확정 시 기존 안전 `skipped` 유지).
7. **Cross-origin 스타일시트 (`SecurityError`) 및 jsdom/테스트 환경의 `CSSLayerBlockRule` 미정의**:
   - `typeof CSSLayerBlockRule !== 'undefined'` 가드 또는 `rule.type` / `'name' in rule` / `'nameList' in rule` 덕 타이핑 병행으로 구형 브라우저 및 Vitest/jsdom 환경(실제 `packages/extension/test/css-tokens.test.ts:110` mock 패턴 호환)에서 안전하게 동작한다.
8. **내부 디자인 시스템과 외부 라이브러리 경계 혼동 금지**:
   - `designSystem` 패턴으로 보호된 프로젝트 내부 컴포넌트(`reason: 'pattern'`)는 절대 자동 수정하지 않고 반드시 사용자 확인을 거친다.

## 8. 수용 기준 (AC-n)
- **AC-1 (외부 라이브러리 출처 End-to-End 감지)**:
  - `node_modules` 컴포넌트(예: `@mui/material`) 요소에 대해 플러그인 유무(`inherited: true` 포함)와 무관하게 `StyleChangeInput`에 `source.origin === 'node_modules'`(가능 시 `externalPackage`)가 포함되고, 서버 `list_pending_changes`가 `warning: { code: 'protected-area', reason: 'node_modules', ... }`를 반환함이 단위/통합 테스트로 입증된다.
- **AC-2 (내부 디자인 시스템 구분 유지)**:
  - `data-domirror-protected` / `designSystem` 패턴 요소는 기존과 동일하게 `warning.reason === 'pattern'`으로 판정되며 `reason: 'node_modules'`와 혼동되지 않음이 테스트로 입증된다.
- **AC-3 (`@layer` 캐스케이드 정확성)**:
  - `css-read.ts` 단위 테스트에서 ① `@layer a, b;` 선언 순서 ② `CSSLayerBlockRule` 중첩·익명 레이어 ③ unlayered vs layered normal 우선순위 ④ `!important` 레이어 역전 우선순위 ⑤ `documentLayers`·`winningLayer`·`winningUnlayered` 반환이 모두 통과한다.
- **AC-4 (`@layer` 인식 CSS 내보내기 및 프롬프트)**:
  - `export.ts` 단위 테스트에서 ① 기존 `@layer` 존재 + layered 대상 → `@layer ..., domirror-override;` 및 `@layer domirror-override { ... }` 출력 ② `@layer` 미존재 또는 `winningUnlayered: true` 대상 → unlayered override 블록 분리 출력 ③ `prompt.ts`에 외부 출처·`@layer` 정보 포함이 검증된다.
- **AC-5 (`z_skill_domirror` 정책 및 경계 정합성)**:
  - `/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`에 ① `node_modules` 자동 내부 CSS override(원본 수정 금지) ② `designSystem` 패턴 확인 후 적용 ③ 기존 `@layer` 최후순위 vs 미사용/unlayered 전용 파일 엔트리 마지막 import 전략(MUI Emotion·Tailwind 포함) ④ 일반 모호 케이스 안전 `skipped` 유지가 명확히 기술되고 기존 S1~S6·보고 형식과 충돌이 없다.
- **AC-6 (품질 게이트·제약 준수)**:
  - `@domirror/extension`의 `package.json` `dependencies`가 비어 있음(외부 런타임 의존성 0)을 유지하고, `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `oxlint .`, `vitest run`, `pnpm -r build`가 모두 Exit 0으로 통과하며, `README.md`의 `@layer` 안내가 최신화된다.

## 9. 가정과 리스크
### 확정 결정 (D-n 및 `intent.md` 확정 답변)
- **D-01**: 분해 — 그룹 1/2: 외부 라이브러리(MUI 등) CSS `@layer` 내부 override 적용 분리, 근거: ① 독립 결과·② 단독 완료 가능·③ 영향 경계 분리·④ 의존 0·⑤ AC 독립 검증 / 폐기 대안: 3D 뷰어 UI 개편(`INT-20261202-132805`)과 단일 intent 묶음.
- **확정 답변 1 (적용 범위)**: 풀스택 지원 (스킬 `z_skill_domirror` + `@domirror/extension` + `@domirror/server` + 공유 타입 `@domirror/shared`).
- **확정 답변 2 (`@layer` 네이밍·배치)**: 기존 `@layer` 감지 후 최후순위(최고 우선순위) 레이어 배치(`@layer` 미사용 프로젝트는 전용 override CSS 파일을 엔트리 마지막에 import).
- **확정 답변 3 (적용 트리거)**: 외부 라이브러리(`node_modules`)는 자동 내부 override, 내부 디자인 시스템(`designSystem` 패턴)은 확인 후 적용.

### 주요 가정 및 리스크
- **가정**: 대상 프로젝트가 React가 아닌 경우에도 CSS `@layer` 판정 및 `export.ts` 동작은 정상 작동하며, 외부 라이브러리 자동 감지는 `source.file`에 `node_modules` 포함 또는 React fiber 기반 `react-runtime.ts` 감지를 우선 지원한다.
- **리스크 1 (Emotion unlayered 런타임 삽입)**: 기본 MUI(Emotion)는 `<style data-emotion>`을 런타임에 `<head>` 끝에 삽입하므로 unlayered override 파일도 명시도가 동일하면 패배할 수 있다 → 완화: `winningUnlayered` 감지와 명시도 보강 전략(래퍼/클래스 반복)을 `export.ts`와 `z_skill_domirror`에 명시.
- **리스크 2 (Vitest/jsdom CSSOM 구현 차이)**: jsdom이 `CSSLayerBlockRule`/`CSSLayerStatementRule` 전역 생성자를 미지원할 수 있다 → 완화: 덕 타이핑 가드와 단위 테스트 mock(`packages/extension/test/css-tokens.test.ts:110` 패턴) 활용.
- **리스크 3 (전역 스킬 파일 위치)**: `z_skill_domirror`는 저장소 외부 전역 경로(`/Users/dev-juhee/.gemini/config/skills/z_skill_domirror/SKILL.md`)에 위치하므로 git diff(저장소 내)와 별도로 변경 확인 및 백업/롤백 고려 필요.
- **버전 표기 차이 기록**: `intent.md:50` 원문은 `v0.1.84`이나 현재 실측 루트 `package.json:3`은 `"0.1.85"`이다(구현·검증 시 현재 저장소 `0.1.85` 기준).

### 맥락 인벤토리 11범주 인계 대조표
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` (`intent.md:31`) | §1 (원 요구·출처) | §2 (Step 1~6 전체 범위) | 통과 |
| ② 문제·영향 | `## 문제` (`intent.md:13-15`) | §1·§2 (skipped 갭·@layer 미반영) | §5 (핵심 리스크·파급) | 통과 |
| ③ 제안 결과 | `## 제안 결과` (`intent.md:17-19`) | §4 (FR-1~FR-6)·§8 (AC-1~AC-6) | §3 (T-01 → Step 1~6 매핑) | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` (`intent.md:21-23`, `33-48`) | §3 (전 경로 ±0행 대조표) | §2 (Step별 대상 파일 명시) | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (`intent.md:25-28`) | §5 (NFR-1~NFR-5)·§7 (예외 6~8) | §5 (불변 계약 보호·롤백) | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:` (`intent.md:32`) + `## 미해결 질문` 확정 답변 3건 (`55-57`) | §9 (확정 결정 목록) | §5 (경계·의사결정 고정) | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (`intent.md:49`) | §2 (Out-of-scope) | §5 (무변경 경계·형제 intent 분리) | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01:` 폐기 대안 + 확정 답변 3건 (`intent.md:32`, `55-57`) | §6 (스키마·매트릭스)·§7 (충돌 전략) | §5 (Emotion/Tailwind 충돌 완화) | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (`intent.md:50`, 실측 `package.json:3` `0.1.85` 병기) | §5 (NFR-5)·§9 (버전 차이 기록) | §2·§4 (빌드·테스트·린트·타입체크 명령) | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문` (`intent.md:54-57`, 전항 `[x]` 확정)·`## 제약` | §9 (가정·리스크)·§10 (미해결 0건) | §5 (가정 및 검증 위험) | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (`intent.md:51`) + `- 관련 intent:` (`52`) | §1 (경계 분리)·§9 (모의 독해 판정) | §3·§6 (실행 흐름 Mermaid) | 통과 |

- **새 세션 모의 독해 판정**: 통과 — 본 `spec.md`와 `plan.md`만으로 새 세션이 `z_skill_domirror` 정책 변경과 DOMirror(`@domirror/shared`·`@domirror/extension`·`@domirror/server`) 코드 변경 경계, MUI/Tailwind `@layer` 충돌 전략, 정확한 파일·라인 및 검증 명령을 추가 질문 없이 즉시 실행할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
