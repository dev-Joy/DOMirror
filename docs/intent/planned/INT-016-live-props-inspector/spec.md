# Spec: 실시간 중첩 Props 인스펙터 및 런타임 맥락 보강
- Intent: [INT-016](intent.md) | Status: planned | 작성일: 2026-11-28
- Intent updated_at: 2026-11-28T16:21:30+09:00

## 1. 개요
- **배경 및 문제**: 현재 `packages/extension/src/page-bridge.ts:39-52`와 `packages/extension/src/runtime-inspect.ts:13-39`는 선택된 React 컴포넌트의 Fiber에서 `summarizeProps`(`packages/extension/src/props-summary.ts:32-42`)로 1줄 평면 문자열 요약만 반환한다. 이 때문에 중첩 객체·배열을 대화형으로 펼치거나 런타임 변화(실시간 상태 전이)를 관찰하기 어렵고, 조건부 스타일 props(`variant`, `size`, `className` 등) 맥락을 파악하며 CSS를 수정하는 데 한계가 있다.
- **원 요구·출처**: React Anatomy의 실시간 중첩 Props 검사 기능을 DOMirror 기존 `<domirror-panel>` Shadow DOM 오버레이에 통합하고, 기존 props 맥락 보강(`INT-012` 후속) 및 AI 프롬프트/MCP 전송 흐름과 연계한다(출처: `IDEA-20261125-03`, `docs/intent/_ideas/DONE.md:13`, 대화 요청).
- **목표**:
  1. 외부 런타임 의존성 0개(순수 TypeScript + Shadow DOM)로 선택된 React 컴포넌트의 중첩 객체·배열을 대화형 트리로 펼치고 접는 Props 인스펙터 UI를 제공한다.
  2. 선택 시점 스냅샷 + 수동 새로고침 + 선택적 실시간(폴링) 토글을 안전 상한(깊이·항목 수·노드 수·주기)과 함께 지원한다.
  3. 기존 AI 프롬프트 자가 점검 1줄(`packages/extension/src/prompt.ts:82`)을 유지하고, 스타일 화이트리스트 props(`variant`·`size`·`className`)를 MCP 변경 payload(`StyleChange`)의 선택 필드로 안전하게 전송한다.
- **다음 단계·인계 지시**: `intent.md` 미해결 질문 2건 확정 완료(`z_skill_grill_me -i INT-016`)에 따라 본 `spec.md`와 `plan.md`를 산출하며, 실제 구현 착수는 사용자 명시 지시 후 4단계 파이프라인으로 진행한다(관련 intent: `INT-014`, `INT-015`).

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- MAIN world(`page-bridge.ts`·`runtime-inspect.ts`·신규 직렬화 모듈)에서 선택 컴포넌트의 `memoizedProps`를 깊이·항목 수·노드 수 안전 상한과 민감 키 마스킹(`INT-012` 규약)을 적용한 구조화 트리(`PropsTreeNode`) 및 스타일 화이트리스트 props(`StyleWhitelistProps`)로 추출·반환.
- ISOLATED world 브리지(`runtime-bridge.ts`)에서 신규 트리·화이트리스트 필드를 화이트리스트 검증 후 수용.
- `<domirror-panel>` Shadow DOM(`content.ts`·`panel.ts`·신규 순수 TS 인스펙터 모듈) 내에 중첩 객체/배열 펼침·접기 트리 UI, 수동 새로고침 버튼, 선택적 실시간 갱신 토글 UI 통합.
- 기존 CSS 편집·코멘트·AI 프롬프트 복사(`prompt.ts:82` 자가 점검 1줄 유지)·MCP 전송(`content.ts` → `change-log.ts` → `packages/server`) 흐름 연계.
- `@domirror/shared` `StyleChange`/`StyleChangeInput` 및 `packages/server` zod 스키마(`schema.ts`)·MCP 툴(`mcp.ts` `list_pending_changes`)에 스타일 화이트리스트 props 선택 필드(`styleProps?`) 추가.

