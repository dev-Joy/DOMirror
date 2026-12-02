import { BRIDGE_CHANNEL, BRIDGE_MARKER_ATTR } from '@domirror/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelRuntimeInfoRequest,
  cancelTreeRequests,
  clearComponentTreeCache,
  isBridgeLayersResult,
  isBridgeResult,
  isTreeMarkResult,
  isTreeSnapshotResult,
  requestRuntimeInfo,
  resolveTreeNodeElement,
  toRuntimeBridgeResult,
  type BridgeResultMessage,
  type TreeMarkRequestMessage,
} from '../src/runtime-bridge.js';

const ID = 'dm-abc-1';

const validResult = {
  channel: BRIDGE_CHANNEL,
  type: 'inspect:result',
  id: ID,
  info: {
    name: 'Card',
    definition: { file: 'src/components/Card.tsx', line: 12, column: 5, precision: 'line-unverified' },
    callSite: { file: 'src/App.tsx', line: 20, column: 7, precision: 'exact' },
    owners: ['Card', 'App'],
    via: 'fiber',
  },
  hostSource: { file: 'src/components/Card.tsx', precision: 'line-unverified' },
};

describe('isBridgeResult', () => {
  it('정상 응답을 통과시키고 타입을 좁힌다 (AC-9)', () => {
    expect(isBridgeResult(validResult, ID)).toBe(true);
    if (isBridgeResult(validResult, ID)) {
      expect(validResult.info.name).toBe('Card');
      expect(validResult.hostSource.file).toBe('src/components/Card.tsx');
    }
  });

  it('컴포넌트를 찾지 못한 null info 응답도 통과시킨다', () => {
    expect(isBridgeResult({ channel: BRIDGE_CHANNEL, type: 'inspect:result', id: ID, info: null }, ID)).toBe(true);
  });

  it('다른 채널·type 메시지는 버린다 (E-11)', () => {
    expect(isBridgeResult({ ...validResult, channel: 'domirror:other' }, ID)).toBe(false);
    expect(isBridgeResult({ ...validResult, type: 'inspect' }, ID)).toBe(false);
    expect(isBridgeResult({ ...validResult, type: 'inspect:result:extra' }, ID)).toBe(false);
  });

  it('id가 다르면 위조 응답으로 보고 버린다 (E-11)', () => {
    expect(isBridgeResult(validResult, 'dm-abc-2')).toBe(false);
    expect(isBridgeResult({ ...validResult, id: 1 }, ID)).toBe(false);
  });

  it('객체가 아닌 값은 버린다', () => {
    expect(isBridgeResult(null, ID)).toBe(false);
    expect(isBridgeResult(undefined, ID)).toBe(false);
    expect(isBridgeResult(`${BRIDGE_CHANNEL}:inspect:result`, ID)).toBe(false);
  });

  it('info 형식이 틀리면 버린다', () => {
    const broken: unknown[] = [
      { ...validResult.info, name: '' },
      { ...validResult.info, name: 3 },
      { ...validResult.info, via: 'unknown' },
      { ...validResult.info, via: undefined },
      { ...validResult.info, definition: { file: 'src/App.tsx', precision: 'maybe' } },
      { ...validResult.info, definition: { file: '', precision: 'exact' } },
      { ...validResult.info, callSite: { file: 'src/App.tsx', line: 0, precision: 'exact' } },
      { ...validResult.info, owners: 'Card' },
      { ...validResult.info, owners: ['Card', 2] },
      'Card',
    ];
    for (const info of broken) {
      expect(isBridgeResult({ ...validResult, info }, ID)).toBe(false);
    }
  });

  it('hostSource 형식이 틀리면 버린다', () => {
    expect(isBridgeResult({ ...validResult, hostSource: 'src/App.tsx' }, ID)).toBe(false);
    expect(isBridgeResult({ ...validResult, hostSource: { file: 'src/App.tsx', precision: 'none' } }, ID)).toBe(false);
  });
});

