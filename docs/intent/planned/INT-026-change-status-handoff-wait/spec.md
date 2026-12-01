# Spec: 변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구
- Intent: [INT-026](intent.md) | Status: planned | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:50:47+09:00

## 1. 개요
- **원 요구·출처**: "https://designmode.app/가 내가 원하는 기능인데 내가 차용할게 있을까?" — 비교 후 사용자가 선택(⑦ 상태 3단계·핸드오프). 출처: designmode.app MCP `set_change_status`(todo/in_progress/resolved), "Send to Agent" 핸드오프 신호, `wait_for_handoff`(최대 20초, sessionId·after 커서).
- **문제**: 상태가 `pending/applied`(코멘트 `open/resolved`) 2단계뿐이라 에이전트가 처리 중인 항목을 사용자가 알 수 없고, 여러 에이전트·세션이 같은 항목을 중복 처리할 수 있다. 또 "에이전트에 보내기"를 눌러도 에이전트는 그 시점을 알 수 없어 사용자가 매번 "가져가라"고 따로 말해야 한다.
- **재현**: 전송 후 에이전트가 `list_pending_changes`를 직접 호출하기 전까지 아무 일도 없음(기준 HEAD `69e3e26`, 로컬 서버 `127.0.0.1:47321`).
- **목표**: ① 스타일 변경·콘텐츠 변경·코멘트에 `in_progress`(처리 중) 상태 추가 + MCP 통합 도구 `set_status`로 상태 변경 ② 패널 변경 내역·코멘트 목록에 처리 중/완료 상태 표시 ③ MCP 대기 도구 `wait_for_handoff`가 "에이전트에 보내기" 신호 또는 새 pending 항목 도착 시(또는 제한 시간 경과 시) 새 묶음 정보와 함께 반환.
- **확정된 intent 질문(2026-12-01)**: 대기 도구는 ③ '에이전트에 보내기' 신호 또는 새 pending 항목 도착 시 반환, 제한 시간은 도구 인자(상한 60초). 상태 변경 도구는 ① 통합 도구 `set_status({kind, ids, status})` 신규 + 기존 `mark_*` 도구 3개 유지.
- **INT-003 호환성 대조 결과(인계 지시)**: INT-003 `z_skill_domirror` 흐름은 `list_pending_changes` → 소스 수정 → `mark_changes_applied`(`docs/intent/done/INT-003-zagentset-domirror-skill/intent.md:14`), 계약 `list_pending_changes() -> {changes}`·`mark_changes_applied({ids min1}) -> {applied, notFound}`(INT-003 `spec.md:125-126`), `status: 'pending'|'applied'` 가정(`spec.md:130`), 0건 종료(`spec.md:93`), applied id만 1회 표시(`spec.md:102`), AC-7 `/health` pending 감소 확인(`spec.md:156`). 본 명세는 기존 6개 도구 이름·입력·출력과 `list_*` 필터(pending/open만)를 바꾸지 않으므로(FR-4) 이 흐름은 그대로 동작한다. `in_progress`는 `set_status`를 쓰는 에이전트만 만들며, 그 항목은 `list_*`·`/health` pending에서 빠지는 것이 의도(중복 처리 방지)다(SD-2). 단, INT-003 문서의 `mcp.ts:26/:41`, `schema.ts:45-47` 인용은 현재 행(`mcp.ts:31/:50`, `schema.ts:83-85`)과 다르다(참고용, INT-003 문서 수정 범위 밖).
- **다음 단계**: §10 미해결 질문 1건 HITL 확정 → 구현 착수는 사용자 명시 지시 후 `plan.md` Step 1부터.

## 2. 범위 (In-scope / Out-of-scope)
### In-scope
- `packages/shared`: status 유니온 3곳에 `in_progress` 추가, `/status` 응답 타입·경로 상수, 익스텐션→워커 상태 조회 메시지 타입.
- `packages/server`: zod enum 6곳 확장, 저장소 3종 `setStatus`, 핸드오프 이벤트 허브(신규 모듈), HTTP `GET /status`, POST 수신 시 이벤트 발행, MCP `set_status`·`wait_for_handoff` 신규(총 8개 도구).
- `packages/extension`: 상태 조회(relay·service-worker·message-guard), 패널 변경 내역 처리 상태 표시(§10 Q1 확정안), 코멘트 목록 서버 처리 상태 표시, 폴링.
- 테스트(`packages/server/test/`, `packages/extension/test/`), `README.md` MCP 도구 표·HTTP 경로 안내.
### Out-of-scope
- 다중 사용자·원격 세션, 클라우드 중계, 에이전트 존재(presence) 표시(intent 범위 밖).
- 백그라운드 상시 감시·푸시(SSE·WebSocket) — 대기 도구는 상한 있는 long-poll만(intent 제약).
- 기존 status 값·기존 MCP 도구 6개의 이름·입력·출력 변경, `list_*` 필터 의미 변경.
- 별도 `POST /handoff` 엔드포인트(SD-6에서 기각), 0건 전송 시 신호 발행(SD-7).
- 상태 영속화(현행 프로세스 메모리 유지), INT-003 스킬·`z_skill_domirror` 문서 수정, `designmode.app`의 `sessionId` 개념 도입.

## 3. 영향 시스템 · 모듈 · 데이터
> 기준 HEAD `69e3e26`. 모든 `경로:라인`은 작성 시점 실제 파일에서 ±0행 재확인했다. intent `- 참조:`와 차이 나는 항목은 **(정정)** 표기.