### Out-of-scope
- Props 값 직접 수정(Write)·React State/Hooks 조회 및 편집.
- Chrome DevTools 전용 패널 신설 또는 듀얼 패널 지원(D-01 폐기 대안).
- 외부 JSON/트리 뷰어 런타임 라이브러리 도입(D-04 폐기 대안).
- 3D 레이어 분해도(`INT-014`) 및 컴포넌트 계층 트리 패널(`INT-015`) 기능.
- 코멘트 전송 스키마(`ScreenComment`, `packages/shared/src/types.ts:84-94`)에 props 포함(코멘트 경로는 기존 `INT-012` 격리 원칙 유지).

## 3. 영향 시스템 · 모듈 · 데이터
모든 인용 경로·라인은 코드베이스 실측(±0행)으로 확인하였다.

| 패키지 / 영역 | 파일 (`경로:라인`) | 현재 역할 | 변경 내용 |
| :--- | :--- | :--- | :--- |
| `packages/shared` | `packages/shared/src/types.ts:26-56` | `StyleChange`, `StyleChangeInput`, `PendingChange` 정의 | `StyleWhitelistProps` 타입 및 `StyleChange.styleProps?: StyleWhitelistProps` 선택 필드 추가 |
| `packages/shared` | `packages/shared/src/constants.ts:11-17` | `BRIDGE_CHANNEL`, `BRIDGE_MARKER_ATTR`, `BRIDGE_TIMEOUT_MS` | 필요 시 인스펙터 관련 공통 상수 노출(기존 상수 불변) |
| `packages/extension` | `packages/extension/package.json:10-15` | `@domirror/shared` 외 외부 런타임 의존성 0개 | **변경 없음** (외부 의존성 0개 불변 계약 유지) |
| `packages/extension` | `packages/extension/src/props-summary.ts:4-163` | 1줄 props 요약 및 `SENSITIVE_KEY`·`isSensitiveKey`(`:8,23-25`), `PROPS_MASK`(`:6`) | 공통 마스킹·원시값/React 요소/DOM 노드 포맷 헬퍼 재사용 또는 공유 모듈화 |
| `packages/extension` | `packages/extension/src/props-tree.ts` *(신규)* | *(신규 순수 TS 모듈)* | 중첩 `PropsTreeNode` 안전 직렬화(깊이·키·배열·총노드 상한, 순환 참조, getter 격리, 마스킹) 및 `extractStyleWhitelistProps` 구현 |
| `packages/extension` | `packages/extension/src/runtime-inspect.ts:13-39` | `inspectFiber`에서 `summarizeProps` 호출 및 최상위 `result.props` 반환 | `propsTree`·`styleProps` 추출 결과 추가(예외 시 기존 `props` 요약 폴백 유지) |
| `packages/extension` | `packages/extension/src/page-bridge.ts:39-52` | `respond(request)`에서 `inspectFiber` 실행 후 `window.postMessage` 응답 | 확장된 `inspect:result` 페이로드 구조화 복제 전송(기존 메시지 계약 하위 호환) |
| `packages/extension` | `packages/extension/src/runtime-bridge.ts:13-124` | `RuntimeBridgeResult` 정의, 단일 `inflight` 슬롯(`:43`), `toRuntimeBridgeResult`(`:59-71`) | `propsTree?: PropsTreeNode`·`styleProps?: StyleWhitelistProps` 검증·화이트리스트 수용, 실시간 폴링 중 취소/경합 안전 처리 |
| `packages/extension` | `packages/extension/src/props-inspector.ts` *(신규)* | *(신규 순수 TS + Shadow DOM 뷰 모듈)* | 트리 펼침/접기 상태 관리, DOM 렌더링(`textContent` 전용, `innerHTML` 금지), 수동 새로고침·실시간 토글 컨트롤, 변경값 하이라이트/배지 |
| `packages/extension` | `packages/extension/src/panel.ts:18-124`, `:127-176` | `LocationView`, `LOCATION_CSS`, `runtimeLines`, `contextLines`, `renderLocation` | `<domirror-panel>` 내 Props 인스펙터 섹션 슬롯 및 스타일 통합(기존 1줄 `props` 요약과 역할 정리) |
| `packages/extension` | `packages/extension/src/content.ts:56-121`, `:182-432`, `:445-968` | `<domirror-panel>` 생성, `EditSession` 선택·런타임 조회(`#loadRuntime`), `#edit`(`:716-766`), `onSend`(`:287-324`) | 인스펙터 수동 새로고침·실시간 폴링 타이머 수명주기 관리(`select`·`dispose`·`visibilitychange` 정리), `LocalChange.styleProps` 연결 |
| `packages/extension` | `packages/extension/src/change-log.ts:6-15`, `:54-62` | `LocalChange` 및 `sendable(log)` (`stale`·`component`·`fallbackFrom` 제거 후 `StyleChangeInput` 전달) | `styleProps` 선택 필드 유지·전달(없으면 생략) |
| `packages/extension` | `packages/extension/src/prompt.ts:74-127`, `:196-221` | `contextLines`, `PROPS_CHECK_ITEM`(`:82`), `changesFooter`(`:103`), `selectionFooter`(`:120`) | 기존 `PROPS_CHECK_ITEM` 1줄 중복 없이 유지 및 최신 스냅샷 props 반영 회귀 확인 |
| `packages/server` | `packages/server/src/schema.ts:27-65` | `StyleChangeInputSchema`(`satisfies z.ZodType<StyleChangeInput>`), `PendingChangeSchema` | `StyleWhitelistPropsSchema` 및 `styleProps: StyleWhitelistPropsSchema.optional()` 추가(zod strip 방지) |
| `packages/server` | `packages/server/src/mcp.ts:25-39` | `list_pending_changes` MCP 툴 등록 및 설명(`:29-34`) | `styleProps` 선택 필드 의미(스타일 조건부 props 맥락) 안내 1줄 보강 |
| 참조 문서 *(읽기 전용)* | `docs/intent/_ideas/DONE.md:13` *(원 인용 `INBOX.md:8`에서 승격 이동)*, `docs/intent/active/INT-013-react-runtime-fallback-prompt-ux/intent.md:26` | 원 아이디어 기록 및 병행 `INT-013` 수정 파일 목록 | 코드 수정 시 `INT-013` 병행 충돌 경계 참조 |

