# Plan: CSS 편집 패널 속성 확장 — 테두리·모서리·그림자·투명도
- Intent: [INT-020](intent.md) | Tier: 2 | 작성일: 2026-11-29
- Intent updated_at: 2026-11-29T23:10:49+09:00
- Spec: [spec.md](spec.md)

## 1. Tier 산정
- 등급: Tier 2(Standard)
  - 변경 범위: extension 패키지와 README에 한정된다(4개 파일). `properties.ts`·`panel.ts`·`test/properties.test.ts`를 수정하고, `README.md`는 1행만 바꾼다.
  - 계약 영향: `PropertyGroup` 확장은 익스텐션 내부 타입이다. `PROPERTY_GROUP_LABELS` Record에 라벨을 함께 추가하므로 타입이 깨지지 않는다.
  - 공개 계약(`StyleChange`·MCP 도구·서버·manifest)과 의존성은 바꾸지 않는다(spec NFR-1·NFR-2).
  - UI 동작 변경이므로 브라우저 실측(AC-5·AC-6)을 검증에 포함한다.
- 하드 게이트 후보: 아니다(`[배포·계약 자산 경로]` 해당 없음).
- 상향 조건: 다음이 필요해지면 Tier 3·§A 3호로 상향하고 사용자 확인 후 진행한다.
  - 실측에서 `verify.ts`·`css-read.ts`·`content.ts` 수정이 필요해지는 경우(R-1)
  - `StyleChange`·서버·`prompt.ts` 변경이나 의존성 도입
- intent 결정 준수: D-01(P2), D-02(INT-018~021 분리 유지), D-03(테두리·모서리·그림자·투명도 한정)을 따른다.

## 2. 실행 순서 (Steps)
1. 착수 전 확인
   - `git log -5 -- packages/extension/src/properties.ts packages/extension/src/panel.ts`와 `git status`로 병행 intent(INT-018·019·021)의 수정 여부를 확인한다.
   - spec §3 인용 라인을 재확인한다: `properties.ts:3`·`:17-23`·`:50-85`, `panel.ts:219-293`·`:269`, `properties.test.ts:37`. 어긋나면 심볼 기준으로 위치를 다시 잡는다.
   - 롤백: 해당 없음.
2. 속성 정의: `packages/extension/src/properties.ts` 수정(spec §6 확정 코드)
   - `PropertyGroup`에 3그룹을 추가하고 `PROPERTY_GROUP_LABELS`에 3라벨을 추가한다.
   - font 마지막 항목과 `display` 사이에 6개 항목을 넣는다.
   - `hasColorPicker`를 추가한다.
   - `:1` 원칙 주석은 유지한다.
   - 검증: `pnpm typecheck`
   - 롤백: `git checkout -- packages/extension/src/properties.ts`(다른 intent의 미커밋 변경이 없을 때만 사용. 있으면 해당 hunk만 되돌린다).
3. 패널: `packages/extension/src/panel.ts`
   - `:5` import에 `hasColorPicker`를 추가한다.
   - `:269` `if (g === 'color') {`를 `if (hasColorPicker(p)) {`로 바꾼다. `p`는 루프 변수의 실제 이름에 맞춘다.
   - 그 외 렌더링 로직은 바꾸지 않는다.
   - 검증: `pnpm typecheck`·`pnpm lint`
   - 롤백: 해당 hunk 되돌림.
4. 단위 테스트: `packages/extension/test/properties.test.ts`에 AC-1·AC-2·AC-3 케이스를 추가한다. 기존 `:37` 단정은 그대로 둔다.
   - 검증: `pnpm test`
   - 롤백: 추가 블록 삭제.
5. 문서: `README.md:263` 그룹 나열을 "색·간격·크기·글꼴·테두리·모서리·효과·레이아웃"으로 갱신한다(FR-7). 다른 행은 건드리지 않는다.
   - 검증: `git diff README.md`에서 1행만 바뀌었는지 확인한다.
   - 롤백: 해당 행 원복.
6. 빌드·실측
   - `pnpm build` 후 `examples/react-vite`를 띄운다. 빌드된 익스텐션(`dist/content.js` 주입 + `chrome.*` shim, INT-009 방식)으로 spec AC-5 ①~⑦과 AC-6을 확인한다.
   - ⑤ 전송 부분은 `node packages/server/dist/cli.js` 기동 상태에서 확인한다.
   - 반영 확인(⑥)의 `empty` 여부는 R-1 판단 근거로 보고에 기록한다.
   - 롤백: 해당 없음. 실패하면 Step 2~3으로 회귀한다.

