# Plan: 다중 요소 선택과 같은 종류 요소 일괄 CSS 적용
- Intent: [INT-021](intent.md) | Tier: 3 | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:12:52+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- **산정 등급**: **Tier 3 (Strict)**
- **산정 근거**:
  1. **핵심 상호작용 경로 변경**: 피커 클릭 분기(`picker.ts:162-170`), 세션 선택 상태(`content.ts:663`, `:784-796`), 편집 적용(`content.ts:1017-1069`), 선택 강조(`panel.ts:395`)를 함께 바꾸며 단일 선택 회귀 위험이 있다.
  2. **다중 파일 F-E 변경**: `picker.ts`, `content.ts`, `panel.ts`, 신규 `multi-select.ts`, 테스트 3종, `README.md`.
  3. **브라우저 검증 필수**: 수식키 클릭·다중 강조·일괄 미리보기·원복은 Shadow DOM·실 DOM 상호작용이라 단위 테스트로 대체 불가(content.ts 단위 테스트 없음).
- 공개 계약(`packages/shared`·`packages/server`) 변경 0건 — `§A 3호 ②` 비해당.

## 2. 실행 순서 (Steps)
착수 전 `git status`로 INT-017(`active`) 미커밋 변경 상태를 확인하고, 아래 라인 번호를 재확인한다. 각 Step 실패 시 해당 Step 파일만 `git checkout -- <files>`(신규 파일은 삭제)로 롤백한다.

### Step 1: 다중 선택 순수 모듈
- **대상**: `packages/extension/src/multi-select.ts`(신규: `MAX_MULTI_SELECT = 50`, `toggleSelection`, `replaceSelection`, `matchKey`), `packages/extension/test/multi-select.test.ts`(신규).
- **검증**: `pnpm test packages/extension/test/multi-select.test.ts` (AC-1, AC-2)
- **롤백**: 신규 2개 파일 삭제.

### Step 2: 피커 수식키 분기
- **대상**: `packages/extension/src/picker.ts` (`PickerOptions` `:9-18`에 `onMultiPick?`, `onClick` `:162-170`에 Alt 다음 Shift/Meta/Ctrl 분기, 차단 검사 유지), `packages/extension/test/picker.test.ts`.
- **검증**: `pnpm test packages/extension/test/picker.test.ts` (AC-3)
- **롤백**: 두 파일 복원.

### Step 3: 다중 강조
- **대상**: `packages/extension/src/panel.ts` (`createSelectionHighlight` `:395`, 인터페이스 `:386-389`에 `setMany(els, anchor)`, rAF 루프 `:404-423` 하나에서 여러 박스 갱신, 기준 요소 구분 스타일).
- **검증**: `pnpm typecheck`
- **롤백**: `panel.ts` 복원.

### Step 4: 세션 통합(선택·일괄 적용)
- **대상**: `packages/extension/src/content.ts`
  - `EditSession`(`:643`)에 `#multi` 상태, `toggle(el)`, `selectMatching()`, `clearMulti()`; `select`(`:784-796`)·`blocked`(`:798-813`)에서 다중 집합 초기화.
  - 피커 연결 `:1351`에 `onMultiPick: (el) => current.toggle(el)`; 트리 `:1390`·exploded view `:1426` 선택은 단일 교체 유지.
  - `#edit`(`:1017-1069`)를 선택 집합 각 요소에 대해 `LocalChange` 생성 + `this.#tracker.edit(...)`(`:1063`) 반복으로 확장(`isConnected`·보호 가드 요소별 적용).
  - `selectMatching`: 기준 요소 `data-domirror`(`DOMIRROR_ATTR`) 값이 있으면 `sameSourceSelector`(`source-locator.ts:75`) `querySelectorAll`, 없으면 태그 `querySelectorAll` 후 `matchKey` 필터, `isOwn`·차단 요소 제외, `replaceSelection`으로 50개 절단.
- **검증**: `pnpm typecheck && pnpm test packages/extension/test/edit-tracker.test.ts packages/extension/test/change-log.test.ts` (AC-4 테스트 추가 포함)
- **롤백**: `content.ts`·테스트 복원.

