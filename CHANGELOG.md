# Changelog

이 파일은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) 형식을 따르며, `z_skill_git_commit`이 `main`/`master` 커밋 시 버전과 함께 자동 갱신합니다.

## [0.1.88] - 2026-12-02

### Added

- 3D 레이어 분해도 뷰어에 접이식 컴포넌트 트리 사이드바(계층 트리·접기/펼치기·실시간 검색 필터·양방향 호버/선택·빠른 Pick) 추가
- 2D 글래스 플로팅 헤더·하단 컨트롤 도크 및 카메라 프리셋(`Isometric`, `Front`, `Top`, `Side`)과 부드러운 전환 애니메이션 추가
- 호버·선택 레이어의 직계 조상·자손 계층 하이라이트 및 비관련 레이어 디밍 기능 추가
- `layer-model.ts` 계층 추적(`parentId`·탈락 부모 re-parent) 및 트리/관계 순수 헬퍼(`buildLayerTree`, `getRelatedLayerIds`, `CAMERA_PRESETS`) 추가

### Changed

- 3D 레이어 뷰어(`exploded-view.ts`)를 React Anatomy 수준의 다크 캔버스·미니멀 글래스 레이어 카드 UI로 전면 개편 (Shadow DOM `.ev-backdrop` + `--ev-*` 격리 및 `preserve-3d` 평탄화 방지 유지)
- React Fiber / DOM Fallback 레이어 수집기(`layer-collect.ts`)가 DFS 순회 시 부모 인덱스(`parentIndex`)를 기록하도록 개선

## [0.1.87] - 2026-12-02

### Added

- 외부 라이브러리(`node_modules`) 컴포넌트 출처 메타데이터(`source.origin`, `source.externalPackage`) 감지·전송 및 `@domirror/shared`·`@domirror/server` 선택 스키마 확장
- CSS Cascade Level 5 기반 `@layer` 선언 순서·중첩·익명·unlayered 및 `!important` 레이어 역전 우선순위 계산(`readBeforeWithContext`, `cssContext`, `before.{layer,unlayered,important}`)
- `@layer` 인식 CSS 내보내기(`@layer ..., domirror-override;` / `@layer domirror-override { ... }` vs Emotion 등 unlayered 분리 출력 및 명시도 보강)와 AI 프롬프트 외부 출처·`@layer` 안내 추가

### Changed

- `@domirror/server` 보호 영역 경고(`withProtectionWarning`) 및 MCP `list_pending_changes` 설명을 외부 라이브러리(`reason: 'node_modules'`, 내부 CSS override 권장)와 내부 디자인 시스템(`reason: 'pattern'`, 사용자 확인)으로 분리
- `README.md`의 `@layer` 캐스케이드 지원 범위 및 보호 영역·외부 라이브러리 override 안내 최신화

## [0.1.86] - 2026-12-02

### Changed

- INT-026(변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구) 검증·완료 전이(`done/` 이동, `result.md` 작성, `INDEX.md` 갱신) 및 신규 planned intent 문서 반영

## [0.1.85] - 2026-12-02

### Added

- MCP 목록 도구(list_pending_changes·list_pending_comments·list_pending_content_changes)가 source.file을 서버 cwd 기준으로 탐색해 `resolvedFile`(절대 경로) 또는 `resolvedFileCandidates`(다중 후보)를 함께 반환
- 경로 해석 모듈 `path-resolver.ts` 및 단위 테스트 추가

### Changed

- README에 "에이전트에 보내기"와 소스 반영 방식(요청 후 반영 / Handoff 대기 자동 반영) 안내 추가

## [0.1.84] - 2026-12-01

### Added

- 스타일·콘텐츠 변경(`pending`/`in_progress`/`applied`) 및 코멘트(`open`/`in_progress`/`resolved`) 처리 상태 3단계 추가 (`@domirror/shared`, `@domirror/server`)
- `HandoffHub` 이벤트 허브 및 MCP 도구 2종(`set_status`, `wait_for_handoff`) 추가
- 로컬 서버 `GET /status` 엔드포인트 및 익스텐션 상태 조회 경로(`relay.getStatus`, `service-worker` 분기) 추가
- 익스텐션 변경 내역 헤드 상태 요약 배지(`처리 대기 n · 처리 중 n · 완료 n`), 코멘트 처리 상태 표시(`전송 완료 · 처리 중`, `전송 완료 · 처리 완료`), 5초 자동 폴링 추가

### Changed

- `README.md` MCP 도구 표(9종), 상태 3단계·핸드오프 권장 흐름, `GET /status` 및 코멘트 상태 안내 보강

## [0.1.83] - 2026-12-01

### Added

