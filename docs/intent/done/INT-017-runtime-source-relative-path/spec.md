# Spec: React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화
- Intent: [INT-017](intent.md) | Status: planned | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T21:39:49+09:00

## 1. 개요
- 원 요구: React 런타임 위치(`_debugSource` 절대경로)를 프로젝트 상대경로로 정규화한다. 코멘트·CSS 변경·프롬프트에 공통으로 적용하며 우선순위가 높다. 외부 AI 채팅에 붙여 넣으면 홈 경로와 사용자명이 노출되기 때문이다. (출처: `IDEA-20261128-01`, INT-013 `result.md:47` 후속 후보, intent.md 36행)
- 문제(intent `## 문제`)
  - `normalizeFile`(`packages/extension/src/react-runtime.ts:150-178`, export)은 스킴 없는 절대경로를 그대로 반환한다(`:176-177`).
    - `file://`도 `absolute=true`가 되어 앞의 `/`가 남는다.
    - `/@fs/`는 위치 +4부터 잘라서 절대경로가 된다(`:168-171`).
    - `fromUrl && !absolute`인 http dev URL만 상대화한다(`:172-174`).
  - 이 값이 CSS 변경 내역·코멘트·AI 프롬프트·패널·3D 레이어 툴팁에 그대로 실린다.
  - 그래서 README `:292`("절대 경로·홈 경로는 들어가지 않습니다")와 INT-006 NFR-2 전제가 런타임 경로에서 깨진다. README `:302`는 이미 "CRA의 `_debugSource`는 절대 경로라 위치도 절대 경로로 표시될 수 있고"라고 적어 두 문구가 서로 충돌한다.