| 영역 | `경로:라인` | 실측 사실 | 변경 |
| :--- | :--- | :--- | :--- |
| 공유 타입 | `packages/shared/src/types.ts:62` | `StyleChange`의 `status: 'pending' \| 'applied';`(인터페이스 `:39` 시작, `:63` 종료) | `'pending' \| 'in_progress' \| 'applied'` |
| 공유 타입 | `packages/shared/src/types.ts:116` | `interface ContentChangeBase`(`:110-117`)의 `status: 'pending' \| 'applied';` — `TextContentChange`(`:119`)·`RemoveContentChange`(`:126`)가 extends | 동일 확장 |
| 공유 타입 | `packages/shared/src/types.ts:150` | `ScreenComment`(`:143` 시작)의 `status: 'open' \| 'resolved';` | `'open' \| 'in_progress' \| 'resolved'` |
| 공유 타입 | `packages/shared/src/types.ts:84-88` | `HealthResponse { name; version; pending }` | 불변 |
| 공유 타입 | `packages/shared/src/types.ts:90`·`:190` | `ContentToWorkerMessage`(`type: 'domirror:send'`)·`ContentToWorkerCommentsMessage`(`'domirror:send-comments'`) | 상태 조회 메시지 타입 추가 |
| 경로 상수 | `packages/shared/src/constants.ts:5-10` | `DEFAULT_PORT = 47321`(`:5`), `CHANGES_PATH`·`MCP_PATH`·`HEALTH_PATH`·`COMMENTS_PATH`·`CONTENT_CHANGES_PATH` | `STATUS_PATH = '/status'` 추가 |
| zod | `packages/server/src/schema.ts:83-85` | `StyleChangeSchema = StyleChangeInputSchema.extend({ status: z.enum(['pending', 'applied']) })`(enum `:84`) | enum 확장 |
| zod | `packages/server/src/schema.ts:134-136` | `ScreenCommentSchema … status: z.enum(['open', 'resolved'])`(enum `:135`) | enum 확장 |
| zod **(정정)** | `packages/server/src/schema.ts:175-178`, `:180-189` | intent 인용 `:176-186`은 범위 일부. 실제 `ContentChangeSchema` `:175-178`(enum `:176`·`:177`), `PendingContentChangeSchema` `:180-189`(enum `:182`·`:186`) — content enum 총 4곳 | 4곳 확장 |
| 저장소 | `packages/server/src/store.ts:7-13` | `upsert`: 같은 id는 덮어쓰고 `pending`으로 되돌림(`:10`) | 불변(SD-4) |
| 저장소 | `packages/server/src/store.ts:15-17`·`:19-33`·`:35-37` | `listPending`(`status === 'pending'` `:16`), `markApplied` 멱등 `{applied; notFound}`, `pendingCount` | `setStatus` 추가 |
| 저장소 | `packages/server/src/content-store.ts:7-13`·`:15-17`·`:19-33`·`:35-37` | `ChangeStore`와 동일 구조(`:10` pending 리셋, `:16` 필터) | `setStatus` 추가 |
| 저장소 | `packages/server/src/comment-store.ts:3`·`:9-22`·`:25-27`·`:30-43`·`:46-48` | `MAX_COMMENTS = 500`, `upsert`는 기존 status 유지 `prev?.status ?? 'open'`(`:13`)·초과 시 최오래 삭제(`:16-20`), `listOpen`(`=== 'open'` `:26`), `markResolved` 멱등, `count` | `setStatus` 추가 |
| 저장소 공통 | `store.ts:3`, `comment-store.ts:5`, `content-store.ts:3` | 모두 프로세스 메모리 `Map`, 영속 저장 없음. EventEmitter 등 알림 장치 없음 | 신규 허브는 별도 모듈 |
| MCP | `packages/server/src/mcp.ts:22-26`·`:28` | `createMcpFactory(store, commentStore, contentStore = new ContentChangeStore())`, 요청마다 `new McpServer`; 저장소는 factory 바깥 공유(`:21` 주석) | 허브 인자 추가(기본값) |
| MCP **(정정)** | `packages/server/src/mcp.ts:30-116` | intent 인용 `:31-106`은 첫·마지막 도구명 행. 등록 블록은 `:30`~`:116`, `return server` `:118`. 도구: `list_pending_changes` `:31`(`:46`), `mark_changes_applied` `:50`(`ids` `:54`, `store.markApplied` `:58`), `list_comments` `:62`(`:73`), `mark_comments_resolved` `:77`(`:83`, `:87`), `list_pending_content_changes` `:91`(`:102`), `mark_content_changes_applied` `:106`(`:111`, `:115`). wait/poll 0건, 핸들러 6개 모두 동기 | 도구 2개 추가 |
| MCP | `packages/server/src/mcp.ts:14-19` | `jsonResult` → `{content:[{type:'text'}], structuredContent}` | 재사용 |
| HTTP | `packages/server/src/http.ts:140-145`·`:149` | `createHttpServer({store, commentStore, contentStore?, extensionId?})`, `createMcpHandler(createMcpFactory(...))` | 허브 생성·주입 |
| HTTP | `packages/server/src/http.ts:154`·`:155-158` | Host 검증 → Origin 검증(거부 403)이 전 경로 앞단 | 신규 경로도 자동 적용 |
| HTTP | `packages/server/src/http.ts:162`·`:166-169`·`:170`·`:175`·`:179`·`:183` | `/mcp`, `GET /health`(`pending: store.pendingCount()` 스타일만), `POST /changes`, `POST /comments`, `POST /content-changes`, 404 | `GET /status` 추가, POST 3종 성공 후 이벤트 발행 |
| HTTP | `packages/server/src/http.ts:22`·`:33` | `MAX_BODY_BYTES = 1024 * 1024`, CORS 헤더 없음 | 불변 |
| Origin | `packages/server/src/origin.ts:9` | 헤더 없음 허용, `chrome-extension://<id>` 허용, 그 외 거부 | 불변 |
| CLI | `packages/server/src/cli.ts:10`·`:35-36`·`:39-42`·`:53` | `HOST = '127.0.0.1'`, 포트 `--port`→`DOMIRROR_PORT`→`DEFAULT_PORT`, 저장소 3종 생성 후 `createHttpServer`, `server.listen(port, HOST)` | 불변(허브는 `createHttpServer` 내부 생성) |
| 익스텐션 전송 **(정정)** | `packages/extension/src/content.ts:482-546` | intent 인용 `:481-554` → 실제 `onSend` `:482-546`, `onSendClick` `:547`, `onVerify` `:550~`. `handlers.collect()`(`:489`), 0건이면 "보낼 변경 내역이 없습니다" 후 return(`:491-494`), `chrome.runtime.sendMessage`(`:504`), 성공 시 `handlers.onSent(styleSent, contentSent)`(`:512`) | 성공 후 상태 조회 트리거 |
| 익스텐션 버튼 | `packages/extension/src/content.ts:405`·`:407`·`:659`·`:690` | `sendButton` 생성, `textContent = '에이전트에 보내기'`, `addEventListener('click', onSendClick)`, 해제 | 불변 |
| 익스텐션 렌더 | `packages/extension/src/content.ts:1520-1521`·`:1644` | `#renderChanges()` → `renderChanges(...)`, `renderCommentList(this.#commentList, items, { onResend })` | 상태 인자 전달 |
| 서비스 워커 | `packages/extension/src/service-worker.ts:37-55` | `onMessage` 발신자 검증(`:38`), `isSendMessage` → `sendAllChanges`(`:40-45`), `isSendCommentsMessage` → `postComments`(`:47-52`), 둘 다 `return true` | 상태 조회 분기 추가 |
| 메시지 가드 | `packages/extension/src/message-guard.ts:4`·`:16` | `isSendMessage`, `isSendCommentsMessage` | `isStatusMessage` 추가 |
| relay | `packages/extension/src/relay.ts:41`·`:49`·`:79-86`·`:88-95`·`:97-104`·`:112-130` | `postJson`, endpoint `http://127.0.0.1:${port}${path}`, `postChanges`→`/changes`, `postComments`→`/comments`, `postContentChanges`→`/content-changes`, `sendAllChanges`(둘 다 있으면 `Promise.all` 병렬). 익스텐션 fetch는 POST만, `/health` 참조 0건 | `getStatus` 추가 |
| 로컬 변경 로그 | `packages/extension/src/change-log.ts:75-81` | `settleSent`: 보낸 값과 같은 항목은 로컬 로그에서 **뺀다** → 보낸 항목은 패널 변경 내역에 남지 않음. `content-log.ts:94` `settleSentContent`도 같은 정리 | 불변(§10 Q1 참조) |
| 패널 | `packages/extension/src/panel.ts:683`·`:700` | `renderChanges(container, log, handlers, disabled, contentLog)`, 헤드 "변경 내역 N건" | 처리 상태 표시 |
| 코멘트 | `packages/extension/src/comment-log.ts:8`·`:11-15` | `CommentSendState = 'pending' \| 'sending' \| 'sent' \| 'failed'` — 브라우저 로컬 전송 상태(서버 open/resolved와 별개), `LocalComment.send` | 서버 상태 필드 추가 |
| 코멘트 UI | `packages/extension/src/comment-ui.ts:183-188`·`:214`·`:241-243`·`:250` | `STATE_TEXT`(전송 대기/전송 중…/전송 완료/전송 실패), `renderCommentList`, 상태 줄, 재전송 버튼 | 서버 상태 문구 병기 |
| 권한 | `packages/extension/manifest.json:8` | `"host_permissions": ["http://127.0.0.1/*"]` | 불변 |
| 테스트 | `packages/server/test/http.integration.test.ts:111`·`:114-121` | `StreamableHTTPClientTransport` 연결, `listTools` 이름 6개 배열 `toEqual` | 8개로 갱신 |
| 테스트 | `packages/server/test/`: `store.test.ts`, `comment-store.test.ts`, `http.integration.test.ts`, `origin.test.ts`, `protection.test.ts` / `packages/extension/test/`: `relay.test.ts`, `comment-log.test.ts`, `change-log.test.ts`, `content-log.test.ts` | `mcp.test.ts`·`schema.test.ts`·`content-store.test.ts` 없음. 루트 `vitest.config.ts`가 `packages/*/test/**/*.test.ts` 포함 | 신규·보강 |
| 문서 | `README.md:130`·`:140`·`:142-149`·`:277` | "## 4. Claude Code에 서버 등록", "MCP 도구:" 표(`:144` `list_pending_changes` ~ `:149` `mark_comments_resolved`), 코멘트 사용법 | 표·설명 갱신 |
| 의존성 | `packages/server/package.json` | `@domirror/shared` workspace, `@modelcontextprotocol/node` 2.1.2, `@modelcontextprotocol/server` 2.4.0, `zod` 4.6.7; dev `@modelcontextprotocol/client` 2.4.0 | 추가 0건 |