- 익스텐션 Changes 패널에 **원본 보기↔변경 보기** 일괄 토글 버튼 추가 (변경 내역을 유지한 채 스타일·의사 상태·텍스트·삭제 미리보기를 E-7 순서로 일시 해제·재적용, 원본 보기 중 새 편집·전송 시 자동 복귀)
- 변경 내역을 외부 의존성 없이 브라우저 `Blob` 다운로드로 저장하는 **JSON·CSS 파일 내보내기**(`export.ts`) 및 패널 버튼 추가 (`props` 비노출, CSS 셀렉터별 그룹화 및 콘텐츠 주석 `*/` 이스케이프)
- `applier`·`pseudo-state`·`edit-tracker`·`content-preview`·`export` 단위 테스트 보강 및 신설 (`INT-025`)

### Changed

- `README.md`에 원본↔변경 미리보기 일괄 토글 및 JSON·CSS 내보내기 사용법·수동 확인 체크리스트 추가
- `INT-025` 완료 전이(`docs/intent/done/INT-025-preview-toggle-export/`) 및 `docs/intent/INDEX.md` 갱신

## [0.1.82] - 2026-12-01

### Added

- 의사 상태(`:hover`, `:focus`, `:focus-visible`, `:active`) 조회·강제 미리보기 및 상태별 편집 지원 (`INT-024`)
- `@domirror/shared`: `PSEUDO_STATES`, `PseudoState` 타입 및 `StyleChange.pseudoState` 선택 필드 추가
- `@domirror/server`: `PseudoStateSchema` Zod 검증 및 `list_pending_changes` MCP 도구 설명 확장
- `@domirror/extension`: `css-read.ts` 의사 클래스 선택자 스캐너(`stripPseudoSelector`)·규칙 수집(`readPseudoStyles`)·크로스 오리진 누락 시트 집계, `pseudo-state.ts` `PseudoStateController` 복제·편집 `<style>` 격리 주입 및 완전 정리, `applier.ts` 기본 인라인 `!important` 일시 유예/복원, 패널 4종 토글 바·상태 배지 및 AI 프롬프트 상태명 직렬화
- `verify.ts`: 의사 상태 변경 항목의 기본 상태 `getComputedStyle` 비교 제외 경계 추가
- `README.md`: 의사 상태 사용법 및 알려진 한계(크로스 오리진·조상 전파 미지원 등) 문서화

## [0.1.81] - 2026-12-01

### Changed

- `INT-023` 인텐트 문서를 `active`에서 `done`으로 전이하고 `result.md` 및 `docs/intent/INDEX.md` 갱신

## [0.1.80] - 2026-12-01

### Added

- 익스텐션 변경·코멘트 전송 시 대상 요소 영역을 자동 캡처·크롭(`16px` 패딩, 최대 `1280px`, `256 KiB` 이하 압축)해 로컬 서버(`POST /screenshots`)로 청크 전송하는 기능 추가 (INT-023)
- 서버 메모리 전용 `ScreenshotStore`(최대 `100`건·`20 MiB` FIFO 퇴거) 및 7번째 MCP 도구 `get_screenshot` 추가

### Changed

- `list_pending_changes`, `list_comments`, `list_pending_content_changes` 응답에 스크린샷 보유 시 선택 필드 `hasScreenshot: true` 추가
- `mark_changes_applied`, `mark_comments_resolved`, `mark_content_changes_applied` 호출 시 연결된 스크린샷 자동 정리 및 `README.md` MCP 도구 문서 갱신

## [0.1.79] - 2026-12-01

### Added

- 스타일·콘텐츠 변경 기록 시 편집 당시 뷰포트 폭(`window.innerWidth`)과 기본 브레이크포인트 구간(`mobile` <768 / `tablet` <1024 / `desktop`)을 선택 필드 `viewport`로 저장·전달 (INT-022)
- 익스텐션 뷰포트 유틸(`packages/extension/src/viewport.ts`) 및 단위·패널·통합 테스트 추가
- 스타일 중복 키(`changeKey`)에 브레이크포인트 구간 반영(`|@<breakpoint>`, `viewport` 미포함 항목은 기존 키 불변) 및 동일 구간 병합 시 최초 `viewport` 유지
- 패널 변경 내역에 `<breakpoint> · <width>px` 표시 및 같은 요소·속성의 서로 다른 구간 변경 공존 시 경고 1줄 표시
- AI 프롬프트에 항목별 `- 뷰포트: <breakpoint> (<width>px)` 표기 및 스타일 미디어 쿼리 반영 판단 안내 추가

### Changed

- MCP `list_pending_changes`·`list_pending_content_changes` 도구 설명 및 `README.md`에 선택 필드 `viewport` 반영

## [0.1.78] - 2026-12-01

