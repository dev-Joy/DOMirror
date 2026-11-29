# Spec: CSS 편집 패널 속성 확장 — 테두리·모서리·그림자·투명도
- Intent: [INT-020](intent.md) | Status: planned | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:10:49+09:00

## 1. 개요
- 원 요구: "https://designmode.app/ 이 내가 원하는 기능인 것 같은데 참고해서 만들 게 있을까?" — 비교 후 사용자가 편집 속성 확장을 선택했다. 참고 출처는 designmode.app Design 패널(Appearance 투명도·모서리, Stroke 테두리, Effects 그림자)이다.
- 문제
  - 편집 패널 속성은 5그룹(`color`·`spacing`·`size`·`font`·`layout`) 26개뿐이다(`packages/extension/src/properties.ts:3`, `:50-85`).
  - 디자인 리뷰에서 흔한 테두리·모서리 둥글기·그림자·투명도 수정을 패널에서 할 수 없다. 이런 수정은 코멘트로만 전달되어 전후 값이 정확히 남지 않는다.
  - 영향을 받는 사람은 DOMirror로 스타일을 조정하는 개발자·디자이너, 그리고 변경을 읽는 MCP 에이전트다.
- 목표: 테두리·모서리·효과 3그룹, 6개 속성을 추가한다.
  - 테두리: `border-width`·`border-style`·`border-color`
  - 모서리: `border-radius`
  - 효과: `box-shadow`·`opacity`
  - 추가한 속성도 기존 CSS 변경 흐름을 그대로 탄다(편집·미리보기·되돌리기·변경 내역·AI 프롬프트·`list_pending_changes`·반영 확인).
  - `border-color`에는 기존 컬러 피커를 붙인다.
- 인계 지시(intent): `z_skill_intent_to_specplan` 실행, INT-009 spec의 속성 추가 방식과 대조. 이 문서와 plan.md가 그 산출물이다.
  - INT-009 방식: `EditableProperty` 메타데이터(`group`·`options`·`containers`)를 재사용하고, 그룹 단위로 연속 배치하고, `options`가 있으면 `<select>`를 쓰고, 기록 경로는 바꾸지 않는다.
  - 이 spec에서 달라지는 점은 두 가지다. 컬러 피커 판정을 그룹 기준에서 판정 함수로 바꾼다(D-S2). 단축 속성을 예외로 허용한다(D-S1).

## 2. 범위 (In-scope / Out-of-scope)
- In-scope
  - `properties.ts`
    - `PropertyGroup`에 `'border' | 'radius' | 'effect'`를 추가하고, `PROPERTY_GROUP_LABELS`에 `테두리`·`모서리`·`효과`를 추가한다.
    - `EDITABLE_PROPERTIES`에 6개 항목을 추가하고, 컬러 피커 판정 함수 `hasColorPicker`를 추가한다.
  - `panel.ts`: `renderEditor`의 피커 조건(`:269` `if (g === 'color') {`)을 `hasColorPicker(p)`로 교체한다.
  - `packages/extension/test/properties.test.ts`: 신규 그룹·순서·선택지·피커 판정·그룹 연속성 테스트를 추가한다.
  - `README.md:263`: 편집 가능 그룹 문구를 갱신한다.
- Out-of-scope (intent D-03·「범위 밖·전제」)
  - 크기 조절 핸들, `position`·`transform`, gradient·`filter`·motion.
  - 모서리별(`border-top-left-radius` 등)·면별(`border-top-width` 등) 세분 편집 UI. 필요하면 후속 intent에서 다룬다.
  - designmode Design 패널 전체 이식(D-03 폐기 대안).
  - `box-shadow` 전용 편집기(offset·blur·color 분리 입력)와 `opacity` 슬라이더. 둘 다 텍스트 입력으로 받는다(D-S3).
  - `StyleChange`·서버·MCP 도구·`prompt.ts`·`verify.ts`·`color.ts`·`content.ts`·manifest 변경.
    - intent 「영향 시스템」에는 `color.ts`·`verify.ts`가 들어 있지만, 조사 결과 둘 다 수정할 필요가 없다(§3).
  - 외부 의존성 추가.

