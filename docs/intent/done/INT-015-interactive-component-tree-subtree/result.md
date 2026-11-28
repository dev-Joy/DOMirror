# Result: 인터랙티브 컴포넌트 트리·서브트리 집중 및 양방향 선택
- Intent: [INT-015](intent.md) | 완료일: 2026-11-29 | Tier: 3 | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- `<domirror-panel>` Shadow DOM 내부에 `속성`/`트리` 탭 전환 UI를 통합하고(비-React 페이지에서는 `트리` 탭 비활성화), 순수 TypeScript + `textContent` 전용으로 React 컴포넌트 계층 트리 탐색·펼침/접기·반복 인스턴스(`×N`) 배지·검색·새로고침·서브트리 집중(Isolate)/브레드크럼/해제 기능을 구현했다.
- MAIN world(`component-tree.ts`·`page-bridge.ts`)에서 DevTools hook 우선·DOM 폴백으로 React Fiber 트리를 직렬화하고, ISOLATED world(`runtime-bridge.ts`·`picker.ts`·`content.ts`)와 연계해 화면↔트리 양방향 선택, 트리 호버 프리뷰(`picker.highlight`), 클릭 시 `EditSession.select(el)`을 통한 CSS 편집·코멘트·AI 프롬프트·MCP 연동까지 연결했다.
- 검증: `pnpm lint`·`typecheck`·`test`(40 files / 537 passed)·`build` Exit 0, `ego-browser` React(`examples/react-vite`) 및 비-React 브라우저 검증 AC-1~AC-7 전수 PASS·콘솔 에러 0건, 정합성 게이트 `필수(하드)` 2-pass 최종 `PASS`(2차 반증 패스 결함 4건 수정 루프 1/3 후 재판정 `PASS`, UNVERIFIED 0건).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/extension/src/component-tree.ts` | 신규 | DevTools hook 우선·DOM 폴백 Fiber 트리 직렬화, `FIBER_VISIT_LIMIT`/`MAX_TREE_NODES` 상한, `resolveFiberHostForMark` Shadow DOM·차단 규칙 적용 |
| `packages/extension/src/tree-ui.ts` | 신규 | 순수 TS + `textContent` 전용 트리 렌더러, 10px 들여쓰기·펼침/접기·`×N` 배지·검색·새로고침·서브트리 집중/브레드크럼/해제 |
| `packages/extension/src/devtools-hook.ts` | 수정 | 트리 스냅샷 생성을 위한 React Fiber 루트 획득 경로 연계 |
| `packages/extension/src/react-runtime.ts` | 수정 | 컴포넌트/호스트 Fiber 판별 유틸 및 상수 연계 |
| `packages/extension/src/page-bridge.ts` | 수정 | `tree`·`tree:mark`·`tree:clear` 요청 디스패치 및 직렬화 응답 추가 |
| `packages/extension/src/runtime-bridge.ts` | 수정 | `requestComponentTree`·`resolveTreeNodeElement`·`cancelTreeRequests`·`clearComponentTreeCache`, 지연 마커 회수 및 `cancelled`/`timeout` 구분 |
| `packages/extension/src/picker.ts` | 수정 | 외부 호버 프리뷰용 `highlight(el, label?)` 메서드 추가 |
| `packages/extension/src/content.ts` | 수정 | `<domirror-panel>` 내부 `속성`/`트리` 탭 통합(비-React 시 `트리` 탭 비활성화), 화면↔트리 양방향 선택 및 `EditSession.select(el)` 편집·코멘트·AI 프롬프트·MCP 연동, `deactivate()` 정리 |
| `packages/extension/test/{component-tree,tree-ui}.test.ts` | 신규 2개 | Fiber 트리 직렬화·상한·마킹·차단 및 트리 UI 상태·서브트리 집중 단위 테스트 |
| `packages/extension/test/{picker,runtime-bridge}.test.ts` | 수정 2개 | `picker.highlight` 및 트리 브리지 요청·취소·마커 회수 테스트 추가 |
| `docs/intent/done/INT-015-interactive-component-tree-subtree/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 전이 및 결과 기록 |

- 제약 준수: `packages/extension/package.json`(외부 런타임 의존성 0개)·`panel.ts`·`constants.ts`·`packages/server/` 무변경 유지, 대상 페이지 DOM 무침습(`deactivate()` 후 DOM 잔여 0건).

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 설계 (`code-planner`) | 완료 | [plan.md](plan.md) Tier 3 산정 및 구현 계획 |
| 정적 분석·린트·빌드 | Pass | `pnpm lint` Exit 0 (0 warnings, 0 errors, 111 files), `pnpm typecheck` Exit 0 (4 packages), `pnpm build` Exit 0 (6 workspace projects) |
| 단위·통합 테스트 | Pass | `pnpm test` Exit 0 (40 files / 537 passed) |
| 브라우저 검증(`ego-browser`) | Pass | React `examples/react-vite` & 비-React 검증: AC-1~AC-7 전수 PASS, 콘솔 에러 0건, 호버 직후 10ms 내 클릭 경합 해소, `deactivate()` 후 DOM 잔여 0건 |
| 정합성 게이트 (§A 기록 4필드) | PASS | `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass / 판정: PASS` (2차 반증 패스 결함 4건 수정 루프 1/3 후 재판정 `PASS`, UNVERIFIED 0건) |

## 잔여 리스크 및 후속
- 알려진 제약: 최상위 문서 기준 동작(iframe·페이지 내부 Shadow DOM 제외), `FIBER_VISIT_LIMIT`/`MAX_TREE_NODES` 상한 초과 시 부분 트리 표시(`truncated: true`).
- 후속 intent: `INT-016`(실시간 중첩 Props 인스펙터 및 런타임 맥락 보강)은 별도 진행.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
