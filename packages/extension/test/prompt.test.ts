import { describe, expect, it } from 'vitest';
import { changeKey, type LocalChange } from '../src/change-log.js';
import type { LocalContentChange, LocalRemoveContentChange, LocalTextContentChange } from '../src/content-log.js';
import {
  buildPrompt,
  changesPromptInput,
  copyStatusText,
  type PromptChange,
  type PromptInput,
  type PromptSelection,
} from '../src/prompt.js';
import { normalizeRuntimeResult, runtimeChangeSource } from '../src/runtime-format.js';

const SOURCE = { file: 'src/App.tsx', line: 12, column: 5, inherited: false };
const PAGE = 'http://127.0.0.1:5173/';

function change(overrides: Partial<LocalChange> = {}): LocalChange {
  return {
    id: 'id-1',
    source: SOURCE,
    selectorHint: 'h1.title',
    property: 'padding-top',
    before: { authored: '8px', computed: '8px' },
    after: '12px',
    pageUrl: PAGE,
    createdAt: '2026-11-16T00:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

function changes(...list: LocalChange[]): PromptInput {
  return { kind: 'changes', changes: list };
}

/** 부분 문자열 등장 횟수. */
function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe('buildPrompt — 변경 내역 모드 (AC-1)', () => {
  const located = change();
  const inherited = change({
    id: 'id-2',
    source: { file: 'src/Card.vue', line: 3, column: 1, inherited: true },
    selectorHint: 'span.label',
    property: 'color',
    before: { authored: null, computed: 'rgb(0, 0, 0)' },
    after: '#333',
  });
  const missing = change({
    id: 'id-3',
    source: null,
    selectorHint: 'em.note',
    property: 'margin-top',
    after: '4px',
  });
  const text = buildPrompt(changes(located, inherited, missing));

  it('머리와 요청 문단을 넣는다 (FR-6)', () => {
    expect(text.startsWith('# 화면 스타일 변경 반영 요청\n\n')).toBe(true);
    expect(text).toContain('아래 CSS 변경을 소스 코드에 반영해 주세요.');
  });

  it('위치·조상 위치·위치 미확인을 항목마다 표기한다 (FR-5)', () => {
    expect(text).toContain('- 위치: `src/App.tsx:12:5`');
    expect(text).toContain('- 위치: `src/Card.vue:3:1` (조상 위치)');
    expect(text).toContain('- 위치: 위치 미확인');
    expect(count(text, '- 위치: ')).toBe(3);
  });

  it('번호·속성·요소·이전 값·새 값을 항목 순서대로 적는다 (FR-2·FR-5)', () => {
    expect(text).toContain('### 1. `padding-top`');
    expect(text).toContain('### 2. `color`');
    expect(text).toContain('### 3. `margin-top`');
    expect(text).toContain('- 요소: `h1.title`');
    expect(text).toContain('- 요소: `span.label`');
    expect(text).toContain('- 이전 값: `8px`');
    expect(text).toContain('- 새 값: `12px`');
    expect(text).toContain('- 새 값: `#333`');
  });

  it('대조 안내와 조건부 안내 2줄을 넣는다 (FR-6)', () => {
    expect(text).toContain('`요소`와 `이전 값`으로 대조');
    expect(text).toContain('`(조상 위치)`는 해당 요소에 위치 표시가 없어');
    expect(text).toContain('`위치 미확인` 항목은 `요소` 요약과 값으로 소스를 직접 찾아 주세요.');
  });

  it('절대 경로·홈 경로·file URL을 넣지 않는다 (AC-6·NFR-2)', () => {
    expect(text).not.toContain('/Users');
    expect(text).not.toContain('~/');
    expect(text).not.toContain('file://');
  });
});

describe('buildPrompt — 조건부 표기 (AC-2)', () => {
  it('위치 있는 항목만 있으면 조상·직접 찾기 안내를 넣지 않는다 (FR-6)', () => {
    const text = buildPrompt(changes(change()));
    expect(text).not.toContain('조상 위치');
    expect(text).not.toContain('직접 찾아');
  });

  it('작성 원문이 없으면 (계산값)을 덧붙인다 (FR-5)', () => {
    const text = buildPrompt(changes(change({ before: { authored: null, computed: '0px' } })));
    expect(text).toContain('- 이전 값: `0px` (계산값)');
  });

  it('stale 항목에 주의 줄을 넣는다 (FR-5)', () => {
    const text = buildPrompt(changes(change({ stale: true })));
    expect(text).toContain('- 주의: 페이지 표시가 바뀌었을 수 있음. 새로고침·HMR로 요소가 교체되었을 수 있습니다.');
    expect(buildPrompt(changes(change()))).not.toContain('- 주의:');
  });
});

describe('buildPrompt — 페이지 URL (AC-3·FR-7)', () => {
  it('같은 페이지 2건이면 머리에 1번만 적는다', () => {
    const text = buildPrompt(changes(change(), change({ id: 'id-2', property: 'color' })));
    expect(count(text, '- 페이지: ')).toBe(1);
    expect(text).toContain(`- 페이지: ${PAGE}`);
  });

  it('페이지가 다르면 항목마다 적는다', () => {
    const text = buildPrompt(
      changes(change(), change({ id: 'id-2', property: 'color', pageUrl: 'http://127.0.0.1:5173/about' })),
    );
    expect(count(text, '- 페이지: ')).toBe(2);
    expect(text).toContain('- 페이지: http://127.0.0.1:5173/about');
  });
});

describe('buildPrompt — 선택 요소 모드 (AC-4·FR-3)', () => {
  it('위치가 있으면 경로·요소·페이지를 적는다', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: {
        hint: 'div.card',
        located: { location: { file: 'src/App.tsx', line: 12, column: 5 }, inherited: false, protected: false },
        pageUrl: PAGE,
      },
    });
    expect(text.startsWith('# 화면 요소 위치\n\n')).toBe(true);
    expect(text).toContain('이어서 적겠습니다');
    expect(text).toContain('- 위치: `src/App.tsx:12:5` (Vite 루트 기준 상대 경로, 여는 태그 `<` 위치)');
    expect(text).toContain('- 요소: `div.card`');
    expect(text).toContain(`- 페이지: ${PAGE}`);
  });

  it('위치가 없으면 위치 미확인만 적는다 (E-6)', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: { hint: 'div.card', located: null, pageUrl: PAGE },
    });
    expect(text).toContain('- 위치: 위치 미확인');
    expect(text).not.toContain('Vite 루트 기준');
  });

  it('조상 위치면 조상 표기를 덧붙인다', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: {
        hint: 'span.label',
        located: { location: { file: 'src/Card.vue', line: 3, column: 1 }, inherited: true, protected: false },
        pageUrl: PAGE,
      },
    });
    expect(text).toContain('- 위치: `src/Card.vue:3:1` (조상 위치) (Vite 루트 기준 상대 경로');
  });
});

