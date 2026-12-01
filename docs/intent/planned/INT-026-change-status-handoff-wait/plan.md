# Plan: 변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구
- Intent: [INT-026](intent.md) | Tier: 3 | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:50:47+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **산정 등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. **공개 계약 변경**: MCP 도구 2개 추가(`set_status`·`wait_for_handoff`, 총 8개), status 유니온 확장(`types.ts:62`·`:116`·`:150`, zod `schema.ts:84`·`:135`·`:176`·`:177`·`:182`·`:186`), HTTP `GET /status` 신규 — INT-003 `z_skill_domirror` 등 외부 사용처에 노출되는 계약.
  2. **3개 패키지 동시 변경**: `packages/shared`·`packages/server`·`packages/extension` + 테스트·`README.md`.
  3. **비동기·경합 로직 신규**: long-poll 대기(최대 60초)·정착 구간 300ms·커서·자원 정리(타이머·리스너) — 누수·경합 회귀 위험.
  4. **F-E 변경**: 패널 상태 표시·폴링(`content.ts`·`panel.ts`·`comment-ui.ts`) → 브라우저 검증 필요(content.ts 단위 테스트 없음).
- **§A 3호 판정 후보**: ② 공개 계약 변경(intent 제약에 "§A 필수(하드) 후보" 명시) + ① Tier 3.
- **착수 전제**: spec §10 Q1 확정(FR-11 표시 방식). 그 외 설계는 spec §9 SD-1~SD-10으로 확정.

## 2. 실행 순서 (Steps)
착수 전 `git status`로 작업 트리를 확인하고(INT-022~025 형제 intent 병행 여부), 아래 `경로:라인`을 재확인한다. 각 Step 실패 시 해당 Step 파일만 `git checkout -- <files>`(신규 파일은 삭제)로 롤백한다.

### Step 1: 공유 타입·상수 확장
- **목표**: FR-1 타입부, FR-8·FR-9 타입.
- **대상**: `packages/shared/src/types.ts`(`ChangeStatus`·`CommentStatus` 별칭, `:62`·`:116`·`:150` 치환, `StatusResponse`·`ContentToWorkerStatusMessage`·`StatusResult` 추가), `packages/shared/src/constants.ts`(`STATUS_PATH = '/status'`), `packages/shared/src/index.ts`(export 확인).
- **검증**: `pnpm --filter @domirror/shared build` Exit 0.
- **롤백**: `git checkout -- packages/shared/src`.

### Step 2: zod enum 확장
- **목표**: FR-1 스키마부(6곳).
- **대상**: `packages/server/src/schema.ts:84`·`:135`·`:176`·`:177`·`:182`·`:186`(공용 `ChangeStatusSchema`·`CommentStatusSchema` 상수 권장).
- **검증**: `pnpm typecheck` Exit 0(`satisfies z.ZodType<…>` 정합).
- **롤백**: `git checkout -- packages/server/src/schema.ts`.

### Step 3: 저장소 `setStatus`
- **목표**: FR-2, AC-2.
- **대상**: `packages/server/src/store.ts`, `content-store.ts`, `comment-store.ts`; 테스트 `packages/server/test/store.test.ts`·`comment-store.test.ts` 보강, `content-store.test.ts` 신규.
- **검증**: `pnpm test packages/server/test/store.test.ts packages/server/test/comment-store.test.ts packages/server/test/content-store.test.ts`.
- **롤백**: 3개 소스 `git checkout`, 신규 테스트 삭제.

### Step 4: 핸드오프 이벤트 허브
- **목표**: FR-5, FR-7 대기 로직, AC-5 ①④⑤⑥(단위).
- **대상**: `packages/server/src/handoff.ts`(신규 `HandoffHub` — 커서·링 버퍼 100건·정착 300ms·타임아웃·`AbortSignal` 해제), `packages/server/test/handoff.test.ts`(신규, `vi.useFakeTimers()`).
- **검증**: `pnpm test packages/server/test/handoff.test.ts`, 대기자 수 0 단언.
- **롤백**: 신규 2개 파일 삭제.

### Step 5: HTTP 라우트·이벤트 발행
- **목표**: FR-6, FR-8, AC-7.
- **대상**: `packages/server/src/http.ts` — `createHttpServer` opts(`:140-145`)에 `handoff?` 추가·내부 생성, `createMcpFactory(…, handoff)` 주입(`:149`), `GET /status` 라우트(Host·Origin 검증 뒤 `:162`~`:183` 블록 내부), `POST /changes`·`/content-changes` 성공 후 `publish('handoff', …)`, `POST /comments` 성공 후 신규 `open` 건수 > 0이면 `publish('new_items', …)`.
- **검증**: `pnpm test packages/server/test/http.integration.test.ts`(기존 테스트 Pass + `/status`·403 보강).
- **롤백**: `git checkout -- packages/server/src/http.ts packages/server/test/http.integration.test.ts`.

