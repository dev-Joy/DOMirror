import {
  BRIDGE_CHANNEL,
  BRIDGE_MARKER_ATTR,
  BRIDGE_TIMEOUT_MS,
  type ChangeOrigin,
  type ComponentRuntimeInfo,
  type InstanceCount,
  type RuntimeSourceRef,
  type StyleWhitelistProps,
} from '@domirror/shared';
import {
  isComponentTreeSnapshot,
  type ComponentTreeSnapshot,
  type TreeMarkReason,
} from './component-tree.js';
import { isLayerSnapshot, MAX_LAYERS, type LayerSnapshot } from './layer-model.js';
import { elementBlockedReason } from './picker.js';
import { PROPS_SUMMARY_MAX } from './props-summary.js';
import { isPropsTreeNode, sanitizeStyleWhitelistProps, type PropsTreeNode } from './props-tree.js';
import { isComponentRuntimeInfo, isInstanceCount, isRuntimeSourceRef } from './runtime-format.js';

/** 브리지 응답 본문 중 표시·전송에 쓰는 값만 담는다(NFR-3). */
export interface RuntimeBridgeResult {
  info: ComponentRuntimeInfo | null;
  hostSource?: RuntimeSourceRef;
  /** MAIN world에서 요약·마스킹한 props(최대 PROPS_SUMMARY_MAX자). 로컬 전용 — 저장·전송 금지(NFR-4). */
  props?: string;
  /** MAIN world에서 직렬화·마스킹한 중첩 props 트리(INT-016). 로컬 전용 — 저장·전송 금지. */
  propsTree?: PropsTreeNode;
  /** 스타일 조건부 화이트리스트 props(INT-016). StyleChange 선택 필드 전송용(저장소 격리). */
  styleProps?: StyleWhitelistProps;
  /** 같은 컴포넌트 화면 렌더 수(FR-5). */
  instanceCount?: InstanceCount;
  /** 라이브러리 컴포넌트 위치 대신 상위 위치를 쓸 때 원래 컴포넌트 이름(INT-013 FR-3). 로컬 전용. */
  fallbackFrom?: string;
  /** 외부 라이브러리(node_modules) 출처 구분(선택). */
  origin?: ChangeOrigin;
  /** 외부 라이브러리 패키지명(예: '@mui/material', 선택). */
  externalPackage?: string;
}

/** `fallbackFrom` 최대 길이. 넘으면 그 필드만 버린다. */
const FALLBACK_NAME_MAX = 200;

export type RuntimeExtras = Pick<RuntimeBridgeResult, 'props' | 'instanceCount'>;

export interface BridgeResultMessage extends RuntimeBridgeResult {
  channel: typeof BRIDGE_CHANNEL;
  type: 'inspect:result';
  id: string;
}

export interface BridgeRequestMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'inspect';
  id: string;
  marker: string;
}

/** 단일 in-flight. 새 요청이 오면 이전 요청을 런타임 정보 없음으로 정산한다(NFR-4). */
let inflight: { id: string; cancel: () => void } | null = null;
let sequence = 0;

/**
 * 브리지 응답 화이트리스트 검증(AC-9·E-11). 채널·id가 다르거나 형식이 틀린 메시지는 버린다.
 * 페이지 스크립트가 같은 채널로 위조 응답을 보내도 요청 id를 맞히지 못하면 통과하지 못한다.
 */
export function isBridgeResult(message: unknown, id: string): message is BridgeResultMessage {
  if (typeof message !== 'object' || message === null) return false;
  const data = message as { channel?: unknown; type?: unknown; id?: unknown; hostSource?: unknown; info?: unknown };
  if (data.channel !== BRIDGE_CHANNEL || data.type !== 'inspect:result' || data.id !== id) return false;
  if (data.hostSource !== undefined && !isRuntimeSourceRef(data.hostSource)) return false;
  return data.info === null || isComponentRuntimeInfo(data.info);
}