- **데이터**: 저장 형식은 기존 `Map` 항목의 `status` 값만 확장. 이벤트 허브는 순번(`cursor`)과 최근 이벤트 링 버퍼(최대 100건)만 메모리에 보관. 영속화 없음(재시작 시 소실, 커서 0부터 재시작).

## 4. 기능 요구사항 (FR-n)
- **FR-1 (status 확장)**: 스타일·콘텐츠 변경 status는 `'pending' | 'in_progress' | 'applied'`, 코멘트 status는 `'open' | 'in_progress' | 'resolved'`로 확장한다. 수정 지점: `types.ts:62`·`:116`·`:150`, `schema.ts:84`·`:135`·`:176`·`:177`·`:182`·`:186`(총 9곳). 리터럴 중복을 줄이려면 `types.ts`에 `ChangeStatus`·`CommentStatus` 타입 별칭을, `schema.ts`에 공용 `z.enum` 상수를 두어 재사용해도 된다(외부 노출 형태 동일).
- **FR-2 (저장소 상태 변경)**: `ChangeStore`·`ContentChangeStore`에 `setStatus(ids: string[], status: ChangeStatus): { updated: string[]; notFound: string[] }`, `CommentStore`에 `setStatus(ids, status: CommentStatus)`를 추가한다. 중복 id 1회 처리(`new Set`), 존재 id는 대상 status로 바꾸고 `updated`, 없으면 `notFound`(멱등). 기존 `markApplied`·`markResolved`는 시그니처·반환 키(`applied`/`resolved`)를 유지한다.
- **FR-3 (MCP `set_status`)**: 입력 `{ kind: 'style' | 'content' | 'comment', ids: string[] (min 1), status }`. `kind`별 허용 status: `style`·`content` → `pending|in_progress|applied`, `comment` → `open|in_progress|resolved`(zod `discriminatedUnion('kind', …)`로 불일치 거부). 출력 `{ updated: string[], notFound: string[] }`, `annotations: { idempotentHint: true }`. description에 "작업 시작 시 `in_progress`로 표시해 다른 에이전트의 중복 처리를 막고, 완료 시 `applied`/`resolved`, 포기 시 `pending`/`open`으로 되돌린다"를 명시한다.
- **FR-4 (하위 호환)**: 기존 도구 6개(`list_pending_changes`·`mark_changes_applied`·`list_comments`·`mark_comments_resolved`·`list_pending_content_changes`·`mark_content_changes_applied`)의 이름·입력·출력·annotations를 바꾸지 않는다. `list_*`는 기존대로 `pending`(코멘트 `open`)만 반환하고 `in_progress`는 제외한다. `GET /health`의 `pending`은 스타일 `pending` 건수(현행 의미) 유지.
- **FR-5 (핸드오프 이벤트 허브)**: 신규 모듈 `packages/server/src/handoff.ts`에 `HandoffHub`를 둔다. 이벤트 `{ seq, reason: 'handoff' | 'new_items', counts: { changes, contentChanges, comments } }`를 발행하며 `seq`는 1부터 단조 증가(`cursor` = 마지막 seq, 초기 0). 최근 100건 링 버퍼 보관. 대기자 등록·해제 API와 타이머·리스너 정리를 제공하고 `node:events` 또는 순수 콜백 집합만 쓴다(외부 의존성 0). 허브는 `createHttpServer`에서 1개 생성해 HTTP 라우트와 `createMcpFactory`(신규 선택 인자, 기본값 새 허브)에 공유 주입한다(요청마다 생성되는 `McpServer`와 무관하게 공유).
- **FR-6 (이벤트 발행 규칙, SD-6)**: `POST /changes`·`POST /content-changes` 성공(upsert 완료) 시 `reason: 'handoff'`, `POST /comments` 성공 시 upsert 결과 status가 `open`인 항목이 1건 이상이면 `reason: 'new_items'`를 발행한다(이미 `resolved`·`in_progress`로 유지된 재전송 코멘트만이면 발행 안 함). `counts`는 그 요청에서 `pending`/`open`이 된 건수.
- **FR-7 (MCP `wait_for_handoff`)**: 입력 `{ timeoutSeconds?: integer 1~60 (기본 20), after?: integer ≥ 0 }`. 동작: ① `after`가 있고 허브에 `seq > after` 이벤트가 있으면 즉시 반환 ② 아니면 다음 이벤트까지 대기하되, 첫 이벤트 후 **300ms 정착 구간** 동안 들어온 이벤트를 한 묶음으로 합친다(병렬 POST 2건 경합 대응, SD-8) ③ `timeoutSeconds` 경과 시 `reason: 'timeout'`. 출력 `{ reason: 'handoff' | 'new_items' | 'timeout', cursor: number, batch: { changes, contentChanges, comments }, pending: { changes, contentChanges, comments }, truncated: boolean }` — `reason`은 묶음에 `handoff`가 하나라도 있으면 `handoff`, `batch`는 묶음 이벤트 `counts` 합, `pending`은 반환 시점 `listPending().length`·`listOpen().length`, `truncated`는 `after`가 링 버퍼보다 오래돼 일부 이벤트를 합산하지 못한 경우 `true`. `annotations: { readOnlyHint: true }`. 핸들러는 `Promise`를 반환한다(SDK `BaseToolCallback`이 `Promise<SendResultT>` 허용).
- **FR-8 (`GET /status`)**: `STATUS_PATH = '/status'` 신규. 응답 `200 { changes: {id, status}[], contentChanges: {id, status}[], comments: {id, status}[] }`(전체 항목, 본문 필드 제외). 기존 Host·Origin 검증을 그대로 거친다(라우팅 앞단 `http.ts:154-158`). 응답 타입은 `packages/shared/src/types.ts`에 `StatusResponse`로 정의한다.
- **FR-9 (익스텐션 상태 조회 경로)**: `relay.ts`에 `getStatus(port, fetchImpl = fetch)`(`GET http://127.0.0.1:${port}/status`)를 추가하고, `service-worker.ts`에 `isStatusMessage`(신규 `{ type: 'domirror:status', port }`) 분기를 추가해 `{ ok: true, status } | { ok: false, error }`로 응답한다(`return true` 비동기 응답). content script는 직접 fetch하지 않는다(기존 경로 일관).
- **FR-10 (폴링, SD-9)**: 패널은 ① 패널 활성화 직후 ② "에이전트에 보내기" 전송 성공 직후 ③ 코멘트 전송 성공 직후 1회 조회하고, 추적 대상(이 탭 세션에서 보낸 변경 id 집합 + 로컬 코멘트 id) 중 최종 상태(`applied`/`resolved`)가 아닌 항목이 1건 이상이면 **5초** 간격으로 재조회, 0건이면 중지, 패널 dispose 시 즉시 중지한다. 조회 실패(서버 미기동 등)는 조용히 무시하고 다음 주기에 재시도한다.
- **FR-11 (패널 변경 내역 상태 표시)**: §10 Q1 확정안에 따라 표시한다. 권장안 적용 시: "변경 내역" 헤드(`panel.ts:700`) 옆에 이 탭 세션에서 보낸 스타일·콘텐츠 변경의 서버 상태 요약 `처리 대기 n · 처리 중 n · 완료 n`(0건 항목 생략, 추적 대상 0건이면 미표시). 보낸 변경 id 집합은 content script 메모리에만 보관(저장소·전송 계약 불변).
- **FR-12 (코멘트 목록 상태 표시)**: `LocalComment`에 선택 필드 `serverStatus?: ScreenComment['status']`를 두고(로컬 전용, 전송 계약 `ScreenCommentInput` 불변), 조회 결과로 갱신한다. 상태 줄(`comment-ui.ts:241-243`)은 `send === 'sent'`일 때 `serverStatus`가 `in_progress`면 "전송 완료 · 처리 중", `resolved`면 "전송 완료 · 처리 완료", 그 외는 기존 `STATE_TEXT` 그대로. 재전송 버튼 규칙(`:250`) 불변.
- **FR-13 (문서)**: `README.md` MCP 도구 표(`:142-149`)에 `set_status`·`wait_for_handoff` 행을 추가하고, 상태 3단계 의미·권장 에이전트 흐름(`wait_for_handoff` → `list_*` → `set_status(in_progress)` → 반영 → `mark_*_applied`/`set_status(applied)`)과 `GET /status` 경로를 안내한다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1 (외부 의존성 0)**: `package.json` `dependencies`·`devDependencies` 추가 0건. 신호 장치는 node 내장(`node:events`) 또는 순수 콜백만.
- **NFR-2 (로컬 전용·보안)**: 바인드 `127.0.0.1`(`cli.ts:10`·`:53`) 유지, 신규 `GET /status`도 Host·Origin 검증 적용, CORS 헤더 추가 금지(`http.ts:33`), 응답에 본문·소스 경로 등 상세 필드를 넣지 않는다(id·status만).
- **NFR-3 (하위 호환)**: INT-003 흐름(§1 대조) 무수정 동작. 기존 테스트 전수 Pass(도구 목록 단언 갱신 제외).
- **NFR-4 (자원 정리)**: 대기 1건당 타이머 1개·리스너 1개, 반환·타임아웃·연결 종료 시 모두 해제(누수 0). 동시 대기자 수 제한은 두지 않되 각 대기는 최대 60초.
- **NFR-5 (성능)**: 폴링 5초 간격·추적 대상 있을 때만, `/status` 응답은 id·status만(코멘트 최대 `MAX_COMMENTS = 500`). 정착 구간 300ms.
- **NFR-6 (환경)**: macOS(Darwin 25.6.0), zsh, Node `>=22.12`, pnpm `10.26.1`, Chrome MV3, 로컬 서버 `127.0.0.1:47321`.

