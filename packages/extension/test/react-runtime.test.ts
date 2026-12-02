import { BRIDGE_OWNER_MAX } from '@domirror/shared';
import { describe, expect, it } from 'vitest';
import {
  ancestorSourceRef,
  componentName,
  describeRuntime,
  extractNodeModulesPackage,
  fiberFromNode,
  nearestComponent,
  normalizeFile,
  ownerChain,
  parseStackFrames,
  toSourceRef,
  type FiberLike,
} from '../src/react-runtime.js';

function makeFiber(init: Partial<FiberLike> & Pick<FiberLike, 'tag'>): FiberLike {
  return { type: null, ...init };
}

function withDebugSource(fiber: FiberLike, source: unknown): FiberLike {
  (fiber as FiberLike & { _debugSource?: unknown })._debugSource = source;
  return fiber;
}

/** `Error\n    at ...` 형태의 V8 스택. */
function stackOf(...frames: string[]): string {
  return ['Error', ...frames.map((frame) => `    at ${frame}`)].join('\n');
}

const CARD_STACK = stackOf('Card (http://localhost:5173/src/components/Card.tsx?t=1763:12:5)');
const APP_STACK = stackOf('http://localhost:5173/src/App.tsx:20:7');

describe('fiberFromNode', () => {
  it('own key 중 __reactFiber$ 접두 키에서 fiber를 읽는다 (접미사 고정 아님)', () => {
    const fiber = makeFiber({ tag: 5 });
    const el = { '__reactFiber$k3j9x': fiber, '__reactProps$k3j9x': {} };
    expect(fiberFromNode(el)).toBe(fiber);

    const other = makeFiber({ tag: 5 });
    expect(fiberFromNode({ '__reactFiber$other': other })).toBe(other);
  });

  it('fiber 키가 없으면 null', () => {
    expect(fiberFromNode({ '__reactProps$abc': {} })).toBeNull();
    expect(fiberFromNode({})).toBeNull();
  });

  it('객체가 아니면 null', () => {
    expect(fiberFromNode(null)).toBeNull();
    expect(fiberFromNode(undefined)).toBeNull();
    expect(fiberFromNode('div')).toBeNull();
  });
});

describe('nearestComponent', () => {
  it('호스트 fiber에서 return을 타고 올라가 가장 가까운 컴포넌트를 찾는다 (E-6)', () => {
    const root = makeFiber({ tag: 3 });
    const card = makeFiber({ tag: 0, return: root });
    const offscreen = makeFiber({ tag: 22, return: card });
    const host = makeFiber({ tag: 5, return: offscreen });
    expect(nearestComponent(host)).toBe(card);
  });

  it('클래스·forwardRef·memo·simpleMemo를 컴포넌트로 인식한다', () => {
    for (const tag of [1, 11, 14, 15]) {
      const component = makeFiber({ tag });
      const host = makeFiber({ tag: 5, return: component });
      expect(nearestComponent(host)).toBe(component);
    }
  });

  it('HostRoot(3)에서 중단하고 null', () => {
    const root = makeFiber({ tag: 3 });
    const host = makeFiber({ tag: 5, return: root });
    expect(nearestComponent(host)).toBeNull();
    expect(nearestComponent(null)).toBeNull();
  });
});

describe('componentName', () => {
  it('displayName > name 순서다 (FR-3)', () => {
    function Card() {}
    (Card as { displayName?: string }).displayName = 'CardView';
    expect(componentName(makeFiber({ tag: 0, type: Card }))).toBe('CardView');

    function Plain() {}
    expect(componentName(makeFiber({ tag: 0, type: Plain }))).toBe('Plain');
  });

  it('memo는 감싼 타입 이름을 쓴다', () => {
    function Inner() {}
    expect(componentName(makeFiber({ tag: 14, type: { $$typeof: Symbol.for('react.memo'), type: Inner } }))).toBe('Inner');
  });

  it('forwardRef는 감싼 render 함수 이름을 쓴다', () => {
    const render = function CardBody() {};
    expect(componentName(makeFiber({ tag: 11, type: { $$typeof: Symbol.for('react.forward_ref'), render } }))).toBe(
      'CardBody',
    );
  });

  it('이름이 없으면 Anonymous (E-5)', () => {
    // 객체 속성으로 바로 넘기면 JS가 이름을 추론하므로, 이름이 없는 함수를 변수로 만든다.
    const anonymous = (() => () => null)();
    expect(componentName(makeFiber({ tag: 0, type: anonymous }))).toBe('Anonymous');
    expect(componentName(makeFiber({ tag: 5, type: 'div' }))).toBe('Anonymous');
    expect(componentName(null)).toBe('Anonymous');
  });
});