### Added

- designmode.app 비교 기반 신규 intent 5건(`INT-022`~`INT-026`: 뷰포트 브레이크포인트 태그, 요소 스크린샷 MCP, 가상 상태 강제·검사, 미리보기 토글·내보내기, 변경 상태 3단계·핸드오프 대기 도구) 등록 및 각 `spec.md`·`plan.md` 작성

## [0.1.77] - 2026-11-30

### Added

- 다중 요소 선택(`Shift`/`Cmd`/`Ctrl`+클릭) 및 기준 요소(자홍 실선)·추가 요소(파랑 점선) 다중 강조 표시(상한 50개)
- 패널에 선택 개수 표시, **같은 요소 모두 선택**(`data-domirror` 같은 소스 위치 우선, 없으면 같은 태그+클래스 폴백) 및 **선택 해제** 버튼 추가
- 다중 선택 상태에서 속성 1회 편집 시 선택된 모든 요소에 인라인 미리보기 일괄 적용 및 기존 `changeKey` 기준 중복 병합·일괄 원복 지원
- 다중 선택 순수 모듈(`multi-select.ts`)과 단위 테스트(`multi-select.test.ts`, `picker.test.ts`, `edit-tracker.test.ts`) 및 `README.md` 사용법·한계·수동 확인 체크리스트 추가

## [0.1.76] - 2026-11-30

### Added

- 편집 패널에 테두리(`border-width`·`border-style`·`border-color`), 모서리(`border-radius`), 효과(`box-shadow`·`opacity`) 3그룹·6개 CSS 속성 추가 및 `border-color` 컬러 피커 연동 (`INT-020`)
- 테두리·모서리·효과 속성 정의, `hasColorPicker` 판정, 그룹 연속성 단위 테스트 추가

### Changed

- `README.md`의 편집 가능 속성 그룹 안내를 8그룹(색·간격·크기·글꼴·테두리·모서리·효과·레이아웃)으로 갱신

## [0.1.75] - 2026-11-30

### Added

- 화면 텍스트 직접 편집 및 단어 단위 diff(`wordDiff`) 미리보기·되돌리기·변경 내역 기록 기능 추가 (INT-019)
- 요소 삭제(인라인 `display: none !important` 숨김 미리보기) 및 CSS `display` 편집 공존·되돌리기 지원 추가 (INT-019)
- 콘텐츠 변경 전용 계약(`ContentChange`·`POST /content-changes`·`ContentChangeStore`·MCP `list_pending_content_changes`/`mark_content_changes_applied`) 및 AI 프롬프트 `## 텍스트·요소 삭제 변경` 절 추가 (INT-019)
- CSS 변수 디자인 토큰 감지·피커 및 토큰 기반 변경 내역(`StyleChange.token`) 전달 기능 추가 (INT-018)

### Changed

- 확장 저장소(`domirror:content-changes:${origin}`)·다중 탭 동기화(`ChangeSync` 제네릭화)·병렬 전송(`sendAllChanges`, 부분 실패 처리) 및 `README.md` MCP 도구·사용법·알려진 한계 갱신

## [0.1.74] - 2026-11-30

### Added

- React 런타임 소스 위치 절대경로를 프로젝트 상대경로로 정규화하는 순수 모듈(`packages/extension/src/source-path.ts`: `toProjectPath`, `normalizeRoot`) 신설
- 패널 내 origin별 **프로젝트 루트** 설정 입력 행과 `chrome.storage.local`(`domirror:root:${origin}`) 저장/복원(`loadRoot`/`saveRoot`) 추가
- 정규화·저장소 단위 테스트(`source-path.test.ts`, `storage.test.ts`) 및 런타임 프롬프트·로드 병합·3D 레이어 회귀 테스트 추가

### Changed

- 콘텐츠 스크립트 경계(`content.ts`·`runtime-format.ts`·`layer-model.ts`)에서 런타임 위치(`hostSource`·`definition`·`callSite`)와 3D 레이어 `file`을 프로젝트 상대경로로 정규화해 CSS 변경·코멘트·AI 프롬프트·패널·3D 레이어 전체에서 홈 경로·사용자명 노출 차단
- 저장된 변경 내역(`change-log.ts` `restoreStale`)과 코멘트(`comment-log.ts` `normalizeLoaded`) 로드 시 경로 정규화 및 손상 `component` 방어 적용(`changeKey` 중복 방지)
- `README.md`의 경로 노출·CRA 런타임 위치 안내를 프로젝트 루트 → 마지막 `/src/` → `~/` 마스킹 → 홈 외 절대경로 유지 4가지 규칙으로 정합화

## [0.1.73] - 2026-11-29

### Added

