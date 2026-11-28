import { describe, expect, it } from 'vitest';
import {
  buildComponentTree,
  findPrimaryHostElement,
  isComponentTreeSnapshot,
  resolveFiberHostForMark,
  type TreeDocumentLike,
  type TreeElementLike,
} from '../src/component-tree.js';
import type { DevtoolsHook } from '../src/devtools-hook.js';
import { HOST_COMPONENT, type FiberLike } from '../src/react-runtime.js';

const HOST_ROOT = 3;
const FUNCTION_COMPONENT = 0;
const FRAGMENT = 7;

interface FakeElement extends TreeElementLike {
  nodeType: number;
  tagName: string;
  isConnected: boolean;
  children: FakeElement[];
  [key: string]: unknown;
}

function makeEl(tagName: string, options: { isConnected?: boolean; children?: FakeElement[] } = {}): FakeElement {
  return {
    nodeType: 1,
    tagName,
    isConnected: options.isConnected ?? true,
    children: options.children ?? [],
  };
}

function makeDoc(bodyChildren: FakeElement[] = []): { doc: TreeDocumentLike; html: FakeElement; body: FakeElement } {
  const body = makeEl('BODY', { children: bodyChildren });
  const html = makeEl('HTML', { children: [body] });
  return { doc: { documentElement: html, body }, html, body };
}

function link(parent: FiberLike, children: FiberLike[]): FiberLike {
  if (children.length === 0) return parent;
  parent.child = children[0];
  for (let i = 0; i < children.length; i += 1) {
    children[i].return = parent;
    if (i + 1 < children.length) children[i].sibling = children[i + 1];
  }
  return parent;
}

function makeRoot(child: FiberLike): FiberLike {
  const root: FiberLike = { tag: HOST_ROOT, type: null };
  root.stateNode = { current: root };
  link(root, [child]);
  return root;
}

function makeHook(roots: FiberLike[]): DevtoolsHook {
  return {
    renderers: new Map([[1, {}]]),
    getFiberRoots: () => roots.map((current) => ({ current })),
  };
}

