# Spec: 요소·코멘트 단위 스크린샷 캡처와 MCP 제공
- Intent: [INT-023](intent.md) | Status: planned | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:35:34+09:00

## 1. 개요
- **배경 및 문제**: 현재 DOMirror MCP 에이전트는 스타일 변경(`list_pending_changes`), 코멘트(`list_comments`), 콘텐츠 변경(`list_pending_content_changes`)을 텍스트(위치·속성·값·메모)로만 수신한다. 시각적 맥락(무엇이 어떻게 어긋났는지)이 없어 코멘트("이 버튼 정렬이 이상함") 같은 시각 판단 요청에서 에이전트가 오해하거나 별도 브라우저 도구(`chrome-devtools-mcp`의 `take_screenshot` 등, `README.md:193`)를 써야 한다.
- **원 요구 및 출처**: `"https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?"` — 비교 후 사용자가 선택(④ 요소 스크린샷 MCP). 출처: `designmode.app` MCP `get_screenshot({ commentId / elementId / selector })`.
- **목표**:
  1. 코멘트 작성·변경 전송 시 대상 요소 영역을 잘라낸(크롭) 스크린샷을 자동 캡처해 로컬 서버(`127.0.0.1`)로 함께 전송한다(익스텐션→서버 단방향 구조 유지, `intent.md` 확정 결정).
  2. MCP 에이전트가 신규 도구 `get_screenshot`으로 변경·코멘트·콘텐츠 변경 ID 기준 이미지(`ImageContent`)를 조회할 수 있도록 한다.
  3. 캡처 또는 스크린샷 전송이 실패하더라도 기존 변경·코멘트 전송 흐름에는 어떠한 영향도 주지 않는다(완전 비차단 격리).
- **인계 방향**: 캡처 시점은 `intent.md`에서 `① 코멘트 작성·변경 전송 시 자동 캡처 후 함께 전송(익스텐션→서버 단방향 유지)`으로 확정되었으므로, 서버→익스텐션 역방향 채널은 도입하지 않는다.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- `packages/shared`: 스크린샷 상수(`SCREENSHOTS_PATH`), 도메인 타입(`ScreenshotTargetType`, `CaptureRect`, `ElementScreenshot`, `ElementScreenshotInput`, `PostScreenshotsRequest`, `PostScreenshotsResponse`), 익스텐션 내부 메시지 확장 타입 추가.
- `packages/extension`:
  - `content.ts` / `applier.ts`: 변경 전송(`domirror:send`) 및 코멘트 전송(`domirror:send-comments`) 시 대상 요소의 뷰포트 좌표(`CaptureRect`) 수집.
  - `service-worker.ts` / 신규 크롭 모듈: `chrome.tabs.captureVisibleTab` 기반 뷰포트 캡처(배치당 최대 1회) 및 `OffscreenCanvas` + `createImageBitmap` 기반 요소 영역 크롭·리사이즈·압축.
  - `relay.ts` / `message-guard.ts`: `POST /screenshots` 독립 전송 및 1 MiB 제한 대응 청크 분할, 실패 격리.
- `packages/server`:
  - `http.ts` / `schema.ts`: `POST /screenshots` 라우트 및 Zod 스키마 검증 추가.
  - 신규 `screenshot-store.ts`: 건수·총 바이트 상한 및 FIFO 퇴거를 지원하는 메모리 전용 `ScreenshotStore`.
  - `mcp.ts`: 신규 MCP 도구 `get_screenshot` 등록, 기존 3개 목록 도구 응답에 선택 필드 `hasScreenshot?: boolean` 추가, 기존 3개 완료 처리 도구(`mark_*`) 호출 시 연결된 스크린샷 자동 정리.
- 테스트 및 문서: `packages/shared`, `packages/extension`, `packages/server` 단위/통합 테스트 추가 및 `README.md` MCP 도구 목록·필드 설명 갱신.

### Out-of-scope
- 전체 페이지 스크롤 캡처(뷰포트 밖 스크롤 이어붙이기).
- 이미지 위 주석(라벨·화살표·박스 그리기) 및 외부 첨부용 내보내기(INBOX `IDEA-20261125-02` 별도 유지, `D-02`).
- 외부 서비스(클라우드·GitHub·Slack 등) 업로드.
- 서버→익스텐션 역방향 온디맨드 캡처 채널(WS/SSE/폴링).
- 패널 내 수동 캡처 전용 버튼 UI.
- `chrome.storage.local` 또는 디스크 파일시스템 영속화.

