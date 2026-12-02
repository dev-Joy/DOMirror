import { describe, expect, it } from 'vitest';
import {
  buildDomPath,
  buildLayerTree,
  CAMERA_PRESETS,
  clampCamera,
  DEFAULT_CAMERA,
  DRAG_THRESHOLD_PX,
  getRelatedLayerIds,
  isLayerSnapshot,
  isRectInViewport,
  MAX_LAYERS,
  normalizeLayers,
  normalizeLayerSnapshot,
  resolveDomPath,
  sameDomPath,
  type DomPathNode,
  type LayerNode,
  type LayerSnapshot,
  type RawLayerInput,
} from '../src/layer-model.js';

interface FakeNode extends DomPathNode {
  name: string;
  parentElement: FakeNode | null;
  children: FakeNode[];
}

function makeNode(name: string, children: FakeNode[] = []): FakeNode {
  const node: FakeNode = { name, parentElement: null, children };
  for (const child of children) child.parentElement = node;
  return node;
}

describe('clampCamera', () => {
  it('부분 입력을 base와 병합하고 허용 범위로 클램핑한다', () => {
    expect(clampCamera({})).toEqual(DEFAULT_CAMERA);
    expect(clampCamera({ rotateX: 120, rotateY: -250, scale: 5, spacing: 120 })).toEqual({
      rotateX: 85,
      rotateY: -180,
      scale: 2.5,
      spacing: 80,
    });
    expect(clampCamera({ rotateX: -120, rotateY: 250, scale: 0.05, spacing: -10 })).toEqual({
      rotateX: -85,
      rotateY: 180,
      scale: 0.3,
      spacing: 0,
    });
  });

  it('NaN·Infinity 입력은 base 값으로 방어한다', () => {
    const base = { rotateX: 40, rotateY: -10, scale: 1.2, spacing: 30 };
    expect(clampCamera({ rotateX: Number.NaN, rotateY: Number.POSITIVE_INFINITY, scale: Number.NEGATIVE_INFINITY, spacing: Number.NaN }, base)).toEqual(
      base,
    );
  });

  it('DRAG_THRESHOLD_PX와 MAX_LAYERS 기본 상수가 명세와 일치한다', () => {
    expect(DRAG_THRESHOLD_PX).toBe(4);
    expect(MAX_LAYERS).toBe(150);
    expect(DEFAULT_CAMERA).toEqual({ rotateX: 55, rotateY: -25, scale: 0.85, spacing: 24 });
  });
});

describe('isRectInViewport', () => {
  const viewport = { width: 1280, height: 720 };

  it('뷰포트와 교차하고 크기가 양수인 사각형만 true다', () => {
    expect(isRectInViewport({ x: 10, y: 20, width: 100, height: 50 }, viewport)).toBe(true);
    expect(isRectInViewport({ x: -50, y: 10, width: 100, height: 50 }, viewport)).toBe(true);
    expect(isRectInViewport({ x: 1279, y: 719, width: 10, height: 10 }, viewport)).toBe(true);
  });

  it('크기가 0 이하이거나 뷰포트 밖·비유한 값이면 false다', () => {
    expect(isRectInViewport({ x: 10, y: 10, width: 0, height: 50 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: 10, y: 10, width: 50, height: -5 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: -100, y: 10, width: 100, height: 50 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: 1280, y: 10, width: 100, height: 50 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: 10, y: 720, width: 100, height: 50 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: Number.NaN, y: 10, width: 100, height: 50 }, viewport)).toBe(false);
    expect(isRectInViewport({ x: 10, y: 10, width: 100, height: 50 }, { width: 0, height: 720 })).toBe(false);
  });
});

