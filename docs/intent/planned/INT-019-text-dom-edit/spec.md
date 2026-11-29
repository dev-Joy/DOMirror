# Spec: 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달
- Intent: [INT-019](intent.md) | Status: planned | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:12:28+09:00

## 1. 개요
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 텍스트·DOM 편집을 선택했다(intent 34행). 참고 출처는 designmode.app Changes 탭(style·text·DOM·breakpoint 변경 추적, 단어 단위 텍스트 diff, Layers 드래그 재정렬·복제·삭제)이다.
- 문제(intent `## 문제`)
  - 변경 내역 계약은 CSS 속성 변경만 담는다. `StyleChange`(`packages/shared/src/types.ts:33`)의 `property`·`before{authored, computed}`·`after`가 필수다.
  - 그래서 문구 수정·요소 삭제 요청은 화면 코멘트로 말로만 전달할 수 있고, 소스 위치와 정확한 전후 값을 에이전트에 넘길 수 없다.
- 범위 확정(intent 미해결 질문 Q1 답변, 2026-11-29): **② 텍스트 편집 + 요소 삭제(숨김 미리보기)**. 순서 변경·복제는 후속이다.
- 해결 방향
  - CSS 변경 계약(`StyleChange`, `POST /changes`, `list_pending_changes`)은 한 글자도 바꾸지 않는다.
  - 텍스트·삭제는 **별도 변경 목록**(`ContentChange`)으로 추가한다. 확장 저장 키, HTTP 경로, 서버 저장소, MCP 도구가 모두 새로 생긴다(D-S1).
  - 미리보기와 되돌리기는 확장 안에서 처리한다. 텍스트는 텍스트 노드의 `nodeValue`를 바꾸고, 삭제는 인라인 `display: none !important`로 숨긴다(D-S2·D-S3).
- intent 인용 정정
  - intent 38행 `applier.ts:37` `applyStyle`·`:46` `restoreStyle`은 일치한다.
  - intent 38행 `change-log.ts:22` `changeKey`는 드리프트다. 현재 함수 선언은 `change-log.ts:24`다.
  - intent 38행 `mcp.ts:25-69` 도구 4개는 실제로 `:25-81`이다(`mark_comments_resolved`가 `:69`에서 시작).
  - intent 38행 `types.ts:33-65`는 일치한다(`StyleChange` `:33`, `StyleChangeInput` `:65`).

## 2. 범위 (In-scope / Out-of-scope)
- In-scope
  - 공유 타입: `ContentChange`·`ContentChangeInput`·`PendingContentChange`와 요청·응답 타입 추가(`packages/shared/src/types.ts`), 경로 상수 `CONTENT_CHANGES_PATH = '/content-changes'` 추가(`packages/shared/src/constants.ts`).
  - 확장
    - 순수 모듈 신설: 단어 단위 diff(`word-diff.ts`, 가칭), 텍스트·삭제 변경 로그(`content-log.ts`, 가칭).
    - 텍스트 편집 UI·미리보기·되돌리기, 요소 삭제(숨김) 미리보기·되돌리기(`content.ts`, `panel.ts`).
    - 저장(`storage.ts` 신규 키), 전송(`relay.ts`·`message-guard.ts`·`service-worker.ts`), AI 프롬프트(`prompt.ts`).
  - 서버: `ContentChangeInputSchema`(`schema.ts`), 인메모리 `ContentChangeStore`, `POST /content-changes` 라우트(`http.ts`), MCP 도구 2개 `list_pending_content_changes`·`mark_content_changes_applied`(`mcp.ts`).
  - `README.md` 사용법·MCP 도구 표·필드 설명·알려진 한계 갱신, 관련 단위·통합 테스트.
- Out-of-scope
  - 요소 순서 변경·복제(Q1 답변상 후속).
  - 브레이크포인트 태그·스크린샷·export 형식(Tailwind/JSX)(intent 39행).
  - 속성(attribute, 예: `alt`·`placeholder`) 텍스트 편집, 자식 요소가 섞인 요소의 부분 텍스트 편집(E-2).
  - zAgentSet 저장소의 `z_skill_domirror` 스킬 갱신(D-S5). 별도 저장소(`/Users/dev-juhee/dev-Joy/zAgentSet/src/skills/z_skill_domirror/SKILL.md`)이므로 후속 아이디어로 남긴다.
  - 반영 확인(`releaseSent`, `applier.ts:166`) 기능의 텍스트·삭제 확장. 반영 확인은 CSS 항목만 다룬다.
