import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isDomirrorPseudoSheet,
  pickAuthored,
  PSEUDO_EDIT_ATTR,
  PSEUDO_MIRROR_ATTR,
  readPseudoStyles,
  specificity,
  splitSelectorList,
  stripPseudoSelector,
  type Declaration,
} from '../src/css-read.js';

describe('splitSelectorList', () => {
  it('최상위 쉼표로만 나눈다', () => {
    expect(splitSelectorList('h1, .a:is(.b, .c) > p ,[data-x="1,2"]')).toEqual(['h1', '.a:is(.b, .c) > p', '[data-x="1,2"]']);
  });
});

describe('specificity', () => {
  it.each([
    ['h1', [0, 0, 1]],
    ['.card .title', [0, 2, 0]],
    ['#main > ul li.active', [1, 1, 2]],
    ['a[href]:hover', [0, 2, 1]],
    ['p::before', [0, 0, 2]],
    ['p:before', [0, 0, 2]],
    ['*', [0, 0, 0]],
    [':where(#a, .b) p', [0, 0, 1]],
    [':is(#a, .b) p', [1, 0, 1]],
    ['li:not(.x):nth-child(2)', [0, 2, 1]],
  ] as const)('%s → %j', (selector, expected) => {
    expect(specificity(selector)).toEqual(expected);
  });
});

function decl(value: string, overrides: Partial<Declaration> = {}): Declaration {
  return { value, important: false, inline: false, specificity: [0, 1, 0], order: 0, ...overrides };
}

describe('pickAuthored', () => {
  it('선언이 없으면 null', () => {
    expect(pickAuthored([])).toBeNull();
  });

  it('명시도가 높은 규칙, 같으면 나중 규칙', () => {
    expect(pickAuthored([decl('1px', { specificity: [1, 0, 0] }), decl('2px', { order: 5 })])).toBe('1px');
    expect(pickAuthored([decl('1px', { order: 1 }), decl('2px', { order: 2 })])).toBe('2px');
  });

  it('인라인은 일반 규칙보다, !important 규칙은 일반 인라인보다 우선한다', () => {
    expect(pickAuthored([decl('1px', { specificity: [9, 9, 9] }), decl('2px', { inline: true, specificity: [0, 0, 0] })])).toBe('2px');
    expect(pickAuthored([decl('1px', { important: true }), decl('2px', { inline: true })])).toBe('1px');
    expect(pickAuthored([decl('1px', { important: true }), decl('2px', { inline: true, important: true })])).toBe('2px');
  });
});

describe('stripPseudoSelector (INT-024 FR-2·E-3)', () => {
  it.each([
    ['.btn:hover', ':hover', '.btn'],
    ['.btn:HOVER', ':hover', '.btn'],
    [':hover', ':hover', '*'],
    ['.card > .btn:focus', ':focus', '.card > .btn'],
    ['.card > :focus-visible', ':focus-visible', '.card > *'],
    ['button.primary:active', ':active', 'button.primary'],
    ['.btn:not(.disabled):hover', ':hover', '.btn:not(.disabled)'],
    ['.btn[data-x=":hover"]:hover', ':hover', '.btn[data-x=":hover"]'],
  ] as const)('매칭 대상 %s (%s) → %s', (selector, target, expected) => {
    expect(stripPseudoSelector(selector, target)).toBe(expected);
  });

  it.each([
    ['.btn:hover:focus', ':hover'],
    ['.btn:focus-visible', ':focus'],
    ['.card:hover .title', ':hover'],
    ['.card:hover > .title:hover', ':hover'],
    ['.btn:not(:hover)', ':hover'],
    ['.btn[data-x=":hover"]', ':hover'],
    ['.btn:hover::before', ':hover'],
    ['.btn:hover:before', ':hover'],
    ['.btn', ':hover'],
  ] as const)('제외 대상 %s (%s) → null', (selector, target) => {
    expect(stripPseudoSelector(selector, target)).toBeNull();
  });
});