describe('parseStackFrames', () => {
  it('괄호형·비괄호형 두 패턴을 모두 읽는다', () => {
    const stack = stackOf(
      'Card (http://localhost:5173/src/components/Card.tsx?t=1763:12:5)',
      'http://localhost:5173/src/App.tsx:20:7',
    );
    expect(parseStackFrames(stack)).toEqual([
      { url: 'http://localhost:5173/src/components/Card.tsx?t=1763', line: 12, column: 5 },
      { url: 'http://localhost:5173/src/App.tsx', line: 20, column: 7 },
    ]);
  });

  it('Error 객체의 stack 문자열도 받는다', () => {
    expect(parseStackFrames({ stack: CARD_STACK })).toHaveLength(1);
  });

  it('프레임이 아니거나 빈 스택은 빈 배열', () => {
    expect(parseStackFrames('Error')).toEqual([]);
    expect(parseStackFrames(null)).toEqual([]);
    expect(parseStackFrames(undefined)).toEqual([]);
  });
});

describe('normalizeFile', () => {
  it('쿼리·해시를 떼고 dev 서버 URL을 프로젝트 상대 경로로 바꾼다 (E-4)', () => {
    expect(normalizeFile('http://localhost:5173/src/components/Card.tsx?t=1763')).toBe('src/components/Card.tsx');
    expect(normalizeFile('http://localhost:5173/src/App.tsx#L3')).toBe('src/App.tsx');
    expect(normalizeFile('http://localhost:5173/src/App.tsx?v=1#L3')).toBe('src/App.tsx');
  });

  it('/@fs/ 경로는 파일 시스템 절대 경로로 남긴다', () => {
    expect(normalizeFile('/@fs/Users/dev/project/src/App.tsx?t=1')).toBe('/Users/dev/project/src/App.tsx');
  });

  it('node_modules이거나 소스 확장자가 아니면 null', () => {
    expect(normalizeFile('http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=1')).toBeNull();
    expect(normalizeFile('http://localhost:5173/src/App.css')).toBeNull();
    expect(normalizeFile('http://localhost:5173/@react-refresh')).toBeNull();
    expect(normalizeFile('')).toBeNull();
  });
});

describe('toSourceRef', () => {
  it('node_modules·react 런타임 프레임을 건너뛰고 첫 프로젝트 프레임을 쓴다 (AC-4)', () => {
    const frames = parseStackFrames(
      stackOf(
        'Object.react_stack_bottom_frame (http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=1:17970:16)',
        'Card (http://localhost:5173/src/components/Card.tsx?t=1763:12:5)',
      ),
    );
    expect(toSourceRef(frames)).toEqual({
      file: 'src/components/Card.tsx',
      line: 12,
      column: 5,
      precision: 'line-unverified',
    });
  });

  it('프로젝트 프레임이 없으면 undefined', () => {
    const frames = parseStackFrames(
      stackOf('http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=1:1:1'),
    );
    expect(toSourceRef(frames)).toBeUndefined();
  });

  it('CRA/Webpack 번들 프레임(/static/js/·.chunk.js)은 건너뛴다 (INT-013 E-3)', () => {
    const frames = parseStackFrames(
      stackOf(
        'App (http://localhost:3000/static/js/bundle.js:1:1)',
        'Card (http://localhost:3000/static/js/src_App_tsx.chunk.js:1:1)',
      ),
    );
    expect(toSourceRef(frames)).toBeUndefined();
  });

  it('Vite 프로젝트의 src/static/js/ 경로는 번들로 보지 않는다 (INT-013 E-3)', () => {
    const frames = parseStackFrames(stackOf('Foo (http://localhost:5173/src/static/js/foo.js:3:1)'));
    expect(toSourceRef(frames)).toEqual({ file: 'src/static/js/foo.js', line: 3, column: 1, precision: 'line-unverified' });
  });
});

