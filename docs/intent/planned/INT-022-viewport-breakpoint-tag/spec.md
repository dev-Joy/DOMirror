# Spec: 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달
- Intent: [INT-022](intent.md) | Status: planned | 작성일: 2026-12-01
- Intent updated_at: 2026-12-01T17:26:28+09:00

## 1. 개요
- 원 요구: designmode.app v2.1.0 "Responsive tags"(mobile/tablet/desktop 태그) 비교 후 사용자가 ① 브레이크포인트 기록을 선택했다(intent `- 원 요구:` 참조).
- 문제: 스타일·콘텐츠 변경에 기록 당시 화면 폭이 없어, 에이전트가 전역 스타일과 특정 미디어 쿼리 중 어디에 반영할지 판단할 근거가 없다. 모바일 폭에서만 고친 값이 데스크톱까지 퍼질 수 있다.
- 목표: 변경 기록 시 뷰포트 폭(px)과 기본 구간 이름(`mobile` <768 / `tablet` <1024 / `desktop`)을 함께 저장하고, 패널·AI 프롬프트·MCP(`list_pending_changes`·`list_pending_content_changes`) 결과에 노출한다. 구간 최종 판단은 에이전트에 맡긴다(intent 미해결 질문 ④ 확정, 2026-12-01).
- 기준 HEAD: `69e3e26`. 다음 행동: §10 미해결 질문 확정 → 사용자 지시 시 plan.md Step 순으로 구현.

## 2. 범위 (In-scope / Out-of-scope)
- In-scope
  - `packages/shared` 타입에 선택 필드 `viewport` 추가(`StyleChange`·`ContentChangeBase` 공통).
  - `packages/server` zod 스키마(`StyleChangeInputSchema`·`ContentChangeCommonFields`)에 같은 선택 필드 반영, MCP 도구 설명 갱신.
  - `packages/extension` 기록부(`content.ts` 스타일·텍스트·삭제 3지점)에서 `window.innerWidth` 기반 값 기록, 중복 키 정책 적용(§10 Q1), 패널 표시, 프롬프트 표시·미디어 쿼리 안내.
  - 관련 단위·통합 테스트, `README.md` 필드·도구 설명.
- Out-of-scope (intent `- 범위 밖·전제:`)
  - 패널 내 뷰포트 크기 전환(에뮬레이션)·여러 폭 동시 미리보기.
  - origin별 사용자 구간 설정(intent 질문 선택지 ②, 기각).
  - 서버 측 내용 기반 중복 제거(현재 id 기준 upsert 유지).
- 전제: 사용자는 창 폭을 직접 바꿔 가며 편집한다.

