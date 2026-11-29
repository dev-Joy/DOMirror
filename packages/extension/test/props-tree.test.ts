import { describe, expect, it, vi } from 'vitest';
import { PROPS_MASK } from '../src/props-summary.js';
import {
  buildPropsTree,
  diffPropsTreePaths,
  extractStyleWhitelistProps,
  isPropsTreeNode,
  sanitizeStyleWhitelistProps,
  STYLE_PROP_VALUE_MAX,
  TREE_ARRAY_MAX,
  TREE_DEPTH_MAX,
  TREE_NODES_MAX,
  TREE_OBJECT_KEYS_MAX,
  TREE_STRING_MAX,
  type PropsTreeNode,
} from '../src/props-tree.js';

function countNodes(node: PropsTreeNode): number {
  let total = 1;
  if (node.entries) {
    for (const entry of node.entries) total += countNodes(entry.node);
  }
  return total;
}

describe('buildPropsTree', () => {
  it('객체가 아닌 입력은 undefined를 반환한다', () => {
    expect(buildPropsTree(null)).toBeUndefined();
    expect(buildPropsTree(undefined)).toBeUndefined();
    expect(buildPropsTree('str')).toBeUndefined();
    expect(buildPropsTree(42)).toBeUndefined();
  });

  it('중첩 객체·배열·원시·함수·React 요소·DOM 노드를 직렬화하고 structuredClone을 통과한다', () => {
    function onClick() {}
    const props = {
      title: '카드',
      count: 3,
      active: true,
      empty: null,
      missing: undefined,
      big: 10n,
      sym: Symbol('id'),
      onClick,
      nested: { a: [1, 'two', { deep: true }] },
      child: { $$typeof: Symbol.for('react.transitional.element'), type: 'span', props: {} },
      anchor: { nodeType: 1, nodeName: 'DIV' },
    };

    const tree = buildPropsTree(props);
    expect(tree).toBeDefined();
    expect(() => structuredClone(tree)).not.toThrow();
    expect(isPropsTreeNode(tree)).toBe(true);

    const byKey = new Map(tree?.entries?.map((e) => [e.key, e.node]));
    expect(byKey.get('title')).toEqual({ kind: 'string', preview: '"카드"' });
    expect(byKey.get('count')).toEqual({ kind: 'number', preview: '3' });
    expect(byKey.get('active')).toEqual({ kind: 'boolean', preview: 'true' });
    expect(byKey.get('empty')).toEqual({ kind: 'null', preview: 'null' });
    expect(byKey.get('missing')).toEqual({ kind: 'undefined', preview: 'undefined' });
    expect(byKey.get('big')).toEqual({ kind: 'bigint', preview: '10n' });
    expect(byKey.get('sym')).toEqual({ kind: 'symbol', preview: 'Symbol(id)' });
    expect(byKey.get('onClick')).toEqual({ kind: 'function', preview: 'ƒ onClick' });
    expect(byKey.get('child')).toEqual({ kind: 'element', preview: '<span>' });
    expect(byKey.get('anchor')).toEqual({ kind: 'dom', preview: '[Node div]' });
    expect(byKey.get('nested')?.kind).toBe('object');
    expect(byKey.get('nested')?.entries?.[0].node.kind).toBe('array');
  });

  it('깊이 상한(4), 배열 상한(20), 객체 키 상한(50), 문자열 상한(120), 총 노드 상한(200)을 지킨다', () => {
    // 깊이 상한: 루트(0) -> d1(1) -> d2(2) -> d3(3) -> d4(4) -> d5(5: truncated)
    const deep = { d1: { d2: { d3: { d4: { d5: { leaf: 1 } } } } } };
    const deepTree = buildPropsTree(deep);
    let cursor = deepTree;
    for (let i = 1; i <= TREE_DEPTH_MAX + 1; i += 1) {
      cursor = cursor?.entries?.[0].node;
    }
    expect(cursor).toEqual({ kind: 'truncated', preview: '{…}' });

    // 배열 상한
    const arrTree = buildPropsTree({ items: Array.from({ length: TREE_ARRAY_MAX + 7 }, (_, i) => i) });
    const itemsNode = arrTree?.entries?.[0].node;
    expect(itemsNode?.entries).toHaveLength(TREE_ARRAY_MAX);
    expect(itemsNode?.truncatedCount).toBe(7);

    // 객체 키 상한
    const manyKeys: Record<string, number> = {};
    for (let i = 0; i < TREE_OBJECT_KEYS_MAX + 12; i += 1) manyKeys[`k${i}`] = i;
    const objTree = buildPropsTree(manyKeys);
    expect(objTree?.entries).toHaveLength(TREE_OBJECT_KEYS_MAX);
    expect(objTree?.truncatedCount).toBe(12);

    // 단일 문자열 상한
    const longStr = 'a'.repeat(TREE_STRING_MAX + 30);
    const strTree = buildPropsTree({ text: longStr });
    expect(strTree?.entries?.[0].node.preview).toBe(JSON.stringify(`${'a'.repeat(TREE_STRING_MAX)}…`));

    // 총 노드 상한(200)
    const wide: Record<string, number[]> = {};
    for (let i = 0; i < 25; i += 1) {
      wide[`g${i}`] = Array.from({ length: 15 }, (_, j) => j);
    }
    const wideTree = buildPropsTree(wide)!;
    expect(countNodes(wideTree)).toBeLessThanOrEqual(TREE_NODES_MAX);
  });

  it('순환 참조와 Object.keys / getter 예외를 안전하게 격리한다', () => {
    const self: Record<string, unknown> = { name: 'loop' };
    self.self = self;
    const circularTree = buildPropsTree(self);
    expect(circularTree?.entries?.find((e) => e.key === 'self')?.node).toEqual({
      kind: 'circular',
      preview: '[Circular]',
    });

    const throwingGetter = {};
    Object.defineProperty(throwingGetter, 'boom', {
      enumerable: true,
      get() {
        throw new Error('getter fail');
      },
    });
    const getterTree = buildPropsTree(throwingGetter);
    expect(getterTree?.entries?.[0]).toEqual({ key: 'boom', node: { kind: 'error', preview: '[Error]' } });

    const proxyThrowKeys = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('keys fail');
        },
      },
    );
    expect(buildPropsTree(proxyThrowKeys)).toEqual({ kind: 'error', preview: '[Error]' });
  });

  it('깊이 0~4의 모든 민감 키에서 getter를 호출하지 않고 마스킹한다', () => {
    const spies = [vi.fn(() => 's0'), vi.fn(() => 's1'), vi.fn(() => 's2'), vi.fn(() => 's3'), vi.fn(() => 's4')];

    const level4: Record<string, unknown> = {};
    Object.defineProperty(level4, 'authHeader', { enumerable: true, get: spies[4] });

    const level3: Record<string, unknown> = { l4: level4 };
    Object.defineProperty(level3, 'apiKey', { enumerable: true, get: spies[3] });

    const level2: Record<string, unknown> = { l3: level3 };
    Object.defineProperty(level2, 'secret', { enumerable: true, get: spies[2] });

    const level1: Record<string, unknown> = { l2: level2 };
    Object.defineProperty(level1, 'password', { enumerable: true, get: spies[1] });

    const root: Record<string, unknown> = { l1: level1 };
    Object.defineProperty(root, 'token', { enumerable: true, get: spies[0] });

    const tree = buildPropsTree(root);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();

    const json = JSON.stringify(tree);
    expect(json).not.toContain('s0');
    expect(json).not.toContain('s1');
    expect(json).not.toContain('s2');
    expect(json).not.toContain('s3');
    expect(json).not.toContain('s4');

    expect(tree?.entries?.find((e) => e.key === 'token')?.node).toEqual({ kind: 'masked', preview: PROPS_MASK });
    const l1Node = tree?.entries?.find((e) => e.key === 'l1')?.node;
    expect(l1Node?.entries?.find((e) => e.key === 'password')?.node).toEqual({ kind: 'masked', preview: PROPS_MASK });
    const l2Node = l1Node?.entries?.find((e) => e.key === 'l2')?.node;
    expect(l2Node?.entries?.find((e) => e.key === 'secret')?.node).toEqual({ kind: 'masked', preview: PROPS_MASK });
    const l3Node = l2Node?.entries?.find((e) => e.key === 'l3')?.node;
    expect(l3Node?.entries?.find((e) => e.key === 'apiKey')?.node).toEqual({ kind: 'masked', preview: PROPS_MASK });
    const l4Node = l3Node?.entries?.find((e) => e.key === 'l4')?.node;
    expect(l4Node?.entries?.find((e) => e.key === 'authHeader')?.node).toEqual({
      kind: 'masked',
      preview: PROPS_MASK,
    });
  });

  it('장문 키·초대형 bigint·장문 symbol·제어문자 확장 문자열을 안전 절단해 isPropsTreeNode를 통과한다', () => {
    const longKey = 'k'.repeat(300);
    const props: Record<string, unknown> = {
      [longKey]: 'ok',
      hugeBigInt: 10n ** 600n,
      longSymbol: Symbol('s'.repeat(600)),
      controlChars: '\x00'.repeat(100),
    };

    const tree = buildPropsTree(props);
    expect(tree).toBeDefined();
    expect(isPropsTreeNode(tree)).toBe(true);

    const clippedKeyEntry = tree?.entries?.find((e) => e.key.startsWith('k'));
    expect(clippedKeyEntry?.key).toHaveLength(256);
    expect(clippedKeyEntry?.key.endsWith('…')).toBe(true);
    expect(clippedKeyEntry?.node).toEqual({ kind: 'string', preview: '"ok"' });

    const byKey = new Map(tree?.entries?.map((e) => [e.key, e.node]));
    for (const k of ['hugeBigInt', 'longSymbol', 'controlChars']) {
      const preview = byKey.get(k)?.preview;
      expect(preview).toBeDefined();
      expect(preview).toHaveLength(512);
      expect(preview?.endsWith('…')).toBe(true);
    }
  });
});

