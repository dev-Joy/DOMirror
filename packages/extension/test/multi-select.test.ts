import { describe, expect, it } from 'vitest';
import {
  canSelectMatching,
  emptySelection,
  matchKey,
  MAX_MULTI_SELECT,
  pruneSelection,
  replaceSelection,
  singleSelection,
  toggleSelection,
} from '../src/multi-select.js';

describe('multi-select: 선택 집합 상태 전이 (AC-1)', () => {
  it('빈 집합에서 첫 토글 시 기준(anchor)과 항목을 설정한다', () => {
    const empty = emptySelection<string>();
    expect(empty).toEqual({ anchor: null, items: [] });

    const res = toggleSelection(empty, 'a');
    expect(res).toEqual({ kind: 'ok', selection: { anchor: 'a', items: ['a'] } });
  });

  it('추가 토글은 기존 기준을 유지하고 추가 순서로 쌓이며, 재토글 시 제거한다', () => {
    let sel = singleSelection('a');
    let res = toggleSelection(sel, 'b');
    expect(res.kind).toBe('ok');
    sel = res.selection;
    expect(sel).toEqual({ anchor: 'a', items: ['a', 'b'] });

    res = toggleSelection(sel, 'c');
    sel = res.selection;
    expect(sel).toEqual({ anchor: 'a', items: ['a', 'b', 'c'] });

    // 비기준 요소 제거: 기준 유지
    res = toggleSelection(sel, 'b');
    sel = res.selection;
    expect(sel).toEqual({ anchor: 'a', items: ['a', 'c'] });
  });

  it('기준 요소를 제거하면 남은 요소 중 첫 번째가 기준을 승계하고, 모두 제거하면 null이 된다', () => {
    let sel = singleSelection('a');
    sel = toggleSelection(sel, 'b').selection;
    sel = toggleSelection(sel, 'c').selection;

    sel = toggleSelection(sel, 'a').selection;
    expect(sel).toEqual({ anchor: 'b', items: ['b', 'c'] });

    sel = toggleSelection(sel, 'b').selection;
    expect(sel).toEqual({ anchor: 'c', items: ['c'] });

    sel = toggleSelection(sel, 'c').selection;
    expect(sel).toEqual({ anchor: null, items: [] });
  });

  it('상한(50) 도달 후 새 요소 추가 시 kind: limit을 반환하고 집합을 바꾸지 않는다', () => {
    expect(MAX_MULTI_SELECT).toBe(50);
    let sel = emptySelection<number>();
    for (let i = 0; i < MAX_MULTI_SELECT; i += 1) {
      const r = toggleSelection(sel, i);
      expect(r.kind).toBe('ok');
      sel = r.selection;
    }
    expect(sel.items).toHaveLength(MAX_MULTI_SELECT);

    const over = toggleSelection(sel, 999);
    expect(over.kind).toBe('limit');
    expect(over.selection).toBe(sel);

    // 상한 상태에서도 기존 요소 제거는 허용된다
    const removed = toggleSelection(sel, 0);
    expect(removed.kind).toBe('ok');
    expect(removed.selection.items).toHaveLength(MAX_MULTI_SELECT - 1);
    expect(removed.selection.anchor).toBe(1);
  });

  it('replaceSelection은 중복을 제거하고 anchor가 빠졌으면 맨 앞에 넣는다', () => {
    const { selection, total } = replaceSelection('x', ['a', 'b', 'a', 'c']);
    expect(total).toBe(4);
    expect(selection).toEqual({ anchor: 'x', items: ['x', 'a', 'b', 'c'] });
  });

  it('replaceSelection은 상한(50)을 넘으면 50개로 절단하고 total을 반환하며 anchor를 보장한다', () => {
    const items = Array.from({ length: 65 }, (_, i) => `item-${i}`);
    // anchor가 앞쪽에 있는 경우
    const front = replaceSelection('item-2', items);
    expect(front.total).toBe(65);
    expect(front.selection.anchor).toBe('item-2');
    expect(front.selection.items).toHaveLength(MAX_MULTI_SELECT);
    expect(front.selection.items[0]).toBe('item-0');
    expect(front.selection.items).toContain('item-2');

    // anchor가 상한 뒤쪽에 있는 경우에도 anchor 포함 보장
    const back = replaceSelection('item-60', items);
    expect(back.total).toBe(65);
    expect(back.selection.anchor).toBe('item-60');
    expect(back.selection.items).toHaveLength(MAX_MULTI_SELECT);
    expect(back.selection.items[MAX_MULTI_SELECT - 1]).toBe('item-60');
    expect(back.selection.items[0]).toBe('item-0');
  });

  it('pruneSelection은 변동이 없으면 원래 참조를 반환하고, 분리된 요소 제거 시 기준을 승계한다', () => {
    const sel = { anchor: 'a', items: ['a', 'b', 'c'] };
    expect(pruneSelection(sel, () => true)).toBe(sel);

    const prunedKeepAnchor = pruneSelection(sel, (x) => x !== 'b');
    expect(prunedKeepAnchor).toEqual({ anchor: 'a', items: ['a', 'c'] });

    const prunedDropAnchor = pruneSelection(sel, (x) => x !== 'a');
    expect(prunedDropAnchor).toEqual({ anchor: 'b', items: ['b', 'c'] });

    const prunedAll = pruneSelection(sel, () => false);
    expect(prunedAll).toEqual({ anchor: null, items: [] });
  });
});

describe('multi-select: matchKey · canSelectMatching (AC-2·E-9)', () => {
  it('data-domirror 값이 있으면 태그·클래스와 무관하게 같은 키를 만든다', () => {
    expect(matchKey('LI', ['item', 'active'], 'src/List.tsx:12:5')).toBe('src:src/List.tsx:12:5');
    expect(matchKey('DIV', [], '  src/List.tsx:12:5  ')).toBe('src:src/List.tsx:12:5');
    expect(matchKey('LI', ['item'], 'src/List.tsx:12:5')).not.toBe(matchKey('LI', ['item'], 'src/List.tsx:20:5'));
  });

  it('data-domirror 값이 없으면 대소문자 무관 태그명 + 순서 무관 클래스 집합으로 키를 만든다', () => {
    expect(matchKey('LI', ['card', 'active'], null)).toBe(matchKey('li', ['active', 'card', 'card', '  '], ''));
    expect(matchKey('LI', ['card', 'active'], null)).not.toBe(matchKey('LI', ['card'], null));
    expect(matchKey('LI', ['card'], null)).not.toBe(matchKey('DIV', ['card'], null));
  });

  it('canSelectMatching은 소스 속성도 클래스도 없으면 false를 반환한다 (E-9)', () => {
    expect(canSelectMatching([], null)).toBe(false);
    expect(canSelectMatching(['', '  '], '   ')).toBe(false);
    expect(canSelectMatching(['card'], null)).toBe(true);
    expect(canSelectMatching([], 'src/App.tsx:10:3')).toBe(true);
  });
});