describe('buildComponentTree', () => {
  it('DevTools hook 루트를 우선 사용해 계층 순서·부모/자식 ID·반복 인스턴스 수를 생성한다', () => {
    function App() {}
    function Header() {}
    function Card() {}

    const headerEl = makeEl('HEADER');
    const card1El = makeEl('ARTICLE');
    const card2El = makeEl('ARTICLE');
    const mainEl = makeEl('MAIN', { children: [headerEl, card1El, card2El] });
    const { doc } = makeDoc([mainEl]);

    const headerFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Header };
    link(headerFiber, [{ tag: HOST_COMPONENT, type: 'header', stateNode: headerEl }]);

    const card1Fiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Card };
    link(card1Fiber, [{ tag: HOST_COMPONENT, type: 'article', stateNode: card1El }]);

    const card2Fiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Card };
    link(card2Fiber, [{ tag: HOST_COMPONENT, type: 'article', stateNode: card2El }]);

    const mainHost: FiberLike = { tag: HOST_COMPONENT, type: 'main', stateNode: mainEl };
    link(mainHost, [headerFiber, card1Fiber, card2Fiber]);

    const appFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: App };
    link(appFiber, [mainHost]);

    const root = makeRoot(appFiber);
    const { snapshot, fiberById } = buildComponentTree(doc, { hook: makeHook([root]) });

    expect(snapshot.supported).toBe(true);
    expect(snapshot.truncated).toBe(false);
    expect(snapshot.rootIds).toEqual(['n0']);
    expect(snapshot.nodes).toEqual([
      { id: 'n0', name: 'App', parentId: null, childrenIds: ['n1', 'n2', 'n3'], instanceCount: 1, hasDom: true },
      { id: 'n1', name: 'Header', parentId: 'n0', childrenIds: [], instanceCount: 1, hasDom: true },
      { id: 'n2', name: 'Card', parentId: 'n0', childrenIds: [], instanceCount: 2, hasDom: true },
      { id: 'n3', name: 'Card', parentId: 'n0', childrenIds: [], instanceCount: 2, hasDom: true },
    ]);
    expect(fiberById.get('n2')).toBe(card1Fiber);
    expect(fiberById.get('n3')).toBe(card2Fiber);
    expect(isComponentTreeSnapshot(snapshot)).toBe(true);
  });

  it('DevTools hook이 없으면 DOM __reactFiber$ 폴백으로 루트를 찾는다', () => {
    function App() {}
    const divEl = makeEl('DIV');
    const { doc } = makeDoc([divEl]);

    const hostFiber: FiberLike = { tag: HOST_COMPONENT, type: 'div', stateNode: divEl };
    const appFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: App };
    link(appFiber, [hostFiber]);
    makeRoot(appFiber);
    divEl['__reactFiber$test'] = hostFiber;

    const { snapshot } = buildComponentTree(doc);
    expect(snapshot.supported).toBe(true);
    expect(snapshot.nodes).toHaveLength(1);
    expect(snapshot.nodes[0].name).toBe('App');
  });

  it('React 루트가 없는 비-React 페이지에서는 supported: false를 반환한다', () => {
    const { doc } = makeDoc([makeEl('DIV')]);
    const { snapshot, fiberById } = buildComponentTree(doc);
    expect(snapshot).toEqual({
      supported: false,
      rootIds: [],
      nodes: [],
      selectedNodeId: null,
      truncated: false,
    });
    expect(fiberById.size).toBe(0);
  });

  it('null을 반환하는 컴포넌트는 hasDom: false이고 Fragment는 첫 연결 Host를 대표 요소로 선택한다', () => {
    function App() {}
    function Empty() {}
    function FragComp() {}

    const firstSpan = makeEl('SPAN');
    const secondSpan = makeEl('SPAN');
    const { doc } = makeDoc([firstSpan, secondSpan]);

    const emptyFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Empty };
    const fragHost1: FiberLike = { tag: HOST_COMPONENT, type: 'span', stateNode: firstSpan };
    const fragHost2: FiberLike = { tag: HOST_COMPONENT, type: 'span', stateNode: secondSpan };
    const fragNode: FiberLike = { tag: FRAGMENT, type: null };
    link(fragNode, [fragHost1, fragHost2]);
    const fragComp: FiberLike = { tag: FUNCTION_COMPONENT, type: FragComp };
    link(fragComp, [fragNode]);

    const appFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: App };
    link(appFiber, [emptyFiber, fragComp]);
    const root = makeRoot(appFiber);

    const { snapshot } = buildComponentTree(doc, { hook: makeHook([root]) });
    expect(snapshot.nodes.map((n) => ({ name: n.name, hasDom: n.hasDom }))).toEqual([
      { name: 'App', hasDom: true },
      { name: 'Empty', hasDom: false },
      { name: 'FragComp', hasDom: true },
    ]);
    expect(findPrimaryHostElement(emptyFiber, doc)).toBeNull();
    expect(findPrimaryHostElement(fragComp, doc)).toBe(firstSpan);
  });

  it('selectedElement를 직접 fiber 및 alternate 일치로 매칭해 selectedNodeId를 반환한다', () => {
    function App() {}
    function Button() {}

    const btnEl = makeEl('BUTTON');
    const { doc } = makeDoc([btnEl]);

    const btnHost: FiberLike = { tag: HOST_COMPONENT, type: 'button', stateNode: btnEl };
    const btnFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Button };
    link(btnFiber, [btnHost]);

    // DOM에 붙은 fiber가 이전 커밋(alternate)인 경우 시뮬레이션
    const staleBtnFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Button, alternate: btnFiber };
    const staleBtnHost: FiberLike = { tag: HOST_COMPONENT, type: 'button', stateNode: btnEl, return: staleBtnFiber };
    btnEl['__reactFiber$alt'] = staleBtnHost;

    const appFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: App };
    link(appFiber, [btnFiber]);
    const root = makeRoot(appFiber);

    const direct = buildComponentTree(doc, { hook: makeHook([root]), selectedElement: btnEl });
    expect(direct.snapshot.selectedNodeId).toBe('n1');

    // hook 없이 DOM 폴백으로도 alternate가 현재 커밋 트리의 btnFiber로 매칭된다
    staleBtnFiber.return = { tag: HOST_ROOT, type: null, stateNode: { current: root } };
    const viaAlternate = buildComponentTree(doc, { selectedElement: btnEl });
    expect(viaAlternate.snapshot.selectedNodeId).toBe('n1');
  });

  it('visitLimit 또는 maxNodes 상한에 도달하면 truncated: true로 안전 종료한다', () => {
    function App() {}
    function Item() {}

    const { doc } = makeDoc();
    const items: FiberLike[] = [];
    for (let i = 0; i < 5; i += 1) {
      items.push({ tag: FUNCTION_COMPONENT, type: Item });
    }
    const appFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: App };
    link(appFiber, items);
    const root = makeRoot(appFiber);

    const cappedByNodes = buildComponentTree(doc, { hook: makeHook([root]), maxNodes: 3 });
    expect(cappedByNodes.snapshot.truncated).toBe(true);
    expect(cappedByNodes.snapshot.nodes).toHaveLength(3);

    const cappedByVisits = buildComponentTree(doc, { hook: makeHook([root]), visitLimit: 2 });
    expect(cappedByVisits.snapshot.truncated).toBe(true);
    expect(cappedByVisits.snapshot.nodes.length).toBeLessThanOrEqual(2);
  });

  it('DOM 폴백 탐색 시 DOMIRROR-PANEL과 isExcluded 요소는 배제한다', () => {
    function PanelApp() {}
    const panelEl = makeEl('DOMIRROR-PANEL');
    const customEl = makeEl('DIV');
    const { doc } = makeDoc([panelEl, customEl]);

    const panelHost: FiberLike = { tag: HOST_COMPONENT, type: 'domirror-panel', stateNode: panelEl };
    const panelApp: FiberLike = { tag: FUNCTION_COMPONENT, type: PanelApp };
    link(panelApp, [panelHost]);
    makeRoot(panelApp);
    panelEl['__reactFiber$panel'] = panelHost;
    customEl['__reactFiber$custom'] = panelHost;

    const { snapshot } = buildComponentTree(doc, { isExcluded: (el) => el === customEl });
    expect(snapshot.supported).toBe(false);
  });
});