describe('extractStyleWhitelistProps', () => {
  it('variant·size·className 3키만 추출하고 number·boolean을 문자열화한다', () => {
    expect(
      extractStyleWhitelistProps({
        variant: 'primary',
        size: 16,
        className: '  btn\nbtn-lg  ',
        apiToken: 'secret',
        disabled: true,
      }),
    ).toEqual({
      variant: 'primary',
      size: '16',
      className: 'btn btn-lg',
    });

    expect(extractStyleWhitelistProps({ variant: true })).toEqual({ variant: 'true' });
  });

  it('객체·함수·null·undefined·빈 문자열을 제외하고 3키 모두 부재 시 undefined를 반환한다', () => {
    expect(
      extractStyleWhitelistProps({
        variant: { a: 1 },
        size: () => 'lg',
        className: '   ',
      }),
    ).toBeUndefined();
    expect(extractStyleWhitelistProps({ variant: null, size: undefined, other: 'x' })).toBeUndefined();
    expect(extractStyleWhitelistProps(null)).toBeUndefined();
  });

  it('200자 초과 문자열은 199자 + … 로 절단한다', () => {
    const out = extractStyleWhitelistProps({ className: 'c'.repeat(STYLE_PROP_VALUE_MAX + 10) });
    expect(out?.className).toHaveLength(STYLE_PROP_VALUE_MAX);
    expect(out?.className?.endsWith('…')).toBe(true);
  });
});