### 전제 조건
- 대상 요소는 캡처 시점에 현재 활성 탭 뷰포트 안에 보이고 크기가 `width > 0 && height > 0`이어야 한다.
- 로컬 서버는 `127.0.0.1`(기본 포트 `47321`)에서 동작하며 익스텐션은 `activeTab` 권한이 부여된 활성 탭에 주입된 상태다.

## 3. 영향 시스템 · 모듈 · 데이터
기준 커밋 `69e3e26`에서 실측 확인된 파일 및 라인(기존 캡처·`screenshot` 코드 0건):

| 패키지 / 영역 | 파일 (`경로:라인`) | 변경 성격 | 핵심 역할 |
| :--- | :--- | :--- | :--- |
| **Shared** | `packages/shared/src/constants.ts:1-18` (`:5-10`) | 수정 | `SCREENSHOTS_PATH = '/screenshots'` 상수 추가 |
| **Shared** | `packages/shared/src/types.ts:1-194` | 수정 | 스크린샷 요청/응답·`CaptureRect`·메시지 확장 타입 정의 |
| **Shared** | `packages/shared/src/index.ts:1-4` | 유지 | `type * from './types.js'` 및 `constants.js` re-export 유지 |
| **Extension** | `packages/extension/manifest.json:1-9` (`:7` `permissions`) | **무변경** | 기존 `["activeTab", "scripting", "storage"]`로 `captureVisibleTab` 호출 가능(권한 추가 0건) |
| **Extension** | `packages/extension/src/applier.ts:78-117` (`:79`) | 수정 | `AppliedStyles.#byKey`에서 변경 대상 `Element` 조회 메서드 노출 |
| **Extension** | `packages/extension/src/content.ts:482-546`, `:597-623`, `:659`, `:703-706`, `:732`, `:736`, `:803`, `:1144-1151`, `:1539-1608`, `:1644` | 수정 | `onSend`·`sendComments` 시 대상 요소 `CaptureRect` 수집 후 메시지에 선택 필드로 첨부 |
| **Extension** | `packages/extension/src/edit-tracker.ts:12-83` | 참조/확인 | 스타일 변경 키·요소 매핑 정합성 확인 |
| **Extension** | `packages/extension/src/comment-ui.ts:116-181`, `:214-255`, `:332-361` (`:338`) | 참조/확인 | 코멘트 제출·재전송 흐름 및 `getBoundingClientRect()` 패턴 일관성 확인 |
| **Extension** | `packages/extension/src/message-guard.ts:4-24` (`:4-13`, `:16-24`) | 수정 | `isSendMessage`·`isSendCommentsMessage`에서 선택적 `captureTargets` 검증 |
| **Extension** | `packages/extension/src/screenshot.ts` (신규) | 신규 | `captureVisibleTab` 호출 + `createImageBitmap`/`OffscreenCanvas` 크롭·리사이즈·압축 유틸 |
| **Extension** | `packages/extension/src/service-worker.ts:9-35`, `:37-55` (`:38`, `:40-45`, `:47-52`) | 수정 | `domirror:send`·`domirror:send-comments` 처리 시 기존 전송과 병행/후행으로 캡처·`postScreenshots` 호출(실패 격리) |
| **Extension** | `packages/extension/src/relay.ts:16`, `:41-77`, `:79-104`, `:112-130` | 수정 | `postScreenshots` 추가(1 MiB 청크 분할, `RELAY_TIMEOUT_MS = 10_000` 적용, 예외 미전파) |
| **Extension** | `packages/extension/build.mjs:9-14`, `:18-39`, `packages/extension/tsconfig.json:6-7` | 유지 | 기존 3엔트리 번들·`lib: ["es2023", "dom", "dom.iterable"]`·`types: ["chrome"]` 유지 |
| **Server** | `packages/server/src/screenshot-store.ts` (신규) | 신규 | 메모리 전용 `ScreenshotStore` (최대 100건·총 20 MiB·FIFO 퇴거) |
| **Server** | `packages/server/src/schema.ts:67`, `:119`, `:148` | 수정 | `postScreenshotsSchema` 추가(장당 base64/바이트·mimeType·치수 검증) |
| **Server** | `packages/server/src/http.ts:22`, `:48-90`, `:148`, `:150`, `:154-158`, `:160-183` | 수정 | `POST /screenshots` 라우트 추가(`MAX_BODY_BYTES = 1024 * 1024` 및 Host/Origin 검증 공통 적용) |
| **Server** | `packages/server/src/mcp.ts:30-116` | 수정 | 7번째 도구 `get_screenshot` 등록, 기존 목록 도구 `hasScreenshot?: boolean` 선택 필드 추가, `mark_*` 도구에서 스크린샷 연동 정리 |
| **Server** | `packages/server/src/cli.ts:10`, `:53`, `origin.ts:9-14`, `store.ts:1-38`, `comment-store.ts:1-49`, `content-store.ts:1-38` | 참조/유지 | `HOST = '127.0.0.1'` 고정, Origin 검증, 기존 3개 Store 무변경 유지 |
| **Docs** | `README.md:140-156`, `:193` | 수정 | MCP 도구 표에 `get_screenshot` 추가 및 `hasScreenshot` 선택 필드 안내 |