- 전제: 대상 요소에 빌드 플러그인 또는 React 런타임 소스 위치가 있다(intent 39행). 위치가 없으면 기존 CSS 경로와 같이 전송에서 제외한다(`sendable`, `change-log.ts:61` 동작 준용).

## 3. 영향 시스템 · 모듈 · 데이터
- `packages/shared/src/types.ts`(144줄)
  - `:33` `StyleChange`, `:54` `status: 'pending' | 'applied'`, `:63` `PendingChange`, `:65` `StyleChangeInput`. **변경 금지**(NFR-1).
  - `:82-86` `ContentToWorkerMessage{type: 'domirror:send', port, changes}`. `contentChanges?`를 선택 필드로 추가한다.
  - `:93-103` `ScreenComment`, `:106` `LocationPrecision`, `:117-127` `ComponentRuntimeInfo`. 신규 타입이 `source` 형태를 재사용한다.
- `packages/shared/src/constants.ts:6-9`: `CHANGES_PATH`·`MCP_PATH`·`HEALTH_PATH`·`COMMENTS_PATH`. 여기에 `CONTENT_CHANGES_PATH`를 추가한다.
- `packages/extension/src/change-log.ts`(164줄)
  - `:24` `changeKey`, `:41` `recordChange`, `:61` `sendable`, `:101` `mergeLoaded`, `:149` `isLocalChange`. CSS 전용이므로 **변경 금지**다. 신규 `content-log.ts`가 같은 패턴(키·병합·형태 검증)을 따른다.
- `packages/extension/src/applier.ts`(219줄)
  - `:1` "대상 요소에는 인라인 style 외에 아무것도 쓰지 않는다". 텍스트 미리보기는 이 원칙의 예외가 되므로 별도 모듈로 분리한다(D-S2).
  - `:37` `applyStyle`, `:46` `restoreStyle`. 삭제 숨김 미리보기는 이 함수를 재사용할 수 있다(`display`).
  - `:166` `releaseSent`. 반영 확인용이며 이번 범위에서 제외한다.
- `packages/extension/src/edit-tracker.ts:12` `EditTracker`(`edit`·`revert`·`revertAll`·`beginSend`·`endSend`). 신규 텍스트·삭제 트래커가 같은 수명주기(편집→전송 잠금→전송 완료)를 따른다.
- `packages/extension/src/content.ts`(1479줄)
  - `:1017` `#edit(property, raw)`, `:1030` `isStyled`, `:1034` `CSS.supports`, `:1063` `this.#tracker.edit`, `:1100` `#setLog`.
  - `:1121` `EDITABLE_PROPERTIES`(CSS 편집 필드 목록), `:1123` `renderEditor`.
  - `:1071` `#revert`, `:1082` `#revertAll`, `:1126-1133` `#renderChanges`.
  - `:439-470` `onSend`(`:446` `collect()`, `:452` 메시지 구성), `:918` `collect()`, `:959` `onSent`.
  - `:755-762` 저장소 로드 → `mergeLoaded`.
  - `:1047` `protected: located.protected` 플래그. 신규 항목도 같은 방식으로 기록한다.
  - `:1459-1465` `onMessage`(`domirror:toggle`).