> 참고: `packages/extension/src/content.ts:56-117`은 실제 `interface Panel` 닫힘이 `:121`까지이며, `packages/extension/src/panel.ts:18-100`은 `runtimeLines`가 `:124`까지 이어진다. `docs/intent/_ideas/INBOX.md:8`은 `INT-016` 승격 시 `docs/intent/_ideas/DONE.md:13`으로 이동 완료되었다.

## 4. 기능 요구사항 (FR-n)
- **FR-1 (중첩 Props 안전 직렬화)**: MAIN world(`props-tree.ts` + `runtime-inspect.ts`)는 선택된 React 컴포넌트의 `current.memoizedProps`(예외 시 `nearest.memoizedProps` 폴백)를 구조화 트리(`PropsTreeNode`)로 직렬화해야 한다.
  - 중첩 깊이 상한(`TREE_DEPTH_MAX = 4`, 루트=0), 배열 항목 상한(`TREE_ARRAY_MAX = 20`), 객체 키 상한(`TREE_OBJECT_KEYS_MAX = 50`), 전체 노드 상한(`TREE_NODES_MAX = 200`), 단일 문자열 상한(`TREE_STRING_MAX = 120`)을 적용한다.
  - 상한 초과 시 잘림 메타(`truncatedCount` 또는 `truncated: true`)를 포함해 UI에서 `+N more` 형태로 인지 가능해야 한다.
  - 순환 참조는 `[Circular]`, 함수는 `ƒ <name>`, React 요소는 `<Tag>`, DOM 노드는 `[Node <tag>]`, 접근 예외는 `[Error]`로 표현한다.
