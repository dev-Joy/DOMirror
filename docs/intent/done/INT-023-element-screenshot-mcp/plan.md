# Plan: 요소·코멘트 단위 스크린샷 캡처와 MCP 제공
- Intent: [INT-023](intent.md) | Tier: 3 | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:35:34+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **산정 등급**: **Tier 3 (Strict)**
- **근거**:
  1. 모노레포 3개 패키지(`packages/shared`, `packages/extension`, `packages/server`) + 테스트 + `README.md`에 걸친 다중 모듈 구현.
  2. 신규 공개 계약 추가: 로컬 HTTP 엔드포인트 `POST /screenshots` 및 7번째 MCP 도구 `get_screenshot`(및 기존 목록 도구 선택 필드 `hasScreenshot?: boolean`).
  3. Chrome MV3 익스텐션의 브라우저 API(`chrome.tabs.captureVisibleTab`, `OffscreenCanvas`, `createImageBitmap`)와 서버 메모리 저장소(`ScreenshotStore`) 신규 도입으로 전체 빌드·정적 분석·단위/통합 테스트 및 브라우저(또는 익스텐션 런타임) 검증이 필요.

## 2. 실행 순서 (Steps)
기준 커밋 `69e3e26` · 환경 `macOS(Darwin 25.6.0)`, `zsh`, Node `>=22.12`, `pnpm@10.26.1`.

### Step 1. Shared 상수·타입 정의 (`packages/shared`)
- **대상 파일**: `packages/shared/src/constants.ts:1-18`, `packages/shared/src/types.ts:1-194`
- **작업**:
  - `SCREENSHOTS_PATH = '/screenshots'` 상수 추가.
  - `ScreenshotTargetType`, `ScreenshotMimeType`, `CaptureRect`, `CaptureTarget`, `ElementScreenshotInput`, `ElementScreenshot`, `PostScreenshotsRequest`, `PostScreenshotsResponse` 타입 정의.
  - `ContentToWorkerMessage`, `ContentToWorkerCommentsMessage`에 선택 필드 `captureTargets?: CaptureTarget[]` 추가.
- **검증**: `pnpm --filter @domirror/shared build && pnpm --filter @domirror/shared typecheck`
- **롤백**: `git checkout -- packages/shared/src/constants.ts packages/shared/src/types.ts`

### Step 2. Server 메모리 저장소 및 HTTP 엔드포인트 (`packages/server`)
- **대상 파일**: `packages/server/src/screenshot-store.ts`(신규), `packages/server/src/schema.ts:67,119,148`, `packages/server/src/http.ts:22,48-90,148,150,154-158,160-183`
- **작업**:
  - `ScreenshotStore` 구현: 최대 `100`건·총 `20 MiB`(`20 * 1024 * 1024 bytes`) FIFO 퇴거, 동일 `targetId` 최신본 덮어쓰기, `get(targetId, targetType?)`, `has(targetId)`, `deleteMany(ids)`.
  - `schema.ts`에 `postScreenshotsSchema` 추가(장당 `byteLength <= 262_144`, base64·치수·mimeType 검증).
  - `http.ts`에 `POST /screenshots` 라우트 연결(기존 `MAX_BODY_BYTES = 1024 * 1024`, `localhostHostValidation()`, `isOriginAllowed` 그대로 적용).
- **검증**: `ScreenshotStore` 단위 테스트 + `POST /screenshots` HTTP 통합 테스트 (`pnpm test -- packages/server`)
- **롤백**: `git checkout -- packages/server/src/schema.ts packages/server/src/http.ts && rm -f packages/server/src/screenshot-store.ts`

### Step 3. Server MCP 도구 `get_screenshot` 및 기존 도구 연동 (`packages/server`)
- **대상 파일**: `packages/server/src/mcp.ts:30-116`
- **작업**:
  - `get_screenshot` 도구 등록(`targetId`, 선택 `targetType` 입력 → 존재 시 `ImageContent` + 메타데이터 `TextContent`, 미존재 시 `isError: false` + `found: false` 텍스트 반환).
  - `list_pending_changes`, `list_comments`, `list_pending_content_changes` 응답 항목에 스크린샷 보유 시 `hasScreenshot: true` 선택 필드 부착(기존 필수 필드 무변경).
  - `mark_changes_applied`, `mark_comments_resolved`, `mark_content_changes_applied`에서 처리된 `ids`를 `screenshotStore.deleteMany(ids)`로 정리.