- `<domirror-panel>` Shadow DOM에 외부 런타임 의존성 없는 실시간 중첩 Props 인스펙터(`props-inspector.ts`)와 안전 직렬화 모듈(`props-tree.ts`) 추가 (깊이·배열·키·총노드·문자열 상한, 순환 참조·getter 예외 격리, 전 깊이 민감 키 getter 미호출 마스킹)
- 수동 새로고침 및 선택적 실시간(Live, 1000ms) 토글, 펼침 상태(`expandedPaths`) 유지, 변경 키 강조(`.props-changed`), 요소 분리·탭 숨김·패널 종료 시 자동 정리 지원
- `@domirror/shared` `StyleWhitelistProps` 및 `StyleChange.styleProps?` 선택 필드와 `packages/server` zod 스키마(`StyleWhitelistPropsSchema`)·MCP `list_pending_changes` 스타일 화이트리스트 3키(`variant`·`size`·`className`) 전송 연계 추가

### Changed

- `runtime-inspect.ts`·`runtime-bridge.ts`에서 `propsTree`·`styleProps` 추출·런타임 타입 가드 검증 및 `cancelRuntimeInfoRequest()` 마커 정리 지원
- `change-log.ts`·`change-sync.ts`에서 `styleProps`를 MCP 전송 시에만 보존하고 `chrome.storage.local` 저장·복원 및 `ScreenComment`에서는 격리하도록 보강
- `INT-016` intent를 `done`으로 전이하고 `docs/intent/INDEX.md` 갱신

## [0.1.72] - 2026-11-29

### Changed

- INT-003(zAgentSet DOMirror 스킬 연동) intent 완료 전이 및 결과 기록 추가

## [0.1.71] - 2026-11-29

### Added

- `<domirror-panel>` Shadow DOM 내부에 `속성` / `트리` 탭 전환 UI 및 인터랙티브 React 컴포넌트 트리(`tree-ui.ts`) 추가 (펼침/접기, 반복 컴포넌트 `×N` 배지, 검색, 새로고침, 서브트리 집중/브레드크럼/전체 트리 복귀)
- React Fiber 계층 트리 직렬화 및 대표 DOM 해석 순수 모듈(`component-tree.ts`)과 MAIN↔ISOLATED 브리지 프로토콜(`tree`, `tree:mark`, `tree:clear`) 확장
- 화면 요소 ↔ 컴포넌트 트리 양방향 선택·하이라이트 연동 (`picker.ts` `highlight()` 프리뷰, 트리 부모 래퍼 클릭 시 `EditSession.select()` CSS 편집·코멘트·AI 프롬프트·MCP 전송 직결)
- `INT-015` 완료 전이 및 결과 기록(`docs/intent/done/INT-015-interactive-component-tree-subtree/result.md`), 단위 테스트 49건 추가/보강

### Changed

- 비-React 페이지에서는 `트리` 탭을 자동 비활성화하고 기존 `속성` 탭만 동작하도록 분리
- 비동기 `tree:mark` 취소·타임아웃 시 지연 도착 마커 회수 및 Shadow DOM 요소 차단(`getRootNode() !== doc`)으로 대상 페이지 무침습성 강화

## [0.1.69] - 2026-11-28

### Added

- feat: CRA·UI 라이브러리 환경 React 런타임 위치 폴백과 AI 프롬프트 복사 개선 (INT-013)
- 라이브러리 컴포넌트(MUI 등) 선택 시 `_debugOwner ?? return` 상위의 가장 가까운 프로젝트 컴포넌트 위치로 폴백하고 패널·프롬프트에 `라이브러리 컴포넌트 X → 사용처 위치` 표기
- 빌드 플러그인 없는 앱의 CSS 변경 source를 React 런타임 위치로 채워 전송, `StyleChange.source.precision`(`exact`/`line-unverified`) 선택 필드와 서버 스키마·`list_pending_changes` 설명 반영
- AI 프롬프트 복사 버튼을 `선택 요소 복사`·`변경 내역 복사` 2개로 분리

### Changed

- 피커에서 `<html>`/`<body>` 선택 차단(기존 선택 유지·안내), CRA/Webpack 번들 프레임(`/static/js/`, `.chunk.js`)은 소스 위치에서 제외
- 프롬프트·패널 변경 위치에 ` (라인 미확인)`·` (React 런타임 위치)` 정확도 표기

## [0.1.68] - 2026-11-28

### Added

