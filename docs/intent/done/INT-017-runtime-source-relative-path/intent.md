---
id: INT-017
title: React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화
status: done
priority: P1
created: 2026-11-29
updated: 2026-11-29
updated_at: 2026-11-29T21:39:49+09:00
---

# Intent: React 런타임 소스 위치 절대경로의 프로젝트 상대경로 정규화

## 문제 (Problem)
- CRA(React 18) 등 플러그인 없는 앱에서 React 런타임 위치(`_debugSource.fileName`)가 스킴 없는 절대경로로 들어오면 `normalizeFile`이 그대로 반환하고(`/@fs/` 뒤 절대경로도 유지), 이 값이 CSS 변경 내역·코멘트·AI 프롬프트·패널에 그대로 실린다.
- 사용자가 프롬프트를 외부 AI 채팅에 붙여 넣으면 홈 경로·OS 사용자명이 노출되며, 프롬프트 계약의 "절대 경로·홈 경로 조합 금지(NFR-2)" 전제와 README 안내(플러그인 기준 "절대 경로 없음")가 런타임 경로에서는 깨진다.
- 영향: DOMirror를 CRA·Vite `/@fs/` 환경에서 쓰며 프롬프트·코멘트·변경 내역을 외부로 공유하거나 MCP 에이전트에 넘기는 개발자.

## 제안 결과 (Proposed outcome)
- 런타임 경로 기반 소스 위치(`source.file`, 코멘트 `component.definition`/`callSite.file`)가 CSS 변경 전송·코멘트 전송·AI 프롬프트·패널 표시 4갈래 모두에서 프로젝트 상대경로로 표시·전송된다.
- 복사한 프롬프트에 `/Users/`·`~/`·`file://` 등 홈·절대경로가 남지 않음을 런타임 케이스 테스트로 확인할 수 있다.
- 상대화가 불가능한 경로의 처리 방식(그대로 유지·마스킹·표지 등)이 정의되어 사용자가 결과를 예측할 수 있다.

## 영향 사용자 및 시스템 (Affected users and systems)
- 사용자: CRA·UI 라이브러리·Vite `/@fs/` 환경에서 DOMirror 런타임 위치 폴백을 쓰는 개발자, `list_pending_changes`·`list_comments`를 읽는 MCP 에이전트
- 시스템: `packages/extension`(`react-runtime.ts`, `runtime-format.ts`, `content.ts`, `change-log.ts`, `comment-log.ts`, `prompt.ts`, `panel.ts`, `layer-collect.ts`/`exploded-view.ts`), `packages/server`(`schema.ts`, `mcp.ts`, `cli.ts`·`protection.ts` 관련), `packages/plugin`(`paths.ts` 기존 상대화 기준 참조), `README.md`, 관련 테스트

