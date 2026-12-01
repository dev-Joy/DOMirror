# Spec: 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기
- Intent: [INT-025](intent.md) | Status: planned | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:36:12+09:00

## 1. 개요
- **배경 및 문제**: DOMirror 익스텐션에서 여러 스타일·콘텐츠 변경을 적용한 뒤 원래 화면과 비교하려면 "전체 되돌리기"(`panel.ts:700`, `content.ts:1431-1440`)로 내역을 삭제해야 하므로 변경 내역을 유지한 채 원본↔변경 화면을 왕복 비교할 수 없다. 또한 변경 내역을 외부로 꺼내는 수단이 클립보드 프롬프트 복사(`content.ts:572-594`, `prompt.ts:142-232`)뿐이어서 작업을 파일로 보관·공유하거나 MCP 없이 타 도구로 전달하기 어렵다.
- **원 요구·출처**: `"https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?"` — 비교 후 사용자가 선택(⑥ 미리보기 토글·내보내기). 출처: `designmode.app` Changes 탭 `"View Original / View Changes"`, `Export JSON·CSS(Alt+X)`.
- **목표**:
  1. 변경 내역을 유지한 채 패널 버튼 하나로 모든 스타일·콘텐츠(텍스트·삭제) 미리보기를 일시 해제("원본 보기")하고 다시 적용("변경 보기")한다.
  2. 현재 변경 내역(스타일·콘텐츠)을 확정된 두 형식—**JSON**(스타일·콘텐츠 원본 레코드)과 **CSS**(셀렉터별 선언 블록, 텍스트·삭제 변경은 주석)—으로 브라우저 기본 `Blob` 다운로드로 저장한다.
  3. 기존 전송(`onSend`)·반영 확인(`onVerify`)·클립보드 복사(`onCopy`)·되돌리기 흐름 및 `@domirror/shared`·서버·MCP 계약에 영향을 주지 않는다.
- **인계 맥락**: `intent.md`의 내보내기 형식 미해결 질문은 `③ JSON(스타일·콘텐츠 원본 레코드)+CSS(셀렉터별 선언 블록, 텍스트·삭제 변경은 주석) 둘 다`로 확정됨(2026-12-01). 콘텐츠 삭제 미리보기의 `suspendRemove`/`reapplyAllRemoved`(INT-019) 재사용 대조 결과를 §3·§4·§6에 반영한다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- 스타일 미리보기 일시 해제/재적용 API 신설(`AppliedStyles`, `EditTracker`)
- 텍스트·삭제 콘텐츠 미리보기 일괄 일시 해제/재적용 API 확장(`ContentPreviewer`, `ContentEditTracker`, INT-019 `suspendRemove`/`reapplyAllRemoved` 재사용 포함)
- Changes 패널 헤더에 원본↔변경 일괄 토글 버튼 및 JSON/CSS 파일 내보내기 버튼 추가(`panel.ts`, `content.ts`)
- 변경 내역 JSON·CSS 직렬화 및 브라우저 기본 `Blob` 다운로드 유틸리티 신설(`packages/extension/src/export.ts`)
- 단위 테스트 추가/갱신(`applier.test.ts`, `edit-tracker.test.ts`, `content-preview.test.ts`, `export.test.ts`) 및 `README.md` 사용법 갱신

### Out-of-scope
- 내보낸 파일 다시 가져오기(import)
- Tailwind·SCSS·JSX 등 타 스타일 프레임워크 형식 변환
- 개별 변경 항목 단위 토글(일괄 토글만 지원)
- 서버(`packages/server`)·MCP·`@domirror/shared` 계약 변경 및 `manifest.json` 권한 추가
- 전역 단축키(예: `Alt+X`) 바인딩(원 요구 출처 참고 사항이나 본 intent 제안 결과는 패널 버튼 기준이며, 전역 `keydown`은 `content.ts`에 0건이므로 범위 밖으로 둔다)

### 전제
- 변경 미리보기는 인라인 `!important` 스타일(`applier.ts:37-44`)과 콘텐츠 미리보기(`content-preview.ts:124-297`)로 적용돼 있다.
- 관련 intent(`INT-022`, `INT-023`, `INT-024`, `INT-026`)와는 우선순위 `P2`로 분리되어 독립 구현·검증된다(`D-01`).