## 3. 영향 시스템 · 모듈 · 데이터
| 영역 | `경로:라인` (HEAD `69e3e26`) | 현재 사실 |
| :--- | :--- | :--- |
| 공유 타입 | `packages/shared/src/types.ts:39-63` | `export interface StyleChange {` … `}` — `pageUrl`(54), `createdAt`(55), `instanceCount?`(57), `styleProps?`(59), `token?`(61), `status`(62). viewport 없음 |
| 공유 타입 | `packages/shared/src/types.ts:73` | `export type StyleChangeInput = Omit<StyleChange, 'status'>;` |
| 공유 타입 | `packages/shared/src/types.ts:110-117` | `interface ContentChangeBase`(export 없음, `pageUrl` 114), `TextContentChange`(119)가 extends |
| 서버 스키마 | `packages/server/src/schema.ts:66` ~ `:81` | `export const StyleChangeInputSchema = z.object({` ~ `}) satisfies z.ZodType<StyleChangeInput>;` (76 `pageUrl`, 78-80 optional 필드) |
| 서버 스키마 | `packages/server/src/schema.ts:83`, `:93` | `StyleChangeSchema`, `PendingChangeSchema`(extend 체인) |
| 서버 스키마 | `packages/server/src/schema.ts:147-153`, `:180` | `const ContentChangeCommonFields = {`(151 `pageUrl`), `PendingContentChangeSchema` discriminatedUnion. strict/passthrough 없음 → 모르는 키는 버려짐 |
| 서버 파싱 | `packages/server/src/http.ts:93`, `:119` | `PostChangesRequestSchema.safeParse`, `PostContentChangesRequestSchema.safeParse` |
| 서버 저장 | `packages/server/src/store.ts:8`, `packages/server/src/content-store.ts:8` | `upsert`는 id 기준만, 내용 기반 중복 제거 없음 |
| MCP | `packages/server/src/mcp.ts:30-47`, `:90-103` | `list_pending_changes`(설명 34-42, `outputSchema` 43), `list_pending_content_changes`(설명 94-98, `outputSchema` 99) |
| 스타일 기록 | `packages/extension/src/content.ts:1253` | `#edit(property, raw)` 단일 함수, 1278 multi targets, 1285 루프, 1298 요소별 `change = {`, 1312 `pageUrl: location.href,`, 1317 `this.#tracker.edit`, 1321 `#changeProps.set(changeKey(change), ...)`, 진입 1511 |
| 콘텐츠 기록 | `packages/extension/src/content.ts:1351`, `:1370` | `LocalTextContentChange`(1361 `pageUrl`, 1365 `editText`, 진입 1512), `#removeElement()`(1387 change, 1396 `pageUrl`, 1400 `removeElement`) |
| 기존 innerWidth | `packages/extension/src/content.ts:1814` | `viewport: { width: window.innerWidth, height: window.innerHeight }` — exploded-view용 유일 사용처 |
| 미디어 판정 | `packages/extension/src/css-read.ts:180-181` | `mediaMatches` = `window.matchMedia(media.mediaText).matches`(현재 창 기준), 사용처 228·232·242(모두 194 `collectRulesForProperties` 내부) |
| 중복 키 | `packages/extension/src/change-log.ts:25-29` | `changeKey` = `${formatSourceLocation(c.source)}\|${c.property}` 또는 `${where}\|${c.selectorHint}\|${c.property}` — viewport/pageUrl 미포함 |
| 로그 연산 | `packages/extension/src/change-log.ts:42-57`, `:64-72`, `:138-152` | `recordChange`(같은 키면 최초 before·id·createdAt 유지, 49-55 갱신), `sendable`, `restoreStale`(`...rest` 보존) |
| 콘텐츠 키 | `packages/extension/src/content-log.ts:36-40` | `contentChangeKey`(`<위치>\|#<kind>`/`<위치>\|<selectorHint>\|#<kind>`) |
| 키 소비처 | `edit-tracker.ts:24-25`·`:33`·`:40`·`:54`, `applier.ts:96-117`(원본 `#originals` 100-102), `content-preview.ts:313`·`:323`·`:331`·`:337`·`:348`, `prompt.ts:263` | 키 변경 시 함께 파급 |
| 패널 | `packages/extension/src/panel.ts:683`, `:703-718`, `:719-755` | `renderChanges`, 스타일 행(712 `${c.property}: ${originalValue(c)} → ${c.after}`), 콘텐츠 행. pageUrl 표시 없음 |
| 프롬프트 | `packages/extension/src/prompt.ts:142`, `:167-171`, `:173`, `:174-187`, `:189-216`, `:254`, `:281` | `changesPrompt`, 공통 페이지 1회, "병합·중복 제거를 하지 않는다", 스타일·콘텐츠 블록, `changesPromptInput`, `buildPrompt`(호출 `content.ts:1177-1179`) |
| 문서 | `README.md:144`, `:146`, `:151`, `:153` | MCP 도구 표 행 2개, `StyleChange`·`ContentChange` 필드 문단 |
- 데이터: 익스텐션 로컬 저장(`packages/extension/src/storage.ts` `saveList<T>` 제네릭 저장), 서버 메모리 store. 기존 저장분에는 viewport가 없다.

