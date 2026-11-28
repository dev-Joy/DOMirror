# Result: 3D 컴포넌트 레이어 분해도(Exploded 3D Layers) 시각화 및 편집 연동
- Intent: [INT-014](intent.md) | 완료일: 2026-11-28 | Tier: 3 (자동 판정) | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `<domirror-panel>` Shadow DOM 안에 순수 CSS 3D 와이어프레임·라벨 레이어 모달을 추가했다. React Fiber 레이어(DevTools hook 우선, `__reactFiber$` 폴백)와 비-React DOM 폴백 레이어를 Z축으로 분리해 보여 준다.
- 드래그 회전·휠/`+`/`-` 줌·깊이 슬라이더·Reset/Refresh·Escape·호버 툴팁을 지원하고, Pick-to-Inspect로 레이어를 선택하면 `EditSession.select`를 거쳐 기존 CSS 편집·코멘트·복사·MCP 흐름에 바로 연결된다.
- 검증: `pnpm typecheck`·`lint`·`build`·`test`(38 files/510 passed) exit 0, ego-browser Fiber 10개·DOM 폴백 13개 레이어 확인·콘솔 에러 0건, 정합성 게이트 `필수(하드)` 2-pass 최종 `PASS_WITH_NOTES`.

> 출처: 아래 검증 사실은 INT-014 구현 세션의 보고를 인용한 것이며, 이 세션(done 전이)에서 다시 실행하지 않았다.

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/extension/src/layer-model.ts` | 신규 | `LayerSnapshot`·`CameraState` 타입, `clampCamera`, `normalizeLayers`(뷰포트 필터, 0-based 깊이 정규화, 최대 150개 절단), domPath 생성·역조회, `isLayerSnapshot` 화이트리스트 검증 |
| `packages/extension/src/layer-collect.ts` | 신규 | MAIN world `collectFiberLayers`(DevTools hook 우선, `__reactFiber$` 폴백, `FIBER_VISIT_LIMIT` 20_000), ISOLATED world `collectDomFallbackLayers` |
| `packages/extension/src/exploded-view.ts` | 신규 | 순수 CSS 3D 레이어 모달. 드래그 회전(4px 초과 시 클릭 억제), 휠/`+`/`-` 줌, 깊이 슬라이더, Reset/Refresh, Escape, 호버 툴팁, Pick-to-Inspect(`frameBlockedReason` + `html`/`body` 차단) |
| `packages/extension/src/page-bridge.ts` | 수정 | `inspect-layers` 요청과 `inspect-layers:result` 응답 |
| `packages/extension/src/runtime-bridge.ts` | 수정 | `layersInflight` 분리, `BRIDGE_LAYERS_TIMEOUT_MS` 500, `requestLayerSnapshot`·`cancelLayerSnapshotRequest`·`isBridgeLayersResult` |
| `packages/extension/src/content.ts` | 수정 | 3D 레이어 토글 버튼, `EXPLODED_VIEW_CSS`, picker stop/start, Pick 시 `EditSession.select` 연동, deactivate 정리 |
| `packages/extension/test/{layer-model,layer-collect}.test.ts` | 신규 2개 | `layer-model` 13건, `layer-collect` 6건 |
| `packages/extension/test/runtime-bridge.test.ts` | 수정 | 레이어 스냅샷 요청 테스트 3건 |
| `package.json`, `CHANGELOG.md`, `VERSION_HISTORY.md` | 수정 3개 | 버전 0.1.67 → 0.1.68과 변경 이력 |
| `docs/intent/planned/INT-014-3d-exploded-layer-view/{intent,spec,plan}.md` | 신규 3개 | 커밋 당시 intent·명세·계획 포함(현재 `done/`으로 이동) |

- 커밋: `fd6eb05` (15 files, +2390/-12). 공유 파일 3개(`content.ts`, `runtime-bridge.ts`, `runtime-bridge.test.ts`)는 INT-014 hunk만 분리해 커밋했다.
- 제약 준수: 외부 런타임 의존성 0개, `@domirror/shared` 무변경(계약 변경 없음), 대상 페이지 DOM 무침습.

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`code-planner`) | 완료 | [plan.md](plan.md) §1 Tier 3 산정·§2 Step 1~6 |
| 정적 분석·린트 | Pass | 구현 세션 `code-tester` 보고: `pnpm typecheck`·`pnpm lint`(0 warnings 0 errors, 107 files)·`pnpm build` Exit 0 |
| 단위·통합 테스트 | Pass | 구현 세션 `code-tester` 보고: `pnpm test` Exit 0 — 38 files / 510 passed |
| 브라우저 검증(ego→Aside→Playwright) | Pass | 구현 세션 `code-tester` 보고(ego-browser v2.2.1). `examples/react-vite`(React 19.3.1): Fiber 모드 10개 레이어 3단 Z축 분리, 회전·줌·깊이·Reset/Refresh·툴팁·Pick-to-Inspect 동작, 선택 후 CSS 편집·코멘트·복사·MCP 버튼 활성화. 비-React HTML: DOM 폴백 모드 13개 레이어. 종료 후 DOM 100% 원복, 콘솔 에러 0건 |
| 전역 배포(sync/Status)·인코딩 | 미수행(사유: 애플리케이션 저장소로 `~/.zAgentSet` sync 대상 아님) | 해당 없음 |
| 정합성 게이트 | `필수(하드)` / 근거: §A 3호 — ① Tier 3 / 방식: 2-pass / 미검증: 해당 없음 | 오케스트레이터 게이트 판정 기록([plan.md](plan.md) §4) |
| conformance-reviewer | PASS_WITH_NOTES | 1차 `PASS_WITH_NOTES` → 2차 반증 `PASS_WITH_NOTES`(중복 지적 0건, 신규 결함 0건). 최종 `PASS_WITH_NOTES` |

### NOTE (비차단)
- ① `onBlockedOrMissing`이 `panel.setStatus`를 호출해 안내가 모달 뒤 패널에 표시된다. 크래시나 오선택은 없다.
- ② `close()` 시 진행 중이던 브리지 요청은 `loadSeq`로 무시되고 최대 500ms 안에 정리된다. deactivate에서는 즉시 취소한다.
- ③ `COMPONENT_TAGS` 숫자 상수 5개를 로컬에 재정의했다. `react-runtime.ts`를 바꾸지 않기 위해서다.

## 잔여 리스크 및 후속
- 후속 intent 후보: NOTE ①의 차단 안내를 모달 안에 표시하도록 개선, NOTE ③의 `COMPONENT_TAGS` 상수를 `react-runtime.ts`와 공유. 관련 intent `INT-015`(컴포넌트 트리)·`INT-016`(실시간 Props)은 별도 진행.
- 알려진 제약: 최상위 문서 기준 동작(iframe·Shadow DOM 내부 요소 선택 불가), 레이어 최대 150개 절단 / 롤백: `git revert fd6eb05`.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
- 워크로그: 미기록(사유: 저장소에 `docs/works/` 없음) · 커밋: `fd6eb05` — `feat: 3D 컴포넌트 레이어 분해도 시각화 및 편집 연동 추가 (INT-014)` (버전 0.1.68)