describe('buildPrompt — 인라인 코드·빈 값 (AC-5)', () => {
  it('값에 든 가장 긴 백틱보다 1개 긴 펜스를 쓴다 (E-2)', () => {
    const text = buildPrompt(changes(change({ after: 'a``b' })));
    expect(text).toContain('- 새 값: ```a``b```');
  });

  it('백틱으로 시작·끝나는 값은 양쪽에 공백을 둔다 (E-2)', () => {
    const text = buildPrompt(changes(change({ after: '`x`' })));
    expect(text).toContain('- 새 값: `` `x` ``');
  });

  it('빈 새 값은 (빈 값)으로 적는다 (E-3)', () => {
    const text = buildPrompt(changes(change({ after: '   ' })));
    expect(text).toContain('- 새 값: (빈 값)');
  });
});

describe('buildPrompt — 위치 없음·중복·순서 (E-1·E-8·FR-2)', () => {
  it('모든 항목이 위치 없음이면 전부 위치 미확인으로 적고 복사는 그대로 만든다 (E-1)', () => {
    const text = buildPrompt(changes(change({ source: null }), change({ id: 'id-2', source: null, property: 'color' })));
    expect(count(text, '- 위치: 위치 미확인')).toBe(2);
    expect(text).toContain('`위치 미확인` 항목은');
  });

  it('입력 순서를 지키고 중복을 병합하지 않는다 (FR-2·E-8)', () => {
    const first = change({ after: '12px' });
    const second = change({ id: 'id-2', after: '20px' });
    const text = buildPrompt(changes(first, second));
    expect(count(text, '### ')).toBe(2);
    expect(text.indexOf('- 새 값: `12px`')).toBeLessThan(text.indexOf('### 2.'));
    expect(text).toContain('- 새 값: `20px`');
  });

  it('빈 내역이면 머리만 돌려주고 던지지 않는다 (E-1)', () => {
    const text = buildPrompt(changes());
    expect(text.startsWith('# 화면 스타일 변경 반영 요청')).toBe(true);
    expect(text).not.toContain('- 위치: ');
    expect(text).not.toContain('- 페이지: ');
  });
});

describe('buildPrompt — 자가 점검·반영 확인 (AC-1~AC-4)', () => {
  it('내역 모드: 마지막 항목 뒤에 두 섹션을 붙이고 항목 수를 적는다 (AC-1)', () => {
    const text = buildPrompt(changes(change(), change({ id: 'id-2', property: 'color', after: '20px' })));
    expect(count(text, '## 자가 점검')).toBe(1);
    expect(count(text, '## 반영 확인')).toBe(1);
    expect(text).toContain('\n\n## 자가 점검\n');
    expect(text).toContain('\n\n## 반영 확인\n');
    expect(text).toContain('위 2개 항목');
    expect(text.indexOf('## 자가 점검')).toBeGreaterThan(text.indexOf('### 2.'));
    expect(text.indexOf('## 반영 확인')).toBeGreaterThan(text.indexOf('## 자가 점검'));
  });

  it('내역 모드: 확인 수단과 같은 탭 비교 금지를 적는다 (AC-2)', () => {
    const text = buildPrompt(changes(change(), change({ id: 'id-2', property: 'color' })));
    expect(text).toContain('chrome-devtools-mcp');
    expect(text).toContain('별도 브라우저');
    expect(text).toContain('`!important`');
    expect(text).toContain('새로고침');
    expect(text).toContain('`after`');
  });

  it('선택 모드: 위치 있음·없음 모두 두 섹션을 붙이고 after 비교는 없다 (AC-3)', () => {
    const cases = [
      {
        location: { file: 'src/App.tsx', line: 12, column: 5 },
        inherited: false,
        protected: false,
      },
      null,
    ];
    for (const located of cases) {
      const text = buildPrompt({ kind: 'selection', selection: { hint: 'div.card', located, pageUrl: PAGE } });
      expect(count(text, '## 자가 점검')).toBe(1);
      expect(count(text, '## 반영 확인')).toBe(1);
      expect(text).toContain('새로고침');
      expect(text).not.toContain('`after`');
    }
  });

  it('빈 내역: 두 섹션을 붙이지 않는다 (AC-4)', () => {
    const text = buildPrompt(changes());
    expect(text).not.toContain('## 자가 점검');
    expect(text).not.toContain('## 반영 확인');
  });
});