describe('resolveFiberHostForMark', () => {
  it('stale-snapshot·no-dom·disconnected·blocked 사유를 정확히 판정한다', () => {
    function Comp() {}
    const disconnectedEl = makeEl('DIV', { isConnected: false });
    const iframeEl = makeEl('IFRAME');
    const panelEl = makeEl('DOMIRROR-PANEL');
    const { doc, html, body } = makeDoc([iframeEl, panelEl]);

    expect(resolveFiberHostForMark(undefined, doc)).toEqual({ element: null, reason: 'stale-snapshot' });

    const noDomFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Comp };
    expect(resolveFiberHostForMark(noDomFiber, doc)).toEqual({ element: null, reason: 'no-dom' });

    const disconnectedFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Comp };
    link(disconnectedFiber, [{ tag: HOST_COMPONENT, type: 'div', stateNode: disconnectedEl }]);
    expect(resolveFiberHostForMark(disconnectedFiber, doc)).toEqual({ element: null, reason: 'disconnected' });

    for (const blockedEl of [html, body, iframeEl, panelEl]) {
      const blockedFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Comp };
      link(blockedFiber, [{ tag: HOST_COMPONENT, type: blockedEl.tagName.toLowerCase(), stateNode: blockedEl }]);
      expect(resolveFiberHostForMark(blockedFiber, doc)).toEqual({ element: null, reason: 'blocked' });
    }
  });

  it('ShadowRoot(또는 타 문서) 내부에 연결된 요소는 blocked로 차단한다 (E-5·NFR-3)', () => {
    function Comp() {}
    const { doc } = makeDoc();
    const fakeShadowRoot = { host: makeEl('DIV') };
    const shadowEl = makeEl('BUTTON');
    shadowEl.getRootNode = () => fakeShadowRoot;

    const shadowFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Comp };
    link(shadowFiber, [{ tag: HOST_COMPONENT, type: 'button', stateNode: shadowEl }]);
    expect(resolveFiberHostForMark(shadowFiber, doc)).toEqual({ element: null, reason: 'blocked' });

    const lightEl = makeEl('BUTTON');
    lightEl.getRootNode = () => doc;
    const lightFiber: FiberLike = { tag: FUNCTION_COMPONENT, type: Comp };
    link(lightFiber, [{ tag: HOST_COMPONENT, type: 'button', stateNode: lightEl }]);
    expect(resolveFiberHostForMark(lightFiber, doc)).toEqual({ element: lightEl });
  });
});

describe('isComponentTreeSnapshot', () => {
  it('유효한 스냅샷은 통과시키고 형식이 틀린 값은 거부한다', () => {
    const valid = {
      supported: true,
      rootIds: ['n0'],
      nodes: [{ id: 'n0', name: 'App', parentId: null, childrenIds: [], instanceCount: 1, hasDom: true }],
      selectedNodeId: 'n0',
      truncated: false,
    };
    expect(isComponentTreeSnapshot(valid)).toBe(true);
    expect(isComponentTreeSnapshot(null)).toBe(false);
    expect(isComponentTreeSnapshot({ ...valid, supported: 'yes' })).toBe(false);
    expect(isComponentTreeSnapshot({ ...valid, selectedNodeId: '' })).toBe(false);
    expect(isComponentTreeSnapshot({ ...valid, nodes: [{ ...valid.nodes[0], instanceCount: 0 }] })).toBe(false);
    expect(isComponentTreeSnapshot({ ...valid, nodes: [{ ...valid.nodes[0], hasDom: 'true' }] })).toBe(false);
  });
});
