import { describe, expect, it } from 'vitest';
import {
  classifyTokenValue,
  collectTokenNames,
  isValidStyleToken,
  parseTokenRef,
  resolveTokens,
  TOKEN_VALUE_MAX,
  tokenKindsFor,
  type CssSupportsFn,
  type StyleSheetLike,
} from '../src/css-tokens.js';

const mockSupports: CssSupportsFn = (property, value) => {
  if (property === 'color') {
    return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) || /^(rgb|rgba|hsl|hsla|oklch)\(.+\)$/i.test(value);
  }
  if (property === 'margin-top') {
    return value === '0' || /^-?\d+(\.\d+)?(px|rem|em|%|vh|vw)$/.test(value);
  }
  return false;
};

describe('parseTokenRef (AC-1·FR-6·E-3·E-4)', () => {
  it('단일 var(--이름)과 폴백 포함 var(--이름, 폴백)에서 이름을 추출한다', () => {
    expect(parseTokenRef('var(--color-primary)')).toBe('--color-primary');
    expect(parseTokenRef(' var( --x , #fff ) ')).toBe('--x');
    expect(parseTokenRef('var(--a, var(--b, #fff))')).toBe('--a');
    expect(parseTokenRef('var(--space_4-lg)')).toBe('--space_4-lg');
  });

  it('복합식·리터럴·형식 불일치·상한 초과는 null을 돌려준다', () => {
    expect(parseTokenRef('calc(var(--x) * 2)')).toBeNull();
    expect(parseTokenRef('#3b82f6')).toBeNull();
    expect(parseTokenRef('var(--a) var(--b)')).toBeNull();
    expect(parseTokenRef('var(--a, 1px) var(--b)')).toBeNull();
    expect(parseTokenRef('var(color)')).toBeNull();
    expect(parseTokenRef('var(--)')).toBeNull();
    expect(parseTokenRef('var(--a b)')).toBeNull();
    expect(parseTokenRef('var(--a')).toBeNull();
    expect(parseTokenRef('')).toBeNull();
    expect(parseTokenRef(`var(--${'a'.repeat(TOKEN_VALUE_MAX - 1)})`)).toBeNull();
  });
});

describe('classifyTokenValue & tokenKindsFor (AC-2·FR-2·FR-3)', () => {
  it('CSS.supports 기반으로 color → length → other 순으로 분류한다', () => {
    expect(classifyTokenValue('#3b82f6', mockSupports)).toBe('color');
    expect(classifyTokenValue('rgb(0 0 0)', mockSupports)).toBe('color');
    expect(classifyTokenValue('16px', mockSupports)).toBe('length');
    expect(classifyTokenValue('1rem', mockSupports)).toBe('length');
    expect(classifyTokenValue('0', mockSupports)).toBe('length');
    expect(classifyTokenValue('600', mockSupports)).toBe('other');
    expect(classifyTokenValue('   ', mockSupports)).toBe('other');
  });

  it('속성별 기본 토큰 필터 종류를 매핑한다', () => {
    expect(tokenKindsFor('background-color')).toBe('color');
    expect(tokenKindsFor('color')).toBe('color');
    expect(tokenKindsFor('padding-top')).toBe('length');
    expect(tokenKindsFor('margin-left')).toBe('length');
    expect(tokenKindsFor('gap')).toBe('length');
    expect(tokenKindsFor('width')).toBe('length');
    expect(tokenKindsFor('height')).toBe('length');
    expect(tokenKindsFor('font-size')).toBe('length');
    expect(tokenKindsFor('line-height')).toBe('length');
    expect(tokenKindsFor('row-gap')).toBe('length');
    expect(tokenKindsFor('column-gap')).toBe('length');
    expect(tokenKindsFor('font-weight')).toBeNull();
    expect(tokenKindsFor('display')).toBeNull();
    expect(tokenKindsFor('unknown-prop')).toBeNull();
  });
});