### 기존 공통 자산 재사용 (`docs/code-asset-index/COMPONENTS.md`)
- `packages/shared/src/types.ts`의 기존 ID·요청/응답 네이밍 패턴(`PostChangesRequest`, `PostCommentsRequest`, `SendResult`, `ContentToWorkerMessage`, `ContentToWorkerCommentsMessage`)을 그대로 계승해 신규 타입을 정의한다.

## 4. 기능 요구사항 (FR-n)
- **FR-1 (요소 좌표 수집)**:
  - `content.ts`는 스타일/콘텐츠 변경 전송(`domirror:send`) 시 각 `change.id`와 `contentChange.id`에 대응하는 DOM 요소의 `getBoundingClientRect()` 및 현재 뷰포트 크기(`viewportWidth`, `viewportHeight`)를 `captureTargets`로 수집한다.
  - 코멘트 작성·재전송(`domirror:send-comments`) 시 `this.#commentAnchors.get(comment.id)` (`content.ts:732`)로 앵커 요소의 `getBoundingClientRect()`를 수집한다.
  - 요소를 찾을 수 없거나 DOM에서 분리(`!el.isConnected`)되었거나 뷰포트와 전혀 겹치지 않거나 너비·높이가 0 이하인 대상은 `captureTargets`에서 제외한다.
- **FR-2 (뷰포트 캡처 및 요소 크롭·압축)**:
  - `service-worker.ts`는 `captureTargets`가 1건 이상이고 `sender.tab?.windowId !== undefined`일 때, 1회 메시지 처리당 `chrome.tabs.captureVisibleTab(windowId, { format: 'png' })`를 **최대 1회**만 호출한다(Chrome 초당 2회 rate limit 보호).
  - 캡처된 뷰포트 이미지를 `createImageBitmap`으로 디코딩한 뒤, 각 `CaptureRect`에 사방 `16px`(CSS px) 패딩을 더하고 뷰포트 `[0, viewportWidth] × [0, viewportHeight]`로 클램프한다.
  - 실제 이미지 비율(`scaleX = bitmap.width / viewportWidth`, `scaleY = bitmap.height / viewportHeight`)로 픽셀 좌표를 환산해 `OffscreenCanvas`로 크롭한다.
  - 긴 변이 `1280px`을 초과하면 비율을 유지해 `1280px`로 축소한다.
  - `image/webp`(`quality: 0.82`)로 인코딩하며, 실패 시 `image/jpeg`(`quality: 0.82`)로 폴백한다.
  - 인코딩된 바이너리 크기가 `256 KiB`(`262,144 bytes`)를 초과하면 품질 `0.6` → 긴 변 `800px` 순으로 1회 재압축하고, 여전히 `256 KiB` 초과이면 해당 대상만 스킵한다.