## 6. 인터페이스 · 데이터 스키마
### 6.1 확정
```ts
// packages/shared/src/types.ts
export type ChangeStatus = 'pending' | 'in_progress' | 'applied';
export type CommentStatus = 'open' | 'in_progress' | 'resolved';
// StyleChange.status / ContentChangeBase.status: ChangeStatus, ScreenComment.status: CommentStatus

export interface StatusResponse {
  changes: { id: string; status: ChangeStatus }[];
  contentChanges: { id: string; status: ChangeStatus }[];
  comments: { id: string; status: CommentStatus }[];
}
export type ContentToWorkerStatusMessage = { type: 'domirror:status'; port: number };
export type StatusResult = { ok: true; status: StatusResponse } | { ok: false; error: string };

// packages/shared/src/constants.ts
export const STATUS_PATH = '/status';
```
```ts
// MCP set_status (packages/server/src/mcp.ts)
inputSchema: z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('style'), ids: z.array(z.string()).min(1), status: z.enum(['pending', 'in_progress', 'applied']) }),
  z.object({ kind: z.literal('content'), ids: z.array(z.string()).min(1), status: z.enum(['pending', 'in_progress', 'applied']) }),
  z.object({ kind: z.literal('comment'), ids: z.array(z.string()).min(1), status: z.enum(['open', 'in_progress', 'resolved']) }),
])
outputSchema: z.object({ updated: z.array(z.string()), notFound: z.array(z.string()) })

// MCP wait_for_handoff
inputSchema: z.object({ timeoutSeconds: z.number().int().min(1).max(60).optional(), after: z.number().int().min(0).optional() })
outputSchema: z.object({
  reason: z.enum(['handoff', 'new_items', 'timeout']),
  cursor: z.number().int(),
  batch: z.object({ changes: z.number().int(), contentChanges: z.number().int(), comments: z.number().int() }),
  pending: z.object({ changes: z.number().int(), contentChanges: z.number().int(), comments: z.number().int() }),
  truncated: z.boolean(),
})
```
- MCP 도구 총 8개: 기존 6개 + `set_status` + `wait_for_handoff`.
- 상수: 기본 대기 20초, 상한 60초, 정착 300ms, 링 버퍼 100건, 폴링 5초.