- `packages/extension/src/panel.ts`(441줄): `:219` `renderEditor`, `:296-297` `onRevert`/`onRevertAll`, `:310` `renderChanges`(`:325` 머리줄, `:337` 항목 줄, `:341` 되돌리기 버튼), `:355` `renderVerify`.
- `packages/extension/src/prompt.ts`(221줄): `:96` `changesFooter`, `:100-101` CSS 전제 자가 점검 문구, `:129` `changesPrompt`(제목 `# 화면 스타일 변경 반영 요청`), `:196` `changesPromptInput`, `:218` `buildPrompt`.
- `packages/extension/src/storage.ts`(86줄): `:7-9` `domirror:changes:${origin}`, `:39` `loadEntries`, `:44` `saveEntries`. 신규 키 `domirror:content-changes:${origin}`를 추가한다.
- `packages/extension/src/change-sync.ts:32` `mergeForSave`, `:52` `ChangeSync`. 여러 탭 병합 저장 패턴이며, 신규 목록에 재사용 여부는 code-planner가 판단한다.
- 전송 경로: `packages/extension/src/message-guard.ts:4` `isSendMessage`, `service-worker.ts:40`, `relay.ts:76` `postChanges`, `relay.ts:81` `postJson(port, CHANGES_PATH, {changes})`.
- `packages/server/src/schema.ts`(121줄): `:41` `StyleChangeInputSchema`(`:52` `property: z.string().min(1)`), `:74-76` `PendingChangeSchema`, `:78-80` `PostChangesRequestSchema`. zod 기본 strip(`.strict()` 없음).
- `packages/server/src/mcp.ts`(85줄): `:25-40` `list_pending_changes`(`:29-35` CSS 전제 설명, `:39` `withProtectionWarning` 적용), `:42-52` `mark_changes_applied`, `:54-67` `list_comments`, `:69-81` `mark_comments_resolved`.
- `packages/server/src/http.ts`(163줄): `:90` `handlePostChanges`(`:97` `store.upsert`), `:101` `handlePostComments`, `:147` POST `/changes`, `:152` POST `/comments` 라우팅.
- `packages/server/src/store.ts`(38줄): `:5` 인메모리 `Map<string, StyleChange>`, `:8` `upsert`, `:15` `listPending`, `:20` `markApplied`.
- `packages/server/src/protection.ts:7-15` `withProtectionWarning`. 신규 목록에도 적용한다(`source`만 읽는 함수인지 code-planner가 확인).
- 외부 소비자: `/Users/dev-juhee/dev-Joy/zAgentSet/src/skills/z_skill_domirror/SKILL.md:19`(사용 필드 `property`·`before{authored, computed}`·`after`…), `:57` E-3(`before.authored === null` → skipped). 신규 목록을 별도로 두면 이 스킬은 영향받지 않는다.
- `README.md`: `:144` MCP 도구 표 `list_pending_changes`, `:149` `StyleChange` 주요 필드, `:263` 사용법(변경 내역·되돌리기), `:311-315` 알려진 한계.
- 테스트: 루트 `vitest.config.ts`(include `packages/*/test/**/*.test.ts`). 기존 `extension/test/{change-log,edit-tracker,prompt,relay,message-guard,storage,applier}.test.ts`, `server/test/{store,http.integration,protection}.test.ts`.
- 데이터: 확장 `chrome.storage.local` 신규 키 1개, 서버 인메모리 저장소 1개 추가. 기존 저장 데이터 마이그레이션은 없다.