describe('normalizeLayers', () => {
  const viewport = { width: 1000, height: 800 };

  it('비가시·잘못된 domPath를 제외하고 0-based 깊이 정규화 및 L-idx ID를 부여한다', () => {
    const raw: RawLayerInput[] = [
      { name: 'Hidden', depth: 2, rect: { x: 0, y: 0, width: 0, height: 10 }, domPath: [1, 0], isReact: true },
      { name: 'RootOnly', depth: 2, rect: { x: 0, y: 0, width: 10, height: 10 }, domPath: [], isReact: true },
      { name: 'BadPath', depth: 2, rect: { x: 0, y: 0, width: 10, height: 10 }, domPath: [1, -1], isReact: true },
      { name: 'Child', depth: 5, rect: { x: 10, y: 10, width: 50, height: 50 }, domPath: [1, 0, 0], isReact: true, file: 'src/Child.tsx' },
      { name: 'App', depth: 3, rect: { x: 0, y: 0, width: 200, height: 200 }, domPath: [1, 0], isReact: true },
      { name: 'Wrapper', depth: 4, rect: { x: 0, y: 0, width: 200, height: 200 }, domPath: [1, 0], isReact: true },
    ];

    const { layers, truncated } = normalizeLayers(raw, viewport);
    expect(truncated).toBe(false);
    expect(layers).toHaveLength(3);
    // 동일 domPath 래퍼 중첩도 보존된다.
    expect(layers.map((l) => [l.id, l.name, l.depth, l.domPath])).toEqual([
      ['L-0', 'App', 0, [1, 0]],
      ['L-1', 'Wrapper', 1, [1, 0]],
      ['L-2', 'Child', 2, [1, 0, 0]],
    ]);
    expect(layers[2].file).toBe('src/Child.tsx');
    expect(layers[0].file).toBeUndefined();
  });

  it('maxLayers 초과 시 깊이 오름차순·면적 내림차순 상위 항목만 남기고 truncated=true를 설정한다', () => {
    const raw: RawLayerInput[] = [
      { name: 'SmallD1', depth: 1, rect: { x: 0, y: 0, width: 20, height: 20 }, domPath: [1, 0], isReact: true },
      { name: 'BigD1', depth: 1, rect: { x: 0, y: 0, width: 100, height: 100 }, domPath: [1, 1], isReact: true },
      { name: 'HugeD2', depth: 2, rect: { x: 0, y: 0, width: 500, height: 500 }, domPath: [1, 2], isReact: true },
      { name: 'RootD0', depth: 0, rect: { x: 0, y: 0, width: 50, height: 50 }, domPath: [1], isReact: true },
    ];

    const { layers, truncated } = normalizeLayers(raw, viewport, 2);
    expect(truncated).toBe(true);
    expect(layers.map((l) => l.name)).toEqual(['RootD0', 'BigD1']);
  });

  it('hitVisitLimit=true이면 개수가 상한 이하라도 truncated=true를 유지한다', () => {
    const { layers, truncated } = normalizeLayers([], viewport, MAX_LAYERS, true);
    expect(layers).toEqual([]);
    expect(truncated).toBe(true);
  });

  it('중간 부모가 뷰포트 필터링이나 상한 절단으로 탈락하면 가장 가까운 생존 조상으로 re-parent한다', () => {
    const raw: RawLayerInput[] = [
      { name: 'Root', depth: 0, rect: { x: 0, y: 0, width: 500, height: 500 }, domPath: [1, 0], isReact: true, parentIndex: null },
      { name: 'OffscreenParent', depth: 1, rect: { x: -500, y: 0, width: 100, height: 100 }, domPath: [1, 0, 0], isReact: true, parentIndex: 0 },
      { name: 'ChildOfOffscreen', depth: 2, rect: { x: 10, y: 10, width: 80, height: 80 }, domPath: [1, 0, 0, 0], isReact: true, parentIndex: 1 },
      { name: 'OrphanOutOfRange', depth: 1, rect: { x: 20, y: 20, width: 60, height: 60 }, domPath: [1, 1], isReact: true, parentIndex: 99 },
    ];

    const { layers } = normalizeLayers(raw, viewport);
    const byName = new Map(layers.map((l) => [l.name, l]));
    expect(byName.get('Root')?.parentId).toBeNull();
    expect(byName.get('ChildOfOffscreen')?.parentId).toBe(byName.get('Root')?.id);
    expect(byName.get('OrphanOutOfRange')?.parentId).toBeNull();
  });

  it('순환 parentIndex 참조를 무한 루프 없이 null로 안전하게 방어한다', () => {
    const raw: RawLayerInput[] = [
      { name: 'DroppedA', depth: 0, rect: { x: -200, y: 0, width: 50, height: 50 }, domPath: [1, 0], isReact: true, parentIndex: 1 },
      { name: 'DroppedB', depth: 1, rect: { x: -200, y: 0, width: 50, height: 50 }, domPath: [1, 1], isReact: true, parentIndex: 0 },
      { name: 'Survivor', depth: 2, rect: { x: 10, y: 10, width: 50, height: 50 }, domPath: [1, 2], isReact: true, parentIndex: 0 },
    ];

    const { layers } = normalizeLayers(raw, viewport);
    expect(layers).toHaveLength(1);
    expect(layers[0].parentId).toBeNull();
  });
});