describe('buildPrompt — 런타임 컴포넌트 정보 (AC-7·FR-10)', () => {
  const RUNTIME = {
    name: 'Card',
    definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' as const },
    callSite: { file: 'src/App.tsx', line: 20, column: 7, precision: 'line-unverified' as const },
    owners: ['Card', 'Layout', 'App'],
    via: 'fiber' as const,
  };

  it('선택 모드: 위치 줄 뒤에 컴포넌트·계층 줄을 넣고 라인 미확인을 표시한다', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: { hint: 'section.card', located: null, pageUrl: PAGE, component: RUNTIME },
    });
    expect(text).toContain('- 위치: 위치 미확인');
    expect(text).toContain(
      '- 컴포넌트: Card (정의: `src/components/Card.tsx:12:5 (라인 미확인)` / 호출부: `src/App.tsx:20:7 (라인 미확인)`)',
    );
    expect(text).toContain('- 계층: App › Layout › Card');
  });

  it('내역 모드: 컴포넌트가 있는 항목에만 줄을 넣고 위치·요소 줄은 그대로 둔다', () => {
    const text = buildPrompt(changes(change({ component: RUNTIME }), change({ id: 'id-2', property: 'color' })));
    expect(count(text, '- 컴포넌트: Card')).toBe(1);
    expect(count(text, '- 계층: App › Layout › Card')).toBe(1);
    expect(text).toContain('- 위치: `src/App.tsx:12:5`\n- 컴포넌트: Card');
    expect(text).toContain('### 2. `color`\n- 위치: `src/App.tsx:12:5`\n- 요소:');
  });

  it('컴포넌트 정보가 없으면 기존 문자열과 같다', () => {
    const withNull = buildPrompt({ kind: 'selection', selection: { hint: 'div.card', located: null, pageUrl: PAGE, component: null } });
    const withoutField = buildPrompt({ kind: 'selection', selection: { hint: 'div.card', located: null, pageUrl: PAGE } });
    expect(withNull).toBe(withoutField);
    expect(withNull).not.toContain('- 컴포넌트:');
  });

  it('라인을 신뢰할 수 있으면(exact) 라인 미확인을 붙이지 않는다', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: {
        hint: 'div.card',
        located: null,
        pageUrl: PAGE,
        component: {
          name: 'Card',
          definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'exact' },
          via: 'devtools',
        },
      },
    });
    expect(text).toContain('- 컴포넌트: Card (정의: `src/components/Card.tsx:12:5`)');
    expect(text).not.toContain('- 계층:');
  });
});