## 4. 기능 요구사항 (FR-n)
- **FR-1** 공유 타입에 선택 필드 `viewport?: Viewport`를 `StyleChange`와 `ContentChangeBase`에 추가한다(`StyleChangeInput`·`ContentChangeInput`은 파생으로 자동 포함).
- **FR-2** 서버 zod `StyleChangeInputSchema`와 `ContentChangeCommonFields`에 `viewport: ViewportSchema.optional()`을 추가해 POST 파싱 시 필드가 보존되고 MCP `outputSchema`(`PendingChangeSchema`·`PendingContentChangeSchema`)에 반영되게 한다.
- **FR-3** 폭→구간 순수 함수 `breakpointOf(width)`를 제공한다: `width < 768` → `mobile`, `width < 1024` → `tablet`, 그 외 → `desktop`.
- **FR-4** 스타일 변경(`#edit`)·텍스트 편집(`#editText`)·요소 삭제(`#removeElement`) 기록 시 `viewport = { width: window.innerWidth, breakpoint: breakpointOf(window.innerWidth) }`를 함께 기록한다. `#edit`은 다중 대상 루프 밖에서 1회 계산해 모든 대상에 같은 값을 쓴다.
- **FR-5** 스타일 중복 키는 §10 Q1 확정안을 따른다(권장안 ①: `changeKey`에 breakpoint 포함). viewport가 없는 항목의 키는 현행 문자열과 동일하게 유지한다.
- **FR-6** 패널 변경 내역의 스타일·콘텐츠 행에 viewport가 있으면 `<breakpoint> · <width>px` 형태 1줄을 표시한다.
- **FR-7** AI 프롬프트의 각 스타일·콘텐츠 항목에 viewport가 있으면 폭·구간을 표시하고, 스타일 항목에는 "해당 구간 미디어 쿼리에 반영할지 판단" 안내를 포함한다(구간 경계 768/1024는 기본값이며 프로젝트 브레이크포인트 우선 판단은 에이전트 몫임을 명시).
- **FR-8** MCP `list_pending_changes`·`list_pending_content_changes` 설명에 `viewport`(선택, 기록 당시 폭·기본 구간) 의미를 1문장 추가한다.
- **FR-9** `README.md`의 도구 표(144·146)와 필드 문단(151·153)에 `viewport` 선택 필드를 기술한다.
- **FR-10** 하위 호환: viewport 없는 기존 페이로드·로컬 저장분은 그대로 통과·복원·표시되며(필드 생략 시 해당 줄 미표시), 서버는 400을 내지 않는다.

## 5. 비기능 요구사항 (NFR-n)
- **NFR-1** 외부 의존성 0, 로컬 전용(`127.0.0.1`) 통신 유지(intent 제약).
- **NFR-2** 신규 필드는 선택(optional)만 허용 — 기존 클라이언트·저장 데이터 하위 호환(intent 제약).
- **NFR-3** `types.ts`와 `schema.ts`를 같은 변경에서 함께 수정한다(zod `z.object`가 모르는 키를 버림 — intent 제약). `satisfies z.ZodType<StyleChangeInput>`로 타입 정합성을 컴파일 시 강제한다.
- **NFR-4** 검증 명령(루트 `package.json` 원문): `"build": "pnpm -r build"`, `"test": "vitest run"`, `"lint": "oxlint ."`, `"typecheck": "pnpm --filter @domirror/shared build && pnpm -r typecheck"` 모두 exit 0.
- **NFR-5** 환경: macOS(Darwin 25.6.0), zsh, Chrome MV3 익스텐션, 기준 HEAD `69e3e26`.

## 6. 인터페이스 · 데이터 스키마
- **(초안)** 공유 타입:
  ```ts
  export type Breakpoint = 'mobile' | 'tablet' | 'desktop';
  export interface Viewport {
    /** 기록 시점 window.innerWidth(px, CSS 미디어 쿼리 width와 같은 기준) */
    width: number;
    /** 기본 구간 이름: width<768 mobile, <1024 tablet, 그 외 desktop */
    breakpoint: Breakpoint;
  }
  // StyleChange, ContentChangeBase 공통
  viewport?: Viewport;
  ```