### 6.2 초안 (구현 시 조정 가능, 외부 계약 아님)
```ts
// packages/server/src/handoff.ts
export type HandoffReason = 'handoff' | 'new_items';
export interface HandoffCounts { changes: number; contentChanges: number; comments: number }
export class HandoffHub {
  get cursor(): number;
  publish(reason: HandoffReason, counts: HandoffCounts): void;
  /** after 이후 이벤트가 있으면 즉시, 없으면 다음 이벤트+정착 구간 또는 timeoutMs까지 대기. */
  wait(opts: { timeoutMs: number; after?: number; settleMs?: number; signal?: AbortSignal }): Promise<{
    reason: HandoffReason | 'timeout'; cursor: number; batch: HandoffCounts; truncated: boolean;
  }>;
}
```
- `createMcpFactory(store, commentStore, contentStore = new ContentChangeStore(), handoff = new HandoffHub())` — 기존 호출부·테스트 호환.
- `createHttpServer` opts에 `handoff?: HandoffHub` 선택 추가(테스트 주입용), 미지정 시 내부 생성.

### 6.3 용어·기각 접근
- **핸드오프**: 사용자가 "에이전트에 보내기"로 묶음을 넘긴 시점. 본 명세에서는 `POST /changes`·`POST /content-changes` 수신으로 판정(SD-6).
- **기각**: 별도 `POST /handoff` 엔드포인트(SD-6), 종류별 `mark_*_in_progress` 3개(intent 질문 ② 기각), 대기 도구 고정 20초(intent 질문 ①·② 기각), SSE/WebSocket 푸시(intent 제약), `sessionId` 도입(범위 밖).