describe('buildPrompt — props·인스턴스 줄과 props 자가 점검 (INT-012 AC-6·AC-11)', () => {
  // prompt.ts 수정 전(HEAD fa6d631) buildPrompt 출력을 그대로 캡처한 골든이다(NFR-1 바이트 동일 비교).
  const GOLDEN_SELECTION = "# 화면 요소 위치\n\n아래 요소에 대한 수정 요청을 이어서 적겠습니다. 소스에서 이 요소를 찾아 요청을 반영해 주세요.\n\n- 위치: `src/App.tsx:12:5` (Vite 루트 기준 상대 경로, 여는 태그 `<` 위치)\n- 컴포넌트: Card (정의: `src/components/Card.tsx:12:5 (라인 미확인)`)\n- 계층: App › Card\n- 요소: `div.card`\n- 페이지: http://127.0.0.1:5173/\n\n## 자가 점검\n- [ ] 선택한 요소에 해당하는 코드만 수정했다(다른 요소·속성 변경 0건).\n- [ ] 바꾼 값이 요청한 변경과 같다(값 표기·단위 차이는 요청 기준으로 맞췄다).\n- [ ] 요청과 무관한 파일·포맷·네이밍 변경이 0건이다(`git diff`로 확인).\n\n## 반영 확인\n- 브라우저 확인 도구가 있으면(예: chrome-devtools-mcp): 이 익스텐션이 설치되지 않은 별도 브라우저에서 위에 적힌 페이지 URL을 새로 열어, 화면이 요청대로 바뀌었는지 확인해 주세요.\n- 편집한 탭에는 보낸 값이 인라인 `!important`로 남아 있어, 같은 탭에서 비교하면 반영에 실패해도 일치로 보입니다.\n- 브라우저 확인 도구가 없으면: 페이지를 새로고침한 뒤 요청한 변경이 화면에 반영되었는지 사용자가 직접 확인하도록 안내해 주세요.";
  const GOLDEN_CHANGES = "# 화면 스타일 변경 반영 요청\n\n아래 CSS 변경을 소스 코드에 반영해 주세요.\n\n- 위치는 Vite 루트 기준 상대 경로(`파일:줄:열`)이며 요소 여는 태그 `<`를 가리킵니다.\n- 편집 후 소스가 바뀌어 줄이 어긋났을 수 있습니다. `요소`와 `이전 값`으로 대조한 뒤 반영하세요.\n- 페이지: http://127.0.0.1:5173/\n\n### 1. `padding-top`\n- 위치: `src/App.tsx:12:5`\n- 컴포넌트: Card (정의: `src/components/Card.tsx:12:5 (라인 미확인)`)\n- 계층: App › Card\n- 요소: `h1.title`\n- 이전 값: `8px`\n- 새 값: `12px`\n\n## 자가 점검\n- [ ] 위 1개 항목이 가리키는 선언에서 바꾼 것은 해당 속성뿐이다(다른 속성·요소 변경 0건).\n- [ ] 각 항목의 새 값이 화면에 적용된 값(`after`)과 같다(`#fff`와 `rgb()`처럼 표기가 다른 값은 정규화해 비교).\n- [ ] 요청과 무관한 파일·포맷·네이밍 변경이 0건이다(`git diff`로 확인).\n\n## 반영 확인\n- 브라우저 확인 도구가 있으면(예: chrome-devtools-mcp): 이 익스텐션이 설치되지 않은 별도 브라우저에서 위에 적힌 페이지 URL을 새로 열고, 각 항목 요소의 계산값을 `after`와 비교해 어긋난 항목을 보고해 주세요.\n- 편집한 탭에는 보낸 값이 인라인 `!important`로 남아 있어, 같은 탭에서 비교하면 반영에 실패해도 일치로 보입니다.\n- 브라우저 확인 도구가 없으면: 페이지를 새로고침한 뒤 각 항목이 요청대로 바뀌었는지 사용자가 직접 확인하도록 안내해 주세요.";
  const PROPS_CHECK = '- [ ] 변경 스타일이 props(variant·size·className 등) 조건부인지 확인하고 해당 분기만 수정할지 판단했다.';
  const LAST_CHECK = '- [ ] 요청과 무관한 파일·포맷·네이밍 변경이 0건이다(`git diff`로 확인).';
  const PROPS = '{ title: "카드", apiToken: ••• }';
  const RUNTIME = {
    name: 'Card',
    definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' as const },
    owners: ['Card', 'App'],
    via: 'fiber' as const,
  };
  const SELECTION: PromptSelection = {
    hint: 'div.card',
    located: { location: { file: 'src/App.tsx', line: 12, column: 5 }, inherited: false, protected: false },
    pageUrl: PAGE,
    component: RUNTIME,
  };
  const CHANGE: PromptChange = change({ component: RUNTIME });

  function promptChanges(...list: PromptChange[]): PromptInput {
    return { kind: 'changes', changes: list };
  }

  function selection(extra: Partial<PromptSelection> = {}): string {
    return buildPrompt({ kind: 'selection', selection: { ...SELECTION, ...extra } });
  }

  /** FR-12 항목이 `## 자가 점검` 안, 마지막 기존 항목 바로 다음, `## 반영 확인` 앞에 정확히 1번 있는지. */
  function expectPropsCheck(text: string): void {
    expect(count(text, PROPS_CHECK)).toBe(1);
    expect(text).toContain(`${LAST_CHECK}\n${PROPS_CHECK}\n\n## 반영 확인\n`);
    expect(text.indexOf(PROPS_CHECK)).toBeGreaterThan(text.indexOf('## 자가 점검'));
    expect(text.indexOf(PROPS_CHECK)).toBeLessThan(text.indexOf('## 반영 확인'));
  }

  it('값이 없으면 수정 전 출력과 바이트 단위로 같다', () => {
    expect(selection()).toBe(GOLDEN_SELECTION);
    expect(buildPrompt(promptChanges(CHANGE))).toBe(GOLDEN_CHANGES);
  });

  it('선택 모드: 컴포넌트·계층 → props → 인스턴스 → 요소 순으로 줄을 넣는다', () => {
    const text = selection({ props: PROPS, instanceCount: { count: 4, capped: false } });
    expect(text).toContain(
      `- 계층: App › Card\n- props: ${PROPS}\n- 인스턴스: 4개(같은 컴포넌트, 수정 시 함께 바뀜)\n- 요소: \`div.card\``,
    );
    expectPropsCheck(text);
  });

  it('상한에 닿은 인스턴스 수는 N+개로 적는다', () => {
    const text = selection({ instanceCount: { count: 20000, capped: true } });
    expect(text).toContain('- 인스턴스: 20000+개(같은 컴포넌트, 수정 시 함께 바뀜)');
  });

  it('내역 모드: props·인스턴스가 있는 항목에만 줄을 넣는다', () => {
    const text = buildPrompt(
      promptChanges(
        { ...CHANGE, props: PROPS, instanceCount: { count: 4, capped: false } },
        change({ id: 'id-2', property: 'color' }),
      ),
    );
    expect(count(text, '- props: ')).toBe(1);
    expect(count(text, '- 인스턴스: ')).toBe(1);
    expect(text).toContain(`- 계층: App › Card\n- props: ${PROPS}\n- 인스턴스: 4개(같은 컴포넌트, 수정 시 함께 바뀜)\n- 요소:`);
    expect(text).toContain('### 2. `color`\n- 위치: `src/App.tsx:12:5`\n- 요소:');
    expectPropsCheck(text);
  });

  it('내역 모드: 여러 항목에 props가 있어도 자가 점검 항목은 1번만 붙는다 (E-16)', () => {
    const text = buildPrompt(
      promptChanges(
        { ...CHANGE, props: PROPS },
        { ...change({ id: 'id-2', property: 'color' }), props: '{}' },
        change({ id: 'id-3', property: 'margin-top' }),
      ),
    );
    expect(count(text, '- props: ')).toBe(2);
    expectPropsCheck(text);
  });

  it('instanceCount만 있으면 인스턴스 줄은 나오지만 자가 점검 항목은 없다 (E-17)', () => {
    const selectionText = selection({ instanceCount: { count: 4, capped: false } });
    expect(selectionText).toContain('- 인스턴스: 4개');
    expect(selectionText).not.toContain(PROPS_CHECK);
    expect(selectionText.slice(selectionText.indexOf('\n\n## 자가 점검'))).toBe(
      GOLDEN_SELECTION.slice(GOLDEN_SELECTION.indexOf('\n\n## 자가 점검')),
    );

    const changesText = buildPrompt(promptChanges({ ...CHANGE, instanceCount: { count: 4, capped: false } }));
    expect(changesText).toContain('- 인스턴스: 4개');
    expect(changesText).not.toContain(PROPS_CHECK);
    expect(changesText.slice(changesText.indexOf('\n\n## 자가 점검'))).toBe(
      GOLDEN_CHANGES.slice(GOLDEN_CHANGES.indexOf('\n\n## 자가 점검')),
    );
  });
});