## 3. 영향 시스템 · 모듈 · 데이터
- 익스텐션 (변경 대상)
  - `packages/extension/src/properties.ts`
    - `:1` 원칙 주석 "간격은 롱핸드로만 다룬다(소스 반영 시 속성 단위로 대조하기 위함)." — 대상이 간격이므로 그대로 유지한다. 테두리·모서리 단축 속성은 D-S1에 따른 예외다.
    - `:3` `export type PropertyGroup = 'color' | 'spacing' | 'size' | 'font' | 'layout';` — 3그룹을 추가한다.
    - `:8-15` `EditableProperty`(`name`·`group`·`options?`·`containers?`) — 필드는 추가하지 않는다(D-S2).
    - `:17-23` `PROPERTY_GROUP_LABELS`(`Readonly<Record<PropertyGroup, string>>`) — Record 타입이라 라벨이 빠지면 타입 오류가 나서 누락이 막힌다.
    - `:50-85` `EDITABLE_PROPERTIES` — 현재 26개(color 2·spacing 9·size 2·font 3·layout 10)이고 layout 10개가 배열 끝에 있다(`:84` 마지막 항목, `:85` `];`).
    - `:61-65` `display` 항목은 `options`만 있다(`<select>` 선례).
  - `packages/extension/src/panel.ts`
    - `:4` `parsePickerColor` import, `:5` properties import.
    - `:219-293` `renderEditor`. `:238-245` 그룹 헤더는 그룹이 바뀔 때만 그린다. 그래서 같은 그룹 항목이 배열에서 연속이어야 한다.
    - `:249-261` `options`가 있으면 `<select>`를 그린다. 목록에 없는 현재값은 맨 앞에 추가하고(`:254`), change 시 `onEdit`을 부른다(`:257`).
    - `:262-268` 나머지는 텍스트 입력이고 change 시 `onEdit`을 부른다.
    - `:269` 피커 조건 `if (g === 'color') {`. `:271-282` 피커 생성, `:275` 파싱 실패 시 `#000000`, `:277` alpha<1 title, `:279` change 시 반영.
    - 되돌리기: `:310` `renderChanges`, `:325` 전체 되돌리기, `:341` 개별 되돌리기.
- 익스텐션 (변경 없음, 새 속성이 자동으로 타는 경로)
  - `packages/extension/src/content.ts:1017` `#edit`, `:1034` `CSS.supports(property, value)` 검증, `:1116-1124` `#renderEditor`.
    - `:1121`에서 `EDITABLE_PROPERTIES`의 이름마다 `cs.getPropertyValue(name)`로 계산값을 받는다. 목록에 넣기만 하면 값이 공급된다.
  - `packages/extension/src/applier.ts:42` `el.style.setProperty(property, value, 'important')`, `:47` 복원.
  - `packages/extension/src/verify.ts`: `:89` `read(el, property).trim()`, `:93` expected, `:98` 문자열 `===` 비교, `:97` 빈 computed는 `unverifiable('empty')`.
    - 속성별 분기·화이트리스트가 없다(`:38` transition 처리만 있음).
  - `packages/extension/src/color.ts:28` `parsePickerColor`: hex 3/6자리와 `rgb()`/`rgba()`를 받고, 그 외는 null을 돌려준다. 색 속성 목록 상수는 없다.
  - `packages/extension/src/change-log.ts:154`는 `typeof c.property === 'string'` 형식 검증뿐이다.
  - `packages/extension/src/css-read.ts:202`·`:231`·`:244`는 속성명으로 분기하지 않는다.
  - `prompt.ts`에는 속성명 특수 처리가 없다(`:37-47` `inlineCode`는 범용 함수).
- 공유·서버 (변경 없음)
  - `packages/shared/src/types.ts:45` `property: string;`(`StyleChange` `:33-55`).
  - `packages/server/src/schema.ts:52` `property: z.string().min(1),`.
  - `packages/server/src/mcp.ts:39` `list_pending_changes`는 `store.listPending().map(withProtectionWarning)`를 그대로 반환한다. 속성 필터는 없다.
  - INT-016 화이트리스트(`packages/extension/src/props-tree.ts:17` `STYLE_WHITELIST_KEYS = ['variant', 'size', 'className']`)는 React props 키 대상이다. CSS 속성과는 무관하다.
  - `packages/server/test/http.integration.test.ts:343`은 이미 `property: 'border'` 단축 속성을 서버로 보낸다. 서버가 단축 속성을 허용한다는 근거다.