### Step 5: 패널 UI
- **대상**: `packages/extension/src/panel.ts` `renderLocation`(`:139-175`) 근처에 "N개 선택됨", "같은 요소 모두 선택"(E-9 조건에서 비활성), "선택 해제" 버튼과 상한 안내; `content.ts`에서 핸들러 연결.
- **검증**: `pnpm typecheck && pnpm --filter @domirror/extension build`
- **롤백**: 두 파일 복원.

### Step 6: 문서
- **대상**: `README.md` `## 사용법`(`:257`, 선택 `:262`·편집 `:263`), 알려진 한계(`:308`, `:313`), 수동 확인 체크리스트(`:321`).
- **검증**: AC-7 항목 육안 대조.
- **롤백**: `README.md` 복원.

### Step 7: 전체 검증 및 정합성
- `pnpm typecheck && pnpm lint && pnpm test && pnpm build`, `git diff --stat packages/shared packages/server` 0건.
- 브라우저 검증(AC-5), `conformance-reviewer` 2-pass.

## 3. Intent 태스크 매핑
`(intent.md에 태스크 미분해 — T-01을 아래 Step으로 매핑)`

| Intent 태스크 | 우선순위 | 매핑 Step | 완료 기준 |
| :--- | :--- | :--- | :--- |
| `T-01` (착수 시 분해 예정) | P2 | Step 1 ~ Step 7 | FR-1~FR-9 구현, AC-1~AC-7 충족 |

## 4. 검증 계획 (DoD)
- **정합성 게이트 (§A 기록 4필드)**:
  `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass`
- **정적·단위·빌드** (환경: macOS, zsh, 루트 `package.json` scripts):
  - `pnpm typecheck` (`pnpm --filter @domirror/shared build && pnpm -r typecheck`, Exit 0)
  - `pnpm lint` (`oxlint .`, Exit 0)
  - `pnpm test` (`vitest run` — 신규 `multi-select.test.ts` + `picker.test.ts`·`edit-tracker.test.ts`·`change-log.test.ts` 보강 포함 전수 Pass)
  - `pnpm build` (`pnpm -r build`, Exit 0)
- **브라우저 검증 (Tier 3 F-E)**: `ego-browser` → `Aside MCP` → Playwright 폴백. 시나리오 AC-5 ①~⑥ + macOS Ctrl+클릭 이벤트 형태 확인(E-2).
- **불변 계약 점검**: `packages/shared`·`packages/server` diff 0건, `packages/extension/package.json` 런타임 의존성 추가 0건, 일반 클릭 단일 선택 동작 불변.

## 5. 리스크 · 파급
- **INT-017 병행 충돌**: `content.ts`·`change-log.ts`가 미커밋 수정 상태 — 착수 전 INT-017 커밋/마감 확인, 신규 로직은 `multi-select.ts`로 분리.
- **단일 선택 회귀**: `select`·`blocked`·트리(`:1390`)·exploded view(`:1426`) 경로의 다중 집합 초기화 누락 위험 — Step 4에서 모든 진입점 점검, AC-5 ①.
- **변경 기록 분할**: 조상 위치·위치 없음 요소는 `selectorHint`별로 나뉘고 위치 없음 항목은 MCP로 전송되지 않음(기존 동작) — README 한계에 명시.
- **Alt 수식키 충돌**: Alt는 간격 보기 전용(`picker.ts:166`) — Alt 우선 규칙 유지.
- **범위 경계**: 다중 선택 상태의 코멘트·3D 레이어·트리 동기화, 정렬·분배 버튼, fiber 인스턴스 기준 선택, 서버·`StyleChange` 계약 변경은 포함하지 않는다.

## 6. 실행 흐름
```mermaid
flowchart TD
    S0["착수 전: INT-017 상태·git status·라인 재확인"] --> S1["Step 1: multi-select.ts 순수 모듈 + 테스트"]
    S1 --> S2["Step 2: picker.ts onMultiPick 수식키 분기 + 테스트"]
    S2 --> S3["Step 3: panel.ts 다중 강조 setMany"]
    S3 --> S4["Step 4: content.ts toggle·selectMatching·일괄 #edit"]
    S4 --> S5["Step 5: 패널 선택 수·같은 요소 모두 선택·해제 UI"]
    S5 --> S6["Step 6: README 사용법·한계·체크리스트"]
    S6 --> S7["Step 7: typecheck/lint/test/build + 브라우저 + §A 2-pass"]
    S7 --> DONE["완료 보고 및 INT-021 done 전이 준비"]
```