describe('buildDomPath / resolveDomPath / sameDomPath', () => {
  const leaf = makeNode('span');
  const section = makeNode('section', [makeNode('h1'), leaf]);
  const body = makeNode('body', [section]);
  const root = makeNode('html', [makeNode('head'), body]);

  it('루트 기준 경로를 생성하고 동일 노드로 역조회한다', () => {
    const path = buildDomPath(leaf, root);
    expect(path).toEqual([1, 0, 1]);
    expect(resolveDomPath(root, path ?? [])).toBe(leaf);
    expect(buildDomPath(root, root)).toEqual([]);
    expect(resolveDomPath(root, [])).toBe(root);
  });

  it('분리된 노드·범위 밖 인덱스·순환 참조는 null을 반환한다', () => {
    const detached = makeNode('div');
    expect(buildDomPath(detached, root)).toBeNull();
    expect(buildDomPath(null, root)).toBeNull();
    expect(resolveDomPath(root, [1, 5])).toBeNull();
    expect(resolveDomPath(root, [-1])).toBeNull();
    expect(resolveDomPath(root, [1.5])).toBeNull();
    expect(resolveDomPath(null, [0])).toBeNull();

    const a = makeNode('a');
    const b = makeNode('b', [a]);
    a.children.push(b);
    b.parentElement = a;
    expect(buildDomPath(a, root)).toBeNull();
  });

  it('sameDomPath는 길이와 모든 인덱스가 일치할 때만 true다', () => {
    expect(sameDomPath([1, 0, 1], [1, 0, 1])).toBe(true);
    expect(sameDomPath([1, 0], [1, 0, 1])).toBe(false);
    expect(sameDomPath([1, 0], [1, 1])).toBe(false);
    expect(sameDomPath(null, [1, 0])).toBe(false);
    expect(sameDomPath([1, 0], null)).toBe(false);
  });
});

describe('isLayerSnapshot', () => {
  const valid: LayerSnapshot = {
    mode: 'react-fiber',
    viewport: { width: 1280, height: 720 },
    truncated: false,
    layers: [
      {
        id: 'L-0',
        name: 'App',
        depth: 0,
        rect: { x: 0, y: 0, width: 1280, height: 720 },
        domPath: [1, 0],
        isReact: true,
        file: 'src/App.tsx',
      },
    ],
  };

  it('정상 스냅샷을 통과시킨다', () => {
    expect(isLayerSnapshot(valid)).toBe(true);
    expect(isLayerSnapshot({ ...valid, mode: 'dom-fallback', layers: [] })).toBe(true);
  });

  it('필드 타입·상한·경로가 잘못된 위조 스냅샷은 거부한다', () => {
    expect(isLayerSnapshot(null)).toBe(false);
    expect(isLayerSnapshot({ ...valid, mode: 'unknown' })).toBe(false);
    expect(isLayerSnapshot({ ...valid, truncated: 'no' })).toBe(false);
    expect(isLayerSnapshot({ ...valid, viewport: { width: -1, height: 100 } })).toBe(false);
    expect(isLayerSnapshot({ ...valid, viewport: { width: Number.NaN, height: 100 } })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: Array.from({ length: MAX_LAYERS + 1 }, () => valid.layers[0]) })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], id: '' }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], name: '' }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], depth: -1 }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], depth: 1.5 }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], rect: { x: 0, y: 0, width: 0, height: 10 } }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], domPath: [] }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], domPath: [1, -2] }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], file: '' }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], isReact: 'yes' }] })).toBe(false);
  });

  it('parentId는 undefined·null·비어 있지 않은 문자열만 허용하고 그 외는 거부한다', () => {
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: undefined }] })).toBe(true);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: null }] })).toBe(true);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: 'L-0' }] })).toBe(true);

    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: '' }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: 123 }] })).toBe(false);
    expect(isLayerSnapshot({ ...valid, layers: [{ ...valid.layers[0], parentId: {} }] })).toBe(false);
  });
});

describe('normalizeLayerSnapshot (INT-017 AC-8)', () => {
  const baseLayer = {
    id: 'L-0',
    name: 'Card',
    depth: 0,
    rect: { x: 0, y: 0, width: 200, height: 100 },
    domPath: [1, 0],
    isReact: true,
  };

  it('각 layer.file 절대경로를 /src/ 휴리스틱과 root 덮어쓰기로 정규화하고 file: undefined는 보존한다', () => {
    const snapshot: LayerSnapshot = {
      mode: 'react-fiber',
      viewport: { width: 1280, height: 720 },
      truncated: false,
      layers: [
        { ...baseLayer, id: 'L-0', file: '/Users/dev/project/src/Card.tsx' },
        { ...baseLayer, id: 'L-1', name: 'Home', file: '/Users/dev/project/pages/Home.tsx' },
        { ...baseLayer, id: 'L-2', name: 'NoFile' },
      ],
    };

    const defaultNorm = normalizeLayerSnapshot(snapshot);
    expect(defaultNorm.layers[0].file).toBe('src/Card.tsx');
    expect(defaultNorm.layers[1].file).toBe('~/project/pages/Home.tsx');
    expect(defaultNorm.layers[2].file).toBeUndefined();
    expect(defaultNorm.layers[2]).not.toHaveProperty('file');

    const rootNorm = normalizeLayerSnapshot(snapshot, '/Users/dev/project');
    expect(rootNorm.layers[0].file).toBe('src/Card.tsx');
    expect(rootNorm.layers[1].file).toBe('pages/Home.tsx');
    expect(rootNorm.layers[2].file).toBeUndefined();
  });

  it('변경된 레이어가 없으면 입력 스냅샷 참조를 그대로 반환한다', () => {
    const snapshot: LayerSnapshot = {
      mode: 'react-fiber',
      viewport: { width: 1280, height: 720 },
      truncated: false,
      layers: [
        { ...baseLayer, id: 'L-0', file: 'src/Card.tsx' },
        { ...baseLayer, id: 'L-1', name: 'NoFile' },
      ],
    };
    expect(normalizeLayerSnapshot(snapshot)).toBe(snapshot);
  });
});