## 3. 영향 시스템 · 모듈 · 데이터
> 아래 모든 `경로:라인`은 기준 HEAD `69e3e26`에서 ±0행 실측 검증한 값이다. (`intent.md` 구 인용 `edit-tracker.ts:29-40` → 실측 `:29-35`, `:38-42`; `content-preview.ts:327-337` → 실측 `:327-333`, `:335-339`, `:212-220`, `:372-374`; `content.ts:570-597` → 실측 `:572-594`, `:597`은 `sendComments`.)

| 구분 | 경로:라인 | 역할 및 변경·재사용 요약 |
| :--- | :--- | :--- |
| 스타일 적용 | `packages/extension/src/applier.ts:52-57`, `:59-63`, `:66-73`, `:78-219`, `:166-189` | `ElementState` (`:52-57`)에 `after: string` 보관 추가. `AppliedStyles` (`:78-219`)에 `suspendPreview()`/`resumePreview()` 신설. `releaseSent(read)` (`:166-189`)는 `#sent`를 1회성으로 비우며(`:168`) `#byKey`를 건드리지 않으므로 토글에 직접 재사용 불가 |
| 스타일 추적 | `packages/extension/src/edit-tracker.ts:12-83`, `:29-35`, `:38-42` | `EditTracker`에 `suspendPreview()`/`resumePreview()` 위임 메서드 추가(`revert` `:29-35`, `revertAll` `:38-42`, `restoreAll` `:80`) |
| 콘텐츠 미리보기 | `packages/extension/src/content-preview.ts:110-117`, `:124-130`, `:191-196`, `:202-206`, `:212-220`, `:303-379`, `:372-374` | **INT-019 재사용 대조**: `suspendRemove(el)` (`:191-196`)는 `#removedElements` 유지한 채 `display` 복원 → 일괄 해제 재사용 가능; `reapplyAllRemoved()` (`:212-220`, 래퍼 `:372-374`)는 CSS 재적용 후 호출 시 `state.prev` 갱신하며 `display: none !important` 복원 → 일괄 재적용 재사용 가능. `TextElementState` (`:110-113`)에 `after: string` 추가 및 텍스트 일시 해제/재적용(`suspendText`/`resumeText` 또는 `suspendAll`/`resumeAll`) 신설 |
| 내보내기(신규) | `packages/extension/src/export.ts` (신규) | 변경 내역 JSON·CSS 직렬화 순수 함수 + `Blob`·`URL.createObjectURL`·`URL.revokeObjectURL` 파일 다운로드 헬퍼 (`packages/extension/src/` 내 기존 사용 0건) |
| 패널 UI | `packages/extension/src/panel.ts:341-356`, `:667-680`, `:683-758`, `:700` | `ChangesHandlers` (`:667-671`), `renderChanges` (`:683-689`), `.changes .head` (`:342`, `:698-700`, `"전체 되돌리기"` `:700`), `button()` (`:673-680`) 확장: 토글 버튼·JSON/CSS 내보내기 버튼 배치 및 disabled 상태 반영 |
| 세션·진입점 | `packages/extension/src/content.ts:482-546`, `:550-567`, `:572-594`, `:746`, `:1144-1151`, `:1236-1251`, `:1431-1440`, `:1443-1458`, `:1520-1532`, `:1834-1857` | `EditSession`에 `#previewSuspended` 상태, `#togglePreview()`, `#exportChanges(format)` 추가 및 `#renderChanges` (`:1520-1532`) 바인딩. E-7 순서(`:1248-1250`, `:1436-1439`) 준수, `onSend` (`:482-546`)·`onVerify` (`:550-567`)·`onCopy` (`:572-594`)·`dispose` (`:1236-1251`) 정합성 유지 |
| 참고(무변경) | `packages/extension/src/change-log.ts:9-18`, `content-log.ts:27-29`, `prompt.ts:27-33`, `:142-232`, `:254-268` | `LocalChange`, `LocalContentChange` 필드 참조. `props` (`change-log.ts:14`, `content.ts:746`, `prompt.ts:263`)는 메모리 전용으로 내보내기 비노출 |
| 빌드·권한(무변경) | `packages/extension/manifest.json:7`, `packages/extension/build.mjs:9-14`, `docs/code-asset-index/COMPONENTS.md:1-60` | `permissions: ["activeTab", "scripting", "storage"]` 추가 불필요. `build.mjs` IIFE 번들 엔트리 3개(`content.ts`, `service-worker.ts`, `page-bridge.ts`) 변경 불필요. `COMPONENTS.md`에 익스텐션 공통 UI 자산 없음(25건 중 `Card` 1건 + `packages/shared/src` 24건) |
| 테스트·문서 | `packages/extension/test/{applier,edit-tracker,content-preview,export}.test.ts`, `README.md:261-287`, `:330-352` | 단위 테스트 보강/신설 및 `README.md` 사용법·수동 체크리스트 갱신 |