### Step 6: MCP 도구 2개
- **목표**: FR-3, FR-4, FR-7, AC-3·AC-4·AC-5 ②③·AC-6.
- **대상**: `packages/server/src/mcp.ts` — `createMcpFactory` 4번째 인자 `handoff = new HandoffHub()`(`:22-26`), `set_status`(discriminatedUnion), `wait_for_handoff`(async 핸들러, SDK `ctx` 취소 신호 확인 후 연결), 기존 6개 블록(`:30-116`) 무수정. `http.integration.test.ts:114-121` 도구 목록 8개로 갱신 + set_status·wait 통합 시나리오 추가.
- **검증**: `pnpm test packages/server/test/` 전수 Pass.
- **롤백**: `git checkout -- packages/server/src/mcp.ts packages/server/test/http.integration.test.ts`.

### Step 7: 익스텐션 상태 조회 경로
- **목표**: FR-9, AC-8.
- **대상**: `packages/extension/src/relay.ts`(`getStatus`), `message-guard.ts`(`isStatusMessage`), `service-worker.ts:37-55`(분기 추가, `return true`), `packages/extension/test/relay.test.ts` 보강(가드 테스트 위치는 기존 관례 따름).
- **검증**: `pnpm test packages/extension/test/relay.test.ts`, `pnpm typecheck`.
- **롤백**: 대상 파일 `git checkout`.

### Step 8: 패널·코멘트 상태 표시와 폴링
- **목표**: FR-10~FR-12, AC-9(브라우저는 Step 10).
- **대상**: `packages/extension/src/content.ts`(보낸 id 집합 메모리 보관, `onSend` 성공 후·패널 활성화·코멘트 전송 후 조회, 5초 폴링·dispose 정리, `#renderChanges` `:1520-1521`·`renderCommentList` `:1644` 인자 전달), `panel.ts`(`renderChanges` `:683` 헤드 `:700` 요약 — §10 Q1 확정안), `comment-log.ts`(`LocalComment.serverStatus?`, 상태 병합 순수 함수), `comment-ui.ts`(`:241-243` 문구), 순수 로직 테스트 `comment-log.test.ts`(및 요약 계산을 순수 함수로 분리 시 해당 테스트).
- **검증**: `pnpm test packages/extension/test/`, `pnpm typecheck`.
- **롤백**: 대상 파일 `git checkout`.

### Step 9: README
- **목표**: FR-13, AC-10.
- **대상**: `README.md:140-149` MCP 도구 표 2행 추가, 상태 3단계·권장 흐름·`GET /status`·재전송 시 `pending` 리셋(E-8) 안내, 코멘트 사용법(`:277`) 상태 문구 보강.
- **검증**: `rg -n "set_status|wait_for_handoff|/status" README.md`.
- **롤백**: `git checkout -- README.md`.

### Step 10: 전수 검증
- **목표**: AC-1~AC-12.
- **대상**: 전체.
- **검증**: §4 DoD 전 항목.
- **롤백**: 실패 Step으로 회귀(합산 3회 상한).

## 3. Intent 태스크 매핑
`(intent.md에 태스크 미분해 — T-01을 아래 Step으로 매핑)`

| Intent 태스크 | 우선순위 | 매핑 Step | 완료 기준 |
| :--- | :--- | :--- | :--- |
| `T-01` (착수 시 분해 예정) | P2 | Step 1 ~ Step 10 | FR-1~FR-13 구현, AC-1~AC-12 충족 |

- 관련 intent(INT-022, INT-023, INT-024, INT-025)와는 `README.md` MCP 도구 표·`mcp.ts` 도구 등록부·`http.integration.test.ts` 도구 목록 단언을 공유할 수 있다 — 병행 시 도구 목록 단언을 마지막 머지 기준으로 재정렬.

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A 기록 4필드)**:
  `게이트: 필수(하드) / 근거: ② 공개 계약 변경(MCP 도구 추가·status 유니온 확장) / 방식: 2-pass`
  (부가 근거: ① Tier 3. `zAgent-code-tester` 이후 단독 실행, 1차 순방향 → 2차 반증 전용)