- 3D 컴포넌트 레이어 분해도(Exploded 3D Layers) 시각화 모달 및 `<domirror-panel>` Shadow DOM 통합 토글 버튼 추가 (INT-014)
- MAIN world React Fiber 컴포넌트 계층 스냅샷 수집(`inspect-layers` 브리지) 및 비-React 페이지용 일반 DOM 폴백 레이어 수집기 추가
- 순수 CSS 3D 와이어프레임·라벨 레이어 카드, 드래그 회전/휠·버튼 줌/깊이 간격 슬라이더/`Reset`/`Refresh`, 호버 툴팁 및 Pick-to-Inspect(`EditSession.select`) 편집 연동 구현

## [0.1.67] - 2026-11-25

### Added

- feat: 선택 컴포넌트 props 요약 표시와 화면 렌더 인스턴스 수 안내 추가 (INT-012)
- 패널·AI 프롬프트에 `props:`(민감 키 `•••` 마스킹)·`인스턴스: N개` 줄, props가 있으면 자가 점검 항목 1줄 추가
- `StyleChange.instanceCount` 선택 필드와 서버 스키마·`list_pending_changes` 설명 반영 (코멘트 계약은 변경 없음)
- 신규 `props-summary`·`instance-count`·`runtime-inspect` 모듈과 단위 테스트 (458건 통과)

### Changed

- docs: INT-012 완료 전이와 결과 기록 추가

## [0.1.66] - 2026-11-25

### Added

- INT-012 intent·spec·plan: 선택 컴포넌트 props 요약 표시와 화면 렌더 인스턴스 수(수정 영향 범위) 안내 (react-anatomy 참고)
- 아이디어 INBOX 3건(IDEA-20261125-01~03)

## [0.1.65] - 2026-11-20

### Changed

- docs: INT-011 완료 전이와 결과 기록 추가

## [0.1.64] - 2026-11-20

### Added

- feat: React 런타임 위치 탐색과 컴포넌트 정보 전송 추가 (INT-011)

## [0.1.63] - 2026-11-18

### Added

- AI 프롬프트 복사 출력 말미에 `## 자가 점검`·`## 반영 확인` 섹션 추가 (내역·선택 모드 공통, 빈 내역은 미부착)
- `prompt.test.ts`에 자가 점검·반영 확인 단위 테스트 4건 추가 (AC-1~AC-4, 기존 19건 단언 무수정)

### Changed

- 선택 모드 확인 문구를 요청한 변경 기준으로 정리하고, `#fff`↔`rgb()` 표기 차이 정규화 비교 안내 추가
- README AI 프롬프트 복사 설명에 두 섹션 동작 반영, INT-010 spec·intent 참조 라인 정정

## [0.1.62] - 2026-11-18

### Added

- INT-008 패널 전송 행에 `반영 확인` 버튼 추가: 전송한 항목의 인라인 `!important` 값을 해제하고, 해제 후 computed 값과 보낸 값을 같은 요소 문맥에서 비교해 항목별 일치·불일치·확인 불가를 표시
- `packages/extension/src/verify.ts` 신규: `transition` 5슬롯 스냅샷/복원 기반 동기 측정(`measureReleased`), 요소·항목 판정 합산(`aggregateStatus`), 상태 줄 집계(`summarize`)

### Changed

- `AppliedStyles`가 전송 기록(`#sent`·`markSent`·`sentCount`·`releaseSent`)을 보관하며 `restoreAll`에서 함께 정리(재전송 시 최초 prev 유지, 재편집 요소는 pending-edit로 보존)
- `EditTracker.endSend`가 `forget` 대신 전송 기록으로 이관하고 `verifySent`·`sentCount` 추가(전송 중 잠금 동작 유지)
- README: 전송 후 보낸 값 표시가 반영 확인 전까지임을 명시하고, 같은 탭 확인 안내·사용법 단계·수동 확인 체크리스트 갱신
- INT-008 완료 전이와 `result.md` 기록

## [0.1.61] - 2026-11-18

### Added

- INT-009 CSS 편집 패널 색 필드에 컬러 피커 추가(`parsePickerColor`, 피커 `change` 시 1회 기록, 알파 1 미만 안내 툴팁)
- INT-009 레이아웃 그룹 추가: `display`·`flex-direction`·`flex-wrap`·`justify-content`·`align-items`·`align-content`·`grid-template-columns`·`grid-template-rows`·`row-gap`·`column-gap` (키워드 속성은 select, flex/grid 컨테이너일 때만 표시)

### Changed

- display 편집 성공 시 편집기를 다시 그려 레이아웃 필드 구성을 즉시 갱신
- INT-009 spec·plan 교정, 완료 전이와 `result.md` 기록
- 코드 자산 인덱스 재생성(14 → 25건)

## [0.1.53] - 2026-11-18

### Changed

- INT-007 완료 전이: `result.md` 작성, `intent.md` T-01~T-06 분해·완료 표시, `done/` 이동 및 `INDEX.md` 재작성
- INT-009 요구 문서 `active/` 이동 반영(스캔 기준 INDEX 동기화)

