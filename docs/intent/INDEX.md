# Intent Index
> 이 파일은 `docs/intent/` 폴더 스캔 결과로 재작성되는 대장입니다. 직접 편집하지 않습니다.
> Last updated: 2026-12-01

## 요약
| 상태 | planned | active | hold | done | cancel | **합계** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 건수 | 1 | 0 | 0 | 25 | 0 | **26** |

## Planned (미착수)
| ID | 제목 | 우선순위 | 태스크 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |
| [INT-026](planned/INT-026-change-status-handoff-wait/intent.md) | 변경·코멘트 처리 상태 3단계와 에이전트 핸드오프 대기 도구 | P2 | 0/1 | 2026-12-01 |

## Active (작업 중)
| ID | 제목 | 우선순위 | 태스크 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |

## Hold (보류)
| ID | 제목 | 보류 사유 | 재개 조건 | 갱신 |
| :--- | :--- | :--- | :--- | :--- |

## Done (완료)
| ID | 제목 | 완료일 | 결과 요약 |
| :--- | :--- | :--- | :--- |
| [INT-001](done/INT-001-click-to-source-css-edit/intent.md) | 브라우저 클릭 CSS 수정의 소스 코드 반영 (프레임워크 무관 DOM→소스 매핑) | 2026-11-17 | 플러그인+익스텐션+로컬 MCP 서버 구현, React·Vue AC-8 종단 확인, 게이트 필수(하드) 2-pass PASS_WITH_NOTES ×2 ([result.md](done/INT-001-click-to-source-css-edit/result.md)) |
| [INT-002](done/INT-002-devtools-mcp-apply-verify/intent.md) | chrome-devtools-mcp로 소스 반영 결과 자동 확인 (워크플로 문서화) | 2026-11-17 | README에 chrome-devtools-mcp 병행 등록·검증 프롬프트·스니펫·보안 주의 추가(코드 변경 0건), 게이트 조건부-실행 1-pass 재판정 PASS_WITH_NOTES ([result.md](done/INT-002-devtools-mcp-apply-verify/result.md)) |
| [INT-003](done/INT-003-zagentset-domirror-skill/intent.md) | zAgentSet용 DOMirror 스킬·서브에이전트 연동 | 2026-11-29 | zAgentSet `z_skill_domirror` 스킬 추가(pending 조회→code-implementer 반영→applied 표시, 보호 영역 skip)·목록 3곳 등재(커밋 `2eb2ea5`, 4파일 +83/-0, DOMirror 코드 변경 0건). code-tester AC-1·2·3·4·6·8 Pass, 게이트 필수(하드) 2-pass PASS_WITH_NOTES. AC-5 배포 미수행(사용자 판단 done 전이) ([result.md](done/INT-003-zagentset-domirror-skill/result.md)) |
| [INT-004](done/INT-004-component-name-overlay/intent.md) | 화면에 컴포넌트 이름 표시 (디자인 시스템 컴포넌트 사용 여부 확인) | 2026-11-17 | 빌드 시 컴포넌트 이름·DS 속성 주입(React/Vue), 익스텐션 호버 라벨·패널 표시, 예제·README 갱신. Tier 3 검증 Pass, 게이트 필수(하드) 2-pass PASS_WITH_NOTES ([result.md](done/INT-004-component-name-overlay/result.md)) |
| [INT-005](done/INT-005-on-screen-comments-issue-slack/intent.md) | 화면 위 코멘트 작성과 GitHub Issues·Slack 연동 | 2026-11-17 | 소스 위치 기반 코멘트 작성·번호 핀·`chrome.storage.local` 복원, 서버 `POST /comments`·`CommentStore`(500건), MCP `list_comments`·`mark_comments_resolved`. Tier 3 검증 Pass(AC-1~AC-8), 게이트 필수(하드) 2-pass FAIL→PASS_WITH_NOTES. GitHub Issues·Slack 연동은 후속 ([result.md](done/INT-005-on-screen-comments-issue-slack/result.md)) |
| [INT-006](done/INT-006-copy-ai-implementation-prompt/intent.md) | 선택 요소·변경 내역을 AI 구현 프롬프트로 복사 | 2026-11-17 | `prompt.ts` `buildPrompt`(내역 전체/선택 요소 한국어 마크다운 프롬프트)+단위 테스트 19케이스, 패널 `AI 프롬프트 복사` 버튼·`navigator.clipboard`→`execCommand` 폴백, README 1단락. Tier 2 검증 Pass(AC-1~AC-8, 291 tests), 게이트 조건부-실행 1-pass PASS_WITH_NOTES ([result.md](done/INT-006-copy-ai-implementation-prompt/result.md)) |
| [INT-007](done/INT-007-protected-area-edit-guard/intent.md) | 수정 금지 영역(공통 컴포넌트·디자인 시스템 원본) 수정 경고 하네스 | 2026-11-18 | 플러그인 보호 영역 표식 주입(React·Vue)·익스텐션 `source.protected` 전달·`list_pending_changes` 선택 필드 `warning`(차단 없음). Tier 3 검증 Pass, 게이트 필수(하드) 2-pass PASS_WITH_NOTES ([result.md](done/INT-007-protected-area-edit-guard/result.md)) |
| [INT-008](done/INT-008-release-inline-override-after-apply/intent.md) | 소스 반영 확인 시 익스텐션 인라인 !important 값 해제·원복 | 2026-11-18 | 전송 기록(`markSent`/`releaseSent`)·신규 `verify.ts` computed 비교·패널 `반영 확인` 버튼(일치/불일치/확인 불가)·README 갱신, 신규 테스트 18건(29 files/344 tests)·lint·typecheck·build Exit 0. AC-7 브라우저 실측 미수행, 게이트 조건부-실행 1-pass PASS_WITH_NOTES ([result.md](done/INT-008-release-inline-override-after-apply/result.md)) |
| [INT-009](done/INT-009-color-picker-layout-props/intent.md) | CSS 편집 패널 확장 — 컬러 피커와 flex/grid 레이아웃 속성 편집 | 2026-11-18 | 색상 필드 네이티브 피커(텍스트 병행)·flex/grid일 때만 레이아웃 컨테이너 속성 그룹(select)·display 편집 시 즉시 재구성, 계약·의존성 변경 0. Tier 2 검증 Pass(326 tests, ego-browser AC-7), 게이트 조건부-실행 1-pass PASS_WITH_NOTES ([result.md](done/INT-009-color-picker-layout-props/result.md)) |
| [INT-010](done/INT-010-prompt-self-check-verify/intent.md) | AI 프롬프트에 자가 점검 목록·반영 결과 확인 단계 추가 | 2026-11-18 | `prompt.ts` 순수 헬퍼 `changesFooter`·`selectionFooter`로 두 모드 말미에 `## 자가 점검`·`## 반영 확인` 부착(빈 내역 제외, 시그니처·호출처·의존성 변경 0), 신규 4케이스 포함 23 passed·전체 348 passed(29 files)·lint·typecheck Exit 0, 게이트 조건부-실행 1-pass PASS_WITH_NOTES ([result.md](done/INT-010-prompt-self-check-verify/result.md)) |
| [INT-011](done/INT-011-react-runtime-locate-prompt-fix/intent.md) | React 런타임·DevTools 연동 컴포넌트 위치 찾기와 프롬프트 기반 소스 수정 | 2026-11-20 | main world 브리지로 DevTools hook 우선·fiber 폴백 위치 탐색(컴포넌트명·정의/호출부·계층·`라인 미확인`), 코멘트 `component` optional 계약·MCP 설명·README 반영 흐름 추가. lint·typecheck·test(33 files/407 tests)·build Exit 0, 예제 브라우저 실측, 게이트 필수(하드) 2-pass PASS_WITH_NOTES(커밋 `1bdcbd3`) ([result.md](done/INT-011-react-runtime-locate-prompt-fix/result.md)) |
| [INT-012](done/INT-012-component-props-instance-count/intent.md) | 선택 컴포넌트의 props 표시와 화면 렌더 인스턴스 수(수정 영향 범위) 안내 | 2026-11-25 | 패널·AI 프롬프트에 props 요약(민감 키 마스킹)과 fiber 기준 인스턴스 수 표시, 변경 내역 선택 필드 `instanceCount`를 `list_pending_changes`로 노출(코멘트 계약 diff 0). lint·typecheck·test(36 files/458 tests)·build exit 0, 게이트 필수(하드) 2-pass+재판정 PASS_WITH_NOTES(커밋 `6d74461`) ([result.md](done/INT-012-component-props-instance-count/result.md)) |
| [INT-013](done/INT-013-react-runtime-fallback-prompt-ux/intent.md) | CRA·UI 라이브러리 환경 React 런타임 위치 폴백 및 AI 프롬프트 복사 개선 | 2026-11-28 | 라이브러리 컴포넌트 선택 시 상위 사용자 컴포넌트 런타임 위치 폴백, 플러그인 없는 앱의 CSS 변경 source 런타임 폴백·선택 필드 `precision` MCP 전송, 피커 `html`/`body` 차단·복사 버튼 2개 분리. lint·typecheck·test(36 files/488 passed)·build exit 0, Playwright AC-7~AC-10 Pass, 게이트 필수(하드) 2-pass PASS_WITH_NOTES(커밋 `d808cf7`) ([result.md](done/INT-013-react-runtime-fallback-prompt-ux/result.md)) |
| [INT-014](done/INT-014-3d-exploded-layer-view/intent.md) | 3D 컴포넌트 레이어 분해도(Exploded 3D Layers) 시각화 및 편집 연동 | 2026-11-28 | `<domirror-panel>` Shadow DOM 순수 CSS 3D 레이어 모달(React Fiber·DOM 폴백 레이어, 회전·줌·깊이·Reset/Refresh), Pick-to-Inspect로 CSS 편집·코멘트·복사·MCP 연동, 외부 의존성 0·`@domirror/shared` 무변경·페이지 DOM 무침습. typecheck·lint·build·test(38 files/510 passed) exit 0, ego-browser Fiber 10개·DOM 폴백 13개 레이어·콘솔 에러 0건, 게이트 필수(하드) 2-pass PASS_WITH_NOTES(커밋 `fd6eb05`) ([result.md](done/INT-014-3d-exploded-layer-view/result.md)) |
| [INT-015](done/INT-015-interactive-component-tree-subtree/intent.md) | 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택 | 2026-11-29 | `<domirror-panel>` 내부 `속성`/`트리` 탭 통합(비-React 시 `트리` 탭 비활성화), 순수 TS·`textContent` 전용 React Fiber 트리 탐색·`×N` 배지·검색·서브트리 집중/브레드크럼, 호버 프리뷰·화면↔트리 양방향 선택 및 `EditSession.select` 편집·코멘트·프롬프트·MCP 연동(외부 의존성 0·`panel.ts`/`constants.ts`/`packages/server` 무변경). lint·typecheck·test(40 files/537 passed)·build exit 0, ego-browser AC-1~AC-7 전수 PASS·콘솔 에러 0건, 게이트 필수(하드) 2-pass PASS ([result.md](done/INT-015-interactive-component-tree-subtree/result.md)) |
| [INT-016](done/INT-016-live-props-inspector/intent.md) | 실시간 중첩 Props 인스펙터 및 런타임 맥락 보강 | 2026-11-29 | 순수 TS·Shadow DOM 실시간 중첩 Props 인스펙터(`props-tree.ts`·`props-inspector.ts`, 깊이·항목·노드 안전 상한·민감 키 마스킹·수동 새로고침·선택적 실시간 토글), AI 프롬프트 자가 점검 유지 및 화이트리스트 `styleProps`(`variant`·`size`·`className`) MCP 선택 필드 연동(외부 의존성 0). `typecheck`·`lint`·`test`(42 files/565 tests)·`build` Exit 0, §A 2-pass `PASS_WITH_NOTES`(AC-6 브라우저 도구 3단계 미가용 비차단 NOTE) |
| [INT-017](done/INT-017-runtime-source-relative-path/intent.md) | React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화 | 2026-11-29 | `toProjectPath` 순수 함수(사용자 루트 우선·`/src/` 표지 휴리스틱·홈 `~` 마스킹·Windows 경로 처리), 런타임 경계·3D 레이어·변경/코멘트 로드 시 정규화, origin별 프로젝트 루트 설정 UI 및 `README.md` 정합화(8/8). `lint`·`typecheck`·`test`(44 files/593 tests)·`build` Exit 0, `ego-browser` AC-9~AC-11 PASS(콘솔 에러 0건), 게이트 필수(하드) 2-pass `PASS_WITH_NOTES` ([result.md](done/INT-017-runtime-source-relative-path/result.md)) |
| [INT-018](done/INT-018-design-token-aware-edit/intent.md) | 디자인 토큰(CSS 변수) 인식과 토큰 기반 CSS 편집·전달 | 2026-11-30 | P2 · 8/8 완료 |
| [INT-019](done/INT-019-text-dom-edit/intent.md) | 화면 텍스트·DOM 구조 편집과 변경 내역·MCP 전달 | 2026-11-30 | `ContentChange`(`text`·`remove`) 별도 계약·`wordDiff`·`content-log`/`content-preview`(E-7 `suspendRemove`/`reapplyAllRemoved`)·`POST /content-changes`·MCP `list_pending_content_changes`/`mark_content_changes_applied`·`sendAllChanges`(E-6)·프롬프트·패널 UI·README 반영(4/4). `lint`·`typecheck`·`build` Exit 0, `test` 48파일 648테스트 통과, Chrome CDP AC-12~AC-15·무회귀·콘솔 에러 0건, 게이트 필수(하드) 2-pass+E-7 수정 후 재판정 `PASS` ([result.md](done/INT-019-text-dom-edit/result.md)) |
| [INT-020](done/INT-020-editable-property-expansion/intent.md) | CSS 편집 패널 속성 확장 — 테두리·모서리·그림자·투명도 | 2026-11-30 | P2 · 3/3 완료 |
| [INT-021](done/INT-021-multi-select-batch-apply/intent.md) | 다중 요소 선택과 같은 종류 요소 일괄 CSS 적용 | 2026-11-30 | P2 · 1/1 완료 |
| [INT-022](done/INT-022-viewport-breakpoint-tag/intent.md) | 변경 내역의 뷰포트 폭·브레이크포인트 기록과 전달 | 2026-12-01 | `Breakpoint`·`Viewport` 선택 계약·서버 `ViewportSchema`·MCP 설명·`viewport.ts`·3지점 기록·스타일 구간별 중복 키(`|@<breakpoint>`)·저장 복원 정제·패널 배지/충돌 경고·프롬프트 미디어 쿼리 안내·`README.md` 반영(4/4, 커밋 `3590ed0`, `v0.1.79`). `typecheck`·`lint`·`test`(50파일 690건)·`build` Exit 0, 게이트 필수(하드) 2-pass `PASS` ([result.md](done/INT-022-viewport-breakpoint-tag/result.md)) |
| [INT-023](done/INT-023-element-screenshot-mcp/intent.md) | 요소·코멘트 단위 스크린샷 캡처와 MCP 제공 | 2026-12-01 | `@domirror/shared` 스크린샷 계약, 서버 `ScreenshotStore`·`POST /screenshots`·MCP `get_screenshot` 및 `hasScreenshot?` 연동, 익스텐션 요소 캡처·크롭·비차단 전송(`manifest.json` 권한 무변경)·`README.md` 반영(6/6, 커밋 `dea1f53`, `v0.1.80`). `lint`·`typecheck`·`build`·`test`(53파일 719건) Exit 0, 게이트 필수(하드) 2-pass `PASS_WITH_NOTES` ([result.md](done/INT-023-element-screenshot-mcp/result.md)) |
| [INT-024](done/INT-024-pseudo-state-inspect-force/intent.md) | 의사 상태(:hover·:focus·:active) 스타일 조회·강제와 상태별 편집 | 2026-12-01 | `@domirror/shared`·`@domirror/server` 선택 필드 `pseudoState` 계약 및 MCP 설명, 익스텐션 상태 머신 스캐너·`PseudoStateController` 복제 주입·`applier` 인라인 유예/복원·4종 토글 UI/라이프사이클·`README.md` 구현(7/7, `manifest.json`·`package.json` 무변경). `typecheck`·`oxlint` 0건·`build`·`vitest`(54파일 753건)·`ego-browser` v2.2.1 브라우저 실측 통과, 게이트 필수(하드) 2-pass `PASS` ([result.md](done/INT-024-pseudo-state-inspect-force/result.md)) |
| [INT-025](done/INT-025-preview-toggle-export/intent.md) | 원본↔변경 미리보기 일괄 토글과 변경 내역 파일 내보내기 | 2026-12-01 | `AppliedStyles`·`EditTracker`·`PseudoStateController`·`ContentPreviewer`·`ContentEditTracker` 미리보기 일괄 일시 해제/복원, `export.ts` JSON(화이트리스트·`props` 비노출)·CSS(셀렉터 그룹화·`*/` 이스케이프)·`Blob` 다운로드, `panel.ts`·`content.ts`(E-7 순서 불변식·자동 복귀 4지점)·`README.md` 구현(6/6, 계약·설정·외부 의존성 변경 0건). `typecheck`·`oxlint` 0건·`vitest`(55파일 770건)·`pnpm -r build` Exit 0, 게이트 조건부-실행 1-pass `PASS_WITH_NOTES` ([result.md](done/INT-025-preview-toggle-export/result.md)) |

## Cancelled (취소)
| ID | 제목 | 취소 사유 | 취소일 |
| :--- | :--- | :--- | :--- |