- **FR-2 (민감 키 전 깊이 마스킹)**: `props-summary.ts:8,23-25`의 `isSensitiveKey`(`/token|password|secret|key|auth/i`)를 트리의 모든 깊이에서 **getter/값 접근 이전**에 적용해 값을 `•••`(`PROPS_MASK`)로 치환한다. 원값은 MAIN world 밖(`postMessage`)으로 절대 전송하지 않는다.
- **FR-3 (대화형 Shadow DOM 중첩 Props 인스펙터 UI)**: `<domirror-panel>` 내부에 순수 TypeScript + Shadow DOM 기반 Props 인스펙터 섹션을 제공한다.
  - 객체·배열 노드는 클릭/키보드(`Enter`/`Space`)로 개별 펼침·접기(기본 접힘, 루트 최상위 키 목록은 1단계 펼침 또는 토글 가능)를 지원한다.
  - 노드 키·값·타입 배지(원시/객체/배열/함수/요소/마스킹)는 모두 `textContent`로 렌더링해 XSS 및 호스트 CSS 간섭을 차단한다.
  - React 컴포넌트가 없거나 props가 비어 있는 경우 빈 상태 안내(`props 없음` 또는 비-React 요소 시 섹션 미표시)를 표시한다.
- **FR-4 (스냅샷 + 수동 새로고침 + 선택적 실시간 토글)**:
  - 요소 선택 시 즉시 1회 스냅샷을 조회해 인스펙터에 표시한다(기본값: 실시간 토글 OFF).
  - 인스펙터 헤더에 **수동 새로고침** 버튼을 제공해 클릭 시 선택된 요소의 최신 props를 재조회한다.
  - 인스펙터 헤더에 **실시간(Live) 토글**을 제공하며, ON 상태일 때 고정 주기(`LIVE_POLL_INTERVAL_MS = 1000`ms)로 현재 선택 요소의 props를 재조회해 트리를 갱신한다.
  - 갱신 시 사용자가 펼쳐둔 노드 경로(`expandedPaths: Set<string>`)를 유지하며, 직전 스냅샷 대비 값이 변경된 키는 시각적 변경 표시(배지 또는 강조 스타일)를 제공한다.
  - 실시간 토글은 선택 요소 변경, 선택 요소 DOM 분리(`!el.isConnected`), 탭 비활성화(`document.hidden`), 패널 비활성화(`dispose`) 시 폴링을 안전하게 중단/일시정지한다.
- **FR-5 (스타일 화이트리스트 Props 추출 및 MCP 선택 필드 전송)**:
  - `extractStyleWhitelistProps(memoizedProps)`는 최상위 props에서 스타일 화이트리스트 3키(`variant`, `size`, `className`)만 추출한다.
  - 값은 원시값(`string | number | boolean`)만 문자열로 정규화(최대 `STYLE_PROP_VALUE_MAX = 200`자, 개행 치환)하며, 함수·객체·배열·`undefined`·`null`은 제외한다.
  - CSS 편집(`content.ts:#edit`)으로 생성된 `LocalChange`에 추출된 `styleProps`가 비어있지 않으면 선택 필드 `styleProps`를 부착하고, `change-log.ts:sendable` → `POST /changes` → `packages/server` `StyleChangeInputSchema` → `list_pending_changes`까지 손실(zod strip) 없이 전달한다.
  - 이는 `INT-012` D-06(Q4, "props 전면 로컬 전용")의 **화이트리스트 3키 한정 부분 개정**이며, 화이트리스트 외 props와 `propsTree` 전체는 여전히 로컬 메모리 전용으로 유지한다(`chrome.storage`·`ScreenComment` 저장/전송 금지).
- **FR-6 (기존 CSS 편집·코멘트·AI 프롬프트 흐름 연계)**:
  - 수동 새로고침 또는 실시간 갱신으로 최신 props 요약(`runtime.props`)이 갱신되면, 이후 생성되는 CSS 편집 변경 내역(`#changeProps`)과 `선택 요소 복사` / `변경 내역 복사` 프롬프트에도 최신 스냅샷 props 요약이 반영된다.
  - `packages/extension/src/prompt.ts:82`의 `PROPS_CHECK_ITEM`(`'- [ ] 변경 스타일이 props(variant·size·className 등) 조건부인지 확인하고 해당 분기만 수정할지 판단했다.'`)은 중복 추가 없이 기존 1회 출력 계약(`:103,120,172,191`)을 유지한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (외부 런타임 의존성 0개)**: `packages/extension/package.json:10-15`에 외부 JSON/트리 뷰어 등 런타임 패키지를 추가하지 않는다. 단일 IIFE 번들 구조(`build.mjs`)를 유지한다.