- **FR-3 (스크린샷 독립 전송 및 실패 격리)**:
  - `relay.ts`는 `postScreenshots(port, screenshots)`로 `http://127.0.0.1:${port}/screenshots`에 JSON POST를 전송한다(`RELAY_TIMEOUT_MS = 10_000` 적용).
  - 1회 POST 본문이 `MAX_BODY_BYTES`(1 MiB)를 넘지 않도록 base64 합계 `768 KiB` 이하 단위로 청크 분할해 전송한다(단일 항목이 1 청크 이상이면 1장씩 전송).
  - 캡처 실패(비활성 탭, rate limit, 제한 페이지, `OffscreenCanvas` 오류) 또는 `POST /screenshots` 실패 시 예외를 삼키고, 기존 `/changes`·`/comments`·`/content-changes` 전송 결과(`SendChangesResult`)는 정상 성공으로 반환한다.
  - 스크린샷 바이너리는 `chrome.storage.local`에 절대 저장하지 않는다.
- **FR-4 (서버 수신 및 메모리 저장소 `ScreenshotStore`)**:
  - `http.ts`는 `POST /screenshots` 요청을 받아 `application/json` 및 `MAX_BODY_BYTES = 1024 * 1024` 검증 후 `postScreenshotsSchema`로 파싱해 `ScreenshotStore`에 저장하고 `{ received: number }`를 HTTP `200`으로 응답한다.
  - `ScreenshotStore`는 메모리에만 보관하며 최대 건수 `100`건, 최대 총 디코딩 바이트 `20 MiB`(`20 * 1024 * 1024 bytes`) 상한을 유지한다.
  - 동일 `targetId`가 재전송되면 최신본으로 교체(순서도 최신으로 갱신)하고, 건수 또는 총 바이트 상한 초과 시 가장 오래된 항목부터 FIFO 퇴거한다.
- **FR-5 (신규 MCP 도구 `get_screenshot`)**:
  - `mcp.ts`에 7번째 도구 `get_screenshot`을 등록한다.
  - 입력: `{ targetId: string, targetType?: 'change' | 'comment' | 'content_change' }`.
  - 조회 성공 시 `@modelcontextprotocol/core@2.4.0`의 `ImageContentSchema` 규격에 맞춰 `content` 배열에 `{ type: 'image', data: <base64>, mimeType: 'image/webp' | 'image/jpeg' | 'image/png' }`와 메타데이터 JSON `{ type: 'text', text: ... }`를 함께 반환한다.
  - 대상 미존재(또는 `targetType` 불일치) 시 `isError: false`로 `{ found: false, targetId, message }` 텍스트 응답을 반환한다.
- **FR-6 (기존 MCP 도구 하위 호환 및 연동 정리)**:
  - 기존 6개 MCP 도구의 이름·입력 스키마·기존 출력 필드는 변경하지 않는다.
  - `list_pending_changes`, `list_comments`, `list_pending_content_changes` 응답 항목에 선택 필드 `hasScreenshot?: boolean`을 부여한다(`ScreenshotStore.has(id)`가 `true`일 때 `true` 포함, 없으면 생략 또는 `false` — 응답 크기 최소화를 위해 `true`일 때만 `hasScreenshot: true` 포함).
  - `mark_changes_applied`, `mark_comments_resolved`, `mark_content_changes_applied`가 처리한 ID에 연결된 스크린샷은 `ScreenshotStore.deleteMany(ids)`로 함께 정리한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (보안 및 프라이버시)**:
  - 스크린샷은 `HOST = '127.0.0.1'`(`packages/server/src/cli.ts:10,53`) 로컬 서버 밖으로 절대 전송하지 않는다.
  - `POST /screenshots`는 기존 `localhostHostValidation()`(`http.ts:148,154`) 및 `isOriginAllowed`(`origin.ts:9-14`, `undefined` 또는 `chrome-extension://<id>`) 검증을 동일하게 통과해야 한다.
  - 익스텐션 메시지 핸들러는 기존 `sender.id !== chrome.runtime.id` 가드(`service-worker.ts:38`)를 유지한다.