## 4. 기능 요구사항 (FR-n)
- FR-1 텍스트 편집 진입: 선택 요소가 텍스트 편집 가능(자식이 텍스트 노드뿐이고 그 텍스트가 공백만이 아님, E-1·E-2)하면 패널 편집기에 "텍스트" 입력란을 보이고 현재 텍스트를 채운다. 불가하면 입력란을 비활성하고 사유 1줄을 표시한다.
- FR-2 텍스트 미리보기: 입력 값이 바뀌면 대상 요소의 텍스트 노드에 즉시 반영한다. 원래 텍스트 노드 값은 모두 저장해 되돌리기에 쓴다(D-S2).
- FR-3 텍스트 변경 기록: 변경 내역에 `kind: 'text'` 항목을 기록한다. 필드는 소스 위치, `selectorHint`, `before`(원래 텍스트), `after`(새 텍스트), 단어 단위 diff다. 같은 키(FR-6)는 최초 `before`·`id`를 유지하고 `after`만 갱신하며, `after === before`가 되면 항목을 지운다(`recordChange` 동작 준용).
- FR-4 단어 단위 diff: 순수 함수 `wordDiff(before, after)`가 공백 경계 토큰 기준 `{op: 'equal' | 'insert' | 'delete', text}[]`를 반환한다. 연결하면 `equal+delete`는 `before`, `equal+insert`는 `after`와 같다.
- FR-5 요소 삭제(숨김 미리보기): 패널의 "요소 삭제" 버튼은 대상 요소를 DOM에서 제거하지 않는다. 인라인 `display: none !important`로 숨기고, `kind: 'remove'` 항목(소스 위치, `selectorHint`, 태그명, 텍스트 미리보기 최대 80자)을 기록한다(D-S3).
- FR-6 키·병합: 키는 `<위치>|<selectorHint>|#text` 또는 `<위치>|<selectorHint>|#remove`다. 같은 소스의 여러 요소는 CSS와 같이 1건으로 합쳐지고, 되돌리면 편집한 요소가 모두 원복된다.
- FR-7 되돌리기: 텍스트·삭제 항목은 패널 변경 내역에서 개별·전체 되돌리기가 된다. "전체 되돌리기"는 CSS·텍스트·삭제를 모두 원복한다.
- FR-8 패널 표시: 변경 내역 머리줄 건수는 CSS + 텍스트·삭제 합계다. 텍스트 항목은 단어 diff(삭제 취소선·추가 강조)를, 삭제 항목은 `요소 삭제: <tag> "<미리보기>"`를 표시한다.
- FR-9 저장·복원: 텍스트·삭제 목록은 `domirror:content-changes:${origin}`에 저장한다. 재활성·새로고침 시 복원하며, 미리보기는 다시 적용하지 않고 `stale`로 표시한다(CSS `restoreStale` 동작 준용).
- FR-10 전송: "에이전트에 보내기"는 CSS 목록을 기존대로 `POST /changes`로 보낸다. 텍스트·삭제 목록이 1건 이상이면 `POST /content-changes`로도 보낸다. 성공한 목록만 내역에서 빠진다(E-6).
- FR-11 서버 수신·저장: `POST /content-changes`는 `ContentChangeInputSchema`로 검증하고 인메모리 저장소에 upsert한다(같은 id는 덮어쓰고 `pending`으로). 응답은 `{accepted, ids}`다.
- FR-12 MCP 도구
  - `list_pending_content_changes`: 입력 없음, 출력 `{changes: PendingContentChange[]}`. 보호 영역 경고를 CSS와 같이 붙인다.
  - `mark_content_changes_applied`: 입력 `{ids: string[] (min 1)}`, 출력 `{applied, notFound}`(멱등).
  - `list_pending_changes` 설명에 "텍스트·요소 삭제 변경은 `list_pending_content_changes`" 1줄만 추가한다. 응답 형식은 바꾸지 않는다.
- FR-13 AI 프롬프트: 텍스트·삭제 항목이 있으면 변경 프롬프트에 `## 텍스트·요소 삭제 변경` 절을 덧붙인다. 항목마다 위치·요소·이전 텍스트·새 텍스트(또는 삭제 대상)를 쓴다. 텍스트가 props·i18n·상수에서 올 수 있으니 "출처를 확인해 반영"하라는 안내 1줄을 넣는다(intent 제약 30행). 텍스트·삭제 항목이 0건이면 프롬프트 출력은 현행과 바이트 단위로 같다.
- FR-14 보호 영역: 신규 항목도 `source.protected` 플래그를 기록하고, 서버는 `withProtectionWarning`으로 경고만 붙인다(차단 없음).

## 5. 비기능 요구사항 (NFR-n)
- NFR-1 하위호환(intent 제약 28행·D-03): `StyleChange`·`StyleChangeInput`·`PendingChange` 타입, `POST /changes` 요청·응답, `list_pending_changes`·`mark_changes_applied` 응답 형식, `domirror:changes:${origin}` 저장 형식이 변하지 않는다. 기존 테스트의 단언을 고치지 않는다(설명 문구 1줄 추가에 따른 단언만 예외).
- NFR-2 페이지 안전성(intent 제약 29행): 미리보기는 DOM 노드를 추가·제거·이동하지 않는다. 텍스트 노드 `nodeValue`와 인라인 style만 바꾼다. 되돌리기 후 대상 요소의 텍스트·인라인 style은 편집 전과 같다.
- NFR-3 반영 판단은 에이전트 몫(intent 제약 30행): 소스 위치와 전후 값만 전달하고, 반영 방법(JSX 리터럴·props·i18n)을 확장이 추정하지 않는다.
- NFR-4 외부 의존성 0(intent 제약 31행): diff 알고리즘은 직접 구현한다(LCS, 토큰 수 상한 E-5).
- NFR-5 입력 상한: 서버는 텍스트 `before`/`after` 각 최대 2000자, 삭제 미리보기 최대 80자, 요청당 항목 최대 수를 기존 `/changes` 상한과 같게 검증한다(상한 값은 code-planner가 `schema.ts`에서 확인해 맞춘다).
- NFR-6 개인정보: 신규 항목의 `source.file`도 INT-017 경로 정규화(`source-path.ts`)를 거친 값을 쓴다. 절대·홈 경로를 새로 만들지 않는다.