## 7. 예외 · 엣지 케이스
- **E-1 (타임아웃)**: 이벤트 없이 `timeoutSeconds` 경과 → `reason: 'timeout'`, `batch` 0, `cursor`는 현재값.
- **E-2 (인자 범위 밖)**: `timeoutSeconds` 0·61·비정수, `after` 음수 → zod 검증 오류(MCP 에러 결과). 클램프하지 않는다.
- **E-3 (`after`가 미래)**: `after > cursor`(서버 재시작으로 seq 리셋) → `after`를 무시하고 호출 이후 이벤트를 대기한다.
- **E-4 (`after`가 링 버퍼보다 오래됨)**: 보관된 이벤트만 합산해 즉시 반환, `truncated: true`. 에이전트는 `list_*`로 전체를 확인한다.
- **E-5 (동시 대기자)**: 같은 이벤트에 모든 대기자가 반환된다(브로드캐스트). 중복 처리 방지는 `set_status(in_progress)` + `list_*` 제외로 한다.
- **E-6 (클라이언트 연결 끊김)**: SDK 콜백 `ctx`에 취소 신호가 있으면 즉시 대기 해제, 없으면 타임아웃(최대 60초)에 해제(착수 시 SDK 2.4.0 `ctx` 확인).
- **E-7 (병렬 POST 경합)**: `sendAllChanges`가 `/changes`·`/content-changes`를 병렬 전송(`relay.ts:112-130`) → 정착 300ms로 한 묶음 처리. 300ms를 넘는 지연은 다음 호출이 `after`로 회수.
- **E-8 (`in_progress` 중 재전송)**: 변경은 upsert가 `pending`으로 리셋(`store.ts:10`, `content-store.ts:10`) — 사용자가 새 값을 보낸 것이므로 재처리 대상이 맞다(SD-4). 코멘트는 기존 status 유지(`comment-store.ts:13`).
- **E-9 (`set_status` 미존재 id·kind 불일치)**: 미존재는 `notFound`, `kind`와 `status` 조합 불일치(예: `comment` + `applied`)는 zod 거부.
- **E-10 (0건 전송)**: `onSend` 0건 분기(`content.ts:491-494`)는 서버 호출이 없으므로 핸드오프 신호도 없다(SD-7).
- **E-11 (서버 미기동·재시작)**: `/status` 실패는 표시 생략·조용히 재시도. 재시작으로 id가 사라지면 해당 id를 추적 대상에서 제거한다.
- **E-12 (코멘트 500건 초과 삭제)**: 서버에서 지워진 코멘트는 `/status`에 없음 → `serverStatus` 미갱신(기존 표시 유지).
- **E-13 (MCP 클라이언트 타임아웃이 60초 미만)**: 클라이언트가 먼저 끊으면 E-6 경로로 정리된다. 기본값 20초로 일반 클라이언트 허용 범위 내를 가정(§9 가정).