- **NFR-2 (메모리·용량 상한)**:
  - 장당 최대 디코딩 크기 `256 KiB`(`262,144 bytes`), 서버 저장소 상한 `100`건 및 총 `20 MiB`(`20 * 1024 * 1024 bytes`) FIFO 퇴거.
  - `http.ts:22` `MAX_BODY_BYTES = 1024 * 1024`(1 MiB)는 상향하지 않고 유지한다.
  - `chrome.storage.local` 사용량 증가 `0 bytes`.
- **NFR-3 (권한·의존성 최소)**:
  - `packages/extension/manifest.json:7` 권한 추가 `0건`(기존 `["activeTab", "scripting", "storage"]` 유지).
  - 신규 npm 런타임 의존성 `0건`(`@modelcontextprotocol/server@2.4.0`, `zod@4.6.7`, 브라우저 내장 `OffscreenCanvas`/`createImageBitmap`만 사용).
- **NFR-4 (성능 및 비차단성)**:
  - 변경·코멘트 배치당 `captureVisibleTab` 호출은 최대 1회.
  - 캡처·크롭·`POST /screenshots`는 기존 `/changes`·`/comments`·`/content-changes` 전송의 성공 여부나 응답 지연을 악화시키지 않도록 격리하며, 기존 `RELAY_TIMEOUT_MS = 10_000`(`relay.ts:16`)을 준수한다.
- **NFR-5 (환경·빌드·품질 기준)**:
  - 기준 환경: macOS(`Darwin 25.6.0`), `zsh`, Chrome MV3 익스텐션, Node `>=22.12`, `pnpm@10.26.1`, `typescript@7.0.2`, `vite@8.3.8`, `vitest@5.1.0`, `oxlint@1.93.0` (`package.json:1-23`).
  - 검증 명령: `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build` 전 항목 Exit Code 0.

## 6. 인터페이스 · 데이터 스키마
> 아래 스키마는 **확정 초안**이며 구현 단계에서 `packages/shared/src/types.ts` 및 `packages/server/src/schema.ts`에 그대로 반영한다.

### 6.1 Shared 상수 및 타입 (`packages/shared/src/constants.ts`, `packages/shared/src/types.ts`)
```ts
// constants.ts
export const SCREENSHOTS_PATH = '/screenshots';

// types.ts
export type ScreenshotTargetType = 'change' | 'comment' | 'content_change';
export type ScreenshotMimeType = 'image/webp' | 'image/jpeg' | 'image/png';

export interface CaptureRect {
  /** CSS px 기준 뷰포트 좌표 */
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface CaptureTarget {
  targetType: ScreenshotTargetType;
  targetId: string;
  rect: CaptureRect;
  url: string;
}

export interface ElementScreenshotInput {
  targetType: ScreenshotTargetType;
  targetId: string;
  mimeType: ScreenshotMimeType;
  /** data: URL 접두사 없는 순수 Base64 문자열 */
  dataBase64: string;
  width: number;
  height: number;
  /** 디코딩된 바이너리 바이트 크기 */
  byteLength: number;
  url: string;
  capturedAt: string; // ISO 8601
}

export interface ElementScreenshot extends ElementScreenshotInput {}

export interface PostScreenshotsRequest {
  screenshots: ElementScreenshotInput[];
}

export interface PostScreenshotsResponse {
  received: number;
}
```
- 기존 메시지 확장 (선택 필드 추가 — 하위 호환):
  - `ContentToWorkerMessage`: `captureTargets?: CaptureTarget[]` 추가
  - `ContentToWorkerCommentsMessage`: `captureTargets?: CaptureTarget[]` 추가

### 6.2 HTTP API (`POST /screenshots`)
- **Endpoint**: `POST http://127.0.0.1:<port>/screenshots`
- **Headers**: `Content-Type: application/json`, Host/Origin 검증 기존 규칙 동일
- **Request Body** (`postScreenshotsSchema`):
  - `screenshots`: 1~50건 배열
  - 각 항목: `targetType` (`'change' | 'comment' | 'content_change'`), `targetId` (`z.string().min(1)`), `mimeType` (`'image/webp' | 'image/jpeg' | 'image/png'`), `dataBase64` (`z.string().min(1)`, 최대 길이 `360_000`자 ≈ 270 KiB 바이너리 허용, base64 형식 검증), `width` (양의 정수, `<= 4096`), `height` (양의 정수, `<= 4096`), `byteLength` (양의 정수, `<= 262_144`), `url` (`z.string().min(1)`), `capturedAt` (`z.string().min(1)`).