## 6. 인터페이스 · 데이터 스키마
- 확정
  - 신규 HTTP 경로 `POST /content-changes`, 신규 MCP 도구 이름 2개(FR-12), 확장 저장 키 `domirror:content-changes:${origin}`.
  - 기존 계약 무변경(NFR-1). `ContentToWorkerMessage`에는 선택 필드 `contentChanges?`만 추가한다.
- 초안(code-planner 확정)
```ts
// packages/shared/src/types.ts
export type ContentChangeKind = 'text' | 'remove';
export interface WordDiffPart { op: 'equal' | 'insert' | 'delete'; text: string }
interface ContentChangeBase {
  id: string;
  source: StyleChange['source'];      // file·line·column·inherited·protected?·precision?
  selectorHint: string;
  pageUrl: string;
  createdAt: string;
  status: 'pending' | 'applied';
}
export interface TextContentChange extends ContentChangeBase {
  kind: 'text';
  before: string;                      // 원래 텍스트(공백 보존)
  after: string;
  diff: WordDiffPart[];
}
export interface RemoveContentChange extends ContentChangeBase {
  kind: 'remove';
  tag: string;                         // 소문자 태그명
  textPreview: string;                 // 최대 80자
}
export type ContentChange = TextContentChange | RemoveContentChange;
export type ContentChangeInput = ContentChange extends infer C ? (C extends ContentChange ? Omit<C, 'status'> : never) : never;
export type PendingContentChange = ContentChange & { warning?: ProtectedAreaWarning };
export interface PostContentChangesRequest { changes: ContentChangeInput[] }
// 응답은 PostChangesResponse{accepted, ids} 재사용
```
- 서버 스키마(초안): `z.discriminatedUnion('kind', [TextSchema, RemoveSchema])`. 공통 필드는 `StyleChangeInputSchema`의 `source`·`selectorHint`·`pageUrl`·`createdAt` 정의를 재사용한다.
- MCP 출력 예
```json
{ "changes": [
  { "id": "…", "kind": "text", "source": {"file": "src/App.tsx", "line": 12, "column": 7, "inherited": false},
    "selectorHint": "button.cta", "before": "지금 시작하기", "after": "무료로 시작하기",
    "diff": [{"op":"delete","text":"지금"},{"op":"insert","text":"무료로"},{"op":"equal","text":" 시작하기"}],
    "pageUrl": "http://localhost:5173/", "createdAt": "…", "status": "pending" },
  { "id": "…", "kind": "remove", "source": {…}, "selectorHint": "p.notice", "tag": "p", "textPreview": "점검 안내…", "…": "…" }
] }
```