## 4. 기능 요구사항 (FR-n)
- **FR-1 (미리보기 일괄 일시 해제·재적용 코어)**:
  - `AppliedStyles`는 `ElementState`에 현재 적용값 `after: string`을 함께 기록하고, `#byKey`·`#originals`·`#hadStyleAttribute`를 유지한 채 인라인 스타일을 일괄 원복(`suspendPreview()`) 및 재적용(`resumePreview()`)할 수 있어야 한다.
  - `ContentPreviewer`는 `TextElementState`에 `after: string`을 함께 기록하고, `#textByKey`·`#removeByKey`·`#removedElements`를 유지한 채 텍스트 노드 복원/재적용 및 기존 `suspendRemove(el)`(`content-preview.ts:191-196`)·`reapplyAllRemoved()`(`content-preview.ts:212-220`)를 재사용해 삭제 숨김을 일괄 해제/재적용할 수 있어야 한다.
  - `EditSession`의 일괄 전환은 **E-7 순서 불변식**(`content.ts:1248-1250`, `:1436-1439`)을 강제한다:
    - **원본 보기(일시 해제)**: ① 콘텐츠 삭제 숨김 해제(`suspendRemove`) 및 텍스트 원복 → ② 스타일 인라인 해제(`suspendPreview`).
    - **변경 보기(재적용)**: ① 스타일 인라인 재적용(`resumePreview`) → ② 텍스트 재적용 및 콘텐츠 삭제 숨김 재적용(`reapplyAllRemoved`, `state.prev` 갱신 포함).
- **FR-2 (패널 원본↔변경 토글 UI)**:
  - `renderChanges`(`panel.ts:683-758`) 헤더(`.changes .head`, `:698-700`)에 일괄 토글 버튼을 추가한다.
  - 기본(변경 보기) 상태 라벨은 `"원본 보기"`, 일시 해제(원본 보기) 상태 라벨은 `"변경 보기"`로 표시하며, 시각적 활성 상태(예: `aria-pressed="true"` 및 구분 스타일)를 제공한다.
  - 미전송 변경(스타일 + 콘텐츠)이 0건이면 토글 버튼을 `disabled` 처리한다.
- **FR-3 (변경 내역 JSON 직렬화)**:
  - 현재 미전송 스타일 변경(`LocalChange[]`)과 콘텐츠 변경(`LocalContentChange[]`)을 구조화된 JSON 문자열(UTF-8, 2-space indent)로 직렬화한다.
  - 최상위 메타(`schemaVersion`, `exportedAt`, `pageUrl`, `summary: { styleCount, contentCount }`)와 `styles`·`contents` 원본 레코드 배열을 포함한다.
  - 메모리 전용 `props`(`change-log.ts:14`, `content.ts:746`)는 직렬화 대상에서 제외(비노출)한다.