describe('buildPrompt — 라이브러리 위치 폴백 줄 (INT-013 AC-2)', () => {
  const COMPONENT = {
    name: 'MuiTypographyRoot',
    definition: { file: 'src/MainMenuView.jsx', line: 42, column: 7, precision: 'exact' as const },
    owners: ['MuiTypographyRoot', 'Typography', 'MainMenuView'],
    via: 'fiber' as const,
  };
  const FALLBACK_LINE = '- 위치 폴백: 라이브러리 컴포넌트 `MuiTypographyRoot` → 사용처 위치(가장 가까운 프로젝트 컴포넌트)';

  it('선택 모드: 컴포넌트 줄 뒤·계층 줄 앞에 1번 넣는다', () => {
    const text = buildPrompt({
      kind: 'selection',
      selection: { hint: 'span.MuiTypography-root', located: null, pageUrl: PAGE, component: COMPONENT, fallbackFrom: 'MuiTypographyRoot' },
    });
    expect(count(text, FALLBACK_LINE)).toBe(1);
    expect(text).toContain(`)\n${FALLBACK_LINE}\n- 계층: `);
  });

  it('내역 모드: fallbackFrom이 있는 항목에만 1번 넣는다', () => {
    const text = buildPrompt(
      changes(change({ component: COMPONENT, fallbackFrom: 'MuiTypographyRoot' }), change({ id: 'id-2', property: 'color', component: COMPONENT })),
    );
    expect(count(text, FALLBACK_LINE)).toBe(1);
    expect(text.indexOf(FALLBACK_LINE)).toBeLessThan(text.indexOf('- 계층: '));
  });

  it('fallbackFrom이 없으면 기존 출력과 같다', () => {
    const selection: PromptSelection = { hint: 'span', located: null, pageUrl: PAGE, component: COMPONENT };
    const text = buildPrompt({ kind: 'selection', selection });
    expect(text).not.toContain('위치 폴백');
    expect(buildPrompt(changes(change({ component: COMPONENT })))).not.toContain('위치 폴백');
  });
});

describe('buildPrompt — 런타임 위치 정확도 표기 (INT-013 AC-5)', () => {
  const unverified = change({
    source: { file: 'src/X.tsx', line: 1, column: 1, inherited: false, precision: 'line-unverified' },
  });
  const exact = change({
    id: 'id-2',
    property: 'color',
    source: { file: 'src/Y.tsx', line: 5, column: 3, inherited: false, precision: 'exact' },
  });
  const NOTE = '- `(React 런타임 위치)`·`(라인 미확인)` 항목은 빌드 플러그인 없이 React 런타임에서 얻은 위치입니다.';

  it('line-unverified·exact 위치에 정확도를 백틱 밖에 덧붙인다', () => {
    const text = buildPrompt(changes(unverified, exact));
    expect(text).toContain('- 위치: `src/X.tsx:1:1` (라인 미확인)');
    expect(text).toContain('- 위치: `src/Y.tsx:5:3` (React 런타임 위치)');
  });

  it('조상 표기 뒤에 정확도를 붙인다', () => {
    const inherited = change({ source: { file: 'src/X.tsx', line: 2, column: 1, inherited: true, precision: 'exact' } });
    expect(buildPrompt(changes(inherited))).toContain('- 위치: `src/X.tsx:2:1` (조상 위치) (React 런타임 위치)');
  });

  it('precision이 있는 항목이 있을 때만 안내 줄을 1번 넣는다', () => {
    expect(count(buildPrompt(changes(unverified, exact)), NOTE)).toBe(1);
    const plain = buildPrompt(changes(change(), change({ id: 'id-2', source: null })));
    expect(plain).not.toContain(NOTE);
    expect(plain).not.toContain('React 런타임 위치');
  });
});

describe('changesPromptInput·copyStatusText — 복사 버튼 2개 (INT-013 Step 7)', () => {
  it('내역이 0건이면 null', () => {
    expect(changesPromptInput([], new Map())).toBeNull();
  });

  it('props를 changeKey로 붙이고 없는 항목은 그대로 둔다', () => {
    const first = change();
    const second = change({ id: 'id-2', property: 'color' });
    const input = changesPromptInput([first, second], new Map([[changeKey(first), '{ variant: "h1" }']]));
    expect(input?.kind).toBe('changes');
    const list = input?.kind === 'changes' ? input.changes : [];
    expect(list[0]).toEqual({ ...first, props: '{ variant: "h1" }' });
    expect(list[1]).toBe(second);
  });

  it('선택 모드 문구에는 위치 미확인 건수가 없다', () => {
    const text = copyStatusText({ kind: 'selection', selection: { hint: 'div', located: null, pageUrl: PAGE } });
    expect(text).toBe('프롬프트를 복사했습니다: 선택 요소 위치');
    expect(text).not.toContain('위치 미확인');
  });

  it('내역 모드 문구는 전체·위치 미확인 건수를 정확히 적는다', () => {
    const input = changesPromptInput([change(), change({ id: 'id-2', source: null, selectorHint: 'em' })], new Map());
    expect(input && copyStatusText(input)).toBe('프롬프트를 복사했습니다: 변경 2건(위치 미확인 1건)');
  });

  it('다건 변경·갱신된 props 스냅샷이 반영되어도 PROPS_CHECK_ITEM은 1회만 출력한다 (INT-016 회귀)', () => {
    const first = change({ property: 'color', after: '#fff' });
    const second = change({ id: 'id-2', property: 'padding-top', after: '16px' });
    const propsMap = new Map<string, string>([
      [changeKey(first), '{ variant: "danger", size: "lg" }'],
      [changeKey(second), '{ variant: "danger", size: "lg" }'],
    ]);
    const input = changesPromptInput([first, second], propsMap);
    expect(input).not.toBeNull();
    const text = buildPrompt(input!);
    expect(text).toContain('- props: { variant: "danger", size: "lg" }');
    expect(
      count(
        text,
        '- [ ] 변경 스타일이 props(variant·size·className 등) 조건부인지 확인하고 해당 분기만 수정할지 판단했다.',
      ),
    ).toBe(1);
  });
});