- 테스트
  - `packages/extension/test/properties.test.ts:37` `expect(EDITABLE_PROPERTIES.slice(-10).map((p) => p.name)).toEqual(LAYOUT_NAMES);` — layout이 배열 끝에 있어야 통과한다(D-S4).
  - panel DOM 테스트 하네스는 없다(`vitest.config.ts:12` `include: ['packages/*/test/**/*.test.ts']`, node 환경).
- 문서: `README.md:263` "5. 패널에서 색·간격·크기·글꼴 속성을 편집합니다. …" — 레이아웃도 빠져 있다.
- 스크립트
  - 루트 `package.json:11` `"build": "pnpm -r build"`, `:12` `"test": "vitest run"`, `:13` `"lint": "oxlint ."`, `:14` `"typecheck": "pnpm --filter @domirror/shared build && pnpm -r typecheck"`.
- 환경·재현(intent)
  - 환경: macOS(Darwin 25.6.0), zsh, Chrome 익스텐션.
  - 재현: 카드 요소를 선택해도 패널에 `border-radius`·`box-shadow` 항목이 없다.

## 4. 기능 요구사항 (FR-n)
- FR-1: `PropertyGroup`에 `'border'`·`'radius'`·`'effect'`를 추가한다. `PROPERTY_GROUP_LABELS`에는 `border: '테두리'`, `radius: '모서리'`, `effect: '효과'`를 추가한다.
- FR-2: `EDITABLE_PROPERTIES`의 font 그룹 끝과 layout 그룹 시작 사이에 아래 6개를 이 순서로 연속 배치한다(D-S4). 기존 26개의 순서·정의는 바꾸지 않는다.
  - `border-width`(border), `border-style`(border), `border-color`(border), `border-radius`(radius), `box-shadow`(effect), `opacity`(effect)
- FR-3: `border-style`에는 `options`를 둔다: `none`·`hidden`·`solid`·`dashed`·`dotted`·`double`·`groove`·`ridge`·`inset`·`outset`.
  - 기존 `<select>` 경로(`panel.ts:249-261`)로 그린다. 현재값이 목록에 없으면(예: 4변이 다른 `solid none`) 맨 앞에 추가하는 기존 동작을 그대로 따른다.
- FR-4: `properties.ts`에 `export function hasColorPicker(p: EditableProperty): boolean`을 추가한다. `p.group === 'color' || p.name === 'border-color'`이면 true다.
  - `panel.ts:269`의 `g === 'color'` 조건을 `hasColorPicker(p)`로 교체한다.
  - 피커 생성·파싱·change 반영 로직(`:271-282`)은 바꾸지 않는다.
- FR-5: `border-width`·`border-color`·`border-radius`·`box-shadow`·`opacity`는 텍스트 입력으로 편집한다(D-S3). change 시 기존 `onEdit` 경로를 탄다.
- FR-6: 신규 속성의 계산값 공급·유효성 검증·미리보기 적용·변경 내역 기록·되돌리기·프롬프트 복사·MCP 전송·반영 확인은 기존 경로를 그대로 쓴다.
  - 해당 경로: `content.ts:1121`·`:1034`, `applier.ts:42`, `verify.ts:89-98`.
  - 이 경로들의 코드는 바꾸지 않는다.
- FR-7: `README.md:263`의 그룹 나열을 실제 그룹과 일치시킨다. 예: "색·간격·크기·글꼴·테두리·모서리·효과·레이아웃".

## 5. 비기능 요구사항 (NFR-n)
- NFR-1 (계약 불변): `packages/shared`·`packages/server`·`packages/extension/manifest.json`·`packages/extension/src/prompt.ts`·`content.ts`·`verify.ts`·`color.ts`·`applier.ts`의 diff는 0줄이다(intent 제약 「`StyleChange` 계약·서버 변경 0」).
- NFR-2 (의존성 0): `package.json`·`packages/extension/package.json`·`pnpm-lock.yaml`의 diff는 0줄이다(intent 제약 「외부 의존성 0」).
- NFR-3 (패턴 재사용): 신규 항목은 기존 `EditableProperty` 필드(`name`·`group`·`options`)만으로 표현하고 새 필드를 추가하지 않는다(intent 제약, INT-009 선례).
- NFR-4 (회귀 0): 기존 26개 속성의 렌더링·편집 동작과 기존 테스트(`properties.test.ts:37` 포함)를 그대로 유지한다.
- NFR-5 (인코딩): 수정·신규 파일은 UTF-8 No BOM·LF로 저장한다.