## 8. 수용 기준 (AC-n)
- **AC-1 (FR-1)**: `rg -n "in_progress" packages/shared/src/types.ts packages/server/src/schema.ts`로 status 정의 지점이 모두 확장됨을 확인(타입 별칭·공용 enum 사용 시 정의부 + 9개 사용 지점이 별칭·상수를 참조), `pnpm typecheck` Exit 0.
- **AC-2 (FR-2)**: 저장소 단위 테스트 — `setStatus(['a'], 'in_progress')` 후 `listPending()`/`listOpen()`에서 제외되고 `pendingCount()` 감소, `setStatus(['a'], 'pending')`으로 재포함, 미존재 id는 `notFound`, 중복 id 1회. `store.test.ts`·`comment-store.test.ts` 보강 + `content-store.test.ts` 신규 Pass.
- **AC-3 (FR-3·FR-4)**: `http.integration.test.ts`의 `listTools` 단언(`:114-121`)이 8개 이름(`list_comments`, `list_pending_changes`, `list_pending_content_changes`, `mark_changes_applied`, `mark_comments_resolved`, `mark_content_changes_applied`, `set_status`, `wait_for_handoff`) 정렬 배열과 일치.
- **AC-4 (FR-3)**: 통합 테스트 — `POST /changes` 후 `set_status({kind:'style', ids, status:'in_progress'})` → `{updated:[id], notFound:[]}`, 이어 `list_pending_changes` 결과에서 제외, `GET /health` `pending` 감소. `{kind:'comment', status:'applied'}`는 오류 결과.
- **AC-5 (FR-5~FR-7)**: 통합 또는 허브 단위 테스트 — ① `timeoutSeconds: 1` 무이벤트 → 약 1초 후 `reason: 'timeout'` ② 대기 중 `POST /changes` → `reason: 'handoff'`, `batch.changes` = 보낸 건수 ③ 대기 중 `POST /comments`(신규) → `reason: 'new_items'` ④ 이벤트 후 `after: 직전 cursor`로 호출 → 즉시 반환 ⑤ 300ms 내 `/changes`·`/content-changes` 연속 POST → 1회 반환에 두 건수 합산 ⑥ 반환·타임아웃 후 허브 대기자 0(누수 없음). `handoff.test.ts` 신규 + 통합 보강 Pass.
- **AC-6 (FR-4, INT-003 호환)**: 기존 `list_pending_changes` → `mark_changes_applied` 통합 테스트가 수정 없이 Pass, 출력 키 `applied`/`notFound`·`resolved`/`notFound` 불변.
- **AC-7 (FR-8·NFR-2)**: `GET /status` → 200, 세 배열에 `{id, status}`만 포함. `Origin: http://localhost:3000` 요청 → 403. CORS 헤더 없음.
- **AC-8 (FR-9)**: `relay.test.ts` — `getStatus`가 `http://127.0.0.1:<port>/status`를 GET으로 호출하고 성공·실패를 `StatusResult`로 반환. `message-guard` `isStatusMessage` 판별 테스트.
- **AC-9 (FR-10~FR-12, 브라우저)**: 익스텐션 로드 상태에서 ① 변경 전송 후 헤드에 "처리 대기 n" 표시 ② 에이전트(MCP 클라이언트)가 `set_status(in_progress)` → 5초(+1주기) 내 "처리 중 n" ③ `mark_changes_applied` → "완료 n" 후 폴링 중지 ④ 코멘트 상태 줄 "전송 완료 · 처리 중"/"전송 완료 · 처리 완료" ⑤ 서버 중지 시 오류 노출 없음 ⑥ 콘솔 에러 0건.
- **AC-10 (FR-13)**: `README.md` MCP 도구 표에 8개 도구 행, `GET /status` 안내 존재.
- **AC-11 (NFR-1)**: `git diff -- '**/package.json' pnpm-lock.yaml`에서 의존성 추가 0건.
- **AC-12 (전체)**: `pnpm typecheck`·`pnpm lint`·`pnpm test`·`pnpm build` 모두 Exit 0.

## 9. 가정과 리스크
### 확정 설계 결정 (SD-n, 사소 항목 권장안 확정)
- **SD-1**: 새 값은 세 종류 공통 리터럴 `in_progress`(designmode `in_progress`와 일치). 기존 값 불변.
- **SD-2**: `list_*` 필터·`/health` pending 의미 불변 → `in_progress`는 목록·건수에서 빠진다(중복 처리 방지 의도). 멈춘 항목은 `set_status`로 `pending`/`open` 복귀.
- **SD-3**: `set_status`는 전이 제약 없이 모든 허용 값으로 설정(되돌리기 포함), 멱등, 반환 키 `updated`/`notFound`로 종류 공통화.
- **SD-4**: upsert 재전송 규칙 불변(변경 `pending` 리셋, 코멘트 status 유지).
- **SD-5**: `wait_for_handoff`는 `after` 커서(정수 seq) 방식, `sessionId` 없음. 결과는 건수만(항목 본문은 `list_*`로 조회).
- **SD-6**: 핸드오프 신호 = `POST /changes`·`/content-changes` 수신(이 두 경로는 익스텐션에서 `onSend` → `sendAllChanges` 경로로만 호출됨 — `content.ts:504`, `service-worker.ts:40-45`). 별도 `POST /handoff`는 엔드포인트·메시지 추가 대비 이득이 없어 기각. 코멘트는 작성 즉시 개별 전송이므로 `new_items`.
- **SD-7**: 0건 전송은 신호 없음(기존 동작 불변).
- **SD-8**: 정착 구간 300ms로 병렬 POST를 한 묶음 처리.
- **SD-9**: 상태 조회는 HTTP `GET /status` + 패널 폴링 5초(추적 대상 미완료 있을 때만). 푸시 없음.
- **SD-10**: 코멘트 서버 상태는 로컬 전용 `serverStatus` 필드로 표시, `CommentSendState`·전송 계약 불변.

### 가정
- MCP 클라이언트(Claude Code 등)가 수십 초 걸리는 도구 호출을 허용한다(intent 전제). 클라이언트별 tool-call 타임아웃 값은 저장소에서 미확인.
- Node `http` 서버 기본 `requestTimeout`(300초)이 최대 대기 60초보다 길어 long-poll 응답이 서버 쪽에서 끊기지 않는다.
- SDK `@modelcontextprotocol/server` 2.4.0의 비동기 도구 콜백이 Streamable HTTP에서 응답을 보류할 수 있다(`BaseToolCallback`이 `Promise` 반환 허용).