- **FR-4 (변경 내역 CSS 직렬화)**:
  - 스타일 변경을 `selectorHint` 기준으로 그룹화하여 유효한 CSS 선언 블록(`selectorHint {\n  property: after;\n}`)으로 출력한다. 동일 셀렉터 내 선언은 기록 순서를 유지한다.
  - 콘텐츠 변경(텍스트 수정·요소 삭제)은 CSS 문법을 깨뜨리지 않는 주석 블록(`/* ... */`, 본문 내 `*/`는 `*\/` 이스케이프)으로 함께 출력해 변경 맥락을 보존한다.
  - 상단에 생성 시각과 `pageUrl`을 CSS 주석 헤더로 포함한다.
- **FR-5 (브라우저 기본 `Blob` 파일 다운로드 및 패널 Export UI)**:
  - `renderChanges` 헤더(`.changes .head`)에 `"JSON"`·`"CSS"`(또는 `"내보내기 JSON"`·`"내보내기 CSS"`) 다운로드 버튼을 배치하고, 변경이 0건이면 `disabled` 처리한다.
  - 클릭 시 `new Blob([content], { type })` → `URL.createObjectURL(blob)` → 임시 `<a download="domirror-changes-YYYYMMDD-HHmmss.{json|css}">` 클릭 → DOM 제거 및 `URL.revokeObjectURL(url)` 순서로 외부 의존성 없이 파일을 저장한다.
- **FR-6 (기존 흐름·라이프사이클 정합성)**:
  - 토글·내보내기 수행은 기존 `onSend`(`content.ts:482-546`)·`onVerify`(`content.ts:550-567`)·`onCopy`(`content.ts:572-594`)·`#revert`(`:1406-1418`)·`#revertContent`(`:1420-1429`)·`#revertAll`(`:1431-1440`) 흐름을 깨뜨리지 않는다.
  - 전체 되돌리기(`#revertAll`) 또는 마지막 변경 항목 개별 되돌리기로 변경 건수가 0이 되면 `#previewSuspended` 상태를 `false`로 초기화한다.
  - 익스텐션 비활성화(`deactivate()` `:1834-1857` → `session.dispose()` `:1236-1251`) 시 `previewSuspended` 여부와 무관하게 모든 DOM 변경이 원복되고 상태가 정리된다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (계약·권한 무변경)**: `@domirror/shared`, `packages/server`, MCP 도구 및 `packages/extension/manifest.json:7`(`permissions: ["activeTab", "scripting", "storage"]`)을 변경하지 않는다.
- **NFR-2 (외부 의존성 0)**: 신규 npm 패키지 설치 금지. 파일 저장은 표준 Web API(`Blob`, `URL.createObjectURL`, `URL.revokeObjectURL`)만 사용한다.
- **NFR-3 (메모리·보안 안전성)**: 다운로드 후 Object URL을 즉시 해제해 누수를 방지하고, 메모리 전용 `props`(`change-log.ts:14`, `content.ts:746`)를 내보내기 파일에 노출하지 않는다.
- **NFR-4 (성능·멱등성)**: `suspendPreview`/`resumePreview`를 연속 호출(예: suspend 2회 연속, resume 2회 연속)해도 멱등하게 동작하며 원본 스냅샷(`prev`, `nodes`, `state.prev`)을 덮어쓰지 않는다.
- **NFR-5 (환경·인코딩·코드 품질)**: macOS(Darwin 25.6.0)·zsh·Chrome MV3 환경에서 `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `oxlint .`, `vitest run`, `pnpm -r build` 모두 Exit 0을 충족한다.

## 6. 인터페이스 · 데이터 스키마
### 6.1 내부 상태·API 확장 (확정)
```ts
// packages/extension/src/applier.ts
// ElementState (:52-57) 확장
interface ElementState {
  prev: PrevInline;
  original: string;
  after: string; // 추가: 현재 적용된 스타일 값
}
// AppliedStyles (:78-219) 추가 메서드
suspendPreview(): void; // #byKey 유지, 모든 연결 요소에 prev 복원 (멱등)
resumePreview(): void;  // #byKey 유지, 모든 연결 요소에 after !important 재적용 (멱등)

// packages/extension/src/edit-tracker.ts
// EditTracker (:12-83) 추가 메서드
suspendPreview(): void;
resumePreview(): void;