- **Responses**:
  - `200 OK`: `{ "received": <number> }`
  - `400 Bad Request`: 스키마 검증 실패
  - `413 Payload Too Large`: 본문 `> 1,048,576 bytes` (`MAX_BODY_BYTES`)
  - `415 Unsupported Media Type`: `application/json` 외 Content-Type

### 6.3 MCP 도구 (`get_screenshot`)
- **Name**: `get_screenshot`
- **Description**: `Retrieve a cropped element screenshot captured for a specific style change, comment, or content change ID.`
- **Input Schema**:
  ```ts
  {
    targetId: z.string().min(1).describe('ID of the style change, comment, or content change'),
    targetType: z
      .enum(['change', 'comment', 'content_change'])
      .optional()
      .describe('Optional target type filter to disambiguate or verify'),
  }
  ```
- **Output (존재 시)**:
  ```json
  {
    "content": [
      {
        "type": "image",
        "data": "<base64>",
        "mimeType": "image/webp"
      },
      {
        "type": "text",
        "text": "{\"found\":true,\"targetId\":\"...\",\"targetType\":\"comment\",\"mimeType\":\"image/webp\",\"width\":320,\"height\":84,\"byteLength\":14210,\"url\":\"http://localhost:5173/\",\"capturedAt\":\"2026-12-01T09:00:00.000Z\"}"
      }
    ]
  }
  ```
- **Output (미존재 시)**:
  ```json
  {
    "content": [
      {
        "type": "text",
        "text": "{\"found\":false,\"targetId\":\"...\",\"message\":\"No screenshot found for the given targetId.\"}"
      }
    ],
    "isError": false
  }
  ```

## 7. 예외 · 엣지 케이스
| 시나리오 | 기대 동작 |
| :--- | :--- |
| **비활성 탭 / 창 포커스 이탈** | `captureVisibleTab`이 오류 반환 → 예외 삼키고 스크린샷 0건으로 처리, 기존 변경·코멘트 전송 정상 성공 |
| **Chrome rate limit 초과** (초당 2회 초과) | 1회 전송 배치당 `captureVisibleTab` 최대 1회 호출로 최소화. 그래도 rate limit 오류 발생 시 예외 삼키고 기존 전송 정상 성공 |
| **제한 페이지** (`chrome://`, Chrome Web Store 등) | `captureVisibleTab` 오류 → 예외 삼키고 기존 전송 정상 성공 |
| **0×0 크기 / `display: none` / 뷰포트 완전 이탈 요소** | `content.ts`의 `captureTargets` 수집 단계에서 필터링(클램프 후 `width <= 0 || height <= 0`이면 제외) |
| **요소가 뷰포트 경계에 걸침** | 패딩 `16px` 적용 후 뷰포트 `[0, viewportWidth] × [0, viewportHeight]`로 클램프해 보이는 영역만 크롭 |
| **고해상도 디스플레이 (Retina DPR 2~3) / 브라우저 줌** | `bitmap.width / viewportWidth` 실측 비율로 좌표 환산해 크롭 오차 방지 |
| **단일 스크린샷 크기 초과 (`> 256 KiB`)** | 품질 `0.6` → 긴 변 `800px` 1회 재압축 후에도 초과 시 해당 1장만 스킵(다른 항목·기존 전송 정상) |
| **배치 내 다수 변경 (총합 `> 1 MiB`)** | `relay.ts`가 base64 합계 `768 KiB` 이하로 청크 분할해 순차 POST |
| **동일 코멘트 재전송 (`onResend`, `content.ts:1644`)** | 앵커 요소가 여전히 연결·가시 상태면 새로 캡처해 `ScreenshotStore`의 기존 `targetId` 항목을 최신본으로 덮어씀 |
| **`ScreenshotStore` 용량 초과 (`> 100`건 또는 `> 20 MiB`)** | 가장 오래된 항목부터 FIFO 퇴거. 퇴거 후 `get_screenshot` 조회 시 `found: false` 정상 응답 |
| **변경/코멘트 applied·resolved 처리** | `mark_changes_applied` / `mark_comments_resolved` / `mark_content_changes_applied` 실행 시 해당 `ids`의 스크린샷도 함께 삭제 |
| **서버 미기동 / `/screenshots` 413·500·타임아웃** | `postScreenshots`는 `{ ok: false, error }` 반환(예외 미전파), 기존 변경/코멘트 전송 결과에 영향 없음 |
| **DOMirror 패널이 대상 요소를 일부 가림** | 초기 범위에서는 패널 숨김·재렌더 대기를 수행하지 않음(깜빡임·레이스 방지). 보이는 현재 화면 그대로 크롭 |