- **NFR-2 (UI 프리징 방지 및 성능 상한)**: 순환 참조·대형 객체·깊은 중첩 props 직렬화는 FR-1 상한(`depth ≤ 4`, `keys ≤ 50`, `array ≤ 20`, `nodes ≤ 200`)으로 제한하며, 실시간 폴링 중 이전 브리지 요청이 미완료(`inflight`)이면 중복 요청을 쌓지 않고 스킵하거나 안전하게 대체한다.
- **NFR-3 (대상 페이지 무침습 원칙 — `INT-012` 계승)**:
  - 브리지 응답에는 구조화 복제 가능한 원시/단순 JSON 데이터만 담으며 DOM 노드·함수·원본 Fiber/Props 객체를 절대 넘기지 않는다.
  - 대상 페이지 전역 변수·props 객체를 수정하지 않으며 getter/Proxy 예외를 삼킨다.
  - 브리지 조회 종료·타임아웃·패널 비활성화 시 `data-domirror-probe` 마커와 타이머·리스너 잔류가 0건이어야 한다.
- **NFR-4 (보안·민감정보 격리)**: 민감 키 마스킹은 MAIN world 직렬화 단계에서 getter 호출 전에 완료하며, 화이트리스트 3키(`variant`·`size`·`className`) 외 props는 서버/MCP/`chrome.storage`로 전송하지 않는다. Shadow DOM 렌더링에 `innerHTML`을 사용하지 않는다.
- **NFR-5 (하위 호환성 및 환경)**:
  - `StyleChange.styleProps`는 optional 필드로 기존 서버/클라이언트 요청과 100% 하위 호환된다.
  - 실행 환경: macOS / Node.js `>=22.12` / `pnpm@10.26.1` / Chrome Manifest V3 / 대상 React DOM v18.2~v19.3(Zero-config).

## 6. 인터페이스 · 데이터 스키마

### 6.1 `@domirror/shared` 공개 계약 *(확정 — `packages/shared/src/types.ts`)*
```ts
/** 스타일 조건부 맥락 파악용 화이트리스트 props (MCP 선택 필드) */
export interface StyleWhitelistProps {
  variant?: string;
  size?: string;
  className?: string;
}

// StyleChange (packages/shared/src/types.ts:26-46) 확장:
export interface StyleChange {
  // ... 기존 필드 불변
  instanceCount?: InstanceCount;
  styleProps?: StyleWhitelistProps;
}
```
- **`packages/server/src/schema.ts` zod 스키마 *(확정)***:
  ```ts
  const STYLE_PROP_MAX = 200;
  export const StyleWhitelistPropsSchema = z.object({
    variant: z.string().min(1).max(STYLE_PROP_MAX).optional(),
    size: z.string().min(1).max(STYLE_PROP_MAX).optional(),
    className: z.string().min(1).max(STYLE_PROP_MAX).optional(),
  }).refine((v) => v.variant !== undefined || v.size !== undefined || v.className !== undefined, {
    message: 'styleProps must contain at least one whitelist key',
  });
  ```
  `StyleChangeInputSchema`에 `styleProps: StyleWhitelistPropsSchema.optional()`을 추가해 zod strip을 방지한다.

### 6.2 Extension 내부 Props 트리 스키마 *(초안 — `packages/extension/src/props-tree.ts`)*
```ts
export type PropsNodeKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'undefined'
  | 'bigint'
  | 'symbol'
  | 'function'
  | 'element'
  | 'dom'
  | 'object'
  | 'array'
  | 'circular'
  | 'masked'
  | 'error'
  | 'truncated';

export interface PropsTreeEntry {
  key: string;
  node: PropsTreeNode;
}

export interface PropsTreeNode {
  kind: PropsNodeKind;
  /** 원시·요약·표시용 문자열(예: '"primary"', '42', 'ƒ onClick', '<Icon>', '•••', 'Object(3)', 'Array(5)') */
  preview: string;
  /** object / array인 경우에만 존재 */
  entries?: PropsTreeEntry[];
  /** 상한으로 생략된 하위 키/요소 수 */
  truncatedCount?: number;
}
```