// packages/extension/src/content-preview.ts
// TextElementState (:110-113) 확장
interface TextElementState {
  nodes: TextNodeSnapshot[];
  original: string;
  after: string; // 추가: 현재 적용된 텍스트 값
}
// ContentPreviewer (:124-297) & ContentEditTracker (:303-379) 추가 메서드
suspendAll(): void; // 모든 #removedElements에 suspendRemove(el) 호출 + #textByKey 원본 텍스트 복원 (멱등)
resumeAll(): void;  // #textByKey after 텍스트 재적용 + reapplyAllRemoved() 호출 (멱등)
```

### 6.2 패널 핸들러·상태 확장 (확정)
```ts
// packages/extension/src/panel.ts
export type ExportFormat = 'json' | 'css';

export interface ChangesHandlers {
  onRevert: (id: string) => void;
  onRevertAll: () => void;
  onRevertContent?: (id: string) => void;
  onTogglePreview?: () => void;
  onExport?: (format: ExportFormat) => void;
}
// renderChanges 시그니처에 previewSuspended?: boolean 추가 (기존 호출부 하위 호환 유지)
```

### 6.3 내보내기 모듈 인터페이스·스키마 (초안 — 구현 시 필드명 미세 조정 가능)
```ts
// packages/extension/src/export.ts (신규)
export interface ExportPayload {
  schemaVersion: 1;
  exportedAt: string; // ISO 8601
  pageUrl: string;
  summary: {
    styleCount: number;
    contentCount: number;
  };
  styles: ExportStyleRecord[];     // LocalChange 기반, props 제외
  contents: ExportContentRecord[]; // LocalContentChange 기반
}

export function serializeChangesJson(
  styles: readonly LocalChange[],
  contents: readonly LocalContentChange[],
  meta: { pageUrl: string; exportedAt?: string },
): string;

export function serializeChangesCss(
  styles: readonly LocalChange[],
  contents: readonly LocalContentChange[],
  meta: { pageUrl: string; exportedAt?: string },
): string;

export function buildExportFilename(format: 'json' | 'css', now?: Date): string;
export function triggerBlobDownload(content: string, mimeType: string, filename: string): void;
```

## 7. 예외 · 엣지 케이스
- **E-1 (원본 보기 상태에서 DOM 요소 분리/제거)**: `el.isConnected === false`인 요소는 `suspendPreview`/`resumePreview`/`suspendAll`/`resumeAll`에서 안전하게 건너뛰고 예외를 던지지 않는다. `#checkDetached()`(`content.ts:1443-1458`) 실행 시 분리된 항목이 정리되어도 토글 상태가 깨지지 않는다.
- **E-2 (스타일 + 삭제 동시 적용 요소 — E-7 순서 불변식)**: 동일 요소에 `display` 외 스타일 변경과 요소 삭제 미리보기가 함께 걸려 있는 경우, 원본 보기 시 삭제 숨김 해제(`suspendRemove`)를 먼저 수행하고 스타일 인라인을 해제해야 하며, 변경 보기 시 스타일 인라인 재적용 후 `reapplyAllRemoved()`를 호출해야 `state.prev`가 오염되지 않는다.
- **E-3 (중복 토글 멱등성)**: 이미 `suspended` 상태에서 `suspendPreview()`/`suspendAll()`을 재호출하거나, 이미 적용 상태에서 `resumePreview()`/`resumeAll()`을 재호출하면 내부 플래그(`#suspended`)로 no-op 처리해 원본 스냅샷(`prev`, `nodes`)을 보호한다.
- **E-4 (원본 보기 상태에서 개별/전체 되돌리기)**: 원본 보기 중에 항목 1건을 되돌리면(`#revert`/`#revertContent`) 해당 항목의 내부 맵 레코드만 제거하고 나머지 항목은 계속 원본 보기 상태를 유지한다. 마지막 항목까지 되돌려 변경 0건이 되면 `#previewSuspended = false`로 복귀한다.
- **E-5 (CSS 주석·셀렉터 이스케이프)**: 텍스트/삭제 변경의 `before`/`after`/`textPreview`에 `*/` 문자열이 포함되면 CSS 주석 종료 충돌을 막기 위해 `*\/`로 이스케이프한다. `selectorHint`가 비어 있으면 fallback 주석(`/* unknown selector */`)으로 감싸 유효한 CSS 출력을 유지한다.
- **E-6 (변경 0건에서 내보내기/토글 호출)**: UI 버튼이 `disabled`일 뿐 아니라 세션 핸들러도 변경 0건 시 조기 반환(no-op)해 빈 파일 다운로드를 방지한다.
- **E-7 (전송 중 상태)**: `sending === true`인 동안에는 토글 버튼 클릭을 무시(또는 비활성화)해 전송 스냅샷(`beginSend`/`endSend`)과 미리보기 상태가 경합하지 않게 한다.
- **E-8 (URL.revokeObjectURL 타이밍)**: 브라우저가 다운로드를 시작하기 전에 URL이 즉시 회수되어 실패하는 환경 차이를 막기 위해 `a.click()` 직후 `a.remove()`를 수행하고 `URL.revokeObjectURL(url)`을 마이크로태스크/짧은 지연(`setTimeout(..., 0)`) 또는 동기 호출 중 테스트 가능하게 정리한다(단위 테스트에서 호출 검증).