describe('buildPrompt — 런타임 절대경로 정규화 (INT-017 AC-6)', () => {
  const RAW_RUNTIME = {
    info: {
      name: 'Card',
      definition: { file: '/Users/dev/project/src/components/Card.tsx', line: 12, column: 5, precision: 'exact' as const },
      callSite: { file: '/Users/dev/project/src/App.tsx', line: 20, column: 7, precision: 'exact' as const },
      owners: ['Card', 'App'],
      via: 'fiber' as const,
    },
    hostSource: { file: '/Users/dev/project/src/components/Card.tsx', line: 18, column: 3, precision: 'exact' as const },
  };

  it('선택 모드: 정규화된 런타임 결과로 프롬프트에 /Users·~/·file://가 남지 않고 src/ 경로가 담긴다', () => {
    const normalized = normalizeRuntimeResult(RAW_RUNTIME);
    const text = buildPrompt({
      kind: 'selection',
      selection: { hint: 'div.card', located: null, pageUrl: PAGE, component: normalized.info },
    });
    expect(text).toContain('src/components/Card.tsx:12:5');
    expect(text).toContain('src/App.tsx:20:7');
    expect(text).not.toContain('/Users');
    expect(text).not.toContain('~/');
    expect(text).not.toContain('file://');
  });

  it('내역 모드: 정규화된 런타임 source·component로 프롬프트에 /Users·~/·file://가 남지 않고 src/ 경로가 담긴다', () => {
    const normalized = normalizeRuntimeResult(RAW_RUNTIME);
    const item = change({
      source: runtimeChangeSource(normalized),
      component: normalized.info ?? undefined,
    });
    const text = buildPrompt(changes(item));
    expect(text).toContain('- 위치: `src/components/Card.tsx:18:3` (React 런타임 위치)');
    expect(text).toContain('정의: `src/components/Card.tsx:12:5`');
    expect(text).toContain('호출부: `src/App.tsx:20:7`');
    expect(text).not.toContain('/Users');
    expect(text).not.toContain('~/');
    expect(text).not.toContain('file://');
  });
});

describe('buildPrompt — 디자인 토큰 표기 및 자가 점검 (INT-018 AC-6·FR-9)', () => {
  const TOKEN_CHECK = '- [ ] 토큰이 표기된 변경은 리터럴 해석값이 아니라 토큰(`var(--x)`)으로 소스에 반영했다.';

  it('토큰 변경의 새 값에 토큰 이름과 현재 해석값을 표기하고 자가 점검에 토큰 항목을 1회 추가한다', () => {
    const tokenChange = change({
      property: 'background-color',
      before: { authored: '#ffffff', computed: 'rgb(255, 255, 255)' },
      after: 'var(--color-primary)',
      token: { name: '--color-primary', value: '#3b82f6' },
    });
    const secondTokenChange = change({
      id: 'id-2',
      property: 'padding-top',
      after: 'var(--space-4)',
      token: { name: '--space-4', value: '16px' },
    });
    const text = buildPrompt(changes(tokenChange, secondTokenChange));
    expect(text).toContain('- 새 값: `var(--color-primary)` (토큰 `--color-primary`, 현재 해석값 `#3b82f6`)');
    expect(text).toContain('- 새 값: `var(--space-4)` (토큰 `--space-4`, 현재 해석값 `16px`)');
    expect(count(text, TOKEN_CHECK)).toBe(1);
    expect(text.indexOf(TOKEN_CHECK)).toBeGreaterThan(text.indexOf('## 자가 점검'));
    expect(text.indexOf(TOKEN_CHECK)).toBeLessThan(text.indexOf('## 반영 확인'));
  });

  it('미정의 토큰(빈 해석값)은 현재 해석값 (미정의)로 표기한다 (E-3)', () => {
    const undefToken = change({
      property: 'color',
      after: 'var(--missing, #fff)',
      token: { name: '--missing', value: '' },
    });
    const text = buildPrompt(changes(undefToken));
    expect(text).toContain('- 새 값: `var(--missing, #fff)` (토큰 `--missing`, 현재 해석값 (미정의))');
    expect(count(text, TOKEN_CHECK)).toBe(1);
  });

  it('before.authored가 순수 토큰 참조면 이전 값에 토큰 이름을 함께 표기한다', () => {
    const authoredToken = change({
      property: 'color',
      before: { authored: 'var(--text-muted)', computed: 'rgb(89, 99, 110)' },
      after: '#111111',
    });
    const text = buildPrompt(changes(authoredToken));
    expect(text).toContain('- 이전 값: `var(--text-muted)` (토큰 `--text-muted`)');
    expect(text).toContain('- 새 값: `#111111`');
    expect(text).not.toContain(TOKEN_CHECK);
  });

  it('토큰 변경이 없으면 푸터에 토큰 자가 점검 항목을 넣지 않는다', () => {
    const text = buildPrompt(changes(change()));
    expect(text).not.toContain(TOKEN_CHECK);
  });
});