## 8. 수용 기준 (AC-n)
- **AC-1**: `packages/extension/manifest.json`의 `permissions`가 `["activeTab", "scripting", "storage"]` 그대로 유지(추가 권한 0건)되고, 익스텐션 번들(`pnpm run build`)이 오류 없이 성공한다.
- **AC-2**: 요소 크롭 유틸 단위 테스트에서 패딩 `16px` 적용, 뷰포트 경계 클램프, DPR `2` 스케일 변환, 긴 변 `1280px` 축소, `0×0`/뷰포트 밖 요소 필터링, `256 KiB` 초과 재압축/스킵이 모두 검증 통과한다.
- **AC-3**: `service-worker` / `relay` 단위 테스트에서 `captureVisibleTab` 실패(권한·rate limit·예외) 및 `POST /screenshots` 실패(네트워크·413·500) 시에도 기존 `domirror:send` 및 `domirror:send-comments`가 정상 성공(`ok: true`)을 반환함이 검증된다.
- **AC-4**: `relay.postScreenshots` 단위 테스트에서 다수 스크린샷의 base64 합계가 `768 KiB`를 초과할 때 청크 분할되어 각 요청이 `MAX_BODY_BYTES`(1 MiB) 이내로 전송됨이 검증된다.
- **AC-5**: `ScreenshotStore` 단위 테스트에서 동일 `targetId` 덮어쓰기, `100`건 초과 FIFO 퇴거, 총 `20 MiB` 초과 FIFO 퇴거, `deleteMany(ids)` 정리가 모두 통과한다.
- **AC-6**: `POST /screenshots` HTTP 통합 테스트에서 유효 페이로드 `200 { received: N }`, 스키마 오류 `400`, `1 MiB` 초과 `413`, 비JSON `415`, 비허용 Origin `403`이 검증된다.
- **AC-7**: MCP 통합 테스트(`@modelcontextprotocol/client@2.4.0` 사용)에서:
  - `get_screenshot({ targetId })` 호출 시 `content[0]`이 `{ type: 'image', data, mimeType }`이고 `content[1]`이 메타데이터 텍스트로 반환된다.
  - 존재하지 않는 `targetId` 또는 불일치 `targetType` 조회 시 `isError: false`와 `found: false` JSON 텍스트가 반환된다.
  - `list_pending_changes`, `list_comments`, `list_pending_content_changes`가 기존 필드를 유지하면서 스크린샷 보유 항목에 `hasScreenshot: true`를 포함한다.
  - `mark_changes_applied`, `mark_comments_resolved`, `mark_content_changes_applied` 호출 후 해당 ID의 `get_screenshot`이 `found: false`를 반환한다.
- **AC-8**: 전체 검증 명령 `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build`가 모두 Exit Code 0으로 통과하고, `README.md`에 `get_screenshot` 도구 및 `hasScreenshot` 필드가 반영된다.

## 9. 가정과 리스크
### 가정
- Chrome MV3 Service Worker 환경에서 `OffscreenCanvas`와 `createImageBitmap`이 정상 동작한다(Chrome 109+ 기본 지원, `packages/extension/tsconfig.json:6-7` 타입 지원 확인).
- `captureVisibleTab`은 사용자가 익스텐션 아이콘을 클릭해 `activeTab`이 활성화된 현재 탭에서 호출된다.
- `content.ts:703-706`의 `crypto.randomUUID()`(또는 32자리 hex)로 생성되는 `targetId`는 변경·코멘트·콘텐츠 변경 간 충돌하지 않는다.