## 8. 수용 기준 (AC-n)
- **AC-1**: 스타일 변경 ≥1건, 텍스트 변경 ≥1건, 요소 삭제 ≥1건이 적용된 상태에서 `"원본 보기"`를 클릭하면 모든 미전송 미리보기가 E-7 순서로 일시 해제되어 페이지가 원본 상태로 복원되고, 패널의 변경 내역 목록과 건수는 유지되며 버튼 라벨이 `"변경 보기"`로 바뀐다.
- **AC-2**: `"변경 보기"`를 클릭하면 E-7 역순으로 모든 스타일·텍스트·삭제 미리보기가 손실 없이 재적용되며, 원본↔변경 토글을 3회 이상 반복해도 최종 되돌리기(`revertAll`) 시 원래 DOM 상태가 100% 복원된다.
- **AC-3**: JSON 내보내기 실행 시 유효한 JSON 파일(`.json`)이 다운로드되고, `schemaVersion`·`exportedAt`·`pageUrl`·`summary`·`styles`·`contents`가 현재 변경 내역과 일치하며 메모리 전용 `props` 필드는 포함되지 않는다.
- **AC-4**: CSS 내보내기 실행 시 `.css` 파일이 다운로드되고, 스타일 변경은 `selectorHint`별 선언 블록으로, 텍스트·삭제 변경은 이스케이프된 CSS 주석(`/* ... */`)으로 포함된다.
- **AC-5**: 다운로드 실행 후 임시 `<a>` 요소가 DOM에 남지 않고 `URL.revokeObjectURL`이 호출된다.
- **AC-6**: 변경 0건일 때 토글·내보내기 버튼이 `disabled`이며, 토글·내보내기 실행 전후로 기존 `onSend`·`onVerify`·`onCopy`·`#revert`·`#revertAll`·`dispose`가 정상 동작한다.
- **AC-7**: `@domirror/shared`·서버·MCP·`manifest.json` 변경이 0건이며, `pnpm --filter @domirror/shared build && pnpm -r typecheck`, `oxlint .`, `vitest run`, `pnpm -r build`가 모두 Exit 0으로 통과한다.

## 9. 가정과 리스크
- **가정**:
  - `designmode.app` 출처의 `Alt+X` 단축키는 참고 출처이며 본 intent 제안 결과의 필수 요구가 아니다(패널 버튼으로 완결).
  - 내보내기 대상은 현재 패널에 표시된 미전송 변경 내역(`EditSession`의 스타일·콘텐츠 로그)이다.