describe('buildPrompt — 텍스트·요소 삭제 변경 (INT-019 AC-11·FR-13)', () => {
  const SOURCE_NOTE = '텍스트는 props·i18n 리소스·상수에서 올 수 있으므로 출처를 확인해 반영해 주세요.';

  const textChange: LocalTextContentChange = {
    id: 'cnt-1',
    kind: 'text',
    source: SOURCE,
    selectorHint: 'h1.title',
    before: '기존 제목',
    after: '새 제목',
    diff: [
      { op: 'delete', text: '기존' },
      { op: 'insert', text: '새' },
      { op: 'equal', text: ' 제목' },
    ],
    pageUrl: PAGE,
    createdAt: '2026-11-30T00:00:00.000Z',
    stale: false,
  };

  const removeChange: LocalRemoveContentChange = {
    id: 'cnt-2',
    kind: 'remove',
    source: null,
    selectorHint: 'div.banner',
    tag: 'div',
    textPreview: '프로모션 배너',
    pageUrl: PAGE,
    createdAt: '2026-11-30T00:00:01.000Z',
    stale: false,
  };

  it('contentChanges가 0건(미전달·빈 배열)이면 현행 출력과 바이트 단위로 동일하다', () => {
    const baseline = buildPrompt(changes(change()));
    expect(buildPrompt({ kind: 'changes', changes: [change()], contentChanges: [] })).toBe(baseline);
    const input = changesPromptInput([change()], new Map(), []);
    expect(input).not.toBeNull();
    expect(buildPrompt(input!)).toBe(baseline);
    expect(baseline).not.toContain('## 텍스트·요소 삭제 변경');
    expect(baseline).not.toContain(SOURCE_NOTE);
  });

  it('CSS + 텍스트·삭제 변경이 함께 있으면 ## 텍스트·요소 삭제 변경 절과 출처 확인 안내 1줄을 덧붙인다', () => {
    const contentLog: LocalContentChange[] = [textChange, removeChange];
    const input = changesPromptInput([change()], new Map(), contentLog);
    expect(input).not.toBeNull();
    const text = buildPrompt(input!);

    expect(count(text, '## 텍스트·요소 삭제 변경')).toBe(1);
    expect(count(text, SOURCE_NOTE)).toBe(1);
    expect(text).toContain('### 1. 텍스트 변경');
    expect(text).toContain('- 위치: `src/App.tsx:12:5`');
    expect(text).toContain('- 이전 텍스트: `기존 제목`');
    expect(text).toContain('- 새 텍스트: `새 제목`');
    expect(text).toContain('### 2. 요소 삭제');
    expect(text).toContain('- 위치: (위치 없음)');
    expect(text).toContain('- 삭제 대상: <div> "프로모션 배너"');
    expect(text).toContain('위 3개 항목');
    expect(copyStatusText(input!)).toBe('프롬프트를 복사했습니다: 변경 3건(위치 미확인 1건)');
  });

  it('CSS 항목이 0건이고 contentChanges만 있어도 프롬프트가 정상 생성된다', () => {
    const input = changesPromptInput([], new Map(), [textChange]);
    expect(input).not.toBeNull();
    const text = buildPrompt(input!);

    expect(text).toContain('## 텍스트·요소 삭제 변경');
    expect(text).toContain(SOURCE_NOTE);
    expect(text).toContain(`- 페이지: ${PAGE}`);
    expect(text).toContain('- 이전 텍스트: `기존 제목`');
    expect(text).toContain('- 새 텍스트: `새 제목`');
    expect(text).toContain('## 자가 점검');
    expect(copyStatusText(input!)).toBe('프롬프트를 복사했습니다: 변경 1건(위치 미확인 0건)');
  });

  it('CSS·콘텐츠 모두 0건이면 changesPromptInput이 null을 반환한다', () => {
    expect(changesPromptInput([], new Map(), [])).toBeNull();
  });
});

describe('buildPrompt — 뷰포트 표기 및 미디어 쿼리 안내 (INT-022)', () => {
  const VIEWPORT_NOTE =
    '- `뷰포트`는 변경 기록 시점의 화면 폭(`window.innerWidth`)과 기본 구간(`mobile` <768 / `tablet` <1024 / `desktop`)입니다. 전역 스타일 대신 해당 구간 미디어 쿼리에 반영할지 판단하세요(768/1024는 기본값이며 프로젝트의 실제 브레이크포인트가 우선입니다).';
  const VIEWPORT_CHECK =
    '- [ ] `뷰포트`가 표기된 스타일 변경은 전역 대신 해당 구간 미디어 쿼리(프로젝트 브레이크포인트 기준)에 반영할지 판단했다.';

  it('스타일 변경에 viewport가 있으면 뷰포트 줄·머리 미디어 쿼리 안내·자가 점검 항목을 포함한다', () => {
    const styled = change({ viewport: { width: 820, breakpoint: 'tablet' } });
    const text = buildPrompt(changes(styled));

    expect(text).toContain('- 뷰포트: tablet (820px)');
    expect(count(text, VIEWPORT_NOTE)).toBe(1);
    expect(count(text, VIEWPORT_CHECK)).toBe(1);
    expect(text.indexOf(VIEWPORT_CHECK)).toBeGreaterThan(text.indexOf('## 자가 점검'));
    expect(text.indexOf(VIEWPORT_CHECK)).toBeLessThan(text.indexOf('## 반영 확인'));
  });

  it('콘텐츠 변경에만 viewport가 있으면 항목에 뷰포트 줄은 적되 스타일용 머리 안내·자가 점검은 넣지 않는다', () => {
    const contentOnly: LocalTextContentChange = {
      id: 'cnt-vp',
      kind: 'text',
      source: SOURCE,
      selectorHint: 'h1.title',
      before: '이전',
      after: '이후',
      diff: [
        { op: 'delete', text: '이전' },
        { op: 'insert', text: '이후' },
      ],
      pageUrl: PAGE,
      createdAt: '2026-12-01T00:00:00.000Z',
      viewport: { width: 375, breakpoint: 'mobile' },
      stale: false,
    };
    const text = buildPrompt({ kind: 'changes', changes: [], contentChanges: [contentOnly] });

    expect(text).toContain('- 뷰포트: mobile (375px)');
    expect(text).not.toContain(VIEWPORT_NOTE);
    expect(text).not.toContain(VIEWPORT_CHECK);
  });

  it('viewport가 없는 기존 항목만 있으면 뷰포트 안내·줄·자가 점검을 넣지 않는다', () => {
    const text = buildPrompt(changes(change()));
    expect(text).not.toContain('- 뷰포트:');
    expect(text).not.toContain(VIEWPORT_NOTE);
    expect(text).not.toContain(VIEWPORT_CHECK);
  });
});