describe('toRuntimeBridgeResult — props·instanceCount 필드 정제 (INT-012 AC-4)', () => {
  const extras = { props: '{ title: "카드", apiToken: ••• }', instanceCount: { count: 4, capped: false } };

  function pick(message: unknown) {
    expect(isBridgeResult(message, ID)).toBe(true);
    return toRuntimeBridgeResult(message as BridgeResultMessage);
  }

  it('유효한 props·instanceCount를 유지하고 info·hostSource를 보존한다', () => {
    const result = pick({ ...validResult, ...extras });
    expect(result).toEqual({ info: validResult.info, hostSource: validResult.hostSource, ...extras });
  });

  it('extras가 없으면 키는 info(+hostSource)뿐이다', () => {
    expect(Object.keys(pick(validResult))).toEqual(['info', 'hostSource']);
    const { hostSource: _hostSource, ...withoutHost } = validResult;
    expect(Object.keys(pick(withoutHost))).toEqual(['info']);
  });

  it('형식이 틀린 props는 그 필드만 버린다', () => {
    for (const props of [42, '', 'x'.repeat(1025)]) {
      const result = pick({ ...validResult, ...extras, props });
      expect(result).not.toHaveProperty('props');
      expect(result.instanceCount).toEqual(extras.instanceCount);
      expect(result.info).toEqual(validResult.info);
    }
    expect(pick({ ...validResult, props: 'x'.repeat(1024) }).props).toHaveLength(1024);
  });

  it('형식이 틀린 instanceCount는 그 필드만 버린다', () => {
    const broken = [{ count: 0, capped: false }, { count: 1.5, capped: false }, { count: '3', capped: false }, { count: 3 }, { count: 3, capped: 'yes' }];
    for (const instanceCount of broken) {
      const result = pick({ ...validResult, ...extras, instanceCount });
      expect(result).not.toHaveProperty('instanceCount');
      expect(result.props).toBe(extras.props);
      expect(result.hostSource).toEqual(validResult.hostSource);
    }
  });

  it('형식 위반 extras가 있어도 isBridgeResult는 통과시킨다', () => {
    expect(isBridgeResult({ ...validResult, props: 42, instanceCount: { count: 0 } }, ID)).toBe(true);
  });
});

describe('toRuntimeBridgeResult — fallbackFrom 필드 정제 (INT-013 AC-2)', () => {
  function pick(message: unknown) {
    expect(isBridgeResult(message, ID)).toBe(true);
    return toRuntimeBridgeResult(message as BridgeResultMessage);
  }

  it('문자열 fallbackFrom을 보존한다', () => {
    expect(pick({ ...validResult, fallbackFrom: 'MuiTypographyRoot' }).fallbackFrom).toBe('MuiTypographyRoot');
    expect(pick({ ...validResult, fallbackFrom: 'x'.repeat(200) }).fallbackFrom).toHaveLength(200);
  });

  it('형식이 틀린 fallbackFrom은 그 필드만 버리고 isBridgeResult는 통과시킨다', () => {
    for (const fallbackFrom of [42, '', '   ', 'x'.repeat(201)]) {
      const result = pick({ ...validResult, fallbackFrom });
      expect(result).not.toHaveProperty('fallbackFrom');
      expect(result.info).toEqual(validResult.info);
      expect(result.hostSource).toEqual(validResult.hostSource);
    }
  });
});

describe('isBridgeLayersResult (INT-014 NFR-4)', () => {
  const layersId = 'dm-layers-1';
  const validLayersMessage = {
    channel: BRIDGE_CHANNEL,
    type: 'inspect-layers:result',
    id: layersId,
    snapshot: {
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
        },
      ],
    },
  };

  it('정상 스냅샷과 null 스냅샷 응답을 통과시킨다', () => {
    expect(isBridgeLayersResult(validLayersMessage, layersId)).toBe(true);
    expect(
      isBridgeLayersResult(
        { channel: BRIDGE_CHANNEL, type: 'inspect-layers:result', id: layersId, snapshot: null },
        layersId,
      ),
    ).toBe(true);
  });

  it('채널·type·id·스냅샷 형식이 틀리면 위조 응답으로 거부한다', () => {
    expect(isBridgeLayersResult({ ...validLayersMessage, channel: 'domirror:other' }, layersId)).toBe(false);
    expect(isBridgeLayersResult({ ...validLayersMessage, type: 'inspect:result' }, layersId)).toBe(false);
    expect(isBridgeLayersResult(validLayersMessage, 'dm-layers-2')).toBe(false);
    expect(isBridgeLayersResult({ ...validLayersMessage, snapshot: { mode: 'invalid' } }, layersId)).toBe(false);
    expect(isBridgeLayersResult(null, layersId)).toBe(false);
  });

  it('기존 isBridgeResult는 inspect-layers:result 메시지를 거부해 프로토콜을 격리한다', () => {
    expect(isBridgeResult(validLayersMessage, layersId)).toBe(false);
  });
});