describe('ownerChain', () => {
  it('가까운 순으로 담고 HostRoot에서 중단한다 (FR-4)', () => {
    const root = makeFiber({ tag: 3 });
    const app = makeFiber({ tag: 0, type: function App() {}, return: root });
    const layout = makeFiber({ tag: 15, type: function Layout() {}, return: app });
    const card = makeFiber({ tag: 0, type: function Card() {}, return: layout });
    const host = makeFiber({ tag: 5, return: card });

    expect(ownerChain(host)).toEqual(['Card', 'Layout', 'App']);
  });

  it('상한은 기본 BRIDGE_OWNER_MAX이고 지정할 수 있다', () => {
    const root = makeFiber({ tag: 3 });
    let current = root;
    for (let index = 0; index < BRIDGE_OWNER_MAX + 4; index += 1) {
      current = makeFiber({ tag: 0, type: function Owner() {}, return: current });
    }
    expect(ownerChain(current)).toHaveLength(BRIDGE_OWNER_MAX);
    expect(ownerChain(current, 2)).toHaveLength(2);
  });
});

describe('describeRuntime', () => {
  function tree() {
    const root = makeFiber({ tag: 3 });
    const app = makeFiber({ tag: 0, type: function App() {}, return: root, _debugStack: stackOf('main (http://localhost:5173/src/main.tsx:9:3)') });
    const card = makeFiber({
      tag: 0,
      type: function Card() {},
      return: app,
      _debugStack: APP_STACK,
    });
    const host = makeFiber({ tag: 5, type: 'div', return: card, _debugStack: CARD_STACK });
    return { root, app, card, host };
  }

  it('definition은 호스트 fiber, callSite는 최근접 composite fiber 위치다 (FR-3·FR-4)', () => {
    const { host, card } = tree();

    expect(describeRuntime(host)).toEqual({
      info: {
        name: 'Card',
        via: 'fiber',
        definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
        callSite: { file: 'src/App.tsx', line: 20, column: 7, precision: 'line-unverified' },
        owners: ['Card', 'App'],
      },
      hostSource: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
    });

    // definition은 호스트 fiber, callSite는 composite fiber에서 온다.
    expect(describeRuntime(host).info?.definition?.line).toBe(12);
    expect(card._debugStack).toBe(APP_STACK);
  });

  it('via는 호출자가 지정한다', () => {
    const { host } = tree();
    expect(describeRuntime(host, 'devtools').info?.via).toBe('devtools');
  });

  it('React 19처럼 _debugSource가 없으면 항상 line-unverified (AC-4)', () => {
    const { host } = tree();
    expect(describeRuntime(host).info?.definition?.precision).toBe('line-unverified');
    expect(describeRuntime(host).info?.callSite?.precision).toBe('line-unverified');
  });

  it('_debugSource가 있으면 exact·파일·라인·컬럼을 신뢰한다 (AC-4)', () => {
    const { host } = tree();
    withDebugSource(host, {
      fileName: 'http://localhost:5173/src/components/Card.tsx?t=1',
      lineNumber: 12,
      columnNumber: 5,
    });
    expect(describeRuntime(host).info?.definition).toEqual({
      file: 'src/components/Card.tsx',
      line: 12,
      column: 5,
      precision: 'exact',
    });
  });

  it('스택 첫 프레임이 JSX 런타임이면 위치를 생략한다(owner stack 열화 방어)', () => {
    const { host, card } = tree();
    card._debugStack = stackOf('react_jsx_dev_runtime (http://localhost:5173/node_modules/.vite/deps/react-jsx-dev-runtime.js:1:1)');
    const described = describeRuntime(host);

    expect(described.info?.name).toBe('Card');
    // 열화된 것은 card fiber의 스택뿐이므로 callSite만 생략되고 definition(host)은 남는다.
    expect(described.info?.callSite).toBeUndefined();
    expect(described.info?.definition?.line).toBe(12);
    expect(described.info?.owners).toEqual(['Card', 'App']);
  });

  it('실측 스택(React 19.3.1 + Vite 8)에서도 첫 프로젝트 프레임을 쓴다 (PoC)', () => {
    // docs/intent/planned/INT-011-react-runtime-locate-prompt-fix/poc.md 실측값.
    const realHostStack = [
      'Error: react-stack-top-frame',
      '    at exports.jsxDEV (http://127.0.0.1:5199/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=eff4ee53:196:25)',
      '    at Card (http://127.0.0.1:5199/src/components/Card.tsx:10:25)',
      '    at Object.react_stack_bottom_frame (http://127.0.0.1:5199/node_modules/.vite/deps/react-dom_client.js?v=7a67b7af:14139:12)',
    ].join('\n');
    const realCardStack = [
      'Error: react-stack-top-frame',
      '    at exports.jsxDEV (http://127.0.0.1:5199/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=eff4ee53:196:25)',
      '    at App (http://127.0.0.1:5199/src/App.tsx:47:20)',
      '    at Object.react_stack_bottom_frame (http://127.0.0.1:5199/node_modules/.vite/deps/react-dom_client.js?v=7a67b7af:14139:12)',
    ].join('\n');
    const root = makeFiber({ tag: 3 });
    const app = makeFiber({ tag: 0, type: function App() {}, return: root });
    const card = makeFiber({ tag: 0, type: function Card() {}, return: app, _debugStack: realCardStack });
    const host = makeFiber({ tag: 5, type: 'section', return: card, _debugStack: realHostStack });

    const described = describeRuntime(host);
    expect(described.info?.definition).toEqual({
      file: 'src/components/Card.tsx',
      line: 10,
      column: 25,
      precision: 'line-unverified',
    });
    expect(described.info?.callSite).toEqual({ file: 'src/App.tsx', line: 47, column: 20, precision: 'line-unverified' });
    expect(described.info?.owners).toEqual(['Card', 'App']);
    expect(described.origin).toBeUndefined();
    expect(described.externalPackage).toBeUndefined();
  });

  it('컴포넌트 fiber가 없으면 info는 null이고 hostSource만 남는다 (E-1)', () => {
    const root = makeFiber({ tag: 3 });
    const host = makeFiber({ tag: 5, type: 'span', return: root, _debugStack: CARD_STACK });
    expect(describeRuntime(host)).toEqual({
      info: null,
      hostSource: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
    });
  });

  it('fiber가 없으면 info만 null이다', () => {
    expect(describeRuntime(null)).toEqual({ info: null });
  });
});