describe('isValidStyleToken (FR-8·NFR-4)', () => {
  it('유효한 StyleToken만 통과시킨다', () => {
    expect(isValidStyleToken({ name: '--color-primary', value: '#3b82f6' })).toBe(true);
    expect(isValidStyleToken({ name: '--missing', value: '' })).toBe(true);
    expect(isValidStyleToken({ name: 'color', value: '#fff' })).toBe(false);
    expect(isValidStyleToken({ name: '--x', value: 123 })).toBe(false);
    expect(isValidStyleToken({ name: `--${'a'.repeat(TOKEN_VALUE_MAX)}`, value: '#fff' })).toBe(false);
    expect(isValidStyleToken({ name: '--x', value: 'a'.repeat(TOKEN_VALUE_MAX + 1) })).toBe(false);
    expect(isValidStyleToken(null)).toBe(false);
  });
});

describe('collectTokenNames (AC-3·FR-1)', () => {
  function styleRule(selectorText: string, props: string[]) {
    return { selectorText, style: props };
  }

  it(':root·.dark·@media·@layer·@import·교차출처 시트에서 중복 없이 수집하고 예외를 던지지 않는다', () => {
    const importedSheet: StyleSheetLike = {
      cssRules: [styleRule(':root', ['--imported-gap', '--color-primary'])],
    };
    const crossOriginSheet: StyleSheetLike = {
      get cssRules(): ArrayLike<unknown> {
        throw new DOMException('Blocked cross-origin', 'SecurityError');
      },
    };
    const disabledSheet: StyleSheetLike = {
      disabled: true,
      cssRules: [styleRule(':root', ['--disabled-token'])],
    };
    const mainSheet: StyleSheetLike = {
      cssRules: [
        styleRule(':root', ['color', '--color-primary', '--space-4']),
        styleRule('.dark', ['--color-primary', '--color-surface']),
        { conditionText: '(prefers-color-scheme: dark)', cssRules: [styleRule(':root', ['--media-accent'])] },
        { name: 'tokens', cssRules: [styleRule('[data-theme="hc"]', ['--layer-border'])] },
        { styleSheet: importedSheet },
      ],
    };

    const result = collectTokenNames([crossOriginSheet, disabledSheet, mainSheet]);
    expect(result.capped).toBe(false);
    expect(result.names).toEqual([
      '--color-primary',
      '--space-4',
      '--color-surface',
      '--media-accent',
      '--layer-border',
      '--imported-gap',
    ]);
  });

  it('순환 @import 시트를 무한 루프 없이 처리한다', () => {
    const rules: unknown[] = [styleRule(':root', ['--a'])];
    const sheet: StyleSheetLike = { cssRules: rules };
    rules.push({ styleSheet: sheet });

    expect(collectTokenNames([sheet])).toEqual({ names: ['--a'], capped: false });
  });

  it('limit 도달 시 즉시 중단하고 capped: true와 limit개 이름을 돌려준다', () => {
    const sheet: StyleSheetLike = {
      cssRules: [styleRule(':root', ['--t1', '--t2', '--t3', '--t4', '--t5'])],
    };

    const result = collectTokenNames([sheet], 3);
    expect(result).toEqual({ names: ['--t1', '--t2', '--t3'], capped: true });
  });
});

describe('resolveTokens (FR-2·E-2)', () => {
  it('빈 해석값 토큰은 제외하고 나머지를 분류해 돌려준다', () => {
    const map: Record<string, string> = {
      '--color-primary': ' #3b82f6 ',
      '--space-4': '16px',
      '--weight-bold': '600',
      '--dark-only': '   ',
    };
    const fakeEl = {} as Element;
    const resolved = resolveTokens(fakeEl, Object.keys(map), {
      getComputedStyle: () => ({ getPropertyValue: (prop: string) => map[prop] ?? '' }),
      supports: mockSupports,
    });
    expect(resolved).toEqual([
      { name: '--color-primary', value: '#3b82f6', kind: 'color' },
      { name: '--space-4', value: '16px', kind: 'length' },
      { name: '--weight-bold', value: '600', kind: 'other' },
    ]);
  });
});