/** 검증 통과 메시지에서 표시용 값만 고른다. 형식이 틀린 props·propsTree·styleProps·instanceCount는 그 필드만 버린다(spec §6, AC-4). */
export function toRuntimeBridgeResult(message: BridgeResultMessage): RuntimeBridgeResult {
  const result: RuntimeBridgeResult = { info: message.info };
  if (message.hostSource !== undefined) result.hostSource = message.hostSource;
  const props: unknown = message.props;
  if (typeof props === 'string' && props.length > 0 && props.length <= PROPS_SUMMARY_MAX) result.props = props;
  const propsTree: unknown = message.propsTree;
  if (isPropsTreeNode(propsTree)) result.propsTree = propsTree;
  const styleProps = sanitizeStyleWhitelistProps(message.styleProps);
  if (styleProps !== undefined) result.styleProps = styleProps;
  const instanceCount: unknown = message.instanceCount;
  if (isInstanceCount(instanceCount)) result.instanceCount = { count: instanceCount.count, capped: instanceCount.capped };
  const fallbackFrom: unknown = message.fallbackFrom;
  if (typeof fallbackFrom === 'string' && fallbackFrom.trim() !== '' && fallbackFrom.length <= FALLBACK_NAME_MAX) {
    result.fallbackFrom = fallbackFrom;
  }
  const origin: unknown = message.origin;
  if (origin === 'project' || origin === 'node_modules') {
    result.origin = origin;
  }
  const externalPackage: unknown = message.externalPackage;
  if (typeof externalPackage === 'string' && externalPackage.trim() !== '' && externalPackage.length <= FALLBACK_NAME_MAX) {
    result.externalPackage = externalPackage;
  }
  return result;
}

/** 진행 중인 런타임 inspect 요청이 있으면 즉시 취소(null 정산)하고 프로브 마커를 정리한다(INT-016). */
export function cancelRuntimeInfoRequest(): void {
  const previous = inflight;
  inflight = null;
  previous?.cancel();
}

function nextRequestId(): string {
  sequence += 1;
  return `dm-${Date.now().toString(36)}-${sequence}`;
}

/**
 * 선택 요소의 런타임 컴포넌트 정보를 main world 브리지에 요청한다(FR-1).
 * 응답이 없거나 `timeoutMs`를 넘기면 `null`(E-3). 예외를 던지지 않는다.
 */
export async function requestRuntimeInfo(el: Element, timeoutMs: number = BRIDGE_TIMEOUT_MS): Promise<RuntimeBridgeResult | null> {
  // 이전 요청이 있으면 먼저 정산해야 마커·타이머가 겹치지 않는다.
  const previous = inflight;
  inflight = null;
  previous?.cancel();

  const id = nextRequestId();
  let resolveResult: (result: RuntimeBridgeResult | null) => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== window) return;
    if (!isBridgeResult(event.data, id)) return;
    settle(toRuntimeBridgeResult(event.data));
  };

  const cleanup = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    if (el.getAttribute(BRIDGE_MARKER_ATTR) === id) el.removeAttribute(BRIDGE_MARKER_ATTR);
    if (inflight?.id === id) inflight = null;
  };

  function settle(result: RuntimeBridgeResult | null): void {
    if (settled) return;
    settled = true;
    cleanup();
    resolveResult(result);
  }

  return new Promise<RuntimeBridgeResult | null>((resolve) => {
    resolveResult = resolve;
    inflight = { id, cancel: () => settle(null) };

    el.setAttribute(BRIDGE_MARKER_ATTR, id);
    window.addEventListener('message', onMessage);
    timer = setTimeout(() => settle(null), timeoutMs);

    const request: BridgeRequestMessage = { channel: BRIDGE_CHANNEL, type: 'inspect', id, marker: id };
    window.postMessage(request, '*');
  });
}

export const BRIDGE_LAYERS_TIMEOUT_MS = 500;

export interface BridgeLayersRequestMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'inspect-layers';
  id: string;
  maxLayers: number;
}

export interface BridgeLayersResultMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'inspect-layers:result';
  id: string;
  snapshot: LayerSnapshot | null;
}

/** 3D 레이어 스냅샷 전용 in-flight. 기존 `inflight`와 완전히 분리해 동시 호출 간섭을 막는다(NFR-4). */
let layersInflight: { id: string; cancel: () => void } | null = null;