describe('isTreeSnapshotResult / isTreeMarkResult (INT-015)', () => {
  const treeId = 'dm-tree-1';
  const markId = 'dm-mark-1';

  const validTreeMessage = {
    channel: BRIDGE_CHANNEL,
    type: 'tree:result',
    id: treeId,
    supported: true,
    rootIds: ['n0'],
    nodes: [
      { id: 'n0', name: 'App', parentId: null, childrenIds: ['n1'], instanceCount: 1, hasDom: true },
      { id: 'n1', name: 'Card', parentId: 'n0', childrenIds: [], instanceCount: 2, hasDom: true },
    ],
    selectedNodeId: 'n1',
    truncated: false,
  };

  const validMarkFound = {
    channel: BRIDGE_CHANNEL,
    type: 'tree:mark:result',
    id: markId,
    found: true,
  };

  const validMarkMissing = {
    channel: BRIDGE_CHANNEL,
    type: 'tree:mark:result',
    id: markId,
    found: false,
    reason: 'stale-snapshot',
  };

  it('정상 트리 스냅샷·마킹 응답을 통과시킨다', () => {
    expect(isTreeSnapshotResult(validTreeMessage, treeId)).toBe(true);
    expect(isTreeMarkResult(validMarkFound, markId)).toBe(true);
    expect(isTreeMarkResult(validMarkMissing, markId)).toBe(true);
  });

  it('채널·type·id·필드 형식이 틀리면 위조 응답으로 거부한다', () => {
    expect(isTreeSnapshotResult({ ...validTreeMessage, channel: 'domirror:other' }, treeId)).toBe(false);
    expect(isTreeSnapshotResult({ ...validTreeMessage, type: 'inspect:result' }, treeId)).toBe(false);
    expect(isTreeSnapshotResult(validTreeMessage, 'dm-tree-2')).toBe(false);
    expect(isTreeSnapshotResult({ ...validTreeMessage, nodes: [{ id: 'n0' }] }, treeId)).toBe(false);
    expect(isTreeSnapshotResult(null, treeId)).toBe(false);

    expect(isTreeMarkResult({ ...validMarkFound, channel: 'domirror:other' }, markId)).toBe(false);
    expect(isTreeMarkResult({ ...validMarkFound, type: 'tree:result' }, markId)).toBe(false);
    expect(isTreeMarkResult(validMarkFound, 'dm-mark-2')).toBe(false);
    expect(isTreeMarkResult({ ...validMarkFound, found: 'yes' }, markId)).toBe(false);
    expect(isTreeMarkResult({ ...validMarkMissing, reason: 'unknown' }, markId)).toBe(false);
    expect(isTreeMarkResult(null, markId)).toBe(false);
  });

  it('다른 브리지 메시지 타입 간 프로토콜을 격리한다', () => {
    expect(isBridgeResult(validTreeMessage, treeId)).toBe(false);
    expect(isBridgeLayersResult(validTreeMessage, treeId)).toBe(false);
    expect(isTreeMarkResult(validTreeMessage, treeId)).toBe(false);
    expect(isTreeSnapshotResult(validMarkFound, markId)).toBe(false);
    expect(isTreeSnapshotResult(validResult, ID)).toBe(false);
    expect(isTreeMarkResult(validResult, ID)).toBe(false);
  });
});