- 해결 방향(intent D-03·D-04 확정)
  - 순수 함수 1개(`toProjectPath`)로 상대화한다. 적용 순서는 다음과 같다.
    1. 사용자가 설정한 루트로 덮어쓴다.
    2. 아니면 `/src/` 표지 휴리스틱을 쓴다.
    3. 그래도 안 되면 홈 경로를 `~`로 마스킹한다.
  - 서버 계약은 바꾸지 않는다.
  - 새 기록은 저장 시점에 정규화하고, 기존 기록은 로드·표시 시점에 정규화한다. 저장 데이터를 마이그레이션하지 않는다.
  - Windows는 `\`→`/` 변환과 드라이브 접두 처리를 하고 단위 테스트만 추가한다.
- 적용 지점 결정(D-S1)
  - 런타임 위치는 페이지 월드에서 계산된다. `runtime-inspect.ts:16`이 `describeRuntime`을 호출하고, 빌드 엔트리 `build.mjs:13`이 `page-bridge.ts`다.
  - 사용자 루트 설정(`chrome.storage.local`)은 콘텐츠 스크립트(`build.mjs:10` `content.ts`)에서만 읽을 수 있다.
  - 따라서 정규화는 콘텐츠 스크립트가 브리지 결과를 받는 경계에서 수행한다.
- intent 인용 정정
  - `describeRuntime`: intent는 `:273-299`로 적었다. 실제는 JSDoc `:271-276`, 함수 `:277-302`다.
  - INT-013 `result.md:43`: 빈 줄이다. CRA 실측 미수행 맥락은 `:42`·`:44` 인접 내용이다.
  - INT-006 `spec.md:76`이 가리키는 `README.md:263`은 현재 `:292`다.

## 2. 범위 (In-scope / Out-of-scope)
- In-scope
  - 순수 정규화 모듈 신설: `packages/extension/src/source-path.ts`(가칭). 휴리스틱·루트 덮어쓰기·홈 마스킹·Windows 경로를 처리한다.
  - 런타임 위치 4갈래 적용
    - CSS 변경 `source.file`
    - 코멘트 `source.file`·`component.definition.file`·`component.callSite.file`(·`hostSource`)
    - AI 프롬프트
    - 패널 표시
  - 3D 레이어 뷰 `file` 표시(`layer-collect.ts:106-113` → `exploded-view.ts:225`)
  - 로드 시 정규화: 저장된 변경 내역·코멘트에 적용한다(`changeKey` 중복 방지).
  - 사용자 루트 설정: origin별 저장과 패널 입력 행
  - 테스트 신설·갱신, README `:292`·`:302` 문구 정합화
- Out-of-scope
  - 플러그인 경로 상대화 로직 변경(`packages/plugin/src/paths.ts`)
  - 서버 스키마·CLI·MCP 계약 변경(`schema.ts`·`cli.ts`·`mcp.ts`)과 서버 cwd 기준 상대화
  - 저장 데이터 마이그레이션(저장소 일괄 재기록)
  - 실 Windows 환경 검증
  - Vue `__file` dev 절대경로(INT-004 `spec.md:264`, 별도 판단 대상)
  - Next.js(`/_next/static/`) 경로(README `:302` 범위 밖 유지)

## 3. 영향 시스템 · 모듈 · 데이터
- 런타임 위치 생성(페이지 월드, 경로 원천)
  - `packages/extension/src/react-runtime.ts:150-178` `normalizeFile`(export)
  - `:58` `SOURCE_EXTENSION` `/\.(?:tsx|ts|jsx|js)$/`
  - `:181-189` `toSourceRef`(export, `precision:'line-unverified'`)
  - `:215-232` `debugSourceRef`(비export, `:221` `normalizeFile(fileName)`, `precision:'exact'`)
  - `:238-243` `sourceRefFrom`, `:249-269` `ancestorSourceRef`(export)
  - `:277-302` `describeRuntime`(`:281` own, `:290` `info.definition = hostSource`, `:293` callSite, `:300` fallbackFrom)
  - 호출: `packages/extension/src/runtime-inspect.ts:5`(import)·`:16`(`describeRuntime(fiber, via)`)
- 콘텐츠 스크립트 소비처(정규화 적용 경계)
  - `packages/extension/src/runtime-format.ts`
    - `:22` `formatRuntimeRef`(`ref.file` 그대로)
    - `:33-35` `runtimeSourceLocation`(`file: ref.file`, line/column 기본 1)
    - `:38-44` `runtimeSourceRefOf`(`hostSource ?? info.definition`)
    - `:49-56` `runtimeChangeSource`
  - `packages/extension/src/content.ts`
    - `:975-978`: 플러그인 위치(`located`)가 null일 때만 `runtimeChangeSource(runtime)`를 쓴다.
    - `:1104-1133`: 코멘트를 만든다. `:1107` `runtimeSourceRefOf`, `:1112` `runtimeSourceLocation`, `:1123` `component = runtime?.info`, `:1131` component를 그대로 넣는다.
    - `:1340` `collectLayers`
    - 저장소: `:670` load/save 주입, `:691` `loadComments`, `:702` `loadEntries` → `:706` `mergeLoaded(restoreStale(entries), this.#log)`, `:1149-1152` `#saveComments`
    - 설정 UI 선례: `:328-332` 포트 number input, `:396-402` `loadPort` 복원, `:404-410` `onPortChange` → `savePort`
  - `packages/extension/src/change-log.ts`
    - `:22-24` `changeKey`(`formatSourceLocation(c.source)|property`)
    - `:59-64` `sendable`(source를 가공하지 않음)
    - `:99-121` `mergeLoaded`(changeKey로 대조)
    - `:133` `restoreStale`
  - `packages/extension/src/comment-log.ts:21-24` `toSendable`, `:65` `normalizeLoaded`
  - `packages/extension/src/storage.ts`
    - `:4` `domirror:port`, `:7` `domirror:changes:${origin}`, `:11` `domirror:comments:${origin}`
    - `:34` `loadEntries`, `:39` `saveEntries`, `:44` `loadComments`, `:49` `saveComments`, `:53` `loadPort`, `:59` `savePort`
  - `packages/extension/src/prompt.ts:49-71`
    - `:49` 주석은 NFR-2를 말한다.
    - `:52` `inlineCode(formatSourceLocation(source))`
    - `:61-62` `formatRuntimeRef`
  - `packages/extension/src/panel.ts:100-122`(`:105`·`:106`·`:122` `formatRuntimeRef`)
  - `packages/extension/src/layer-collect.ts:106-113` `sourceFileOf`
    - `:109` `normalizeFile(debugSource.fileName)`
    - `:112` `toSourceRef(parseStackFrames(_debugStack))?.file`
  - `packages/extension/src/exploded-view.ts`
    - `:192` `collectLayers` 옵션 타입, `:445` 호출
    - `:225` `if (layer.file) lines.push(layer.file);`
  - `packages/shared/src/location.ts:11-12` `formatSourceLocation`(`${file}:${line}:${column}`)
- 설정·권한: `packages/extension/manifest.json`. options 페이지가 없고 permissions는 `activeTab, scripting, storage`다.
- 서버(변경 없음, 참조)
  - `packages/server/src/schema.ts`
    - `:41-50` `StyleChangeInputSchema.source.file: z.string().min(1)`(형식 검증 없음)
    - `:83-88` `RuntimeSourceRefSchema`, `:91-97` `ComponentRuntimeInfoSchema`, `:99-113` `ScreenCommentInputSchema`
  - `packages/server/src/mcp.ts:30-35` `list_pending_changes`, `:55-62` `list_comments`(`:62` "open the source at the reported location")
  - `packages/server/src/cli.ts:22-36`: 옵션은 `--port`·`--extension-id`·`DOMIRROR_PORT`뿐이다.
  - `packages/server/src/protection.ts:7-15`: `:8` `change.source.file.split('/').includes('node_modules')`로 `/` 구분자를 전제한다.
- 플러그인(기준 참조, 변경 없음)
  - `packages/plugin/src/paths.ts:17-27` `toRelativeFile(root, id)`
    - `:3-5` `toPosix`, `:22` `/^[a-zA-Z]:/`
    - `node:path`에 의존하므로 익스텐션에서 import할 수 없다.
  - `packages/plugin/src/vite.ts:24` `root: config.root`
- 문서: `README.md:292`(절대 경로 없음 문구), `README.md:302`(CRA 절대 경로 가능 문구)
- 테스트(기존 단언)
  - `packages/extension/test/react-runtime.test.ts`
    - `:141-142`: `/@fs/` → `'/Users/dev/project/src/App.tsx'`
    - `:330-343`: `/w/src/MainMenuView.jsx`
    - `:361`
    - `:385-397`: `ancestorSourceRef` → `/w/src/Project.tsx`
    - `:437-440`: `hostSource` → `/w/src/Own.tsx`
  - `packages/extension/test/layer-collect.test.ts:88`, `:110`(`'/Users/dev/project/src/Card.tsx'`)
  - `packages/extension/test/prompt.test.ts:87-91`: `/Users`·`~/`·`file://` 부재를 단언한다. 다만 입력이 상대경로 fixture(`:12`·`:43`)여서 런타임 케이스는 미검증이다.
- 데이터: `chrome.storage.local`
  - 기존 키 `domirror:changes:${origin}`·`domirror:comments:${origin}`는 스키마가 바뀌지 않는다. 값의 `file` 문자열만 로드 시 정규화된다.
  - 신규 키는 `domirror:root:${origin}`(제안)이다.

## 4. 기능 요구사항 (FR-n)
- FR-1 (정규화 순수 함수): `packages/extension/src/source-path.ts`에 `toProjectPath(file: string, root?: string | null): string`를 둔다. 동기 함수이고 브라우저에서 동작하며 `node:path`를 쓰지 않는다. 아래 순서로 처리한다.
  1. `\`→`/`로 변환한다.
  2. 이미 상대경로이면(선두가 `/`가 아니고 드라이브 접두 `^[A-Za-z]:/`도 없으면) 그대로 반환한다.
  3. `root`가 유효하고 `file`이 `root + '/'`로 시작하면 접두를 제거해 반환한다. 드라이브 문자는 대소문자를 구분하지 않는다.
  4. 경로에 `/src/` 세그먼트가 있으면 **마지막** `/src/` 위치부터 `src/...`로 반환한다(D-S2).
  5. 홈 접두를 `~/`로 치환한다. 대상: `^/Users/[^/]+/`, `^/home/[^/]+/`, `^/root/`, `^[A-Za-z]:/Users/[^/]+/`
  6. 그 밖의 절대경로(홈이 아님)는 그대로 반환한다.
- FR-2 (Windows): FR-1의 `\` 변환과 드라이브 접두(`C:`·`c:`) 처리는 단위 테스트로만 보증한다.
- FR-3 (런타임 정보 경계 정규화): 콘텐츠 스크립트가 런타임 브리지 결과를 받으면 다른 소비처보다 먼저 `ComponentRuntimeInfo`의 모든 `file`에 `toProjectPath(file, root)`를 적용한다. 대상은 `hostSource`·`definition`·`callSite`다.
  - 그 결과 `content.ts:978` CSS 변경 `source`, `:1104-1133` 코멘트 `source`·`component`, `panel.ts:100-122`, `prompt.ts:49-71`이 모두 정규화된 값을 쓴다.
  - 플러그인 위치(`located`)는 이미 상대경로라 FR-1 2단계에서 그대로 통과한다.
- FR-4 (3D 레이어): `collectLayers`(`content.ts:1340`) 결과의 각 `layer.file`에 `toProjectPath`를 적용한 뒤 `exploded-view.ts:225`에 전달한다.
- FR-5 (로드 시 정규화)
  - 변경 내역 로드 경로(`content.ts:702-706`)에서 `mergeLoaded` 전에 각 항목의 `source.file`을 정규화한다. 그래야 `changeKey`(`change-log.ts:22-24`)가 정규화된 값으로 계산된다.
  - 코멘트 로드(`comment-log.ts:65` `normalizeLoaded`)도 `source.file`·`component.definition.file`·`component.callSite.file`을 정규화한다.
  - 정규화 결과는 다음 저장 시점에 자연스럽게 반영된다. 일괄 재기록은 하지 않는다.
- FR-6 (사용자 루트 설정)
  - `storage.ts`에 `loadRoot(origin)`·`saveRoot(origin, root)`를 추가한다. 키는 `domirror:root:${origin}`이다.
  - 저장 전에 `trim`, `\`→`/`, 후행 `/` 제거를 한다. 빈 값이면 키를 삭제한다(휴리스틱으로 복귀).
  - 패널에 "프로젝트 루트" text input 행을 추가한다. 포트 행(`content.ts:328-332`·`:396-410`) 패턴을 따른다.
  - 변경은 이후의 정규화(FR-3·FR-4·FR-5)부터 적용된다.
- FR-7 (프롬프트 계약 유지): `prompt.ts`는 정규화된 `file`만 출력한다. `:49` 주석의 NFR-2 전제가 런타임 케이스에서도 성립해야 한다.
- FR-8 (서버 무변경): 서버 스키마·MCP 설명·CLI는 수정하지 않는다. 서버는 정규화된 상대경로나 `~/` 마스킹 값을 그대로 받는다.
- FR-9 (README): `:292`의 "절대 경로 없음" 문구를 런타임 경로를 포함하도록 고치고 `:302`의 "CRA 절대 경로 표시 가능" 문구를 바꾼다. 담을 내용:
  - `/src/` 휴리스틱
  - 루트 설정
  - `~/` 마스킹
  - 홈 외 절대경로 유지

## 5. 비기능 요구사항 (NFR-n)
- NFR-1 (플러그인 무회귀): 플러그인 경로(상대경로)는 FR-1 2단계에서 그대로 통과한다. 플러그인 켬 상태의 위치·`changeKey`·프롬프트 출력은 변경 전과 같아야 한다.
- NFR-2 (경로 노출 차단): 상대화에 성공한 런타임 경로(루트 덮어쓰기나 `/src/` 휴리스틱)의 출력에는 `/Users/`·`/home/`·`~/`·`file://`가 없어야 한다. 상대화에 실패한 홈 경로는 사용자명 세그먼트가 `~`로 마스킹돼야 한다.
- NFR-3 (멱등성): `toProjectPath(toProjectPath(x, r), r) === toProjectPath(x, r)`. 이미 정규화된 값을 다시 로드해도 변하지 않는다.
- NFR-4 (계약 불변): `StyleChange`·`ScreenComment`·`ComponentRuntimeInfo`의 타입·zod 스키마를 바꾸지 않는다. `file` 문자열의 값 형식만 바뀐다.
- NFR-5 (런타임 제약): 정규화 모듈은 동기 순수 함수다. DOM·storage·`node:path`에 의존하지 않는다. 루트 값은 호출자가 주입한다.

## 6. 인터페이스 · 데이터 스키마
- 확정
  - `toProjectPath(file: string, root?: string | null): string`: FR-1 규칙을 따른다. 입력이 빈 문자열이면 빈 문자열을 반환한다(호출자는 기존처럼 빈 `file`을 만들지 않는다).
  - 저장 키 `domirror:root:${origin}`: 값은 정규화된 루트 문자열(`/` 구분, 후행 `/` 없음)이다. 없으면 휴리스틱을 쓴다.
  - 서버 스키마는 변경 0건이다(`schema.ts:41-50`·`:83-113`).
- 초안(code-planner 확정)
  - `normalizeRuntimeInfo(info, root)`(가칭): `ComponentRuntimeInfo`의 `file` 필드를 정규화한다. FR-3·FR-5 코멘트 로드에서 함께 쓴다. 위치는 `runtime-format.ts`나 `source-path.ts`다.
  - `normalizeRoot(input): string | null`(가칭): FR-6 입력 정제 함수다.
  - 루트 값을 콘텐츠 스크립트 상태에 보관하고 전달하는 방식(로드 완료 전에 들어온 이벤트는 루트 없이 휴리스틱 적용)

## 7. 예외 · 엣지 케이스
- E-1 모노레포: `/Users/a/mono/packages/app/src/App.tsx`는 휴리스틱으로 `src/App.tsx`가 된다. AI가 모노레포 루트에서 열면 파일을 찾지 못한다. 완화: FR-6 루트 설정(`/Users/a/mono`)을 쓰면 `packages/app/src/App.tsx`가 된다.
- E-2 다중 `src`: `/Users/a/src/proj/src/App.tsx`는 마지막 `/src/` 기준으로 `src/App.tsx`가 된다(D-S2). `src/features/src/x.ts`처럼 프로젝트 안에 `src`가 중첩되면 잘못 잘린다. 루트 설정으로 해결한다.
- E-3 `src` 없음·홈 아래: `/Users/a/proj/lib/a.ts`는 `~/proj/lib/a.ts`가 된다(마스킹, 사용자명 비노출).
- E-4 `src` 없음·홈 밖: `/opt/app/lib/a.ts`와 테스트용 `/w/lib/a.ts`는 그대로 반환한다. 사용자명이 노출되지 않는다.
- E-5 `file://`·`/@fs/`: `normalizeFile`이 스킴·쿼리·`/@fs/` 접두를 먼저 처리해 절대경로를 만들고, 이를 FR-1이 상대화한다. `normalizeFile` 자체 동작은 유지한다(D-S1).
- E-6 루트 불일치: 설정 루트가 `file`의 접두가 아니면 휴리스틱으로 넘어간다. `/Users/a/proj2/...`를 `/Users/a/proj`로 잘못 자르지 않도록 `root + '/'` 경계로 비교한다.
- E-7 루트 변경 이후: 이미 상대화되어 저장된 항목은 다시 계산하지 않는다(멱등, 원본 절대경로를 저장하지 않음). 기존 절대경로 항목만 로드 시 새 루트로 정규화된다.
- E-8 `changeKey` 충돌: 로드한 절대경로 항목과 메모리의 상대경로 항목이 정규화 후 같은 키가 되면 `mergeLoaded` 기존 규칙대로 1건으로 병합한다. 중복 키가 0건이어야 한다.
- E-9 Windows: `C:\Users\a\proj\src\App.tsx`는 `src/App.tsx`, `c:\Users\a\x\y.ts`는 `~/x/y.ts`가 된다. 루트 `C:\Users\a\proj`(소문자 `c:` 포함)로 접두를 제거할 수 있다. 서버 `protection.ts:8`은 `/` 분할이므로 익스텐션이 `/`로 변환해 보내면 정합한다.
- E-10 `node_modules`: `normalizeFile`(`:166`)에서 이미 null이 되므로 FR-1 입력에 오지 않는다.

## 8. 수용 기준 (AC-n)
- AC-1 (휴리스틱, 단위)
  - `toProjectPath('/Users/dev/project/src/App.tsx')` === `'src/App.tsx'`
  - `toProjectPath(normalizeFile('file:///Users/dev/project/src/App.tsx')!)` === `'src/App.tsx'`
  - `toProjectPath(normalizeFile('/@fs/Users/dev/project/src/App.tsx?t=1')!)` === `'src/App.tsx'`
- AC-2 (루트 덮어쓰기, 단위)
  - 루트 `/Users/dev/mono`일 때 `/Users/dev/mono/packages/app/src/App.tsx` → `packages/app/src/App.tsx`
  - 루트 `/Users/dev/mono/`(후행 `/`)도 같은 결과다.
  - 루트 `/Users/dev/mon`이면 접두 경계 불일치로 휴리스틱 결과 `src/App.tsx`가 된다(E-6).
- AC-3 (마스킹·유지, 단위)
  - `/Users/dev/proj/lib/a.ts` → `~/proj/lib/a.ts`
  - `/home/dev/proj/lib/a.ts` → `~/proj/lib/a.ts`
  - `/opt/app/lib/a.ts` → 그대로
- AC-4 (Windows, 단위)
  - `C:\Users\dev\proj\src\App.tsx` → `src/App.tsx`
  - `C:\Users\dev\proj\lib\a.ts` → `~/proj/lib/a.ts`
  - 루트 `c:\Users\dev\proj`일 때 `C:\Users\dev\proj\lib\a.ts` → `lib/a.ts`
- AC-5 (멱등·플러그인 통과, 단위): `src/App.tsx`·`src/Card.vue`는 그대로다. AC-1~AC-4의 모든 입력에서 두 번 적용한 결과가 한 번 적용한 결과와 같다.
- AC-6 (프롬프트 런타임 케이스, 단위): `prompt.test.ts`에 런타임 fixture를 추가한다. FR-3 경계 정규화를 거친 `definition`/`callSite`/`source.file`의 원본은 `/Users/dev/project/src/...`다. `buildPrompt` 결과에 `/Users`·`~/`·`file://`가 없어야 한다.
- AC-7 (로드 정규화·중복 키, 단위)
  - 같은 속성 변경 2건을 넣는다. 하나는 저장분 절대경로 `/Users/dev/project/src/App.tsx`, 하나는 메모리 상대경로 `src/App.tsx`다.
  - 로드·병합 결과는 1건이고 키는 `src/App.tsx:...`다.
  - 코멘트 `normalizeLoaded` 결과의 `component.definition.file`·`callSite.file`이 상대경로다.
- AC-8 (레이어, 단위 또는 통합): `collectLayers` 결과를 정규화한 뒤 원본 `/Users/dev/project/src/Card.tsx`가 `src/Card.tsx`가 된다. `exploded-view` 툴팁 입력에 절대경로가 없다.
- AC-9 (루트 설정 저장, 단위 + 브라우저)
  - `saveRoot`/`loadRoot`가 origin별로 분리된다. 빈 값을 저장하면 키가 삭제된다.
  - 패널 입력 후 새로고침해도 값이 복원된다.
- AC-10 (플러그인 무회귀, 브라우저): `examples/react-vite` 플러그인 켬 상태에서 요소를 선택하면 위치·프롬프트·코멘트 `source.file`이 변경 전과 같다(상대경로).
- AC-11 (플러그인 끔, 브라우저): `examples/react-vite` 플러그인 끔 상태에서 런타임 위치 패널 표시·프롬프트 복사·코멘트가 상대경로로 표시된다. 콘솔 에러는 0건이다.
- AC-12 (정적·전체): `pnpm lint`·`pnpm typecheck`·`pnpm test`·`pnpm build`가 모두 Exit 0이다.
- AC-13 (README): `README.md` 경로 노출 문구(`:292`)와 CRA 문구(`:302`)의 상충이 해소되고 FR-9의 4가지 규칙이 기재된다.

## 9. 가정과 리스크
- 결정(intent)
  - D-01: 우선순위 P1. 폐기 대안은 P0다.
  - D-02: 1 IDEA = 1 intent. 폐기 대안은 분해다.
  - D-03: `/src/` 휴리스틱을 기본으로 하고 사용자 설정 루트로 덮어쓴다. 실패하면 `~` 마스킹한다. 서버 계약은 바꾸지 않는다. 폐기 대안은 서버 cwd 기준과 휴리스틱 단독이다.
  - D-04: 3D 레이어 뷰를 포함한다. 기존 로그는 마이그레이션 없이 읽기·표시 시 정규화한다. Windows는 단위 테스트만 한다. 폐기 대안은 저장 데이터 마이그레이션과 실 Windows 검증이다.
- 결정(spec)
  - D-S1: 정규화 적용 지점은 콘텐츠 스크립트 경계다(`runtime-inspect.ts:16` 페이지 월드 결과 수신 후).
    - 근거: 사용자 루트는 `chrome.storage.local`에 있어 콘텐츠 스크립트에서만 읽힌다. 루트 덮어쓰기는 휴리스틱으로 잘리기 전의 절대경로가 필요하다.
    - 폐기 대안: `normalizeFile` 안에서 휴리스틱 적용. 루트 덮어쓰기가 불가능해지고 E-1 모노레포를 복구할 수 없다.
    - 귀결: `react-runtime.test.ts`·`layer-collect.test.ts`의 페이지 월드 순수 함수 절대경로 단언(`:141-142` 등, `layer-collect.test.ts:110`)은 원칙적으로 유지된다. 정규화 단언은 신규 테스트로 추가한다. code-planner가 적용 지점을 옮기면 해당 단언을 갱신한다.
  - D-S2: 휴리스틱은 **마지막** `/src/` 세그먼트를 기준으로 한다.
    - 근거: `~/src/<proj>/src/...` 같은 흔한 작업 디렉터리 배치에서 프로젝트 `src`를 고른다.
    - 폐기 대안: 첫 `/src/`. `src/<proj>/src/...`처럼 홈 하위 구조가 섞인다.
  - D-S3: 마스킹 표지는 `~/`다(별도 주석·표지 없음).
    - 근거: intent D-03 "`~` 마스킹". 홈 외 절대경로는 사용자명을 담지 않으므로 유지한다.
    - 폐기 대안: `<home>` 같은 임의 토큰. 셸 관례와 어긋나 AI가 해석하기 어렵다.
  - D-S4: 루트 설정은 origin별 키이며 패널 행 UI다.
    - 근거: 기존 데이터 키가 origin별이다(`storage.ts:7`·`:11`). 포트 행 선례가 있다(`content.ts:328-332`). options 페이지가 없다(`manifest.json`).
    - 폐기 대안: 전역 키(`domirror:port` 방식). 여러 프로젝트를 동시에 띄우면 충돌한다.
- 가정
  - CRA(React 18) `_debugSource.fileName`은 POSIX 절대경로(`/Users/<name>/<proj>/src/...`) 형태다. 실측은 없다(intent 33행, INT-013 `result.md:42`·`:44` 인접).
  - 대부분의 대상 앱은 프로젝트 루트 바로 아래에 `src/`를 둔다.
- 리스크
  - R-1: 실측값이 없다. 저장소 예제(`examples/react-vite`, React 19)는 `_debugSource`가 없어 절대경로를 자연 재현하기 어렵다. 완화: AC-1~AC-8 단위 테스트로 형식을 고정하고, 브라우저에서는 무회귀(AC-10·AC-11)만 확인한다. 사용자 CRA 앱이 있으면 관찰 전용 실측을 선택적으로 한다.
  - R-2: 휴리스틱 오탐(E-1·E-2). 완화: FR-6 루트 설정과 README 안내.
  - R-3: `changeKey` 혼재(E-8). 완화: `mergeLoaded` 전 정규화(FR-5)와 AC-7.
  - R-4: `content.ts`·`panel.ts`는 단위 테스트가 없다. 완화: 정규화를 순수 함수로 분리하고 AC-9~AC-11 브라우저 검증을 한다.
  - R-5: INT-011 E-4(`spec.md:165` "프로젝트 상대 경로로 정규화")와 실제 코드(`react-runtime.ts:168-171` 절대 유지)가 달랐다. 이번 FR-1이 그 차이를 해소한다. `normalizeFile` 자체는 바꾸지 않는다(D-S1).
  - R-6: 루트 로드가 비동기라 로드 완료 전 이벤트는 휴리스틱만 적용된다. 이 결과는 정상이다. 같은 키 항목이 이후 루트 기준 값과 달라질 수 있다(E-7). 완화: 로드 완료 전 레이스를 code-planner가 확인한다.
- 11범주 대조표

| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `## 배경` `- 원 요구:`(36행) | §1 | §3 | 반영 |
| ② 문제·영향 | `## 문제`(14~16행) | §1·§2 | §5 | 반영 |
| ③ 제안 결과 | `## 제안 결과`(19~21행) | §4 FR-1~9·§8 AC-1~13 | §2 Step 1~8·§3 | 반영 |
| ④ 영향 시스템·`경로:라인` | `## 영향`(24~25행)·`- 참조:`(41행) | §3(재실존 확인, 정정 3건 §1) | §2 | 반영 |
| ⑤ 제약·불변 계약 | `## 제약`(28~33행) | §5 NFR-1~5·§6·§7 E-8·E-9 | §5 | 반영 |
| ⑥ 결정 D-n·폐기 대안 | D-01~D-04(37~40행)·Q1~Q4(48~51행) | §9 결정·D-S1~D-S4 | §5 | 반영 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:`(42행) | §2 Out-of-scope | §5 | 반영 |
| ⑧ 용어·기각 접근 | D-03 설계 후보 3종·폐기 대안 | §9 D-S1~D-S4 폐기 대안 | §5 | 반영 |
| ⑨ 환경·재현 | `- 환경·재현:`(43행) | §9 가정·R-1 | §4 | 반영 |
| ⑩ 미확정·가정 | 제약 33행(CRA 실측 미확보)·`## 미해결 질문`(4/4 `[x]`) | §9 가정·R-1·R-6·§10 | §5 | 반영 |
| ⑪ 다음 단계·인계 지시 | `- 인계 지시:`(44행, INT-006 NFR-2·INT-011 E-4 대조) | §1·§9 R-5·모의 독해 | §3·§6 | 반영 |

- 재실존: §3 `경로:라인`은 researcher가 실제 파일에서 ±0행으로 확인한 값이다. `runtime-inspect.ts:5`·`:16`, `build.mjs:10`·`:13`, `content.ts:1340`, `exploded-view.ts:192`·`:445`는 grep으로 추가 확인했다. intent 인용 드리프트 3건은 §1에 정정을 기록했다.
- 원문 보존: `/Users/`·`~/`·`file://`, `_debugSource.fileName`, `plugin/src/paths.ts:17-27`, `vite.ts:24`, `cli.ts:22-36`, `change-log.ts:22-24`, `protection.ts:7-15`, macOS(Darwin 25.6.0)를 intent 원문 그대로 옮겼다.
- 선례 대조(인계 지시)
  - INT-006 `spec.md:76` NFR-2: "절대 경로·홈 경로를 조합해 만들지 않는다". 이번 §5 NFR-2로 런타임 경로까지 확장한다.
  - INT-011 `spec.md:165` E-4: "프로젝트 상대 경로로 정규화한다". 이번 R-5에서 해소한다.
- 모의 독해: 통과. 새 세션은 §3·§4·§6·§8과 plan §2만으로 Step 1부터 착수할 수 있다. 남은 구현 판단(§6 초안 함수 위치, 루트 로드 레이스 R-6)은 code-planner 확정 항목으로 명시했다.

## 10. 미해결 질문 (Open questions)
- [x] 상대화 설계 방식 → `/src/` 표지 휴리스틱을 기본으로 하고 사용자 설정 루트로 덮어쓴다. 실패하면 홈 경로를 `~` 마스킹한다(intent.md 48행, 2026-11-29). FR-1·FR-6·D-S2·D-S3에 반영했다.
- [x] 3D 레이어 뷰 포함 → 포함한다(intent.md 49행, 2026-11-29). FR-4에 반영했다.
- [x] 기존 로그 하위호환 → 새 기록은 저장 시 정규화하고 기존 기록은 로드·표시 시 정규화한다. 마이그레이션은 없다(intent.md 50행, 2026-11-29). FR-3·FR-5·E-8에 반영했다.
- [x] Windows 경로 → `\`→`/`·드라이브 접두 처리와 단위 테스트만 한다(intent.md 51행, 2026-11-29). FR-2·AC-4에 반영했다.