## 3. Intent 태스크 매핑
- intent.md의 태스크는 아직 분해되지 않았다(`T-01 [P2] (착수 시 분해 예정)`).
- 착수 시 분해 제안. intent 갱신은 intent-manager 소관이며, 이 plan은 제안만 한다.
  - T-01: 속성 정의·피커 판정과 단위 테스트(Step 2·3·4, FR-1~FR-5, AC-1~AC-4)
  - T-02: README 갱신(Step 5, FR-7, AC-8)
  - T-03: 빌드·브라우저 실측(Step 6, FR-6, AC-5~AC-7)
- 인계 지시(intent `z_skill_intent_to_specplan`, INT-009 대조)는 이 문서와 spec.md로 완료했다(spec §1 대조 요지). 다음 단계는 사용자의 명시적 구현 지시다.

## 4. 검증 계획 (DoD)
- code-tester가 Tier 2 표준 검증과 브라우저 실측을 수행한다.
  - `pnpm lint`(oxlint)·`pnpm typecheck`·`pnpm test`(vitest)·`pnpm build`가 모두 Exit 0이어야 한다.
  - AC-1~AC-4는 `properties.test.ts`와 전체 테스트로 자동 확인한다.
  - AC-7: `git diff --stat -- packages/shared packages/server packages/extension/manifest.json packages/extension/src/prompt.ts packages/extension/src/content.ts packages/extension/src/verify.ts packages/extension/src/color.ts packages/extension/src/applier.ts package.json packages/extension/package.json pnpm-lock.yaml` 출력이 0줄이어야 한다.
    - 작업 트리에 다른 intent의 미커밋 `content.ts` 변경이 있으면, 착수 시점 diff와 비교해 이 작업으로 생긴 증분이 0인지 판정한다.
  - AC-5·AC-6은 `examples/react-vite`와 빌드한 익스텐션으로 실측한다.
    - 브라우저 도구 순서: `ego-browser → Aside MCP → Playwright`. 콘솔 에러는 0건이어야 한다.
    - 모든 도구가 불가하면 미수행 사유와 수동 체크리스트를 완료 보고에 남긴다.
  - 수정 파일은 CR 0건·BOM 없음이어야 한다.
- 게이트: 조건부-실행 / 근거: ① 미충족(변경 파일 4개 > 3), ③ 미충족(intent 연계 FR 7건·AC 8건 > 3) / 방식: 1-pass

## 5. 리스크 · 파급
- R-1 (단축 속성 직렬화): 반영 확인·authored 읽기가 `empty`로 확인 불가가 될 수 있다(spec E-3). 실측 결과를 보고한다. 수정이 필요하면 §1 상향 조건에 따라 사용자 확인을 받는다.
- R-2 (피커 다중값 폴백): 4변이 다른 `border-color`는 피커가 `#000000`으로 표시된다. 수용하고, 개선은 후속 INBOX 후보로 완료 보고에 1줄 남긴다.
- R-3 (병행 intent): INT-018·019·021이 `panel.ts`를 공유한다. Step 1에서 라인을 재확인한다.
- R-4 (미커밋 변경 혼재): `README.md`·`content.ts` 등 다른 작업의 미커밋 변경이 있다. 해당 hunk만 수정하고, 파일 단위 `git checkout` 롤백은 피한다.
- 파급
  - 서버·shared·MCP·프롬프트 형식에는 영향이 없다.
  - 기존 26개 속성의 편집 동작은 그대로다. 단, 패널에서 레이아웃 그룹이 신규 3그룹 아래로 내려간다(표시 위치 변화).
- 범위 밖 재확인: 크기 조절 핸들, position·transform, gradient·filter·motion, 모서리별·면별 세분 UI, 그림자 분해 편집기·투명도 슬라이더는 넣지 않는다(intent D-03, spec D-S3).
- 결정 근거: intent D-01~D-03, spec D-S1~D-S4.

## 6. 실행 흐름
```mermaid
flowchart TD
  A[Step 1 병행 intent·라인 재확인] --> B[Step 2 properties.ts 3그룹·6속성·hasColorPicker]
  B --> C[Step 3 panel.ts:269 피커 조건 교체]
  C --> D[Step 4 properties.test.ts AC-1~AC-3]
  D --> E[Step 5 README.md:263 그룹 문구]
  E --> F[Step 6 pnpm build + AC-5·AC-6 브라우저 실측]
  F -->|Pass| G[code-tester Pass → conformance-reviewer 1-pass]
  F -->|렌더·피커 실패| B
  F -->|verify·content 수정 필요 R-1| H[Tier 3·§A 3호 상향 → 사용자 확인]
  G --> I[완료 보고 · intent-manager done 전이]
```
