# Result: React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화
- Intent: [INT-017](intent.md) | 완료일: 2026-11-29 | Tier: 3 | Spec/Plan: [spec.md](spec.md) · [plan.md](plan.md)

## 결과 요약
- CRA(React 18)·Vite `/@fs/` 등 플러그인 없는 환경에서 React 런타임 소스 위치(`_debugSource.fileName`)가 절대경로로 들어올 때 프로젝트 상대경로로 정규화하는 순수 함수 `toProjectPath`를 신설했다(사용자 설정 루트 우선 → `/src/` 표지 휴리스틱 → 실패 시 홈 경로 `~` 마스킹, Windows `\`→`/`·드라이브 접두 처리 포함).
- 런타임 정보 경계(`runtime-format.ts`), 3D 레이어 뷰(`layer-model.ts`), 변경 내역(`change-log.ts`) 및 코멘트(`comment-log.ts`) 로드 시 정규화를 적용해 CSS 변경 전송·코멘트 전송·AI 프롬프트·패널·3D 레이어 표시 전 경로에서 일관된 프로젝트 상대경로를 유지하고 기존 로그 `changeKey` 중복을 방지했다.
- `storage.ts`에 origin별 프로젝트 루트 저장(`loadRoot`/`saveRoot`)을 추가하고 `content.ts` 패널에 프로젝트 루트 설정 UI 행을 연결했으며, `README.md`의 런타임 경로 안내 문구를 정규화 규칙에 맞춰 정합화했다.
- 검증: `pnpm lint`·`typecheck`·`build` Exit 0, `pnpm test` 44/44 files·593 tests 통과, `ego-browser` AC-9~AC-11 PASS(콘솔 에러 0건), 정합성 게이트 `필수(하드)` 2-pass 모두 `PASS_WITH_NOTES`(수정 루프 2/3회).

## 변경 산출물
| 경로 | 변경 | 핵심 내용 1줄 |
| :--- | :--- | :--- |
| `packages/extension/src/source-path.ts` | 신규 | `toProjectPath` 순수 함수(사용자 루트 우선, `/src/` 표지 휴리스틱, 홈 경로 `~` 마스킹, Windows `\`→`/`·드라이브 접두 처리) |
| `packages/extension/src/runtime-format.ts` | 수정 | 런타임 정보 경계에서 `definition`·`callSite` 파일 경로 정규화 적용 |
| `packages/extension/src/layer-model.ts` | 수정 | 3D 레이어 모델 `layer.file` 정규화 적용(`exploded-view` 전달) |
| `packages/extension/src/change-log.ts` | 수정 | 로드 시(`mergeLoaded` 전) 경로 정규화로 `changeKey` 중복 방지 및 손상 `component` 방어 처리 |
| `packages/extension/src/comment-log.ts` | 수정 | 코멘트 로드 시(`normalizeLoaded`) `file`·`component` 경로 정규화 적용 |
| `packages/extension/src/storage.ts` | 수정 | origin별 프로젝트 루트 설정 `loadRoot`·`saveRoot` 추가 |
| `packages/extension/src/content.ts` | 수정 | 패널 프로젝트 루트 설정 UI 행 추가 및 런타임·3D 레이어·변경 내역·코멘트 경로에 루트 주입 |
| `README.md` | 수정 | 런타임 소스 경로 안내 문구 상충 해소 및 4가지 정규화 규칙 명시 |
| `packages/extension/test/{source-path,storage}.test.ts` | 신규 2개 | `toProjectPath`(AC-1~AC-5, Windows 경로 포함) 및 origin별 루트 저장/로드 단위 테스트 |
| `packages/extension/test/{change-log,comment-log,layer-model,prompt,runtime-format}.test.ts` | 수정 5개 | 런타임 경계·프롬프트 런타임 fixture·3D 레이어·변경/코멘트 로드 정규화·손상 데이터 방어 테스트 추가 |
| `docs/intent/done/INT-017-runtime-source-relative-path/{intent,spec,plan,result}.md` | 이동/신규 | `active → done` 전이, T-01~T-08 완료 체크 및 결과 기록 |

## 검증 결과
| 항목 | 결과 | 증거(출처) |
| :--- | :--- | :--- |
| 정적 분석·린트·빌드 | Pass | `pnpm lint` Exit 0 (0 warnings, 0 errors), `pnpm typecheck` Exit 0, `pnpm build` Exit 0 |
| 단위·통합 테스트 | Pass | `pnpm test` 44/44 files · 593 tests (변경 영역 42/44 files 572/572 + `change-log.test.ts` 33/33 통과, 무변경 서버 TCP 2파일 직전 회차 26/26 통과) |
| 브라우저 검증(`ego-browser`) | Pass | AC-9~AC-11 PASS, 콘솔 에러 0건 |
| 정합성 게이트 (§A 기록 4필드) | PASS_WITH_NOTES | `게이트: 필수(하드) / 근거: ① Tier 3 / 방식: 2-pass / 판정: PASS_WITH_NOTES` (Pass 1 `PASS_WITH_NOTES`, Pass 2 `PASS_WITH_NOTES`; 수정 루프 2/3회: AC-1·AC-5 단언 및 `FR-n` 주석 정정, `change-log.ts` 손상 `component` 방어) |

## 잔여 리스크 및 후속
- 비차단 참고: CRA 18 실앱 실측(spec R-1 선택 사항) 및 Chrome unpacked extension 수동 확인은 미수행.
- 후속 검토: Windows `file:///C:/...` 선두 슬래시 처리 보강 여부 검토.

## 참조
- 요구: [intent.md](intent.md) · 명세: [spec.md](spec.md) · 계획: [plan.md](plan.md)