- **검증**: `@modelcontextprotocol/client@2.4.0` 기반 MCP 통합 테스트 (`pnpm test -- packages/server`)
- **롤백**: `git checkout -- packages/server/src/mcp.ts`

### Step 4. Extension 캡처·크롭 유틸 및 Relay 전송 (`packages/extension`)
- **대상 파일**: `packages/extension/src/screenshot.ts`(신규), `packages/extension/src/relay.ts:16,41-77,79-104,112-130`, `packages/extension/src/message-guard.ts:4-24`
- **작업**:
  - `screenshot.ts` 구현: `captureVisibleTab` 래퍼(예외 미전파), `16px` 패딩·뷰포트 클램프·실측 스케일 환산·`1280px` 축소·`image/webp(0.82)` 우선(`image/jpeg(0.82)` 폴백)·`256 KiB` 초과 시 `quality 0.6` → `800px` 1회 재압축 후 초과 스킵.
  - `relay.ts`에 `postScreenshots(port, screenshots)` 추가: base64 합계 `768 KiB` 기준 청크 분할 전송, `RELAY_TIMEOUT_MS = 10_000`, 실패 시 `{ ok: false, error }` 반환.
  - `message-guard.ts`에서 선택적 `captureTargets` 형식 검증 추가.
- **검증**: 크롭·리사이즈·청크 분할·실패 격리 단위 테스트 (`pnpm test -- packages/extension`)
- **롤백**: `git checkout -- packages/extension/src/relay.ts packages/extension/src/message-guard.ts && rm -f packages/extension/src/screenshot.ts`

### Step 5. Extension 좌표 수집 및 Service Worker 연동 (`packages/extension`)
- **대상 파일**: `packages/extension/src/applier.ts:78-117`, `packages/extension/src/content.ts:482-546,597-623,732,1144-1151,1539-1608,1644`, `packages/extension/src/service-worker.ts:37-55`
- **작업**:
  - `applier.ts`: `AppliedStyles`에서 변경 대상 요소 조회 메서드 노출(`content.ts`가 `change.id`별 `Element`를 찾아 `getBoundingClientRect()` 수집).
  - `content.ts`: `onSend`와 `sendComments`(신규 작성 및 `onResend` 재전송 포함)에서 가시 요소의 `captureTargets`를 수집해 메시지에 첨부. `chrome.storage.local`에는 바이너리 미저장.
  - `service-worker.ts`: `domirror:send` 및 `domirror:send-comments` 처리 시 기존 전송을 수행하면서 `captureTargets`가 있으면 배치당 `captureVisibleTab` 최대 1회 호출 → 크롭 → `postScreenshots` 수행(실패해도 기존 `SendChangesResult`에 영향 없음).
  - `manifest.json:1-9`는 권한 변경 없이 유지 확인.
- **검증**: `service-worker` 실패 격리 테스트 + `pnpm run build` (`packages/extension` Vite 번들 확인)
- **롤백**: `git checkout -- packages/extension/src/applier.ts packages/extension/src/content.ts packages/extension/src/service-worker.ts`

### Step 6. 문서 갱신 및 전체 검증 (`README.md`, 전체 워크스페이스)
- **대상 파일**: `README.md:140-156`
- **작업**:
  - `README.md` MCP 도구 표에 `get_screenshot` 추가 및 `hasScreenshot` 선택 필드 설명 반영.
  - 전체 타입체크·린트·테스트·빌드 실행.