## [0.1.52] - 2026-11-18

### Changed

- chore: INT-007 주입 헬퍼 주석의 FR 참조 교정

## [0.1.51] - 2026-11-18

### Changed

- INT-007 Phase 6: README 옵션 표(`protected`)·MCP 도구 표(`warning`)·`StyleChange` 필드·알려진 한계(경고만·판정 시점) 갱신

## [0.1.50] - 2026-11-18

### Added

- INT-007 Phase 5: 서버 `list_pending_changes` 응답에 선택 필드 `warning`(code·reason·message) 계산 추가 — `node_modules` 경로 또는 `source.protected` 기준
- INT-007 Phase 5: zod 스키마 확장(`source.protected?`, `PendingChangeSchema`)과 도구 description 안내 문장, 경고 단위·통합 테스트 7건

## [0.1.49] - 2026-11-18

### Added

- INT-007 Phase 4: 익스텐션 `locate`가 위치를 제공한 요소의 보호 표식을 읽어 `source.protected`로 전달
- INT-007 Phase 4: 위치 상속 시 조상 기준 판정(E-1) 테스트 4건 추가

## [0.1.48] - 2026-11-18

### Added

- INT-007 Phase 3: React·Vue 정의 측 요소에 보호 영역 표식 `data-domirror-protected` 주입(component 속성 유무와 무관, 중복 주입 방지)
- INT-007 Phase 3: 주입기 보호 속성 테스트 11건과 `enabled:false` 산출물 0건 단언 추가

## [0.1.47] - 2026-11-18

### Added

- INT-007 Phase 2: 플러그인 옵션 `protected?: string[]`(미설정 시 `designSystem` 폴백, `[]`면 패턴 보호 없음)와 `isProtected` 판정 배선 추가
- INT-007 Phase 2: `protectedAttributeText()` 헬퍼 및 core AC-1 protected 판정 테스트 4건

## [0.1.46] - 2026-11-18

### Added

- INT-007 Phase 1: `DOMIRROR_PROTECTED_ATTR` 상수, `ProtectedAreaWarning`·`PendingChange` 타입 추가
- INT-007 Phase 1: `StyleChange.source.protected?`·`InjectorContext.isProtected?` 선택 필드 확장(비파괴)

## [0.1.45] - 2026-11-17

### Changed

- INT-006을 done으로 전이하고 result.md 작성, INDEX 갱신

## [0.1.44] - 2026-11-17

### Added

- 익스텐션 패널에 "AI 프롬프트 복사" 버튼과 한국어 마크다운 프롬프트 생성 모듈(`prompt.ts`) 추가 (INT-006)
- 프롬프트 생성 단위 테스트 19케이스 추가

### Changed

- README에 AI 프롬프트 복사 사용법 1단락 추가

## [0.1.43] - 2026-11-17

### Changed

- INT-005를 done으로 전이하고 `result.md`(결과·변경 산출물·Tier 3 검증·정합성 2-pass·잔여 리스크)를 작성, 태스크 6건 완료와 INDEX(done 4건) 갱신

## [0.1.42] - 2026-11-17

### Fixed

- README 코멘트 복원 문구에 패널 재활성화 전제를 명시하고, 여러 탭 안내를 "동시에 작성"으로 정정

## [0.1.41] - 2026-11-17

### Fixed

- `POST /comments`·통합 테스트의 스테일 주석을 MCP `list_comments`·`mark_comments_resolved` 연동 상태에 맞게 정정(로직 변경 0)

## [0.1.40] - 2026-11-17

### Fixed

- 같은 소스 위치의 요소가 여러 개일 때 코멘트 핀이 선택한 요소에 고정되도록 앵커를 유지(새로고침 후에는 소스 위치 기반 복원으로 폴백)

## [0.1.39] - 2026-11-17

### Added

- README에 MCP `list_comments`·`mark_comments_resolved`와 `ScreenComment` 필드, 코멘트 사용법(핀·상태·재전송·복원) 안내, 코멘트 수동 확인 체크리스트 추가

### Changed

- 보안·운영 "보관" 항목에 코멘트 메모리 보관·재시작 소실·외부 전송 없음 명시, 여러 탭 항목에 코멘트 저장 특성 추가

## [0.1.38] - 2026-11-17

### Added

- 패널 코멘트 입력·목록(번호·소스 위치·전송 상태·재전송·상속/요소 없음 배지)과 화면 번호 핀·툴팁 표시(단일 rAF 추적)
- `chrome.storage.local` origin별 코멘트 보관·활성화 시 복원, 코멘트 전송 상태 로직과 단위 테스트

### Changed