## 7. 예외 · 엣지 케이스
- E-1 공백만 있는 텍스트·텍스트 노드 0개: 텍스트 편집 불가(FR-1 사유 표시).
- E-2 자식 요소가 섞인 요소(예: `<p>안녕 <b>세상</b></p>`): 텍스트 편집 불가. 사유: "자식 요소가 있어 텍스트를 직접 편집할 수 없습니다 — 안쪽 요소를 선택하세요".
- E-3 React가 한 요소에 텍스트 노드를 여러 개 만든 경우(`Hello {name}`): 전체를 이어 붙인 값을 `before`로 쓴다. 미리보기는 첫 텍스트 노드에 새 값을 넣고 나머지는 빈 문자열로 둔다. 되돌리면 노드별 원래 값을 복원한다.
- E-4 재렌더·HMR로 텍스트가 덮어써지거나 요소가 교체됨: 항목은 유지하고 `stale`("페이지 표시가 사라졌을 수 있음")로 표시한다. 되돌리기는 연결된 요소만 복원한다(CSS `pruneDetached` 동작 준용).
- E-5 긴 텍스트: 토큰 수 곱이 상한(예: 200×200)을 넘으면 diff는 `[delete 전체, insert 전체]`로 대체한다. 서버 2000자 초과는 400으로 거절한다(NFR-5).
- E-6 부분 전송 실패: `/changes` 성공 + `/content-changes` 실패(예: 구버전 서버 404)면 CSS 항목만 내역에서 빠지고, 상태에 "텍스트·삭제 변경 전송 실패: <사유>"를 표시한다. 텍스트·삭제 항목은 남는다.
- E-7 같은 요소에 CSS 편집과 삭제가 함께 있음: 둘 다 기록한다. 삭제 숨김이 우선 보이고, 삭제를 되돌리면 CSS 편집값이 다시 보인다(`display` CSS 편집과 충돌하면 삭제 되돌리기 시 CSS 편집값을 복원).
- E-8 이미 삭제(숨김)된 요소를 다시 삭제하거나 숨김 요소를 텍스트 편집: 삭제 버튼은 "삭제됨" 상태로 비활성, 텍스트 편집은 허용한다.
- E-9 위치 없는 요소: 기록·미리보기는 되지만 전송에서 제외되고 패널에 "(위치 없음)" 표시(CSS와 동일).
- E-10 `<input>`·`<textarea>`·`<script>`·`<style>`·SVG 텍스트: 텍스트 편집 불가(값·속성 편집은 Out-of-scope).
- E-11 패널 자체 UI 요소: 기존 선택 제외 규칙을 그대로 따른다(신규 처리 없음).
- E-12 구버전 확장 ↔ 신버전 서버: 구 메시지에 `contentChanges`가 없으므로 기존 동작 그대로다. 신 확장 ↔ 구 서버는 E-6으로 처리한다.

## 8. 수용 기준 (AC-n)
- AC-1 (FR-4) `wordDiff('지금 시작하기', '무료로 시작하기')`가 삭제 `지금`·삽입 `무료로`·동일 ` 시작하기`를 반환한다. 무작위 문자열 쌍에서 diff 재조합이 `before`/`after`와 같다(단위).
- AC-2 (FR-4, E-5) 토큰 수 상한 초과 입력에서 diff가 `[delete 전체, insert 전체]`이고 시간 내 끝난다(단위).
- AC-3 (FR-3·FR-6) content-log의 기록 함수가 같은 키에서 최초 `before`·`id`를 유지하고 `after`만 갱신하며, `after === before`면 항목을 지운다. 키 형식은 `…|#text`/`…|#remove`다(단위).
- AC-4 (FR-2, E-3, NFR-2) fake 요소(텍스트 노드 2개)에 텍스트 미리보기 → 되돌리기 후 노드별 `nodeValue`가 원래 값과 같고 노드 수가 변하지 않는다(단위).
- AC-5 (FR-5, NFR-2) 삭제 미리보기가 인라인 `display: none !important`를 쓰고, 되돌리기 후 인라인 style이 편집 전과 같다(기존 인라인 `display` 있음/없음 2경우, 단위).
- AC-6 (FR-9) 신규 저장 키로 저장·로드하고, 형태 검증이 잘못된 항목을 버리며, 복원 항목이 `stale`이다(단위).
- AC-7 (FR-10, E-6) relay가 텍스트·삭제 목록이 있을 때만 `/content-changes`로 POST하고, 404면 실패 결과를 따로 돌려준다. `isSendMessage`가 `contentChanges` 유무 모두 통과시킨다(단위).
- AC-8 (FR-11, NFR-5) 서버 통합: `POST /content-changes`가 유효 text·remove 항목을 받아 `{accepted, ids}`를 돌려준다. `kind` 누락, 2000자 초과, 알 수 없는 `kind`는 400이다(통합).
- AC-9 (FR-12, FR-14) MCP `list_pending_content_changes`가 대기 항목만 반환하고, 보호 영역 항목에 `warning`이 붙는다. `mark_content_changes_applied`가 멱등이고 `{applied, notFound}`를 반환한다(통합 또는 단위).
- AC-10 (NFR-1) 기존 테스트 전체가 단언 수정 없이 통과한다(`list_pending_changes` 설명 문구 단언만 예외). `list_pending_changes`·`POST /changes` 응답에 `kind` 등 신규 필드가 0건이다.
- AC-11 (FR-13) 텍스트·삭제 0건일 때 `buildPrompt` 출력이 현행 스냅샷과 같다. 1건 이상이면 `## 텍스트·요소 삭제 변경` 절과 이전·새 텍스트, 출처 확인 안내 1줄이 포함된다(단위).
- AC-12 (FR-1·FR-2·FR-3·FR-7·FR-8, 브라우저) `examples/react-vite`에서 버튼 문구를 바꾸면 화면에 즉시 보이고, 변경 내역에 단어 diff가 표시되며, 되돌리기 후 원래 문구로 돌아온다. 콘솔 에러 0건.
- AC-13 (FR-5·FR-7, E-4, 브라우저) 요소 삭제 → 화면에서 사라짐 → 되돌리기 → 다시 보임. 삭제 상태에서 React 상태 변경(예: 카운터 클릭)이 일어나도 페이지 오류가 없다. 콘솔 에러 0건.
- AC-14 (FR-10·FR-12, 브라우저+서버) 보내기 후 MCP `list_pending_content_changes`에 텍스트·삭제 항목이 보이고, `list_pending_changes`에는 CSS 항목만 보인다.
- AC-15 (E-2, E-10) 자식 요소가 섞인 요소와 `<input>` 선택 시 텍스트 입력란이 비활성이고 사유가 보인다(단위 또는 브라우저).
- AC-16 README: MCP 도구 표에 신규 도구 2개, `ContentChange` 필드 설명, 사용법(텍스트 편집·요소 삭제), 알려진 한계(재렌더 덮어씀·삭제는 숨김 미리보기)가 반영된다.