describe('describeRuntime — 라이브러리 상위 폴백 (INT-013)', () => {
  const MAIN_MENU = { file: '/w/src/MainMenuView.jsx', line: 42, column: 7, precision: 'exact' };

  /** React 18 + MUI: 호스트·MuiTypographyRoot는 node_modules 위치, Typography 사용처는 프로젝트 위치. */
  function muiTree() {
    const root = makeFiber({ tag: 3 });
    const mainMenu = makeFiber({ tag: 0, type: function MainMenuView() {}, return: root });
    const typography = withDebugSource(
      makeFiber({ tag: 0, type: function Typography() {}, return: mainMenu, _debugOwner: mainMenu }),
      { fileName: '/w/src/MainMenuView.jsx', lineNumber: 42, columnNumber: 7 },
    );
    const muiRoot = makeFiber({ tag: 11, type: { displayName: 'MuiTypographyRoot' }, return: typography, _debugOwner: typography });
    const host = withDebugSource(
      makeFiber({ tag: 5, type: 'span', return: muiRoot, _debugOwner: muiRoot }),
      { fileName: '/w/node_modules/@mui/material/Typography/Typography.js', lineNumber: 10, columnNumber: 3 },
    );
    return { root, mainMenu, typography, muiRoot, host };
  }

  it('호스트 위치가 node_modules면 상위 프로젝트 위치를 쓰고 fallbackFrom을 남긴다 (AC-1 FR-1·FR-3)', () => {
    const { host } = muiTree();
    const described = describeRuntime(host);

    expect(described.hostSource).toEqual(MAIN_MENU);
    expect(described.info?.definition).toEqual(MAIN_MENU);
    expect(described.info?.callSite).toEqual(MAIN_MENU);
    expect(described.info?.name).toBe('MuiTypographyRoot');
    expect(described.fallbackFrom).toBe('MuiTypographyRoot');
  });

  it('체인 전체가 node_modules면 위치·fallbackFrom이 없다 (AC-1 E-1)', () => {
    const { host, typography } = muiTree();
    withDebugSource(typography, { fileName: '/w/node_modules/@mui/material/Typography/Typography.js', lineNumber: 1, columnNumber: 1 });

    expect(describeRuntime(host)).toEqual({
      info: { name: 'MuiTypographyRoot', via: 'fiber', owners: ['MuiTypographyRoot', 'Typography', 'MainMenuView'] },
      origin: 'node_modules',
      externalPackage: '@mui/material',
    });
  });

  it('_debugOwner 순환이 있어도 종료하고 위치 없음이다 (AC-1 E-2)', () => {
    const root = makeFiber({ tag: 3 });
    const muiRoot = makeFiber({ tag: 11, type: { displayName: 'MuiTypographyRoot' }, return: root });
    const host = makeFiber({ tag: 5, type: 'span', return: muiRoot, _debugOwner: muiRoot });
    muiRoot._debugOwner = host;

    const described = describeRuntime(host);
    expect(described.hostSource).toBeUndefined();
    expect(described.fallbackFrom).toBeUndefined();
    expect(described.info?.definition).toBeUndefined();
    expect(ancestorSourceRef(host)).toBeUndefined();
  });

  it('방문 상한(BRIDGE_OWNER_MAX)을 넘는 상위 위치는 찾지 않는다 (AC-1 E-2)', () => {
    function chain(empty: number): FiberLike {
      const root = makeFiber({ tag: 3 });
      let current: FiberLike = withDebugSource(makeFiber({ tag: 0, type: function Project() {}, return: root }), {
        fileName: '/w/src/Project.tsx',
        lineNumber: 3,
        columnNumber: 4,
      });
      for (let index = 0; index < empty; index += 1) {
        current = makeFiber({ tag: 0, type: function Lib() {}, return: current });
      }
      return makeFiber({ tag: 5, type: 'div', return: current });
    }

    expect(ancestorSourceRef(chain(BRIDGE_OWNER_MAX))).toBeUndefined();
    expect(ancestorSourceRef(chain(BRIDGE_OWNER_MAX - 1))).toEqual({
      file: '/w/src/Project.tsx',
      line: 3,
      column: 4,
      precision: 'exact',
    });
  });

  it('React 19 + Vite: 호스트 스택이 node_modules뿐이면 owner 스택 위치(line-unverified)로 폴백한다 (AC-1)', () => {
    const root = makeFiber({ tag: 3 });
    const owner = makeFiber({
      tag: 0,
      type: function MainMenuView() {},
      return: root,
      _debugStack: stackOf('MainMenuView (http://localhost:5173/src/MainMenuView.tsx:30:9)'),
    });
    const muiRoot = makeFiber({
      tag: 11,
      type: { displayName: 'MuiTypographyRoot' },
      return: owner,
      _debugOwner: owner,
      _debugStack: stackOf('Typography (http://localhost:5173/node_modules/.vite/deps/@mui_material.js?v=1:100:1)'),
    });
    const host = makeFiber({
      tag: 5,
      type: 'span',
      return: muiRoot,
      _debugOwner: muiRoot,
      _debugStack: stackOf('Typography (http://localhost:5173/node_modules/.vite/deps/@mui_material.js?v=1:200:1)'),
    });

    const described = describeRuntime(host);
    const expected = { file: 'src/MainMenuView.tsx', line: 30, column: 9, precision: 'line-unverified' };
    expect(described.hostSource).toEqual(expected);
    expect(described.info?.definition).toEqual(expected);
    expect(described.info?.callSite).toEqual(expected);
    expect(described.fallbackFrom).toBe('MuiTypographyRoot');
  });

  it('호스트 자체 위치가 있으면 fallbackFrom이 없다 (AC-1)', () => {
    const { host } = muiTree();
    withDebugSource(host, { fileName: '/w/src/Own.tsx', lineNumber: 5, columnNumber: 2 });

    const described = describeRuntime(host);
    expect(described.hostSource).toEqual({ file: '/w/src/Own.tsx', line: 5, column: 2, precision: 'exact' });
    expect('fallbackFrom' in described).toBe(false);
    // 폴백이 아니면 callSite는 nearest 자신의 위치만 본다(MuiTypographyRoot는 위치 없음).
    expect(described.info?.callSite).toBeUndefined();
  });
});