- `storage` 목록 로드·저장 공통부 추출(기존 변경 내역 저장 동작 유지), `panel` 렌더 헬퍼 공개

## [0.1.37] - 2026-11-17

### Added

- 익스텐션 `relay.postComments`와 서비스 워커 `domirror:send-comments` 분기·메시지 가드, 전송 단위 테스트

### Changed

- HTTP 전송 공통부를 `postJson`으로 추출(기존 CSS 변경 전송 동작·문구 유지)

## [0.1.36] - 2026-11-17

### Added

- MCP 도구 `list_comments`(open만, readOnlyHint)와 `mark_comments_resolved`(멱등) 추가, `createMcpFactory`에 코멘트 저장소 주입
- 코멘트 전송 후 MCP 조회·resolved 제외·빈 ids 거부·notFound 통합 테스트

## [0.1.35] - 2026-11-17

### Added

- 서버 `POST /comments` 라우트와 `ScreenComment` zod 스키마(본문 2,000자·문자열 2,048자 상한), `createHttpServer` 코멘트 저장소 주입
- `/comments` 403·400·413·415 처리와 기존 `/health` pending 불변 통합 테스트

### Changed

- HTTP 요청 본문 읽기·오류 응답 헬퍼를 공통화(기존 `/changes` 문구·처리 순서 유지)

## [0.1.34] - 2026-11-17

### Added

- 서버에 코멘트 메모리 저장소 `CommentStore` 추가(멱등 upsert·open 목록·resolved 전이·500건 상한)와 단위 테스트

## [0.1.33] - 2026-11-17

### Added

- shared에 `ScreenComment`·`ScreenCommentInput`·`PostCommentsRequest`·`PostCommentsResponse`·`ContentToWorkerCommentsMessage` 타입과 `COMMENTS_PATH` 상수 추가

## [0.1.32] - 2026-11-17

### Changed

- INT-005를 planned에서 active로 전이하고 태스크 T-01~T-06으로 분해, spec·plan `Intent updated_at` 동기화

## [0.1.31] - 2026-11-17

### Changed

- INT-004를 done으로 전이하고 `result.md`(결과·변경 산출물·검증·게이트 2-pass·잔여 리스크)를 작성, INDEX를 done 3건으로 갱신

## [0.1.30] - 2026-11-17

### Changed

- INT-004 태스크 T-01~T-08을 완료 처리하고 INDEX 진행률을 8/8로 갱신

## [0.1.29] - 2026-11-17

### Added

- README 옵션 표에 `designSystem`, 주입 대상에 `data-domirror-component`·`data-domirror-ds`와 사용처 측 조건 추가
- 알려진 한계에 컴포넌트 정보 휴리스틱·패키지형 DS·전역 등록·alias·런타임 요소 한계, 체크리스트에 호버 라벨·패널 확인 항목 추가

## [0.1.28] - 2026-11-17

### Added

- React·Vue 예제에 디자인 시스템 컴포넌트(`src/ds/Button`)와 사용처를 추가하고 `designSystem: ['src/ds/**']` 옵션 설정

## [0.1.27] - 2026-11-17

### Added

- 익스텐션에 `locateComponent`를 추가해 선택·호버 요소의 컴포넌트 이름·정의 파일·DS 여부를 해석
- 호버 라벨(DS `이름 · DS`/일반 `이름`)과 선택 패널의 `컴포넌트:`·`정의:` 줄·DS 배지 표시

### Changed

- 컴포넌트 정보가 없으면 라벨을 숨기고 패널에 "컴포넌트 정보 없음"을 흐리게 표시

## [0.1.26] - 2026-11-17

### Added

- 플러그인 통합 테스트에 `enabled:false` 컴포넌트 속성 0건, 빌드 산출물 절대 경로 0건(React·Vue), `designSystem` 사용처 배선 케이스 추가

## [0.1.25] - 2026-11-17

### Added

- Vue 주입기가 네이티브 요소에 파일 basename 기준 `data-domirror-component`·`data-domirror-ds`를 주입
- SFC script·scriptSetup 정적 import를 파싱해 DS 패턴 컴포넌트 태그에 사용처 측 속성 주입(파싱 실패 시 정의 측만 유지)

## [0.1.24] - 2026-11-17

### Added

- React 주입기가 호스트 요소에 `data-domirror-component`(이름|정의 파일)와 DS 여부 `data-domirror-ds`를 주입
- DS 패턴과 일치하는 정적 import를 쓰는 컴포넌트 태그에 사용처 측 속성 주입

### Changed

- 속성 이스케이프·컴포넌트 속성 문자열 유틸과 정적 import 매퍼를 공용 모듈로 분리

## [0.1.23] - 2026-11-17

### Added