## 9. 가정과 리스크
- 가정
  - A-1: 텍스트 노드 `nodeValue` 변경은 React 조정을 깨지 않는다. React는 다음 렌더에서 텍스트를 덮어쓸 뿐이다(E-4 `stale` 처리). 인라인 `display`는 React가 관리하지 않는 style 키일 때 유지된다. 관리 키이면 재렌더 시 해제될 수 있다(R-2).
  - A-2: 에이전트(MCP 클라이언트)는 신규 도구를 도구 목록에서 발견해 사용한다. 기존 `z_skill_domirror`는 신규 도구를 모르므로 텍스트·삭제를 처리하지 않는다(D-S5, 후속).
  - A-3: 환경은 macOS(Darwin 25.6.0), zsh, Chrome 익스텐션이다(intent 40행). 브라우저 검증은 `examples/react-vite`·`examples/vue-vite`로 한다.
- 결정(spec 단계)
  - D-S1 계약 확장 방식 = **별도 목록**(`ContentChange` + `/content-changes` + 신규 MCP 도구 2개). 근거: (1) zod 기본 strip(`schema.ts:41` `.strict()` 없음)이라 `StyleChange`에 `kind`를 더하면 구 서버가 조용히 지워 CSS 변경으로 오인한다. (2) `z_skill_domirror`(`SKILL.md:19`·`:57`)가 `property`·`before.authored`를 필수로 읽어, 섞인 목록이면 skipped 또는 CSS 선언 교체로 오해한다. (3) 확장 `isLocalChange`(`change-log.ts:149`)·`changeKey`(`:24`)를 그대로 둘 수 있다. 폐기 대안: `StyleChange`에 `kind` 구분 필드 추가(intent D-03의 다른 후보).
  - D-S2 텍스트 미리보기 = 텍스트 노드 `nodeValue` 교체. 폐기 대안: `contenteditable` 직접 편집(React가 관리하는 DOM에 노드 삽입·분할 위험, intent 제약 29행), `textContent` 대입(자식 노드 교체로 React 조정 오류 위험).
  - D-S3 삭제 미리보기 = 인라인 `display: none !important` 숨김(`applier.ts:37` 재사용 가능). 폐기 대안: 실제 `remove()`(React 조정 오류·되돌리기 시 위치 복원 어려움).
  - D-S4 반영 확인(`releaseSent`)은 CSS만 대상. 텍스트·삭제의 반영 확인은 후속이다.
  - D-S5 `z_skill_domirror`(zAgentSet 저장소) 갱신은 범위 밖. 이 저장소 밖이며, 별도 목록이라 기존 스킬이 깨지지 않는다. 후속 아이디어로 기록한다.
