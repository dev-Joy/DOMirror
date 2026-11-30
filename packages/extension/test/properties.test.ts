import { describe, expect, it } from 'vitest';
import {
  EDITABLE_PROPERTIES,
  PROPERTY_GROUP_LABELS,
  containerOf,
  hasColorPicker,
  type PropertyGroup,
} from '../src/properties.js';

const LAYOUT_NAMES = [
  'display',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'align-content',
  'grid-template-columns',
  'grid-template-rows',
  'row-gap',
  'column-gap',
];

const layout = EDITABLE_PROPERTIES.filter((p) => p.group === 'layout');

describe('containerOf', () => {
  it('flex·inline-flex는 flex, grid·inline-grid는 grid로 판정한다', () => {
    expect(containerOf('flex')).toBe('flex');
    expect(containerOf('inline-flex')).toBe('flex');
    expect(containerOf('grid')).toBe('grid');
    expect(containerOf('inline-grid')).toBe('grid');
  });

  it('그 밖의 display나 값 없음은 null을 돌려준다', () => {
    expect(containerOf('block')).toBeNull();
    expect(containerOf('')).toBeNull();
    expect(containerOf(undefined)).toBeNull();
  });
});

describe('레이아웃 속성 목록', () => {
  it('layout 그룹 항목이 정해진 순서로 배열 끝 10개에 놓인다', () => {
    expect(layout.map((p) => p.name)).toEqual(LAYOUT_NAMES);
    expect(EDITABLE_PROPERTIES.slice(-10).map((p) => p.name)).toEqual(LAYOUT_NAMES);
  });

  it('display는 항상 보이고 나머지는 해당 컨테이너에서만 보인다', () => {
    const containers = Object.fromEntries(layout.map((p) => [p.name, p.containers]));
    expect(containers['display']).toBeUndefined();
    expect(containers).toEqual({
      display: undefined,
      'flex-direction': ['flex'],
      'flex-wrap': ['flex'],
      'justify-content': ['flex', 'grid'],
      'align-items': ['flex', 'grid'],
      'align-content': ['flex', 'grid'],
      'grid-template-columns': ['grid'],
      'grid-template-rows': ['grid'],
      'row-gap': ['flex', 'grid'],
      'column-gap': ['flex', 'grid'],
    });
  });

  it('신규 항목에 단축 속성(gap·flex-flow·grid-template·place-*)은 없다', () => {
    for (const { name } of layout) {
      expect(['gap', 'flex-flow', 'grid-template']).not.toContain(name);
      expect(name.startsWith('place-')).toBe(false);
    }
  });
});

describe('테두리·모서리·효과 속성 정의', () => {
  const NEW_NAMES = [
    'border-width',
    'border-style',
    'border-color',
    'border-radius',
    'box-shadow',
    'opacity',
  ];

  it('3개 신규 그룹 라벨이 테두리·모서리·효과로 정의된다', () => {
    expect(PROPERTY_GROUP_LABELS.border).toBe('테두리');
    expect(PROPERTY_GROUP_LABELS.radius).toBe('모서리');
    expect(PROPERTY_GROUP_LABELS.effect).toBe('효과');
  });

  it('그룹별 속성 이름과 line-height~display 사이 배치 순서가 일치한다', () => {
    expect(EDITABLE_PROPERTIES.filter((p) => p.group === 'border').map((p) => p.name)).toEqual([
      'border-width',
      'border-style',
      'border-color',
    ]);
    expect(EDITABLE_PROPERTIES.filter((p) => p.group === 'radius').map((p) => p.name)).toEqual(['border-radius']);
    expect(EDITABLE_PROPERTIES.filter((p) => p.group === 'effect').map((p) => p.name)).toEqual([
      'box-shadow',
      'opacity',
    ]);

    const names = EDITABLE_PROPERTIES.map((p) => p.name);
    const lineHeightIdx = names.indexOf('line-height');
    const displayIdx = names.indexOf('display');
    expect(names.slice(lineHeightIdx + 1, displayIdx)).toEqual(NEW_NAMES);
  });

  it('border-style만 10개 키워드 options를 가지고 신규 6개 모두 containers가 없다', () => {
    const added = EDITABLE_PROPERTIES.filter((p) => NEW_NAMES.includes(p.name));
    expect(added).toHaveLength(6);
    for (const p of added) {
      expect(p.containers).toBeUndefined();
      if (p.name === 'border-style') {
        expect(p.options).toEqual([
          'none',
          'hidden',
          'solid',
          'dashed',
          'dotted',
          'double',
          'groove',
          'ridge',
          'inset',
          'outset',
        ]);
      } else {
        expect(p.options).toBeUndefined();
      }
    }
  });
});

describe('hasColorPicker', () => {
  it('color·background-color·border-color만 컬러 피커 대상으로 판정한다', () => {
    expect(EDITABLE_PROPERTIES.filter(hasColorPicker).map((p) => p.name)).toEqual([
      'color',
      'background-color',
      'border-color',
    ]);
  });
});

describe('그룹 연속성', () => {
  it('EDITABLE_PROPERTIES 순회 시 그룹 전환 후 이전 그룹이 재등장하지 않는다', () => {
    const seen = new Set<PropertyGroup>();
    let prev: PropertyGroup | null = null;
    for (const { group } of EDITABLE_PROPERTIES) {
      if (group !== prev) {
        expect(seen.has(group)).toBe(false);
        seen.add(group);
        prev = group;
      }
    }
  });
});