- **(초안)** 서버 zod: `const ViewportSchema = z.object({ width: z.number().int().nonnegative(), breakpoint: z.enum(['mobile', 'tablet', 'desktop']) });` → `StyleChangeInputSchema`에 `viewport: ViewportSchema.optional()`, `ContentChangeCommonFields`에 동일 키.
- **(초안)** `breakpointOf(width: number): Breakpoint` 위치: 익스텐션 신규 모듈(예: `packages/extension/src/viewport.ts`) 또는 `packages/shared` — 서버는 계산하지 않으므로 익스텐션 배치 권장(최종은 planner 결정). 경계 상수는 함수 옆 상수 2개(768·1024). HEAD `69e3e26`에 768/1024 브레이크포인트 상수는 없음(`1024`는 `props-summary.ts:4` `PROPS_SUMMARY_MAX`·`http.ts:22` `MAX_BODY_BYTES`로 무관).
- **(초안, §10 Q1 권장안 ①)** `changeKey`: viewport가 있으면 기존 키 끝에 `|@<breakpoint>` 접미사, 없으면 현행 키 그대로.
- **(확정)** 표시 형식: 패널 `tablet · 820px`, 프롬프트 `- 뷰포트: tablet (820px)`.
- **(확정)** MCP 출력: `changes[].viewport?` — `PendingChangeSchema`·`PendingContentChangeSchema` extend 체인으로 자동 노출.

## 7. 예외 · 엣지 케이스
- **E-1** viewport 없는 기존 항목(로컬 저장·서버·POST): 키 현행 유지, 패널·프롬프트 해당 줄 생략, zod optional로 통과(FR-10).
- **E-2** 같은 요소·속성을 서로 다른 구간에서 편집(Q1 ①): 별개 변경 2건이 되며, applier는 요소 인라인 스타일 하나에 두 값을 차례로 적용하려 한다(`applier.ts:96-117`, 원본 `#originals` 100-102는 요소·속성당 최초 1회 저장) → 미리보기는 마지막 적용값만 보이고, 한쪽 revert 시 원본으로 복원되어 다른 쪽 미리보기가 사라질 수 있다(§10 Q3).
- **E-3** 같은 구간 내 폭 변화(예: 375→414px): 키가 같아 병합된다. 병합 시 viewport.width 유지/갱신 규칙은 §10 Q2.
- **E-4** 경계값: `width = 767` → mobile, `768` → tablet, `1023` → tablet, `1024` → desktop.
- **E-5** `window.innerWidth`는 스크롤바를 포함하며 CSS 미디어 쿼리 `width`와 같은 기준이므로 `css-read.ts:181` `matchMedia` 판정과 일치한다(아래 E-6).
- **E-6** `before.authored` 일관성: `css-read.ts:180-181`이 기록 시점 현재 창으로 미디어 규칙을 거르므로, 같은 시점에 잰 viewport와 before 값은 같은 폭 기준이다. 단 Q2에서 "최신 갱신"을 택하면 병합 후 viewport와 최초 before의 폭이 달라질 수 있다.
- **E-7** 브라우저 줌: `innerWidth`는 CSS px 기준이라 줌 시 값이 바뀐다 — 미디어 쿼리도 같은 CSS px 기준이므로 그대로 기록한다.
- **E-8** 다중 선택(`content.ts:1278`·`:1285`): 루프 밖 1회 계산으로 같은 편집의 모든 대상이 동일 viewport를 가진다.
- **E-9** 콘텐츠 변경(텍스트·삭제)은 CSS 미디어로 달라지지 않으므로 키 정책 적용 여부는 Q1에 포함해 결정한다.