/** 3D 레이어 스냅샷 브리지 응답 화이트리스트 검증. */
export function isBridgeLayersResult(message: unknown, id: string): message is BridgeLayersResultMessage {
  if (typeof message !== 'object' || message === null) return false;
  const data = message as { channel?: unknown; type?: unknown; id?: unknown; snapshot?: unknown };
  if (data.channel !== BRIDGE_CHANNEL || data.type !== 'inspect-layers:result' || data.id !== id) return false;
  return data.snapshot === null || isLayerSnapshot(data.snapshot);
}

/** 진행 중인 3D 레이어 스냅샷 요청이 있으면 즉시 취소(null 정산)한다. */
export function cancelLayerSnapshotRequest(): void {
  const previous = layersInflight;
  layersInflight = null;
  previous?.cancel();
}

/**
 * MAIN world 브리지에 React Fiber 3D 레이어 스냅샷을 요청한다(FR-2·NFR-4).
 * 타임아웃·취소·미응답 시 `null`을 반환하며 예외를 던지지 않는다.
 */
export async function requestLayerSnapshot(
  maxLayers: number = MAX_LAYERS,
  timeoutMs: number = BRIDGE_LAYERS_TIMEOUT_MS,
): Promise<LayerSnapshot | null> {
  cancelLayerSnapshotRequest();

  const id = nextRequestId();
  let resolveResult: (result: LayerSnapshot | null) => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== window) return;
    if (!isBridgeLayersResult(event.data, id)) return;
    settle(event.data.snapshot);
  };

  const cleanup = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    if (layersInflight?.id === id) layersInflight = null;
  };

  function settle(result: LayerSnapshot | null): void {
    if (settled) return;
    settled = true;
    cleanup();
    resolveResult(result);
  }

  return new Promise<LayerSnapshot | null>((resolve) => {
    resolveResult = resolve;
    layersInflight = { id, cancel: () => settle(null) };

    window.addEventListener('message', onMessage);
    timer = setTimeout(() => settle(null), timeoutMs);

    const request: BridgeLayersRequestMessage = {
      channel: BRIDGE_CHANNEL,
      type: 'inspect-layers',
      id,
      maxLayers,
    };
    window.postMessage(request, '*');
  });
}

export const BRIDGE_TREE_TIMEOUT_MS = 500;

export interface TreeSnapshotRequestMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree';
  id: string;
  selectedMarker?: string;
}

export interface TreeSnapshotResultMessage extends ComponentTreeSnapshot {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:result';
  id: string;
}

export interface TreeMarkRequestMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:mark';
  id: string;
  nodeId: string;
  marker: string;
}

export interface TreeMarkResultMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:mark:result';
  id: string;
  found: boolean;
  reason?: TreeMarkReason;
}

export interface TreeClearMessage {
  channel: typeof BRIDGE_CHANNEL;
  type: 'tree:clear';
}

export type TreeMarkResolveReason = TreeMarkReason | 'timeout' | 'cancelled';

export type TreeMarkResolveResult =
  | { element: Element; reason?: undefined }
  | { element: null; reason?: TreeMarkResolveReason };

const TREE_MARK_REASONS = new Set<string>(['stale-snapshot', 'no-dom', 'disconnected', 'blocked']);
const ABANDONED_MARK_TTL_MS = 2_000;
const ABANDONED_MARK_LIMIT = 64;

/** 컴포넌트 트리 스냅샷·노드 마킹 전용 in-flight. 기존 `inflight`·`layersInflight`와 완전 분리한다. */
let treeInflight: { id: string; cancel: () => void } | null = null;
let treeMarkInflight: { id: string; cancel: () => void } | null = null;
/** 취소·타임아웃된 `tree:mark` 요청 ID별 회수 타이머. 늦게 도착한 마커를 DOM에서 즉시 회수한다(NFR-3·E-7). */
const abandonedMarkTimers = new Map<string, ReturnType<typeof setTimeout>>();
let abandonedListenerAttached = false;

function markerSelector(value: string): string {
  return `[${BRIDGE_MARKER_ATTR}="${value.replace(/["\\]/g, '\\$&')}"]`;
}