### 리스크 및 완화
| 리스크 | 영향 | 완화 방안 |
| :--- | :--- | :--- |
| `captureVisibleTab`이 `activeTab` 만료(페이지 내비게이션 등) 또는 rate limit으로 실패 | 스크린샷 누락 | 배치당 최대 1회 호출 + 실패 시 예외 삼킴(기존 전송 100% 보존) |
| 다수 변경 동시 전송 시 크롭·인코딩 CPU 시간 증가 | 전송 응답 지연 | `domirror:send`의 기존 `sendAllChanges`와 병렬 또는 완료 후 비차단 실행, 최대 50건/요청 상한 |
| DOMirror 패널이 대상 요소를 가림 | 캡처 이미지에 패널 일부 포함 | 초기 범위에서 수용(패널 숨김·재렌더 대기 미도입). 필요 시 후속 intent로 분리 |
| 기존 결정 `D-01`·`D-02` 경계 침범 | 범위 팽창 | `INT-022`·`INT-024`·`INT-025`·`INT-026` 및 `IDEA-20261125-02`(외부 첨부 라벨 내보내기) 기능 미혼입 |

### 결정 기록 승계 (`intent.md` 기준)
- `D-01`: `INT-022~026` 5개 분리, 우선순위 `P2` — 근거: 사용자 직접 지시(③ 영향 경계 일부 공유) / 폐기 대안: 1개 병합.
- `D-02`: INBOX `IDEA-20261125-02`(라벨 스크린샷 내보내기, GitHub·Slack 첨부용)는 승격하지 않고 별도 유지 — 근거: 목적(외부 첨부)이 다르고 사용자가 승격을 지시하지 않음 / 폐기 대안: 이 intent에 병합.
- 확정 질문 결정(2026-12-01): 캡처 시점 = `① 코멘트 작성·변경 전송 시 자동 캡처 후 함께 전송(익스텐션→서버 단방향 유지)` / 폐기 대안: ② 수동 캡처, ③ 온디맨드 역방향 채널, ④ ①+② 병행.

### 인계 충실성 검증 (11범주 대조표 및 모의 독해)
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` (`designmode.app` `get_screenshot`) | §1 | §2 | 통과 |
| ② 문제·영향 | `## 문제` (시각 맥락 부재, 개발자·디자이너·MCP 에이전트) | §1·§2 | §5 | 통과 |
| ③ 제안 결과 | `## 제안 결과` (요소 크롭 연결·MCP 조회·실패 시 기존 전송 유지) | §4·§8 | §3 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향` + `- 참조:` (`69e3e26` 기준 실측 `경로:라인`) | §3 | §2 | 통과 |
| ⑤ 제약·금지·불변 계약 | `## 제약` (`127.0.0.1` 한정, 메모리 상한, 권한 최소, 외부 의존성 0, 기존 MCP 무변경) | §5·§7 | §5 | 통과 |
| ⑥ 결정 `D-n`·근거·폐기 대안 | `- D-01`, `- D-02`, 미해결 질문 확정 답변 ① | §9 | §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` (스크롤 캡처·주석·외부 업로드 제외, 가시 전제) | §2 | §5 | 통과 |
| ⑧ 용어·표기·선호·기각 접근 | `- D-01`/`D-02` 폐기 대안, 단방향 유지(역방향 채널 기각) | §6·§7 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` (`macOS(Darwin 25.6.0)`, `zsh`, Chrome MV3, HEAD `69e3e26`, 재현 시나리오) | §5·§9 | §2·§4 | 통과 |
| ⑩ 미확정·가정 | `## 미해결 질문`(확정 완료)·`## 제약`(수치 spec 확정) | §9·§10 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` (캡처 시점 첫 결정 반영, specplan 완료 후 구현 착수) | §1·§9(모의 독해) | §3·§6 | 통과 |

- **새 세션 모의 독해 판정**: 통과 — `spec.md`와 `plan.md`만으로 캡처 시점(단방향 자동 캡처), 권한 무변경, 크롭·압축 수치, `POST /screenshots` 및 `ScreenshotStore` 상한, `get_screenshot` MCP 계약, 검증 명령까지 추가 질문 없이 즉시 구현 착수 가능하다.

## 10. 미해결 질문 (Open questions)
- 없음