- **리스크 및 대응**:
  - **R-1 (원본 보기 중 새 편집·전송 상태 꼬임)**: 사용자가 원본 보기 상태에서 새 스타일/텍스트 편집 또는 전송을 수행하면 일부만 적용된 혼합 상태가 될 수 있다 → §10 미해결 질문 1번으로 UX 정책 확정 후 구현.
  - **R-2 (`#sent` 검증 대기 항목과의 상호작용)**: 전송 직후 반영 확인 대기 중인 `#sent` 인라인 스타일이 토글에 포함되면 `releaseSent` 측정(`applier.ts:166-189`)이 왜곡될 수 있다 → §10 미해결 질문 2번으로 정책 확정(권장안: 미전송 항목만 토글).
  - **R-3 (패널 `.changes .head` 너비 초과)**: 버튼이 1개(`전체 되돌리기`)에서 4개(토글·JSON·CSS·전체 되돌리기)로 늘어나면 좁은 패널에서 줄바꿈·오버플로가 발생할 수 있다 → `panel.ts:342` `.changes .head`에 `flex-wrap: wrap` 및 간결한 버튼 라벨 적용.
- **결정 기록 반영 (`D-01`)**: `INT-022~026` 5개 분리(우선순위 `P2`, 근거: 사용자 직접 지시 ③ 영향 경계 일부 공유 / 폐기 대안: 1개 병합)에 따라 본 명세는 `INT-025` 범위만 독립 완결한다.

### 인계 충실성 대조표 (11범주)
| 범주 | intent.md 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` (`intent.md:33`) | §1 | §2 | 통과 |
| ② 문제·영향 | `## 문제` (`intent.md:13-16`) | §1·§2 | §5 | 통과 |
| ③ 제안 결과 | `## 제안 결과` (`intent.md:18-21`) | §4·§8 | §3 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향` + `- 참조:` (`intent.md:23-25`, `:35`) | §3 (실측 ±0행 보정 명시) | §2 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (`intent.md:27-30`) | §5·§7 | §5 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:` (`intent.md:34`) | §9 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (`intent.md:36`) | §2 | §5 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01`·확정 질문 (`intent.md:34`, `:42`) | §6·§7 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (`intent.md:37`) | §5·§9 | §2·§4 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`·`## 제약` (`intent.md:29`, `:42`) | §9·§10 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (`intent.md:38`) | §1·§3·§9 | §3·§6 | 통과 |

- **모의 독해 판정**: 통과 — 새 세션이 `spec.md`와 `plan.md`만 읽고 §10 미해결 질문 2건 확정 후 추가 탐색 없이 Step 1~6 구현·검증에 즉시 착수할 수 있다.

## 10. 미해결 질문 (Open questions)
- [x] **원본 보기 상태에서 새 편집(스타일·텍스트·삭제) 또는 전송(`onSend`)을 시도할 때의 동작은?** ① 새 편집·전송 실행 시 자동으로 "변경 보기"로 복귀한 뒤 처리 ② 원본 보기 상태에서는 새 편집·전송 버튼을 비활성화(차단)하고 사용자가 직접 "변경 보기"로 전환한 뒤 허용 ③ 원본 보기 상태에서 전송만 허용하고 새 편집은 차단. 권장안: ① (작업 흐름을 끊지 않으면서 미리보기와 DOM 상태 꼬임을 원천 방지) / 영향: `content.ts` `#edit`·`#editText`·`#removeElement`·`onSend` 가드 및 `panel.ts` 비활성화 범위 → 답변: ① 새 편집·전송 실행 시 자동으로 "변경 보기"로 복귀한 뒤 처리 (2026-12-01)
- [x] **전송 완료 후 반영 확인 대기 중인 `#sent` 인라인 항목(`applier.ts:81`)을 원본↔변경 토글에 포함할까요?** ① 미전송 변경(`#byKey`·콘텐츠 미전송)만 토글하고 `#sent`는 기존 `verifySent`/`releaseSent` 흐름을 그대로 유지 ② `#sent`까지 함께 일시 해제·재적용. 권장안: ① (기존 전송·반영 확인 흐름 무영향 제약 충족 및 `releaseSent` 1회성 측정 왜곡 방지) / 영향: `applier.ts` `suspendPreview`/`resumePreview` 순회 대상(`#byKey` 단독 vs `#byKey`+`#sent`) → 답변: ① 미전송 변경(`#byKey`·콘텐츠 미전송)만 토글하고 `#sent`는 기존 `verifySent`/`releaseSent` 흐름을 그대로 유지 (2026-12-01)