describe('외부 라이브러리(node_modules) 출처 감지 (AC-1·FR-1)', () => {
  it('extractNodeModulesPackage: scoped·일반·pnpm·Windows·쿼리·캐시를 정확히 파싱한다', () => {
    expect(extractNodeModulesPackage('http://localhost:5173/node_modules/@mui/material/Button/Button.js?v=123')).toBe(
      '@mui/material',
    );
    expect(extractNodeModulesPackage('/workspace/node_modules/antd/es/button/index.js')).toBe('antd');
    expect(
      extractNodeModulesPackage(
        '/workspace/node_modules/.pnpm/@mui+material@6.1.0_react@19/node_modules/@mui/material/Button.js',
      ),
    ).toBe('@mui/material');
    expect(extractNodeModulesPackage('/workspace/node_modules/.pnpm/@mui+material@6.1.0/index.js')).toBe(
      '@mui/material',
    );
    expect(extractNodeModulesPackage('C:\\work\\app\\node_modules\\@mui\\material\\Button\\Button.js?t=1')).toBe(
      '@mui/material',
    );
    expect(extractNodeModulesPackage('http://localhost:5173/node_modules/.vite/deps/@mui_material.js?v=1')).toBeUndefined();
    expect(extractNodeModulesPackage('http://localhost:5173/src/App.tsx')).toBeUndefined();
  });

  it('describeRuntime: node_modules 라이브러리 프레임이면 origin: node_modules와 externalPackage를 보존한다', () => {
    const root = makeFiber({ tag: 3 });
    const owner = makeFiber({
      tag: 0,
      type: function Page() {},
      return: root,
      _debugStack: stackOf('Page (http://localhost:5173/src/Page.tsx:15:5)'),
    });
    const muiBtn = makeFiber({
      tag: 11,
      type: { displayName: 'MuiButton' },
      return: owner,
      _debugOwner: owner,
      _debugStack: stackOf('Button (http://localhost:5173/node_modules/@mui/material/Button/Button.js?v=1:42:3)'),
    });
    const host = makeFiber({
      tag: 5,
      type: 'button',
      return: muiBtn,
      _debugOwner: muiBtn,
      _debugStack: stackOf('Button (http://localhost:5173/node_modules/@mui/material/Button/Button.js?v=1:50:7)'),
    });

    const described = describeRuntime(host);
    expect(described.origin).toBe('node_modules');
    expect(described.externalPackage).toBe('@mui/material');
    expect(described.fallbackFrom).toBe('MuiButton');
    expect(described.hostSource?.file).toBe('src/Page.tsx');
  });

  it('describeRuntime: React 코어 내부 프레임만 있으면 외부 라이브러리로 오탐하지 않는다', () => {
    const root = makeFiber({ tag: 3 });
    const owner = makeFiber({
      tag: 0,
      type: function Card() {},
      return: root,
      _debugStack: stackOf(
        'jsxDEV (http://localhost:5173/node_modules/react/jsx-dev-runtime.js:10:1)',
        'Card (http://localhost:5173/src/Card.tsx:12:5)',
      ),
    });
    const host = makeFiber({
      tag: 5,
      type: 'div',
      return: owner,
      _debugOwner: owner,
      _debugStack: stackOf(
        'jsxDEV (http://localhost:5173/node_modules/react/jsx-dev-runtime.js:10:1)',
        'Card (http://localhost:5173/src/Card.tsx:14:7)',
      ),
    });

    const described = describeRuntime(host);
    expect(described.origin).toBeUndefined();
    expect(described.externalPackage).toBeUndefined();
    expect(described.hostSource?.file).toBe('src/Card.tsx');
  });

  it('describeRuntime: Vite 프리번들 react_jsx-dev-runtime·react.js·react-is는 제외하고 react-router 등 react-* 서드파티는 node_modules로 감지한다', () => {
    const root = makeFiber({ tag: 3 });
    const app = makeFiber({
      tag: 0,
      type: function App() {},
      return: root,
      _debugStack: stackOf(
        'jsxDEV (http://localhost:5173/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=1:10:1)',
        'createElement (http://localhost:5173/node_modules/.vite/deps/react.js?v=1:20:1)',
        'isElement (http://localhost:5173/node_modules/.vite/deps/react-is.js?v=1:30:1)',
        'App (http://localhost:5173/src/App.tsx:12:5)',
      ),
    });
    const hostNormal = makeFiber({
      tag: 5,
      type: 'div',
      return: app,
      _debugOwner: app,
      _debugStack: stackOf(
        'jsxDEV (http://localhost:5173/node_modules/.vite/deps/react_jsx-dev-runtime.js?v=1:10:1)',
        'App (http://localhost:5173/src/App.tsx:14:7)',
      ),
    });

    const normalDescribed = describeRuntime(hostNormal);
    expect(normalDescribed.origin).toBeUndefined();
    expect(normalDescribed.externalPackage).toBeUndefined();

    const routerLink = makeFiber({
      tag: 11,
      type: { displayName: 'Link' },
      return: app,
      _debugOwner: app,
      _debugStack: stackOf(
        'Link (http://localhost:5173/node_modules/react-router/dist/index.js?v=1:50:3)',
      ),
    });
    const hostRouter = makeFiber({
      tag: 5,
      type: 'a',
      return: routerLink,
      _debugOwner: routerLink,
      _debugStack: stackOf(
        'Link (http://localhost:5173/node_modules/react-router/dist/index.js?v=1:55:5)',
      ),
    });

    const routerDescribed = describeRuntime(hostRouter);
    expect(routerDescribed.origin).toBe('node_modules');
    expect(routerDescribed.externalPackage).toBe('react-router');
    expect(routerDescribed.hostSource?.file).toBe('src/App.tsx');
  });

  it('describeRuntime: 경로에 /react/가 포함된 서드파티 UI 라이브러리(@chakra-ui/react·@headlessui/react·@emotion/react·swiper/react)를 node_modules로 정확히 감지한다', () => {
    const cases = [
      {
        name: 'ChakraButton',
        url: 'http://localhost:5173/node_modules/@chakra-ui/react/dist/esm/components/button/button.js?v=1',
        expectedPkg: '@chakra-ui/react',
      },
      {
        name: 'DialogPanel',
        url: 'http://localhost:5173/node_modules/@headlessui/react/dist/components/dialog/dialog.js?v=1',
        expectedPkg: '@headlessui/react',
      },
      {
        name: 'EmotionBox',
        url: 'http://localhost:5173/node_modules/@emotion/react/dist/emotion-react.esm.js?v=1',
        expectedPkg: '@emotion/react',
      },
      {
        name: 'SwiperSlide',
        url: 'http://localhost:5173/node_modules/swiper/react/swiper-slide.js?v=1',
        expectedPkg: 'swiper',
      },
    ];

    for (const { name, url, expectedPkg } of cases) {
      const root = makeFiber({ tag: 3 });
      const app = makeFiber({
        tag: 0,
        type: function App() {},
        return: root,
        _debugStack: stackOf('App (http://localhost:5173/src/App.tsx:20:5)'),
      });
      const libComp = makeFiber({
        tag: 11,
        type: { displayName: name },
        return: app,
        _debugOwner: app,
        _debugStack: stackOf(`${name} (${url}:12:3)`),
      });
      const host = makeFiber({
        tag: 5,
        type: 'div',
        return: libComp,
        _debugOwner: libComp,
        _debugStack: stackOf(`${name} (${url}:18:7)`),
      });

      const described = describeRuntime(host);
      expect(described.origin).toBe('node_modules');
      expect(described.externalPackage).toBe(expectedPkg);
      expect(described.hostSource?.file).toBe('src/App.tsx');

      const hostWithSource = withDebugSource(
        makeFiber({ tag: 5, type: 'div', return: libComp, _debugOwner: libComp }),
        { fileName: url, lineNumber: 18, columnNumber: 7 },
      );
      const fromSource = describeRuntime(hostWithSource);
      expect(fromSource.origin).toBe('node_modules');
      expect(fromSource.externalPackage).toBe(expectedPkg);
    }
  });
});