- 플러그인 `designSystem` 옵션과 glob(`*`·`**`)·import specifier 판정 매처(`createDesignSystemMatcher`) 추가
- 주입기 컨텍스트로 DS 판정 함수 `isDesignSystem` 전달

### Changed

- 프로덕션 모드 경고 문구에 "컴포넌트 정보 주입" 안내 추가

## [0.1.22] - 2026-11-17

### Added

- shared에 `data-domirror-component`·`data-domirror-ds` 상수와 `formatComponentInfo`·`parseComponentInfo` 추가

### Changed

- `Injector.transform` 컨텍스트를 `InjectorContext`로 분리하고 선택 필드 `isDesignSystem` 추가(기존 커스텀 주입기 호환)

## [0.1.21] - 2026-11-17

### Changed

- INT-004 spec §3·§4·§8을 oxc-parser `module.staticImports`·Vue `tagType` 실측 결과에 맞게 보강하고 AC-5·AC-8 단언 방식을 구체화

## [0.1.20] - 2026-11-17

### Added

- INT-003·INT-005~INT-008 요구사항 문서를 planned로 등록하고 INBOX 아이디어를 DONE으로 승격 기록
- 공통 자산 카탈로그 docs/code-asset-index/COMPONENTS.md 추가

### Changed

- INT-004를 planned에서 active로 전이하고 태스크 T-01~T-08로 분해, spec·plan `Intent updated_at` 동기화

## [0.1.19] - 2026-11-17

### Fixed

- CHANGELOG 0.1.16~0.1.18 누락 항목 보충(버전 갱신 스크립트 인코딩 오판으로 누락)

## [0.1.18] - 2026-11-17

### Changed

- INT-002 완료 전이(done)와 result.md 작성

## [0.1.17] - 2026-11-17

### Changed

- INT-002 T-05 완료 기록(정합성 재판정 PASS_WITH_NOTES)

## [0.1.16] - 2026-11-17

### Changed

- INT-002 spec FR-4·FR-5·E-3을 요소별 기대값 비교 동작에 맞게 동기화

## [0.1.15] - 2026-11-17

### Changed

- INT-002 작업을 T-01~T-05로 분해하고 진행(4/5) 기록

## [0.1.14] - 2026-11-17

### Fixed

- README 검증 스니펫 판정 표: match·mismatch 조건을 요소별 정규화 기대값 비교와 일치하도록 정정

## [0.1.13] - 2026-11-17

### Added

- README: chrome-devtools-mcp 병행 등록·검증 프롬프트 예·검증 스니펫(일치 항목만 반영 완료 표시)
- README: chrome-devtools-mcp 보안 주의 3항목, 자동 확인 수동 체크리스트 1건

### Changed

- README 사용법 8단계에 에이전트 보고로 확인하는 경로 병기

## [0.1.12] - 2026-11-17

### Added

- INT-002 intent·spec·plan 작성(chrome-devtools-mcp로 소스 반영 결과 자동 확인)
- INBOX 아이디어 IDEA-20261117-01(전송 후 인라인 !important 잔존)

## [0.1.11] - 2026-11-17

### Changed

- docs: INT-001 완료 전이(done)와 result.md 작성

## [0.1.10] - 2026-11-17

### Changed

- refactor: INT-001 전송 중 편집·되돌리기 잠금으로 전송 대기 경계 결함 구조적 제거

## [0.1.9] - 2026-11-16

### Fixed

- fix: INT-001 정합성 판정 잔여 결함 D-A 수정, D-B·D-C 문서화

## [0.1.8] - 2026-11-16

### Fixed

- fix: INT-001 정합성 재검증 잔여 결함 D-1·D-2·D-3 수정

## [0.1.7] - 2026-11-16

### Fixed

- fix: INT-001 정합성 검증 결함 R-1~R-4 수정

## [0.1.6] - 2026-11-16

### Changed

- docs: INT-001 배치 H — README 사용 문서와 예제 favicon 보정

## [0.1.5] - 2026-11-16

### Added

- feat: INT-001 배치 G — 간격 보기(크기·padding·gap, 기준 요소 간 거리)

## [0.1.4] - 2026-11-16

### Added

- feat: INT-001 배치 F — CSS 편집 패널, 변경 기록·되돌리기, 에이전트 전송

## [0.1.3] - 2026-11-16

### Added

- feat: INT-001 배치 E — 요소 클릭 선택과 소스 위치 표시

## [0.1.2] - 2026-11-16

### Added

- feat: INT-001 배치 D — 크롬 익스텐션 MV3 골격과 서버 전송 릴레이

## [0.1.1] - 2026-11-16

### Added

- feat: INT-001 배치 A~C — 소스 위치 주입 플러그인과 로컬 MCP 서버