describe('readPseudoStyles (INT-024 FR-2·FR-4·E-1·E-9)', () => {
  class FakeStyleDecl {
    private readonly entries: Array<{ property: string; value: string; priority: string }>;
    constructor(decls: Record<string, string | { value: string; priority?: string }>) {
      this.entries = Object.entries(decls).map(([property, raw]) =>
        typeof raw === 'string' ? { property, value: raw, priority: '' } : { property, value: raw.value, priority: raw.priority ?? '' },
      );
    }
    get length(): number {
      return this.entries.length;
    }
    item(i: number): string {
      return this.entries[i]?.property ?? '';
    }
    getPropertyValue(prop: string): string {
      return this.entries.find((e) => e.property === prop)?.value ?? '';
    }
    getPropertyPriority(prop: string): string {
      return this.entries.find((e) => e.property === prop)?.priority ?? '';
    }
  }

  class FakeCSSStyleRule {
    constructor(
      public selectorText: string,
      decls: Record<string, string | { value: string; priority?: string }>,
    ) {
      this.style = new FakeStyleDecl(decls);
    }
    style: FakeStyleDecl;
  }

  class FakeCSSMediaRule {
    constructor(
      public media: { length: number; mediaText: string },
      public cssRules: unknown[],
    ) {}
  }

  class FakeCSSSupportsRule {
    constructor(
      public conditionText: string,
      public cssRules: unknown[],
    ) {}
  }

  class FakeCSSImportRule {
    constructor(
      public media: { length: number; mediaText: string },
      public styleSheet: unknown,
    ) {}
  }

  class FakeCSSGroupingRule {
    constructor(public cssRules: unknown[]) {}
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubCssGlobals(sheets: unknown[], adopted: unknown[] = []): void {
    vi.stubGlobal('CSSStyleRule', FakeCSSStyleRule);
    vi.stubGlobal('CSSMediaRule', FakeCSSMediaRule);
    vi.stubGlobal('CSSSupportsRule', FakeCSSSupportsRule);
    vi.stubGlobal('CSSImportRule', FakeCSSImportRule);
    vi.stubGlobal('CSSGroupingRule', FakeCSSGroupingRule);
    vi.stubGlobal('CSS', { supports: () => true });
    vi.stubGlobal('window', {
      matchMedia: (q: string) => ({ matches: q !== '(max-width: 100px)' }),
    });
    vi.stubGlobal('document', {
      styleSheets: sheets,
      adoptedStyleSheets: adopted,
    });
  }

  function makeEl(matchedSelectors: ReadonlySet<string>): Element {
    return {
      matches: (sel: string) => matchedSelectors.has(sel),
      getRootNode: () => document,
    } as unknown as Element;
  }

  it('4종 상태·!important·@media·특이도 정렬·복합/조상 제외를 정확히 처리한다', () => {
    const sheet = {
      disabled: false,
      media: { length: 0, mediaText: '' },
      ownerNode: null,
      cssRules: [
        new FakeCSSStyleRule('#cta.btn:hover', { 'background-color': '#1d4ed8' }),
        new FakeCSSStyleRule('.btn:hover', {
          'background-color': '#2563eb',
          color: { value: '#ffffff', priority: 'important' },
        }),
        new FakeCSSStyleRule('.btn:hover:focus', { 'background-color': '#ef4444' }),
        new FakeCSSStyleRule('.card:hover .btn', { 'background-color': '#f59e0b' }),
        new FakeCSSStyleRule('.btn:not(:hover)', { 'background-color': '#9ca3af' }),
        new FakeCSSMediaRule({ length: 1, mediaText: '(min-width: 300px)' }, [
          new FakeCSSStyleRule('.btn:focus-visible', { outline: '2px solid #2563eb' }),
        ]),
        new FakeCSSMediaRule({ length: 1, mediaText: '(max-width: 100px)' }, [
          new FakeCSSStyleRule('.btn:hover', { 'background-color': '#000000' }),
        ]),
        new FakeCSSStyleRule('.btn:active', { transform: 'scale(0.98)' }),
      ],
    };
    stubCssGlobals([sheet]);
    const el = makeEl(new Set(['#cta.btn', '.btn']));

    const hover = readPseudoStyles(el, ':hover', ['background-color', 'color']);
    expect(hover.inaccessibleSheets).toBe(0);
    expect(hover.rules).toHaveLength(2);
    // 명시도 낮은 규칙(.btn:hover)이 먼저, 높은 규칙(#cta.btn:hover)이 나중
    expect(hover.rules[0].specificity).toEqual([0, 2, 0]);
    expect(hover.rules[1].specificity).toEqual([1, 2, 0]);
    expect(hover.rules[0].declarations).toContainEqual({ property: 'color', value: '#ffffff', important: true });
    expect(hover.authored.get('background-color')).toBe('#1d4ed8');
    expect(hover.authored.get('color')).toBe('#ffffff');

    const focusVisible = readPseudoStyles(el, ':focus-visible', ['outline']);
    expect(focusVisible.authored.get('outline')).toBe('2px solid #2563eb');

    const active = readPseudoStyles(el, ':active', ['transform']);
    expect(active.authored.get('transform')).toBe('scale(0.98)');
  });

  it('크로스 오리진 SecurityError 시트를 inaccessibleSheets로 집계하고 DOMirror 주입 시트는 제외한다', () => {
    const blockedSheet = {
      disabled: false,
      media: { length: 0, mediaText: '' },
      ownerNode: null,
      get cssRules() {
        throw new Error('SecurityError');
      },
    };
    const mirrorSheet = {
      disabled: false,
      media: { length: 0, mediaText: '' },
      ownerNode: { hasAttribute: (name: string) => name === PSEUDO_MIRROR_ATTR },
      cssRules: [new FakeCSSStyleRule('.btn:hover', { color: 'purple' })],
    };
    const editSheet = {
      disabled: false,
      media: { length: 0, mediaText: '' },
      ownerNode: { hasAttribute: (name: string) => name === PSEUDO_EDIT_ATTR },
      cssRules: [new FakeCSSStyleRule('.btn:hover', { color: 'orange' })],
    };
    const validSheet = {
      disabled: false,
      media: { length: 0, mediaText: '' },
      ownerNode: null,
      cssRules: [
        new FakeCSSImportRule({ length: 0, mediaText: '' }, {
          get cssRules() {
            throw new Error('SecurityError');
          },
        }),
        new FakeCSSStyleRule('.btn:hover', { color: 'green' }),
      ],
    };
    expect(isDomirrorPseudoSheet(mirrorSheet as unknown as CSSStyleSheet)).toBe(true);
    expect(isDomirrorPseudoSheet(editSheet as unknown as CSSStyleSheet)).toBe(true);
    expect(isDomirrorPseudoSheet(validSheet as unknown as CSSStyleSheet)).toBe(false);

    stubCssGlobals([blockedSheet, mirrorSheet, editSheet, validSheet]);
    const el = makeEl(new Set(['.btn']));

    const snap = readPseudoStyles(el, ':hover', ['color']);
    expect(snap.inaccessibleSheets).toBe(2);
    expect(snap.rules).toHaveLength(1);
    expect(snap.authored.get('color')).toBe('green');
  });
});