### 6.3 브리지 결과 확장 *(초안 — `packages/extension/src/runtime-bridge.ts`)*
```ts
export interface RuntimeBridgeResult {
  info: ComponentRuntimeInfo | null;
  hostSource?: RuntimeSourceRef;
  props?: string;
  propsTree?: PropsTreeNode;
  styleProps?: StyleWhitelistProps;
  instanceCount?: InstanceCount;
  fallbackFrom?: string;
}
```
- `toRuntimeBridgeResult`는 `propsTree`와 `styleProps`의 구조·타입·길이 상한을 런타임 타입 가드로 검증하며, 형식 위반 시 해당 필드만 안전하게 폐기한다(기존 `info`/`props`/`instanceCount` 보존).

### 6.4 용어 · 표기 규약
- **스냅샷(Snapshot)**: 요소 선택 또는 수동 새로고침 시점의 1회 props 조회 결과.
- **실시간 토글(Live)**: 사용자가 명시적으로 켤 때만 동작하는 주기적 재조회 모드(기본 OFF).
- **화이트리스트 props(`styleProps`)**: MCP 전송이 허용된 3개 스타일 맥락 키(`variant`, `size`, `className`)에 한정한 부분 객체.
- **기각 접근**: Chrome DevTools 전용 패널(D-01), 외부 트리 뷰어 라이브러리(D-04), Props 값 쓰기/State 편집(범위 밖), 전체 props 서버 전송(민감정보·페이로드 비대화 방지).

## 7. 예외 · 엣지 케이스
- **E-1 (순환 참조)**: `a.self = a` 또는 상호 참조 객체 → `ancestors: Set<object>` 추적으로 무한 재귀 방지, `{ kind: 'circular', preview: '[Circular]' }` 반환.
- **E-2 (깊이·크기·노드 폭주)**: 깊이 > 4, 배열 > 20, 키 > 50, 총 노드 > 200 → 즉시 절단하고 `kind: 'truncated'` 또는 `truncatedCount` 기록, 메인 스레드 블로킹 방지.
- **E-3 (민감 키 getter 부작용)**: `{ get authToken() { throw new Error('boom'); } }` → 키 이름 검사(`isSensitiveKey`)를 프로퍼티 값 접근보다 먼저 실행해 `{ kind: 'masked', preview: '•••' }` 반환, getter 미호출.
- **E-4 (Proxy / 예외 발생 getter)**: 일반 키에서 getter나 `Object.keys`가 예외를 던질 때 → `try/catch` 격리 후 `{ kind: 'error', preview: '[Error]' }` 반환, 대상 페이지 스크립트 무영향.
- **E-5 (화이트리스트 키 비문자열·장문 값)**: `variant={{ a: 1 }}`, `className={() => 'x'}`, `className={'a '.repeat(300)}` → 객체/함수는 제외, 긴 문자열은 200자 절단(`…`) 및 개행 치환. 화이트리스트 3키가 모두 없으면 `styleProps` 필드 자체를 `undefined`로 생략.
- **E-6 (실시간 폴링 중 선택 요소 제거·변경·탭 숨김)**: 폴링 콜백 진입 시 `!el.isConnected` 또는 `el !== this.#selected`이면 즉시 폴링 중지 및 타이머 해제. `document.hidden === true`이면 해당 틱 스킵. 패널 `dispose()` 시 타이머·`visibilitychange` 리스너 100% 해제.
- **E-7 (브리지 타임아웃·요청 경합)**: 폴링 요청 중 사용자가 다른 요소를 선택하거나 수동 새로고침을 누르면 `runtimeSeq` 증가로 지연 응답 폐기, `data-domirror-probe` 마커는 `cleanup()`에서 항상 제거.
- **E-8 (비-React 페이지·DevTools hook 미설치)**: `fiberFromDevtools` 실패 시 `fiberFromNode` 폴백(기존 `page-bridge.ts:45-47`), 둘 다 없으면 `propsTree: undefined`로 인스펙터 섹션 미표시/비활성.
- **E-9 (React 특수 props — `children` 등)**: `children`이 React 요소/배열일 때 `<Tag>` 또는 요소 배열 요약으로 안전하게 표현하고 내부 Fiber/DOM 참조를 노출하지 않음.