- **정적·단위·빌드** (환경: macOS(Darwin 25.6.0), zsh, Node `>=22.12`, pnpm `10.26.1`, 루트 `package.json` scripts):
  - `pnpm typecheck` (`pnpm --filter @domirror/shared build && pnpm -r typecheck`, Exit 0)
  - `pnpm lint` (`oxlint .`, Exit 0)
  - `pnpm test` (`vitest run` — 신규 `handoff.test.ts`·`content-store.test.ts` + `store.test.ts`·`comment-store.test.ts`·`http.integration.test.ts`·`relay.test.ts`·`comment-log.test.ts` 보강 포함 전수 Pass)
  - `pnpm build` (`pnpm -r build`, Exit 0)
- **브라우저 검증 (Tier 3 F-E, 포함)**: `ego-browser` → `Aside MCP` → Playwright(`--load-extension` 영속 컨텍스트) 폴백. 로컬 서버 `127.0.0.1:47321` 기동 + 언팩 익스텐션 로드 후 AC-9 ①~⑥, 에이전트 측 조작은 MCP 클라이언트(`@modelcontextprotocol/client` 2.4.0 스크립트 또는 Claude Code)로 `set_status`·`mark_changes_applied` 호출. 익스텐션 로드 불가 시 미수행 사유 보고(규칙 6).
- **불변 계약 점검**: 기존 도구 6개 이름·입출력·annotations diff 0건(`mcp.ts:30-116` 블록), `HealthResponse` 불변, `ScreenCommentInput`·`StyleChangeInput`·`ContentChangeInput` 전송 계약 불변, `package.json` 의존성 추가 0건(AC-11), `cli.ts` 바인드 `127.0.0.1` 불변, CORS 헤더 0건.
- **INT-003 호환 회귀**: `http.integration.test.ts:103` `list_pending_changes → mark_changes_applied` 시나리오 무수정 Pass(AC-6).

## 5. 리스크 · 파급
- **R-1 status 유니온 중복(9곳)** → Step 1·2에서 별칭·공용 enum 일원화, `pnpm typecheck`로 누락 검출.
- **R-2 도구 목록 정확 일치 단언** → Step 6에서 `http.integration.test.ts:114-121` 동시 갱신. 형제 intent(INT-022~025)가 도구를 추가하면 머지 충돌 — 마지막 머지 측에서 정렬 배열 재작성.
- **R-3 `in_progress` 중 재전송 시 `pending` 리셋**(`store.ts:10`, `content-store.ts:10`) → 의도 동작(SD-4), README 명시.
- **R-4 익스텐션 서버 상태 조회 경로 부재** → Step 7 신규 경로, Step 8 폴링 dispose 정리. 폴링은 미완료 추적 대상 있을 때만(5초).
- **R-5 대기 신호 장치 신규** → Step 4 허브 분리·가짜 타이머 단위 테스트로 누수·경합 검증.
- **R-6 MCP 클라이언트 tool-call 타임아웃 미확인** → 기본 20초·상한 60초, 연결 종료 시 해제(E-6). SDK 2.4.0 `ctx` 취소 신호 유무는 Step 6 착수 시 확인.
- **R-7 로컬 전용** → `GET /status`는 Host/Origin 검증 뒤(`http.ts:154-158`)에 추가, AC-7로 403 확인.
- **R-8 패널 표시 방식 미확정** → spec §10 Q1 확정 전 Step 8 착수 금지.
- **범위 경계**: 다중 사용자·원격 세션·클라우드 중계·presence·푸시(SSE)·`POST /handoff`·영속화는 하지 않는다. INT-003 스킬 문서는 수정하지 않는다.
- **롤백 전략**: Step 단위 `git checkout`; 전체 롤백은 착수 커밋 기준 `git checkout <base> -- packages README.md`.

## 6. 실행 흐름
```mermaid
flowchart TD
  Q[spec §10 Q1 확정] --> S1[Step 1 shared 타입·상수]
  S1 --> S2[Step 2 zod enum 6곳]
  S2 --> S3[Step 3 저장소 setStatus]
  S2 --> S4[Step 4 HandoffHub]
  S3 --> S5[Step 5 HTTP /status·이벤트 발행]
  S4 --> S5
  S5 --> S6[Step 6 MCP set_status·wait_for_handoff]
  S1 --> S7[Step 7 익스텐션 getStatus·워커 분기]
  S6 --> S8[Step 8 패널·코멘트 상태 표시·폴링]
  S7 --> S8
  S8 --> S9[Step 9 README]
  S9 --> S10[Step 10 전수 검증]
  S10 --> T[zAgent-code-tester Tier 3]
  T --> G["§A 필수(하드) 2-pass conformance"]
  G -->|FAIL| S3
  G -->|PASS| D[완료 보고]
```