## 제약 (Constraints)
- 플러그인 경로는 이미 Vite `config.root` 기준 상대경로이므로(`plugin/src/paths.ts:17-27`, `vite.ts:24`) 플러그인 기준 동작·계약은 회귀 없이 유지한다.
- 서버는 현재 루트·cwd를 모른다(`server/src/cli.ts:22-36` 인자는 `--port`·`--extension-id`·`DOMIRROR_PORT`뿐, `process.cwd`/fs 사용 0건). cwd 방식 채택 시 신규 전달 계약이 필요하다.
- `change-log.ts:22-24` `changeKey`가 경로 문자열 기반이라 정규화 전후 값이 섞이면 중복 키가 생길 수 있다.
- `protection.ts:7-15`는 `/` 세그먼트 기준 판정이며, Windows `C:\` 경로는 현재 미처리·테스트 없음.
- 기존 단언(절대경로 유지)을 가진 테스트가 변경 대상이다: `extension/test/react-runtime.test.ts:141-142`, `:330-343`·`:361`·`:385-397`·`:437-440`, `layer-collect.test.ts:88,110`; `prompt.test.ts:87-91`은 런타임 케이스를 검사하지 않는다.
- 실제 CRA `_debugSource.fileName` 실측값이 없다(INT-013 `result.md:43` CRA 실측 미수행) — 형식 가정은 미확정.

## 배경 · 결정 · 참조 (Context handoff)
- 원 요구: React 런타임 위치(`_debugSource` 절대경로)를 프로젝트 상대경로로 정규화 — 코멘트·CSS 변경·프롬프트 공통, 우선순위 높음(외부 AI 채팅에 붙여 넣으면 홈 경로·사용자명 노출). 설계 후보: `/src/` 표지 휴리스틱 / 서버 cwd 기준 상대화 / 사용자 설정값 (출처: `IDEA-20261128-01`, INT-013 `result.md:47` 후속 후보)
- D-01: 우선순위 `P1`(원문 "우선순위 높음" 지정, 긴급·차단 표현 아님) — 근거: 원문 지정 / 폐기 대안: `P0`(긴급 근거 없음)
- D-02: `IDEA-` 승격 1건 = 1 intent — 근거: INBOX 승격 원칙 / 폐기 대안: 분해
- D-03: 상대화는 `/src/` 표지 휴리스틱 기본 + 사용자 설정 루트 덮어쓰기, 실패 시 홈 경로 `~` 마스킹(서버 계약 변경 없음) — 근거: 사용자 확정(2026-11-29) / 폐기 대안: 서버 cwd 기준(신규 전달 계약 필요), 휴리스틱 단독
- D-04: 범위에 3D 레이어 뷰 file 표시 포함, 기존 로그는 마이그레이션 없이 읽기·표시 시 정규화, Windows는 `\`→`/`·드라이브 접두 처리+단위 테스트만 — 근거: 사용자 확정(2026-11-29) / 폐기 대안: 저장 데이터 마이그레이션, 실 Windows 검증
- 참조: `packages/extension/src/react-runtime.ts:150-178` `normalizeFile`(스킴 없는 절대경로 그대로 반환 :176-177, `/@fs/` 뒤 절대경로 유지 :168-171, http dev URL만 상대화 :172-174), `debugSourceRef` :215-232, `toSourceRef` :181-189, `describeRuntime` :273-299; 소비처 `runtime-format.ts:49-56`→`content.ts:975-978`→`change-log.ts:59-64`→`server/src/schema.ts:41-50`(형식 검증 없음)→`mcp.ts:30-35`, 코멘트 `content.ts:1104-1133`→`comment-log.ts:21-24`→`schema.ts:83-113`→`mcp.ts:55-62`, `prompt.ts:49-71`, `panel.ts:100-122`, 레이어 `layer-collect.ts:106-113`→`exploded-view.ts:225`; README 상충 `README.md:292` vs `README.md:302`
- 범위 밖·전제: 플러그인 경로 상대화 로직 변경·실 Windows 환경 검증·저장 데이터 마이그레이션은 범위 밖. Vue `__file` dev 절대경로(INT-004 `spec.md:264`)는 별도 판단 대상이며 원문 범위는 React 런타임 위치. 원문 "INT-013 R-B" 라벨은 저장소에 없어 출처를 INT-013 `result.md:47`로 기록.
- 환경·재현: macOS(Darwin 25.6.0), zsh. 재현: CRA React 18 앱에서 플러그인 없이 요소 선택 → 프롬프트 복사 시 `_debugSource.fileName` 절대경로 노출(실측값 미확보)
- 인계 지시: 미해결 질문 0건(2026-11-29 확정) — `z_skill_intent_to_specplan`으로 `spec.md`·`plan.md` 산출. 선례 INT-006 `spec.md:76` NFR-2, INT-011 `spec.md:165` E-4(Vite URL만 상대화)를 명세에 대조.
- 관련 intent: INT-006, INT-011, INT-013

## 미해결 질문 (Open questions)
- [x] 상대화 설계 방식: ① `/src/` 등 표지 세그먼트 휴리스틱(서버 계약 변경 0, 모노레포·`src` 외 경로 오탐 가능) ② 서버 cwd 기준 상대화(신규 전달 계약 필요, AI가 파일을 여는 기준 디렉터리 불일치 가능) ③ 사용자 설정값(루트 입력, 정확하나 설정 부담) 중 무엇으로 할지(조합 포함)? 권장안: ① 기본 + ③ 수동 루트 설정 오버라이드, 상대화 실패 시 홈 경로 마스킹(`~` 제거 표지) → 답변: `/src/` 표지 휴리스틱 기본 + 사용자 설정 루트로 덮어쓰기, 상대화 실패 시 홈 경로 `~` 마스킹(서버 계약 변경 없음) (2026-11-29)
- [x] 레이어 3D 뷰(`layer-collect.ts:106-113`→`exploded-view.ts:225`)의 file 표시도 범위에 포함할지? 권장안: 포함(표시 전용, 동일 정규화 함수 재사용) → 답변: 범위 포함(같은 정규화 함수 재사용) (2026-11-29)
- [x] 이미 저장된 변경 내역·코멘트 로그(절대경로)의 하위호환 처리: 그대로 두기 / 읽기 시 정규화 / 마이그레이션 중 무엇으로 할지(`changeKey` 중복 키 리스크 포함)? 권장안: 신규 기록만 정규화 + 읽기·표시 시 정규화로 중복 키 방지 → 답변: 새 기록은 저장 시 정규화 + 기존 기록은 읽기·표시 시 정규화해 `changeKey` 중복 방지(저장 데이터 마이그레이션 없음) (2026-11-29)
- [x] Windows `C:\` 드라이브 경로를 이번 범위에서 처리·테스트할지? 권장안: 정규화 함수에서 `\`→`/` 및 드라이브 접두 처리 + 단위 테스트만 추가 → 답변: `\`→`/` 변환·드라이브 접두 처리 + 단위 테스트만 추가(실 Windows 환경 검증은 범위 밖) (2026-11-29)

## 작업 (Tasks)
- [x] T-01 [P1] Step 1: 정규화 순수 함수 `toProjectPath` 신설 (`packages/extension/src/source-path.ts`) 및 단위 테스트 (`source-path.test.ts`, AC-1~AC-5)
- [x] T-02 [P1] Step 2: 런타임 정보 경계 정규화 헬퍼 적용 및 `prompt.test.ts` 런타임 fixture 추가 (AC-6) (depends: T-01)
- [x] T-03 [P1] Step 3: 3D 레이어 `collectLayers` 결과 `layer.file` 정규화 (`exploded-view` 전달, AC-8) (depends: T-01)
- [x] T-04 [P1] Step 4: 변경 내역(`mergeLoaded` 전)·코멘트(`normalizeLoaded`) 로드 시 정규화 및 중복 키 방지 (AC-7) (depends: T-01, T-02)
- [x] T-05 [P1] Step 5: 사용자 루트 설정(`storage.ts` `loadRoot`/`saveRoot`, 패널 행 UI, Step 2~4 주입, AC-9) (depends: T-02, T-03, T-04)
- [x] T-06 [P1] Step 6: 기존 테스트 정합 확인 (`react-runtime.test.ts`, `layer-collect.test.ts`, D-S1 기준) (depends: T-05)
- [x] T-07 [P1] Step 7: `README.md` `:292`·`:302` 문구 상충 해소 및 4가지 규칙 기재 (AC-13) (depends: T-05)
- [x] T-08 [P1] Step 8: 전체 검증 (`pnpm lint`·`typecheck`·`test`·`build` + 브라우저 AC-9~AC-11 + 정합성 게이트 2-pass) (depends: T-06, T-07)