- 리스크
  - R-1: React 재렌더가 텍스트 미리보기를 덮어씀. 완화: E-4 `stale` 표시, README 알려진 한계.
  - R-2: React가 `style` prop으로 `display`를 관리하면 숨김이 풀림. 완화: `!important` 인라인, `stale` 감지는 code-planner가 범위 판단(MutationObserver 도입은 과설계 여부 검토).
  - R-3: `content.ts`(1479줄)·`panel.ts`는 단위 테스트가 없음. 완화: diff·로그·미리보기를 순수 모듈로 분리해 단위 테스트하고, UI는 AC-12~AC-15 브라우저 검증.
  - R-4: 전송 2회(CSS·콘텐츠)의 부분 실패로 상태 불일치. 완화: E-6 목록별 결과 처리, AC-7.
  - R-5: 텍스트가 i18n·상수에서 오면 소스 위치가 JSX 리터럴이 아님. 완화: FR-13 출처 확인 안내, NFR-3.
- 11범주 대조표

| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경` `- 원 요구:`(34행) | §1 | §3 | 반영 |
| ② 문제·영향 | `## 문제`(14~16행) | §1·§2 | §5 | 반영 |
| ③ 제안 결과 | `## 제안 결과`(19~21행) | §4 FR-1~14·§8 AC-1~16 | §2 Step 1~9·§3 | 반영 |
| ④ 영향 시스템·`경로:라인` | `## 영향`(24~25행)·`- 참조:`(38행) | §3(재실존 확인, 드리프트 2건 §1 정정) | §2 | 반영 |
| ⑤ 제약·불변 계약 | `## 제약`(28~31행) | §5 NFR-1~4·§6 확정·§7 E-6·E-12 | §4·§5 | 반영 |
| ⑥ 결정 D-n·폐기 대안 | D-01~D-03(35~37행)·Q1(45행) | §1 범위 확정·§9 D-S1~D-S5 | §5 | 반영 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:`(39행) | §2 Out-of-scope·전제 | §5 | 반영 |
| ⑧ 용어·기각 접근 | D-03 후보 2종(구분 필드/별도 목록)·Q1 ①③ | §9 D-S1~D-S3 폐기 대안·§2 Out-of-scope | §5 | 반영 |
| ⑨ 환경·재현 | `- 환경·재현:`(40행) | §9 A-3·AC-12 | §4 | 반영 |
| ⑩ 미확정·가정 | `## 미해결 질문`(1/1 `[x]`) | §9 A-1~A-3·R-1~R-5·§10 | §5 | 반영 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`(41행, 하위호환 AC 명시) | §5 NFR-1·§8 AC-10·AC-11 | §3·§4·§6 | 반영 |

- 재실존: §3 `경로:라인`은 researcher 보고값을 현재 디스크에서 `sed -n`으로 ±0행 재확인했다(`types.ts:33·54·63·65·82-86`, `change-log.ts:24·41·101·149`, `applier.ts:1·37·46·166`, `content.ts:1017·1030·1034·1063·1100·1121`, `mcp.ts:25-27·42-43`, `schema.ts:41·52`, `http.ts:90·147`, `store.ts:5·8`, `storage.ts:7-9`, `prompt.ts:100-101·129·196`, `panel.ts:310·337`, `relay.ts:76-81`, `message-guard.ts:4`, `constants.ts:6-9`, `README.md:144·149·263·311-315`, `SKILL.md:19·57`). intent 인용 드리프트 2건(`change-log.ts:22`→`:24`, `mcp.ts:25-69`→`:25-81`)은 §1에 정정했다.
- 원문 보존: `StyleChange`(`property`·`before`·`after`), `POST /changes`, `list_pending_changes`, `z_skill_domirror`, designmode.app, macOS(Darwin 25.6.0), "외부 의존성 0"을 intent 원문 그대로 옮겼다.
- 레거시 예외: INT-019는 `INT-001~031` 구간이나 환경·재현·인계 지시가 모두 기록돼 있어 예외 적용 없음.
- 모의 독해: 통과. 새 세션은 §3·§4·§6·§8과 plan §2만으로 Step 1부터 착수할 수 있다. 남은 구현 판단(§6 초안 타입 표현, `change-sync.ts` 재사용 여부, 요청당 항목 상한 값, R-2 감지 범위)은 code-planner 확정 항목으로 명시했다.

## 10. 미해결 질문 (Open questions)
- [x] 이번 범위의 DOM 조작은 어디까지? → 답변: ② 텍스트 편집 + 요소 삭제(숨김 미리보기), 순서 변경·복제는 후속 (intent 45행, 2026-11-29)