function removeMarkerByValue(value: string): void {
  const marked = document.querySelector(markerSelector(value));
  if (marked && marked.getAttribute(BRIDGE_MARKER_ATTR) === value) {
    marked.removeAttribute(BRIDGE_MARKER_ATTR);
  }
}

function detachAbandonedListenerIfEmpty(): void {
  if (abandonedListenerAttached && abandonedMarkTimers.size === 0) {
    window.removeEventListener('message', onAbandonedTreeMark);
    abandonedListenerAttached = false;
  }
}

function clearAbandonedMark(id: string): void {
  const timer = abandonedMarkTimers.get(id);
  if (timer !== undefined) clearTimeout(timer);
  abandonedMarkTimers.delete(id);
  detachAbandonedListenerIfEmpty();
}

function onAbandonedTreeMark(event: MessageEvent): void {
  if (event.source !== window) return;
  if (typeof event.data !== 'object' || event.data === null) return;
  const data = event.data as { channel?: unknown; type?: unknown; id?: unknown };
  if (data.channel !== BRIDGE_CHANNEL || data.type !== 'tree:mark:result' || typeof data.id !== 'string') return;
  if (!abandonedMarkTimers.has(data.id)) return;
  removeMarkerByValue(data.id);
  clearAbandonedMark(data.id);
}

function trackAbandonedMark(id: string): void {
  if (abandonedMarkTimers.has(id)) return;
  if (abandonedMarkTimers.size >= ABANDONED_MARK_LIMIT) {
    const oldest = abandonedMarkTimers.keys().next().value;
    if (oldest !== undefined) clearAbandonedMark(oldest);
  }
  if (!abandonedListenerAttached) {
    window.addEventListener('message', onAbandonedTreeMark);
    abandonedListenerAttached = true;
  }
  const timer = setTimeout(() => {
    removeMarkerByValue(id);
    clearAbandonedMark(id);
  }, ABANDONED_MARK_TTL_MS);
  abandonedMarkTimers.set(id, timer);
}

/** 컴포넌트 트리 스냅샷 브리지 응답 화이트리스트 검증. */
export function isTreeSnapshotResult(message: unknown, id: string): message is TreeSnapshotResultMessage {
  if (typeof message !== 'object' || message === null) return false;
  const data = message as { channel?: unknown; type?: unknown; id?: unknown };
  if (data.channel !== BRIDGE_CHANNEL || data.type !== 'tree:result' || data.id !== id) return false;
  return isComponentTreeSnapshot(data);
}

/** 트리 노드 대표 DOM 마킹 브리지 응답 화이트리스트 검증. */
export function isTreeMarkResult(message: unknown, id: string): message is TreeMarkResultMessage {
  if (typeof message !== 'object' || message === null) return false;
  const data = message as { channel?: unknown; type?: unknown; id?: unknown; found?: unknown; reason?: unknown };
  if (data.channel !== BRIDGE_CHANNEL || data.type !== 'tree:mark:result' || data.id !== id) return false;
  if (typeof data.found !== 'boolean') return false;
  return data.reason === undefined || (typeof data.reason === 'string' && TREE_MARK_REASONS.has(data.reason));
}

/** 진행 중인 컴포넌트 트리 스냅샷·노드 마킹 요청을 모두 즉시 취소한다. */
export function cancelTreeRequests(): void {
  const prevTree = treeInflight;
  treeInflight = null;
  prevTree?.cancel();

  const prevMark = treeMarkInflight;
  treeMarkInflight = null;
  prevMark?.cancel();
}

/** MAIN world 브리지의 컴포넌트 트리 Fiber 캐시를 비운다(deactivate 정리용). */
export function clearComponentTreeCache(): void {
  const message: TreeClearMessage = { channel: BRIDGE_CHANNEL, type: 'tree:clear' };
  window.postMessage(message, '*');
}

/**
 * MAIN world 브리지에 React 컴포넌트 트리 스냅샷을 요청한다(FR-2).
 * `selectedEl`이 주어지면 일회용 마커로 해당 요소의 최근접 컴포넌트 노드 ID도 함께 조회한다.
 */