describe('CAMERA_PRESETS / buildLayerTree / getRelatedLayerIds', () => {
  const makeLayer = (id: string, name: string, depth: number, parentId?: string | null): LayerNode => ({
    id,
    name,
    depth,
    rect: { x: 0, y: 0, width: 100, height: 50 },
    domPath: [1, depth],
    isReact: true,
    ...(parentId !== undefined ? { parentId } : {}),
  });

  it('CAMERA_PRESETS는 4종 시점을 정의하고 clampCamera 허용 범위 안에 있다', () => {
    expect(CAMERA_PRESETS.map((p) => p.id)).toEqual(['isometric', 'front', 'top', 'side']);
    for (const preset of CAMERA_PRESETS) {
      const clamped = clampCamera({ ...preset.camera, spacing: DEFAULT_CAMERA.spacing });
      expect(clamped.rotateX).toBe(preset.camera.rotateX);
      expect(clamped.rotateY).toBe(preset.camera.rotateY);
      expect(clamped.scale).toBe(preset.camera.scale);
    }
  });

  it('buildLayerTree는 parentId 계층 트리를 구성하고 고아·undefined·중복 ID·순환 참조를 안전하게 처리한다', () => {
    const layers: LayerNode[] = [
      makeLayer('L-0', 'App', 0, null),
      makeLayer('L-1', 'Card', 1, 'L-0'),
      makeLayer('L-2', 'Button', 2, 'L-1'),
      makeLayer('L-3', 'LegacyNoParent', 0),
      makeLayer('L-4', 'Orphan', 1, 'L-999'),
      makeLayer('L-1', 'DuplicateId', 1, 'L-0'),
    ];

    const roots = buildLayerTree(layers);
    expect(roots.map((r) => r.layer.id)).toEqual(['L-0', 'L-3', 'L-4']);
    expect(roots[0].children.map((c) => c.layer.id)).toEqual(['L-1']);
    expect(roots[0].children[0].children.map((c) => c.layer.id)).toEqual(['L-2']);

    const cyclic: LayerNode[] = [
      makeLayer('A', 'A', 0, 'B'),
      makeLayer('B', 'B', 1, 'A'),
      makeLayer('C', 'C', 2, 'C'),
    ];
    const cyclicRoots = buildLayerTree(cyclic);
    expect(cyclicRoots.map((r) => r.layer.id)).toEqual(['A', 'B', 'C']);
  });

  it('getRelatedLayerIds는 대상 기준 조상·자손 집합을 반환하고 순환 참조에서 안전하게 종료한다', () => {
    const layers: LayerNode[] = [
      makeLayer('L-0', 'App', 0, null),
      makeLayer('L-1', 'Layout', 1, 'L-0'),
      makeLayer('L-2', 'Card', 2, 'L-1'),
      makeLayer('L-3', 'Button', 3, 'L-2'),
      makeLayer('L-4', 'Sidebar', 1, 'L-0'),
    ];

    const rel = getRelatedLayerIds(layers, 'L-2');
    expect(rel.targetId).toBe('L-2');
    expect([...rel.ancestorIds].sort()).toEqual(['L-0', 'L-1']);
    expect([...rel.descendantIds]).toEqual(['L-3']);

    const missing = getRelatedLayerIds(layers, 'L-404');
    expect(missing.ancestorIds.size).toBe(0);
    expect(missing.descendantIds.size).toBe(0);

    const cyclic: LayerNode[] = [
      makeLayer('A', 'A', 0, 'B'),
      makeLayer('B', 'B', 1, 'A'),
    ];
    const cyclicRel = getRelatedLayerIds(cyclic, 'A');
    expect([...cyclicRel.ancestorIds]).toEqual(['B']);
    expect([...cyclicRel.descendantIds]).toEqual(['B']);
  });
});