## 8. 수용 기준 (AC-n)
- **AC-1** (FR-1·FR-2·NFR-3) `pnpm typecheck` exit 0, `StyleChangeInputSchema ... satisfies z.ZodType<StyleChangeInput>` 유지.
- **AC-2** (FR-2·FR-10) 서버 통합 테스트: viewport 포함 POST는 `list_pending_changes`/`list_pending_content_changes` 결과에 viewport가 그대로 남고, viewport 없는 기존 형태도 200으로 통과한다(선례 `packages/server/test/http.integration.test.ts:319` instanceCount 선택 필드 테스트).
- **AC-3** (FR-3) 단위 테스트: `breakpointOf` 767→mobile, 768→tablet, 1023→tablet, 1024→desktop, 375→mobile, 1440→desktop.
- **AC-4** (FR-4) 스타일·텍스트·삭제 기록 결과에 viewport가 포함되고 `sendable`/`sendableContent` 전송분에 남는다(change-log·content-log 테스트).
- **AC-5** (FR-5) 키 테스트: viewport 없는 항목의 `changeKey` 문자열이 현행과 동일, Q1 확정안에 따른 구간별 분리/병합이 `recordChange`에서 기대대로 동작(edit-tracker·applier 테스트 회귀 없음).
- **AC-6** (FR-6) 패널 렌더 결과에 viewport 있는 항목은 `<breakpoint> · <width>px` 줄, 없는 항목은 해당 줄 없음.
- **AC-7** (FR-7) `prompt.test.ts`: viewport 있는 항목은 폭·구간과 미디어 쿼리 안내가 포함되고, 없는 항목은 기존 출력과 동일.
- **AC-8** (FR-8·FR-9) `mcp.ts` 두 도구 설명과 `README.md` 144·146·151·153 행 문단에 `viewport` 언급이 존재(`rg -n "viewport" packages/server/src/mcp.ts README.md`).
- **AC-9** (FR-10·NFR-2) `restoreStale`/`restoreStaleContent`가 viewport 있는/없는 저장분을 모두 복원(storage·change-sync 테스트 회귀 없음).
- **AC-10** (NFR-4) `pnpm lint`, `pnpm test`, `pnpm build` 모두 exit 0.

## 9. 가정과 리스크
- **가정**
  - A-1 기본 구간 경계는 768/1024 고정이며 에이전트가 프로젝트 실제 브레이크포인트로 재판단한다(intent 질문 ④ 확정).
  - A-2 `storage.ts`의 `saveList<T>`는 제네릭 전체 직렬화로 보이며, `isLocalChange`(`change-log.ts:154-169`)·`isLocalContentChange`(`content-log.ts:190-208`)가 화이트리스트 검사인지 여부는 **구현 착수 시 확인**(조사 미확인 항목). 화이트리스트라면 viewport 형식 검사를 추가해야 한다.
  - A-3 HEAD `69e3e26`에 768/1024 브레이크포인트 상수는 없다(검색 확인) — 신규 정의 필요.
- **리스크**
  - R-1 키 정책 변경은 `edit-tracker.ts`·`applier.ts`·`content.ts:1321`·`prompt.ts:263`에 파급 — `changeKey` 단일 함수만 바꾸면 소비처는 자동 추종하나 미리보기 충돌(E-2)이 생긴다.
  - R-2 서버 zod 누락 시 필드가 조용히 버려진다(NFR-3) — AC-2로 차단.
  - R-3 MCP 출력 스키마 확장은 공개 계약 변경 — 추가 필드만이라 하위 호환이나 정합성 게이트 필수(plan §4).
- **결정 반영(intent `D-n`)**: D-01 INT-022~026 5개 분리·`P2`(③ 영향 경계는 `types.ts`·`schema.ts`·`mcp.ts` 공유로 미충족) → 형제 INT-023~026과 같은 파일 동시 수정 시 충돌 주의(plan §5). D-02 디자인 토큰·텍스트 편집 후보 제외(INT-018·INT-019 완료).