export async function requestComponentTree(
  selectedEl?: Element | null,
  timeoutMs: number = BRIDGE_TREE_TIMEOUT_MS,
): Promise<ComponentTreeSnapshot | null> {
  const previous = treeInflight;
  treeInflight = null;
  previous?.cancel();

  const id = nextRequestId();
  const target = selectedEl?.isConnected ? selectedEl : null;
  let resolveResult: (result: ComponentTreeSnapshot | null) => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== window) return;
    if (!isTreeSnapshotResult(event.data, id)) return;
    const { supported, rootIds, nodes, selectedNodeId, truncated } = event.data;
    settle({ supported, rootIds, nodes, selectedNodeId, truncated });
  };

  const cleanup = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    if (target && target.getAttribute(BRIDGE_MARKER_ATTR) === id) {
      target.removeAttribute(BRIDGE_MARKER_ATTR);
    }
    if (treeInflight?.id === id) treeInflight = null;
  };

  function settle(result: ComponentTreeSnapshot | null): void {
    if (settled) return;
    settled = true;
    cleanup();
    resolveResult(result);
  }

  return new Promise<ComponentTreeSnapshot | null>((resolve) => {
    resolveResult = resolve;
    treeInflight = { id, cancel: () => settle(null) };

    if (target) target.setAttribute(BRIDGE_MARKER_ATTR, id);
    window.addEventListener('message', onMessage);
    timer = setTimeout(() => settle(null), timeoutMs);

    const request: TreeSnapshotRequestMessage = target
      ? { channel: BRIDGE_CHANNEL, type: 'tree', id, selectedMarker: id }
      : { channel: BRIDGE_CHANNEL, type: 'tree', id };
    window.postMessage(request, '*');
  });
}

/**
 * 트리 노드 ID에 대응하는 대표 DOM 요소를 MAIN world 일회용 마커로 해석한다(FR-6·FR-7).
 * 마커는 `try/finally` 및 `cleanup()`에서 즉시 제거하며, 획득한 요소에 차단 규칙을 재검증한다(NFR-3·E-5).
 */
export async function resolveTreeNodeElement(
  nodeId: string,
  timeoutMs: number = BRIDGE_TREE_TIMEOUT_MS,
): Promise<TreeMarkResolveResult> {
  const previous = treeMarkInflight;
  treeMarkInflight = null;
  previous?.cancel();

  const id = nextRequestId();
  let resolveResult: (result: TreeMarkResolveResult) => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== window) return;
    if (!isTreeMarkResult(event.data, id)) return;
    if (!event.data.found) {
      settle({ element: null, reason: event.data.reason });
      return;
    }

    let element: Element | null = null;
    try {
      element = document.querySelector(markerSelector(id));
    } finally {
      if (element && element.getAttribute(BRIDGE_MARKER_ATTR) === id) {
        element.removeAttribute(BRIDGE_MARKER_ATTR);
      } else {
        removeMarkerByValue(id);
      }
    }

    if (!element || !element.isConnected) {
      settle({ element: null, reason: 'disconnected' });
      return;
    }
    if (elementBlockedReason(element, document) !== null) {
      settle({ element: null, reason: 'blocked' });
      return;
    }
    settle({ element });
  };

  const cleanup = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    removeMarkerByValue(id);
    if (treeMarkInflight?.id === id) treeMarkInflight = null;
  };

  function settle(result: TreeMarkResolveResult, abandoned = false): void {
    if (settled) return;
    settled = true;
    cleanup();
    if (abandoned) trackAbandonedMark(id);
    resolveResult(result);
  }

  return new Promise<TreeMarkResolveResult>((resolve) => {
    resolveResult = resolve;
    treeMarkInflight = { id, cancel: () => settle({ element: null, reason: 'cancelled' }, true) };

    window.addEventListener('message', onMessage);
    timer = setTimeout(() => settle({ element: null, reason: 'timeout' }, true), timeoutMs);

    const request: TreeMarkRequestMessage = {
      channel: BRIDGE_CHANNEL,
      type: 'tree:mark',
      id,
      nodeId,
      marker: id,
    };
    window.postMessage(request, '*');
  });
}