- **검증**: `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- **롤백**: `git checkout -- README.md`

## 3. Intent 태스크 매핑
- 현재 `intent.md` 태스크 상태: `T-01 [P2] (착수 시 분해 예정)` (미분해)
- 착수(`planned` → `active`) 시 권장 태스크 분해 매핑:

| Intent 태스크(권장) | 매핑 Step | 대응 FR / AC |
| :--- | :--- | :--- |
| `T-01` Shared 스크린샷 타입·상수 정의 | Step 1 | FR-1, FR-3, FR-4 |
| `T-02` Server `ScreenshotStore` + `POST /screenshots` 구현 및 테스트 | Step 2 | FR-4 / AC-5, AC-6 |
| `T-03` Server MCP `get_screenshot` 도구 및 기존 도구 연동 | Step 3 | FR-5, FR-6 / AC-7 |
| `T-04` Extension 캡처·크롭 유틸 및 `relay.postScreenshots` 구현 | Step 4 | FR-2, FR-3 / AC-2, AC-4 |
| `T-05` Extension `content.ts` 좌표 수집 및 `service-worker.ts` 비차단 연동 | Step 5 | FR-1, FR-2, FR-3 / AC-1, AC-3 |
| `T-06` `README.md` 갱신 및 전체 빌드·테스트·정합성 검증 | Step 6 | AC-8 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A SSOT)**: `게이트: 필수(하드) / 근거: ① Tier 3, ② 공개 계약 변경 / 방식: 2-pass`
- **정적 분석 · 타입체크 · 빌드** (`package.json:1-23` 기준):
  - `pnpm run typecheck` (`pnpm --filter @domirror/shared build && pnpm -r typecheck`) — Exit Code 0
  - `pnpm run lint` (`oxlint .`) — Exit Code 0
  - `pnpm run build` (`pnpm -r build`) — Exit Code 0
- **단위 · 통합 테스트**:
  - `pnpm test` (`vitest run`) — 기존 전체 테스트 + 신규 테스트(AC-2~AC-7) 100% Pass
- **브라우저 / 익스텐션 런타임 확인 (Tier 3 F-E 해당)**:
  - `packages/extension` 빌드 산출물(`dist/`) 검증 및 브라우저 검증 체인(`ego-browser → Aside MCP → 프로젝트 E2E`) 가능 여부 확인. 익스텐션 로드 자동화가 환경 제약으로 불가한 경우 단위/모킹 테스트 증거와 미수행 사유를 완료 보고에 명시.
- **최종 완료 조건**:
  - `zAgent-code-tester` Pass 보고 + `zAgent-conformance-reviewer` 상시 2-pass `PASS`(또는 비차단 근거 1줄 기재 `PASS_WITH_NOTES`).

## 5. 리스크 · 파급
| 리스크 / 파급 | 영향 범위 | 대응 전략 |
| :--- | :--- | :--- |
| Chrome `captureVisibleTab` 권한·rate limit·제한 페이지 오류 | `service-worker.ts`, `screenshot.ts` | 배치당 최대 1회 호출, `try/catch` 완전 격리로 기존 `/changes`·`/comments` 전송 무영향 보장 |
| 대량 변경 전송 시 `1 MiB` 요청 본문 초과 (`http.ts:22`) | `relay.ts`, `http.ts` | 장당 `256 KiB` 상한 + `768 KiB` 청크 분할 전송, 기존 `MAX_BODY_BYTES` 무변경 |
| 서버 메모리 장기 누적 | `screenshot-store.ts` | `100`건 / `20 MiB` FIFO 퇴거 + `mark_*` 도구 호출 시 연동 삭제 |
| `intent.md` 범위·결정 이탈 (`D-01`, `D-02`, 단방향 유지) | 전체 | 역방향 채널·스크롤 캡처·이미지 주석·외부 업로드·`IDEA-20261125-02` 기능 엄격 배제 |
| 기존 MCP 클라이언트 호환성 깨짐 | `mcp.ts`, `README.md` | 기존 6개 도구 입력/필수 출력 무변경, `hasScreenshot?: boolean` 선택 필드만 추가 |

## 6. 실행 흐름
```mermaid
flowchart TD
    S1["Step 1: Shared 상수·타입 정의"] --> S2["Step 2: Server ScreenshotStore · POST /screenshots"]
    S1 --> S4["Step 4: Extension 크롭 유틸 · relay.postScreenshots"]
    S2 --> S3["Step 3: Server MCP get_screenshot · 기존 도구 연동"]
    S4 --> S5["Step 5: Extension 좌표 수집 · service-worker 연동"]
    S3 --> S6["Step 6: README 갱신 · 전체 typecheck/lint/test/build"]
    S5 --> S6
    S6 --> T["zAgent-code-tester (Tier 3 전수 검증)"]
    T --> R["zAgent-conformance-reviewer (필수 하드 2-pass)"]
```