### 인계 충실성 대조표 (11범주)
| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:` | §1 | §2 | 반영 |
| ② 문제·영향 | `## 문제` | §1·§2 | §5 | 반영 |
| ③ 제안 결과 | `## 제안 결과` | §4·§8 | §3 | 반영 |
| ④ 영향 시스템·`경로:라인` | `## 영향` + `- 참조:` | §3 | §2 | 반영(±0행 재실존 확인) |
| ⑤ 제약·금지·불변 계약 | `## 제약` | §5·§7 | §5 | 반영 |
| ⑥ 결정 `D-n` | `- D-01:`·`- D-02:` | §9 | §5 | 반영 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 반영 |
| ⑧ 용어·표기·기각 접근 | `- D-01:` 폐기 대안, 질문 ②·③ 기각 | §6·§7 | §5 | 반영 |
| ⑨ 환경·재현 | `- 환경·재현:` | §5·§9 | §2·§4 | 반영 |
| ⑩ 미확정·가정 | `## 미해결 질문`(확정), 중복 키 정책 | §9·§10 | §5 | 반영 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:` | §1·§9 | §3·§6 | 반영(`css-read.ts` 대조 → §7 E-5·E-6) |
- 원문 보존: 수치(768·1024·375px)·명령(`pnpm` 4종 원문)·`경로:라인`·HEAD `69e3e26` 원문 그대로 — 통과.
- `경로:라인` 재실존: 인용 라인 전부 HEAD `69e3e26` 작업 트리에서 ±0행 일치 확인 — 통과.
- 모의 독해: 새 세션은 spec §3·§6과 plan Step만으로 수정 지점·필드 형식·검증 명령을 특정할 수 있으며, 남은 판단은 §10 3건뿐이다 — 통과.
- 재현: 창 폭 375px에서 `padding` 변경 후 `list_pending_changes` 결과에 폭 정보 없음(intent 원문) → 구현 후 `viewport: { width: 375, breakpoint: 'mobile' }` 노출이 기대값.

## 10. 미해결 질문 (Open questions)
- [x] Q1 스타일 중복 키 정책은? ① `changeKey`에 breakpoint 포함(같은 구간 내 폭 변화는 병합, 콘텐츠 키는 불변) ② width 포함(폭마다 별개) ③ 키 불변·최신 viewport 덮어쓰기. 권장안: ① — 근거: intent 제안 결과("브레이크포인트가 다르면 별개 변경")를 충족하면서 같은 구간의 미세 폭 차이로 항목이 폭증하지 않는다(②는 resize마다 분리). `changeKey` 단일 함수 수정으로 `edit-tracker`·`applier`·`content.ts:1321`·`prompt.ts:263` 소비처가 자동 추종하고, viewport 없는 기존 항목은 키 불변이라 저장분 호환. ③은 구간 구분 요구 미충족. 콘텐츠(텍스트·삭제)는 미디어 쿼리로 달라지지 않으므로 키 불변 권장. 영향: applier 미리보기 충돌(Q3). → 답변: ① `changeKey`에 breakpoint 포함(같은 구간 내 폭 변화 병합, 콘텐츠 키 불변) (2026-12-01)
- [x] Q2 같은 키로 병합될 때 viewport.width는? ① 최초값 유지(최초 `before`와 같은 측정 시점 — E-6 일관성) ② 최신값 갱신. 권장안: ① — `recordChange`가 최초 before·id·createdAt을 유지하는 현행 규칙(`change-log.ts:42-57`)과 일치. → 답변: ① 최초값 유지 (2026-12-01)
- [x] Q3 같은 요소·속성의 구간별 변경 미리보기 충돌(E-2) 처리는? ① 수용 — 마지막 적용값 우선, revert 시 원본 복원 한계는 README에만 기록 ② 현재 창 구간과 다른 변경은 미리보기 적용 보류(resize 감지 필요, 범위 확대) ③ 같은 요소·속성에 다른 구간 변경이 있으면 패널에 경고 1줄. 권장안: ③ — 범위 내 최소 비용으로 오해를 막고, ②는 에뮬레이션 성격이라 범위 밖에 가깝다. → 답변: ③ 같은 요소·속성에 다른 구간 변경이 있으면 패널에 경고 1줄 (2026-12-01)