describe('isPropsTreeNode / sanitizeStyleWhitelistProps / diffPropsTreePaths', () => {
  it('isPropsTreeNode는 유효한 트리만 통과시키고 비정상 구조를 거부한다', () => {
    const valid = buildPropsTree({ variant: 'primary', nested: { count: 1 } });
    expect(isPropsTreeNode(valid)).toBe(true);
    expect(isPropsTreeNode(null)).toBe(false);
    expect(isPropsTreeNode({ kind: 'unknown', preview: 'x' })).toBe(false);
    expect(isPropsTreeNode({ kind: 'string', preview: 123 })).toBe(false);
    expect(isPropsTreeNode({ kind: 'object', preview: '{}', truncatedCount: 0 })).toBe(false);
    expect(isPropsTreeNode({ kind: 'object', preview: '{}', entries: 'not-array' })).toBe(false);
  });

  it('sanitizeStyleWhitelistProps는 화이트리스트 3키만 정제하고 비정상 값은 undefined를 반환한다', () => {
    expect(sanitizeStyleWhitelistProps({ variant: 'primary', extra: 'drop' })).toEqual({ variant: 'primary' });
    expect(sanitizeStyleWhitelistProps({})).toBeUndefined();
    expect(sanitizeStyleWhitelistProps({ variant: '' })).toBeUndefined();
    expect(sanitizeStyleWhitelistProps({ className: 'x'.repeat(STYLE_PROP_VALUE_MAX + 1) })).toBeUndefined();
    expect(sanitizeStyleWhitelistProps({ size: 12 })).toBeUndefined();
    expect(sanitizeStyleWhitelistProps(['variant'])).toBeUndefined();
  });

  it('diffPropsTreePaths는 변경되거나 새로 추가된 경로만 반환한다', () => {
    const prev = buildPropsTree({ variant: 'primary', nested: { count: 1, label: 'a' } });
    const next = buildPropsTree({ variant: 'secondary', nested: { count: 2, label: 'a' }, added: true });

    expect(diffPropsTreePaths(undefined, next).size).toBe(0);
    expect(diffPropsTreePaths(prev, undefined).size).toBe(0);

    const diff = diffPropsTreePaths(prev, next);
    expect([...diff].sort()).toEqual(['added', 'nested.count', 'variant']);
  });
});