## 6. 인터페이스 · 데이터 스키마
- 확정: 타입·상수 변경(`properties.ts`)
```ts
export type PropertyGroup = 'color' | 'spacing' | 'size' | 'font' | 'border' | 'radius' | 'effect' | 'layout';

// PROPERTY_GROUP_LABELS 추가분
border: '테두리',
radius: '모서리',
effect: '효과',

// EDITABLE_PROPERTIES: font 그룹 마지막 항목 뒤, layout 첫 항목(display) 앞에 삽입
{ name: 'border-width', group: 'border' },
{ name: 'border-style', group: 'border', options: ['none', 'hidden', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset'] },
{ name: 'border-color', group: 'border' },
{ name: 'border-radius', group: 'radius' },
{ name: 'box-shadow', group: 'effect' },
{ name: 'opacity', group: 'effect' },

export function hasColorPicker(p: EditableProperty): boolean {
  return p.group === 'color' || p.name === 'border-color';
}
```
- 확정: 패널 변경(`panel.ts`)
  - `:5` import에 `hasColorPicker`를 추가한다.
  - `:269` `if (g === 'color') {`를 `if (hasColorPicker(p)) {`로 바꾼다. `p`는 루프의 현재 `EditableProperty` 변수명으로, 구현 시 실제 이름에 맞춘다.
- 확정: `StyleChange`(`packages/shared/src/types.ts:33-55`) 무변경. `property`에는 `'border-width'` 같은 CSS 속성명 문자열이 그대로 실린다.
- 초안: `PropertyGroup` 유니온 멤버의 나열 순서는 표시 순서와 무관하다(표시 순서는 `EDITABLE_PROPERTIES` 순서를 따른다). 구현 시 위 순서를 권장한다.

## 7. 예외 · 엣지 케이스
- E-1 (4변이 다른 값): 4변이 다르면 `border-width`·`border-color`·`border-radius`의 계산값이 여러 값(예: `1px 0px 1px 0px`)으로 직렬화될 수 있다(브라우저 동작, 미확인 → AC-6 실측).
  - 텍스트 입력은 계산값을 그대로 표시하고, 편집하면 4변 전체에 적용된다(단축 속성 의미).
  - `border-color`가 여러 값이면 `parsePickerColor`가 null을 반환해 피커는 `#000000`으로 보인다(`color.ts:28`, `panel.ts:275`). 피커로 고르면 4변 모두 그 색이 된다.
- E-2 (`border-style: none`): 스타일이 `none`이면 `border-width`를 바꿔도 테두리가 보이지 않는다. 브라우저 표준 동작이므로 별도 처리하지 않는다.
- E-3 (빈 computed): 단축 속성의 computed가 빈 문자열이면 반영 확인은 `unverifiable('empty')`로 판정된다(`verify.ts:97`). 실측(AC-5 ⑥)에서 빈 값이 나오면 리스크 R-1로 보고하고, 속성 정의 변경 여부는 사용자가 판단한다.
- E-4 (무효 값): `opacity: abc`나 문법 오류 `box-shadow`는 `content.ts:1034` `CSS.supports`에서 기존 방식대로 거부된다.
- E-5 (`box-shadow` 다중값): 쉼표가 든 다중 그림자는 한 줄 문자열로 기록·전송된다. `prompt.ts` `inlineCode`(`:37-47`)는 범용 처리다.
- E-6 (`opacity: 0`): 요소가 보이지 않게 되지만 선택은 유지된다. 기존 되돌리기로 원복한다.
- E-7 (`border-color`의 `currentcolor` 등 키워드): 계산값은 `rgb()`로 직렬화되므로 피커가 해석할 수 있다. 직렬화가 다르면 E-1과 같은 폴백을 따른다.

## 8. 수용 기준 (AC-n)
- AC-1 (속성 정의, `properties.test.ts` 자동): 아래 네 가지를 확인한다.
  - `PROPERTY_GROUP_LABELS.border/radius/effect`가 각각 `테두리`/`모서리`/`효과`다.
  - border·radius·effect 그룹 항목의 이름이 FR-2 순서와 같다.
  - `border-style`의 `options`가 FR-3 목록과 같다.
  - 신규 6개에 `containers`가 없다.