## 8. 수용 기준 (AC-n)
- **AC-1 (중첩 트리 직렬화·상한)**: `props-tree.test.ts`에서 중첩 객체·배열·순환 참조·깊이/키/배열/노드 상한 초과·getter 예외·React 요소·DOM 노드 케이스가 모두 예외 없이 기대 `PropsTreeNode`로 직렬화된다.
- **AC-2 (민감 키 마스킹 전 깊이 보장)**: `props-tree.test.ts`에서 중첩 깊이 1~4에 위치한 `token`/`password`/`secret`/`apiKey`/`authHeader` 등의 getter가 호출되지 않고(스파이 호출 0회) `kind: 'masked'`, `preview: '•••'`로 치환된다.
- **AC-3 (화이트리스트 추출·MCP 종단 간 전송)**: `props-tree.test.ts`·`change-log.test.ts`·`packages/server/test/http.integration.test.ts`에서 `variant`·`size`·`className`이 `StyleChange.styleProps`로 추출·전송되고 `POST /changes` → `list_pending_changes`에서 zod strip 없이 보존되며, 비화이트리스트 키나 객체/함수 값은 제외됨을 검증한다.
- **AC-4 (브리지 검증 및 무침습)**: `runtime-bridge.test.ts`에서 유효한 `propsTree`·`styleProps`는 통과하고 형식 위반 필드만 안전 폐기되며, 타임아웃·취소 후 `data-domirror-probe` 마커가 DOM에 남지 않는다.
- **AC-5 (프롬프트 회귀 검증)**: `prompt.test.ts`에서 `PROPS_CHECK_ITEM` 1줄이 중복 없이 1회만 출력되고, 갱신된 `props` 요약이 선택/변경 프롬프트에 반영된다.
- **AC-6 (Shadow DOM UI 및 실시간 토글 브라우저 검증)**: React 데모 앱에서 요소 선택 시 `<domirror-panel>`에 중첩 Props 인스펙터가 표시되고, ① 중첩 객체/배열 펼침·접기 동작, ② 수동 새로고침으로 변경된 props 반영, ③ 실시간 토글 ON 시 상태 변화 자동 반영 및 펼침 상태 유지, ④ 콘솔 에러 0건·패널 종료 시 잔류 마커/타이머 0건을 브라우저 검증으로 확인한다.
- **AC-7 (빌드·타입·린트·무의존성)**: `packages/extension/package.json` 외부 런타임 의존성 0개 유지 및 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` 모두 Exit 0 통과.

## 9. 가정과 리스크
### 결정 기록 (Decisions — `intent.md` 승계)
- **D-01**: 기존 `<domirror-panel>` Shadow DOM 오버레이 통합 — 근거: 기존 UX 일관성 유지 및 DevTools 전환 제거 / 폐기 대안: Chrome DevTools 전용 패널, 둘 다 지원.
- **D-02**: `IDEA-20261125-03`을 독립 intent(`INT-016`)로 승격하고 `INT-014`·`INT-015`와 분리 — 근거: INBOX 1건=1 intent 원칙 및 단독 완료 성립 / 폐기 대안: 1개 통합 intent.
- **D-03**: 기존 CSS 편집·코멘트·MCP 전송 흐름과 연계 — 근거: 스타일 조건부 props 맥락 활용 / 폐기 대안: 단순 읽기 전용 단절 뷰어.
- **D-04**: 순수 TS + Shadow DOM 무의존성 유지, 우선순위 `P2` — 근거: 단일 IIFE 번들 구조 유지 / 폐기 대안: 외부 라이브러리 도입.
- **D-05 (`INT-012` D-06 부분 개정)**: `INT-016` Q2 확정에 따라 스타일 화이트리스트 3키(`variant`·`size`·`className`)에 한해 `StyleChange.styleProps` MCP 선택 필드 전송을 허용한다(그 외 props·`propsTree`·`ScreenComment`·`chrome.storage`는 기존 격리 유지).

### 가정
- `INT-013`이 현재 `active` 상태이나 워킹 트리에 핵심 코드가 이미 반영되어 있으므로, `INT-016` 구현 착수 시 `INT-013`의 최종 마감/머지 상태와 브랜치 기준점을 먼저 확인한다.
- 실시간 폴링 기본 주기(`1000ms`)와 트리 상한(`depth 4 / keys 50 / array 20 / nodes 200`)은 구현·브라우저 검증 과정에서 체감 지연이 관찰되면 상수 범위 내에서 미세 조정할 수 있다.

### 리스크
- **R-1 (`INT-013` 병행 충돌)**: `content.ts`, `panel.ts`, `runtime-bridge.ts`, `prompt.ts`, `change-log.ts`, `packages/shared/src/types.ts`, `packages/server/src/{schema,mcp}.ts`가 `INT-013` 수정 범위와 겹친다. → 대응: 신규 로직을 `props-tree.ts`·`props-inspector.ts`로 분리해 기존 파일 수정 폭을 최소화하고, 착수 전 `git status`/`INT-013` 상태를 확인한다.
- **R-2 (`zod` 필드 strip 누락)**: `StyleChangeInputSchema` 갱신 누락 시 `styleProps`가 서버에서 조용히 폐기된다. → 대응: `http.integration.test.ts`에 `styleProps` 보존·거부 테스트를 필수로 추가한다.
- **R-3 (폴링 타이머·마커 누수)**: 실시간 토글 ON 상태에서 요소 제거/패널 종료 시 타이머가 남으면 페이지 부하 또는 `data-domirror-probe` 잔류가 발생할 수 있다. → 대응: 폴링 컨트롤러를 순수 상태/수명주기 유틸로 분리하고 `dispose`·`select`·`!isConnected` 경로를 모두 테스트한다.
- **R-4 (DOM/Shadow DOM 단위 테스트 공백)**: `content.ts`·`panel.ts`는 node 환경 vitest로 직접 실행하기 어렵다. → 대응: 직렬화·화이트리스트·diff/펼침 상태 관리 로직을 DOM 무의존 순수 함수로 분리해 vitest로 검증하고, Shadow DOM 렌더링·인터랙션은 Tier 3 브라우저 검증으로 커버한다.

### 인계 충실성 11범주 대조표
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경 · 결정 · 참조` `- 원 요구:` | §1 (개요: React Anatomy·`INT-012` 후속·`IDEA-20261125-03`) | §2 (Step 1~6 실행 목표) | 통과 |
| ② 문제·영향 | `## 문제` | §1 (개요)·§2 (In-scope) | §5 (리스크·파급) | 통과 |
| ③ 제안 결과 | `## 제안 결과` | §4 (FR-1~FR-6)·§8 (AC-1~AC-7) | §3 (Intent 태스크 매핑) | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템` + `- 참조:` | §3 (실측 ±0행 테이블 + 정정 주석) | §2 (Step별 대상 파일) | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` | §5 (NFR-1~NFR-5)·§7 (E-1~E-9) | §5 (제약·충돌 대응) | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01:` ~ `- D-04:` | §9 (D-01~D-05 근거·폐기 대안) | §5 (설계 제약·개정 파급) | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 (Out-of-scope: Write/State/Hooks·`INT-014`·`INT-015`) | §5 (범위 경계 유지) | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01~04` 폐기 대안 + Q1/Q2 답변 | §6 (§6.4 용어·기각 접근)·§7 | §5 (접근 제약) | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5 (NFR-5)·§9 (가정) | §2 (빌드/테스트)·§4 (DoD 명령어) | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`(2건 완료)·`## 제약` | §9 (가정·리스크)·§10 (미해결 질문 0건) | §5 (리스크 대응) | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` + `- 관련 intent:` | §1 (개요)·§9 (모의 독해 판정) | §3 (태스크 매핑)·§6 (실행 흐름) | 통과 |

- **모의 독해 판정**: 통과 — 새 세션이 `spec.md`와 `plan.md`만으로 추가 대화 맥락 없이 `@domirror/shared`·`packages/extension`·`packages/server` 구현, 단위·통합 테스트, Tier 3 브라우저 검증 및 `§A` 2-pass 정합성 검증을 완결할 수 있다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다)