### 리스크
- **R-1 (status 유니온 중복)**: types 3곳·zod 6곳(`:84`/`:135`/`:176`/`:177`/`:182`/`:186`) 누락 시 `satisfies z.ZodType<…>` 불일치 → 타입 별칭·공용 enum으로 일원화하고 `pnpm typecheck`로 확인.
- **R-2 (도구 목록 정확 일치 테스트)**: `http.integration.test.ts:114-121` 6개 단언 → 8개로 동시 갱신.
- **R-3 (`in_progress` 중 재전송 리셋)**: E-8 — 의도된 동작으로 README에 명시.
- **R-4 (서버 상태 조회 경로 부재)**: 익스텐션은 POST만 사용 → `GET /status`·워커 메시지·폴링 신규. 폴링 누수는 dispose 정리로 차단.
- **R-5 (신호 장치 신규)**: 저장소에 알림 장치 없음 → 허브 모듈 분리·단위 테스트로 누수·경합 검증.
- **R-6 (MCP 클라이언트 타임아웃 미확인)**: 기본 20초·상한 60초 + 연결 종료 정리(E-6·E-13).
- **R-7 (로컬 전용 유지)**: 신규 경로가 Host/Origin 검증 앞단(`http.ts:154-158`)을 우회하지 않도록 라우팅 블록 내부에 추가.
- **R-8 (패널 표시 범위)**: 보낸 항목은 `settleSent`로 로컬 로그에서 빠지므로 항목별 표시는 별도 설계 필요 → §10 Q1.

### 인계 충실성 11범주 대조표
| 범주 | `intent.md` 기록 위치 | `spec.md` 반영 | `plan.md` 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경` `- 원 요구:` | §1 원 요구·출처(원문 인용) | §2 Step 목표 | 통과 |
| ② 문제·영향 | `## 문제` | §1 문제·재현 | §5 리스크 | 통과 |
| ③ 제안 결과 | `## 제안 결과` | §1 목표, §4 FR-1~FR-13, §8 AC-1~AC-12 | §3 태스크 매핑 | 통과 |
| ④ 영향 시스템·`경로:라인` | `## 영향 사용자 및 시스템`, `- 참조:` | §3 실측 표 + **(정정)** 3건(`schema.ts`, `mcp.ts`, `content.ts`) | §2 Step별 대상 파일 | 통과 |
| ⑤ 제약 | `## 제약` | §4 FR-4, §5 NFR-1~NFR-4, §7 E-2·E-6 | §4 불변 계약 점검, §5 | 통과 |
| ⑥ 결정 `D-n` | `- D-01`, 미해결 질문 2건 답변 | §1 확정 질문, §9 SD-1~SD-10 (D-01은 분리 결정 — 관련 intent 경계로 §2 반영) | §1, §5 | 통과 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 Out-of-scope, §9 가정(MCP 클라이언트 수십 초 허용) | §5 범위 경계 | 통과 |
| ⑧ 용어·기각 접근 | 질문 선택지 ①②(기각안), designmode 용어 | §6.3 용어·기각 접근 | §5 | 통과 |
| ⑨ 환경·재현 | `- 환경·재현:` | §1 재현, §5 NFR-6 | §4 DoD 명령·브라우저 환경 | 통과 |
| ⑩ 미확정·가정 | `## 제약`(long-poll 상한), `- 범위 밖·전제:` | §9 가정·리스크, §10 1건 | §5 | 통과 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`(INT-003 호환성 대조), `- 관련 intent:` | §1 INT-003 대조 결과·다음 단계 | §3, §6 | 통과 |

- **재실존 판정**: 통과 — §3 인용 `경로:라인` 전부 HEAD `69e3e26`에서 ±0행 재확인(intent 인용과 다른 3건은 **(정정)** 표기).
- **원문 보존 판정**: 통과 — `127.0.0.1:47321`, `69e3e26`, `MAX_COMMENTS = 500`, `MAX_BODY_BYTES` 1MB, 상한 60초, 20초, SDK 2.4.0·2.1.2·zod 4.6.7, 도구명 원문 유지.
- **모의 독해 판정**: 통과 — 새 세션이 `spec.md`·`plan.md`만으로 수정 지점·신규 인터페이스·상수·검증 명령을 파악해 구현할 수 있다(단, §10 Q1 확정 후 FR-11 표시 방식 확정 필요).
- 레거시 `INT-026`(INT-001~031 예외 대상): intent 6요소(원 요구·`D-n`·`경로:라인`·범위 밖·전제·환경·재현·인계 지시) 모두 기록되어 `(intent 인계 누락)` 해당 없음.

## 10. 미해결 질문 (Open questions)
- [x] Q1. 패널 "변경 내역"에 보낸 스타일·콘텐츠 변경의 처리 상태를 어떻게 보여줄까요? (배경: 전송 성공 시 `settleSent`(`change-log.ts:81`)·`settleSentContent`(`content-log.ts:94`)가 보낸 항목을 로컬 로그에서 빼므로 현재 패널에는 보낸 항목이 남지 않음) → 답변: ① 헤드 요약 배지 (2026-12-01)
  - ① 헤드 요약 배지: "변경 내역 N건" 옆에 `처리 대기 n · 처리 중 n · 완료 n`(이 탭에서 보낸 항목 기준). 변경 최소, 항목별 구분은 불가.
  - ② "보낸 항목" 접이식 섹션: 항목별 선택자·속성·상태 표시. `/status` 응답에 `selectorHint`·`property` 등 요약 필드 추가 필요(계약·화면 변경 증가).
  - ③ 보낸 항목을 로컬 로그에 남기고 상태 배지 표시: `settleSent` 의미 변경 → 기존 E-4·되돌리기·재전송 동작 회귀 위험.
  - 권장안: ① (기존 로컬 로그 계약 불변, `/status`는 id·status만 유지 — 항목별 표시는 후속 intent로 확장 가능)