describe('buildPrompt — 의사 상태 표기 및 자가 점검 (INT-024 FR-8)', () => {
  const PSEUDO_NOTE =
    '- `의사 상태`가 표기된 항목은 기본 스타일이 아니라 해당 의사 클래스 규칙(`:hover`·`:focus`·`:focus-visible`·`:active`)에 반영하세요.';
  const PSEUDO_CHECK =
    '- [ ] `의사 상태`가 표기된 변경은 기본 규칙이 아닌 해당 의사 클래스 규칙(`:hover`·`:focus`·`:focus-visible`·`:active`)에 반영했다.';

  it('pseudoState가 있으면 제목·의사 상태 줄·머리 안내·자가 점검 항목을 포함한다', () => {
    const hover = change({ property: 'background-color', after: '#2563eb', pseudoState: ':hover' });
    const text = buildPrompt(changes(hover));

    expect(text).toContain('### 1. `background-color` (:hover)');
    expect(text).toContain('- 의사 상태: `:hover`');
    expect(count(text, PSEUDO_NOTE)).toBe(1);
    expect(count(text, PSEUDO_CHECK)).toBe(1);
    expect(text.indexOf(PSEUDO_CHECK)).toBeGreaterThan(text.indexOf('## 자가 점검'));
    expect(text.indexOf(PSEUDO_CHECK)).toBeLessThan(text.indexOf('## 반영 확인'));
  });

  it('pseudoState가 없는 기존 항목만 있으면 의사 상태 안내·줄·자가 점검을 넣지 않는다', () => {
    const text = buildPrompt(changes(change()));
    expect(text).not.toContain('- 의사 상태:');
    expect(text).not.toContain(PSEUDO_NOTE);
    expect(text).not.toContain(PSEUDO_CHECK);
  });
});

describe('buildPrompt — 외부 라이브러리 출처 및 CSS @layer 컨텍스트 (AC-4·FR-3)', () => {
  const EXTERNAL_NOTE =
    '- `외부 라이브러리(node_modules)` 출처 항목은 `node_modules` 원본을 수정하지 말고 프로젝트 내부 CSS override로 반영하세요.';
  const LAYER_NOTE =
    '- `CSS @layer`가 표기된 항목은 문서 레이어 순서를 고려해 기존 `@layer` 최후순위(`domirror-override`) 또는 unlayered 승리 시 엔트리 마지막 unlayered override 파일에 배치하세요.';
  const EXTERNAL_CHECK =
    '- [ ] 외부 라이브러리(`node_modules`) 출처 변경은 `node_modules` 원본을 수정하지 않고 프로젝트 내부 CSS override(`@layer` 최후순위 또는 엔트리 마지막 import)로 반영했다.';

  it('외부 출처(origin/externalPackage)와 cssContext가 있으면 안내·항목 줄·자가 점검을 포함한다', () => {
    const ext = change({
      id: 'ext-prompt-1',
      source: {
        file: 'src/Page.tsx',
        line: 20,
        column: 3,
        inherited: true,
        origin: 'node_modules',
        externalPackage: '@mui/material',
      },
      selectorHint: '.MuiButton-root',
      property: 'background-color',
      after: '#2563eb',
      cssContext: {
        documentLayers: ['theme', 'base', 'mui'],
        winningLayer: 'mui',
        winningUnlayered: false,
        winningImportant: true,
      },
    });
    const text = buildPrompt(changes(ext));

    expect(text).toContain('- 출처: 외부 라이브러리 (`node_modules`, 패키지 `@mui/material`) — 원본 수정 금지, 내부 CSS override 적용');
    expect(text).toContain('- CSS @layer: 문서 레이어 [theme, base, mui] / 승리 규칙: `mui` (!important)');
    expect(count(text, EXTERNAL_NOTE)).toBe(1);
    expect(count(text, LAYER_NOTE)).toBe(1);
    expect(count(text, EXTERNAL_CHECK)).toBe(1);
    expect(text.indexOf(EXTERNAL_CHECK)).toBeGreaterThan(text.indexOf('## 자가 점검'));
    expect(text.indexOf(EXTERNAL_CHECK)).toBeLessThan(text.indexOf('## 반영 확인'));
  });

  it('일반 변경만 있으면 외부 출처·@layer 안내 및 자가 점검을 출력하지 않는다 (무회귀)', () => {
    const text = buildPrompt(changes(change()));
    expect(text).not.toContain('- 출처: 외부 라이브러리');
    expect(text).not.toContain('- CSS @layer:');
    expect(text).not.toContain(EXTERNAL_NOTE);
    expect(text).not.toContain(LAYER_NOTE);
    expect(text).not.toContain(EXTERNAL_CHECK);
  });
});