- AC-2 (피커 판정, 자동): `hasColorPicker`는 `color`·`background-color`·`border-color`에 true다. 나머지 `EDITABLE_PROPERTIES` 항목(신규 `border-width`·`box-shadow` 포함)에는 false다.
- AC-3 (그룹 연속성, 자동): `EDITABLE_PROPERTIES`에서 각 그룹이 끊기지 않고 한 덩어리로 나타난다. 그룹이 바뀐 뒤 같은 그룹이 다시 등장하지 않아야 한다.
- AC-4 (회귀, 자동): 기존 `properties.test.ts`(`:37` 포함)·`color.test.ts`·`verify.test.ts`와 전체 `pnpm test`가 통과한다. `pnpm lint`·`pnpm typecheck`·`pnpm build`는 Exit 0이다.
- AC-5 (브라우저 실측): `examples/react-vite` 카드 요소에서 다음을 확인한다.
  - ① 패널에 테두리·모서리·효과 그룹이 글꼴과 레이아웃 사이에 보인다.
  - ② `border-radius: 12px`, `box-shadow: 0 4px 12px rgba(0,0,0,.2)`, `opacity: 0.5` 텍스트 편집이 즉시 미리보기된다.
  - ③ `border-style` select와 `border-width`, `border-color` 피커 편집으로 테두리가 보인다.
  - ④ 변경 내역에 쌓이고, 개별·전체 되돌리기로 원복된다.
  - ⑤ 프롬프트 복사 결과와 `list_pending_changes`(서버 기동 상태)에 해당 property·before·after가 실린다.
  - ⑥ 전송 후 반영 확인이 판정을 반환한다. 소스에 반영하지 않았다면 불일치 또는 확인 불가가 정상이다. `empty`로 확인 불가가 나오면 R-1로 기록한다.
  - ⑦ 콘솔 에러 0건.
- AC-6 (엣지 실측): 4변이 다른 테두리를 가진 요소에서 다음을 확인한다. 예제에 없으면 개발자도구로 인라인 지정한다.
  - `border-width`·`border-color` 텍스트에 다중값이 표시된다.
  - 피커가 오류 없이 폴백 색을 보인다(E-1).
- AC-7 (계약·의존성 불변): `git diff --stat -- packages/shared packages/server packages/extension/manifest.json packages/extension/src/prompt.ts packages/extension/src/content.ts packages/extension/src/verify.ts packages/extension/src/color.ts packages/extension/src/applier.ts package.json packages/extension/package.json pnpm-lock.yaml` 출력이 0줄이다.
- AC-8 (문서): `README.md:263`의 그룹 나열이 실제 `PROPERTY_GROUP_LABELS`와 일치한다.

## 9. 가정과 리스크
- 결정(spec 단계)
  - D-S1: 테두리·모서리는 단축 속성(`border-width`·`border-style`·`border-color`·`border-radius`)으로 다룬다.
    - 근거 1: intent D-03·「범위 밖·전제」가 모서리별·면별 세분 편집 UI를 제외했다.
    - 근거 2: `properties.ts:1` 롱핸드 원칙의 대상은 "간격"이고, INT-009 NFR-3은 레이아웃까지만 확장했다.
    - 근거 3: 서버는 이미 단축 속성을 허용한다(`http.integration.test.ts:343`).
    - 폐기 대안: 4변 롱핸드 분해(16개 이상 항목 → 패널 비대, intent 범위 밖 UI).
  - D-S2: 피커 판정은 `EditableProperty`에 필드를 추가하지 않고 `hasColorPicker` 함수로 한다.
    - 근거: NFR-3 패턴 재사용, 순수 함수라 node 테스트로 검증 가능(AC-2), 수정 지점은 `panel.ts:269` 1곳이다.
    - 폐기 대안: `picker?: true` 필드 추가, `border-color`를 `color` 그룹에 배치(테두리 그룹 분리 원칙 위반), `name.endsWith('color')`(향후 `outline-color` 등이 의도치 않게 포함됨).
  - D-S3: `box-shadow`·`opacity`는 텍스트 입력으로 받는다.
    - 근거: 기존 패턴 안에서 끝나는 저위험 확장(intent D-03), `CSS.supports` 검증이 이미 있다.
    - 폐기 대안: 그림자 분해 편집기·투명도 슬라이더(후속 후보).
  - D-S4: 신규 3그룹은 font와 layout 사이에 배치한다.
    - 근거: `properties.test.ts:37`이 layout 10개가 배열 끝에 있다고 단정하므로 이 테스트를 수정하지 않고 유지할 수 있다(최소 변경). 레이아웃은 조건부 표시 그룹이라 맨 끝에 두는 편이 자연스럽다.
    - 폐기 대안: layout 뒤에 추가하고 테스트 수정.