describe('resolveTreeNodeElement — 취소·타임아웃 구분 및 지연 마커 회수 (INT-015 NFR-3·E-7)', () => {
  function setupFakeDom() {
    const listeners = new Set<(event: MessageEvent) => void>();
    const posted: unknown[] = [];
    const attrs = new Map<string, string>();

    const fakeEl = {
      isConnected: true,
      getAttribute: (name: string) => attrs.get(name) ?? null,
      setAttribute: (name: string, value: string) => {
        attrs.set(name, value);
      },
      removeAttribute: (name: string) => {
        attrs.delete(name);
      },
    };

    const fakeWindow = {
      addEventListener: (type: string, fn: (event: MessageEvent) => void) => {
        if (type === 'message') listeners.add(fn);
      },
      removeEventListener: (type: string, fn: (event: MessageEvent) => void) => {
        if (type === 'message') listeners.delete(fn);
      },
      postMessage: (data: unknown) => {
        posted.push(data);
      },
    };

    const fakeDocument = {
      querySelector: (selector: string) => {
        const value = attrs.get(BRIDGE_MARKER_ATTR);
        if (value !== undefined && selector === `[${BRIDGE_MARKER_ATTR}="${value}"]`) {
          return fakeEl;
        }
        return null;
      },
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);

    const dispatchMessage = (data: unknown) => {
      const event = { source: fakeWindow, data } as unknown as MessageEvent;
      for (const listener of Array.from(listeners)) listener(event);
    };

    return { listeners, posted, attrs, fakeEl, dispatchMessage };
  }

  afterEach(() => {
    cancelTreeRequests();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('취소 시 reason: cancelled를 반환하고, 이후 늦게 도착한 tree:mark:result의 마커를 즉시 회수한다', async () => {
    const { listeners, posted, attrs, fakeEl, dispatchMessage } = setupFakeDom();

    const promise = resolveTreeNodeElement('n1', 500);
    const req = posted.find((m) => (m as { type?: unknown }).type === 'tree:mark') as TreeMarkRequestMessage;
    expect(req).toBeDefined();

    cancelTreeRequests();
    await expect(promise).resolves.toEqual({ element: null, reason: 'cancelled' });

    // 비동기 다음 틱에 page-bridge가 마커를 찍고 응답하는 경합 시뮬레이션
    fakeEl.setAttribute(BRIDGE_MARKER_ATTR, req.marker);
    expect(attrs.get(BRIDGE_MARKER_ATTR)).toBe(req.marker);

    dispatchMessage({ channel: BRIDGE_CHANNEL, type: 'tree:mark:result', id: req.id, found: true });

    expect(attrs.has(BRIDGE_MARKER_ATTR)).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('타임아웃 시 reason: timeout을 반환하고, 이후 늦게 도착한 tree:mark:result의 마커를 즉시 회수한다', async () => {
    vi.useFakeTimers();
    const { listeners, posted, attrs, fakeEl, dispatchMessage } = setupFakeDom();

    const promise = resolveTreeNodeElement('n2', 100);
    const req = posted.find((m) => (m as { type?: unknown }).type === 'tree:mark') as TreeMarkRequestMessage;
    expect(req).toBeDefined();

    vi.advanceTimersByTime(100);
    await expect(promise).resolves.toEqual({ element: null, reason: 'timeout' });

    // 타임아웃 직후 늦게 도착한 마커·응답
    fakeEl.setAttribute(BRIDGE_MARKER_ATTR, req.marker);
    dispatchMessage({ channel: BRIDGE_CHANNEL, type: 'tree:mark:result', id: req.id, found: true });

    expect(attrs.has(BRIDGE_MARKER_ATTR)).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('clearComponentTreeCache는 MAIN world 브리지에 tree:clear 메시지를 전송한다', () => {
    const { posted } = setupFakeDom();
    clearComponentTreeCache();
    expect(posted).toEqual([{ channel: BRIDGE_CHANNEL, type: 'tree:clear' }]);
  });

  it('cancelRuntimeInfoRequest는 진행 중 inspect 요청을 null로 정산하고 마커를 즉시 정리한다 (INT-016)', async () => {
    const { listeners, attrs, fakeEl } = setupFakeDom();
    const promise = requestRuntimeInfo(fakeEl as unknown as Element, 500);
    expect(attrs.has(BRIDGE_MARKER_ATTR)).toBe(true);

    cancelRuntimeInfoRequest();
    await expect(promise).resolves.toBeNull();
    expect(attrs.has(BRIDGE_MARKER_ATTR)).toBe(false);
    expect(listeners.size).toBe(0);
  });
});

describe('toRuntimeBridgeResult — propsTree·styleProps 검증 및 정제 (INT-016)', () => {
  function pick(message: unknown) {
    expect(isBridgeResult(message, ID)).toBe(true);
    return toRuntimeBridgeResult(message as BridgeResultMessage);
  }

  const validTree = {
    kind: 'object',
    preview: '{1}',
    entries: [{ key: 'variant', node: { kind: 'string', preview: '"primary"' } }],
  };

  it('유효한 propsTree와 styleProps를 보존하고 비화이트리스트 키는 제거한다', () => {
    const result = pick({
      ...validResult,
      props: '{ variant: "primary" }',
      propsTree: validTree,
      styleProps: { variant: 'primary', size: 'md', extra: 'drop' },
    });
    expect(result.propsTree).toEqual(validTree);
    expect(result.styleProps).toEqual({ variant: 'primary', size: 'md' });
  });

  it('형식 위반 propsTree·styleProps는 해당 필드만 안전 폐기하고 info·props·instanceCount를 보존한다', () => {
    const result = pick({
      ...validResult,
      props: '{ variant: "primary" }',
      instanceCount: { count: 2, capped: false },
      propsTree: { kind: 'invalid', preview: 'x' },
      styleProps: { variant: '' },
    });
    expect(result).not.toHaveProperty('propsTree');
    expect(result).not.toHaveProperty('styleProps');
    expect(result.info).toEqual(validResult.info);
    expect(result.props).toBe('{ variant: "primary" }');
    expect(result.instanceCount).toEqual({ count: 2, capped: false });
  });

  it('유효한 origin·externalPackage는 보존하고 비정상 값은 안전 폐기한다 (AC-1)', () => {
    const valid = pick({
      ...validResult,
      origin: 'node_modules',
      externalPackage: '@mui/material',
    });
    expect(valid.origin).toBe('node_modules');
    expect(valid.externalPackage).toBe('@mui/material');

    const invalid = pick({
      ...validResult,
      origin: 'cdn',
      externalPackage: '   ',
    });
    expect(invalid).not.toHaveProperty('origin');
    expect(invalid).not.toHaveProperty('externalPackage');
  });
});