- 가정
  - A-1: Chrome `getComputedStyle().getPropertyValue('border-radius' | 'border-width' | 'border-color' | 'border-style')`는 빈 문자열이 아닌 직렬화 값을 반환한다(브라우저 규격, 코드 근거 미확인 → AC-5 ⑥·AC-6 실측).
  - A-2: 실측 환경은 INT-009와 같다. `examples/react-vite`와 빌드된 `dist/content.js`를 ego-browser로 주입하고 `chrome.*` shim을 쓴다(INT-009 `result.md:30`, `Extensions.loadUnpacked` 불가).
- 리스크
  - R-1 (단축 속성 직렬화): 반영 확인(`verify.ts:89-98`)과 `css-read.ts` authored 읽기는 브라우저 직렬화에 의존한다.
    - longhand 일부만 선언된 경우 authored 값이 빈 문자열이 될 수 있고, 이때 `unverifiable('empty')`가 나온다(미확인).
    - 기능 차단이 아니라 확인 불가 표시로 끝나므로 완료 보고에 실측 결과를 기록한다.
  - R-2 (피커 다중값 폴백): E-1에서 피커가 `#000000`을 보여 사용자가 오해할 수 있다. 텍스트 입력이 실제 값을 보여주므로 이번 범위에서는 수용하고, 개선(예: title 안내)은 후속 후보로 남긴다.
  - R-3 (병행 intent): INT-018·INT-019·INT-021이 `panel.ts`를 공유한다(intent D-02). 착수 시 `panel.ts:269`·`:219-293` 라인을 다시 확인해야 한다.
  - R-4 (작업 트리 미커밋 변경): 현재 작업 트리에 다른 intent의 미커밋 변경(`content.ts` 등)이 있다. 이 intent는 `properties.ts`·`panel.ts`·`properties.test.ts`·`README.md`만 수정한다. `README.md`는 이미 수정 상태이므로 해당 행만 바꾼다.
- 인계 충실성 대조표 (11범주)

| 범주 | intent 기록 위치 | spec 반영 | plan 반영 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| ① 원 요구·출처 | `- 원 요구:`(designmode.app 비교) | §1 | §2 | 기록 |
| ② 문제·영향 | `## 문제` | §1 | §5 | 기록 |
| ③ 제안 결과 | `## 제안 결과` | §1·§4·§8 | §3 | 기록 |
| ④ 영향 시스템·경로:라인 | `## 영향`·`- 참조:` | §3 | §2 | 기록(재실존: `properties.ts:3` 일치, `:17` 일치(`:17-23`), `:50-84` → 마지막 항목 `:84`·`];` `:85`이므로 `:50-85`로 표기. intent의 `color.ts`·`verify.ts`는 수정 불요로 §2·§3에 근거 기록) |
| ⑤ 제약·불변 계약 | `## 제약` | §5(NFR-1~3) | §4·§5 | 기록 |
| ⑥ 결정 D-n | `- D-01`~`D-03` | §1·§2·§9(D-S1~D-S4) | §1·§5 | 기록 |
| ⑦ 범위 밖·전제 | `- 범위 밖·전제:` | §2 | §5 | 기록 |
| ⑧ 용어·기각 접근 | D-02·D-03 폐기 대안(1개 병합·Design 패널 전체 이식) | §2·§9 | §5 | 기록 |
| ⑨ 환경·재현 | `- 환경·재현:` | §3·§8(AC-5)·§9(A-2) | §2(Step 6)·§4 | 기록 |
| ⑩ 미확정·가정 | `## 미해결 질문`(없음) | §9(A-1·A-2)·§10 | §5 | 기록 |
| ⑪ 인계 지시 | `- 인계 지시:`(INT-009 대조) | §1 | §3·§6 | 기록 |

- 모의 독해 판정: 새 세션이 spec·plan만으로 착수할 수 있다. 수정 파일 4개, 삽입 위치, 정확한 항목 정의 코드, 피커 조건 교체 라인, 검증 명령, 실측 시나리오를 모두 명시했다.

## 10. 미해결 질문 (Open questions)
- 없음 (미확인 질문이 없습니다 — 단축 속성 허용·피커 판정·배치는 §9 D-S1~D-S4로 확정, intent 범위 내 결정)
