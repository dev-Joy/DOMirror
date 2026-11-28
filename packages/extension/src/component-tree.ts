import { collectFiberRoots, FIBER_VISIT_LIMIT, fiberFromDevtools, type DevtoolsHook } from './devtools-hook.js';
import { currentTreeRoot } from './instance-count.js';
import { elementBlockedReason } from './picker.js';
import {
  componentName,
  fiberFromNode,
  HOST_COMPONENT,
  isComponentTag,
  nearestComponent,
  type FiberLike,
} from './react-runtime.js';

/** 트리 스냅샷 최대 컴포넌트 노드 수(NFR-4). */
export const MAX_TREE_NODES = 2_000;
/** DevTools hook이 없을 때 `__reactFiber$` 루트를 찾기 위한 DOM BFS 상한. */
export const TREE_DOM_PROBE_LIMIT = 2_000;
/** 컴포넌트 Fiber의 대표 HostComponent DOM 탐색 스텝 상한. */
export const TREE_HOST_SEARCH_LIMIT = 200;

const PANEL_HOST_TAG = 'DOMIRROR-PANEL';

export interface TreeElementLike {
  readonly nodeType?: number;
  readonly tagName: string;
  readonly isConnected?: boolean;
  readonly children?: ArrayLike<TreeElementLike>;
  getRootNode?(): unknown;
  setAttribute?(name: string, value: string): void;
}

export interface TreeDocumentLike {
  readonly documentElement: TreeElementLike | null;
  readonly body: TreeElementLike | null;
}

export interface TreeNodeSnapshot {
  id: string;
  name: string;
  parentId: string | null;
  childrenIds: string[];
  instanceCount: number;
  hasDom: boolean;
}

export interface ComponentTreeSnapshot {
  supported: boolean;
  rootIds: string[];
  nodes: TreeNodeSnapshot[];
  selectedNodeId: string | null;
  truncated: boolean;
}

export interface ComponentTreeBuildResult {
  snapshot: ComponentTreeSnapshot;
  fiberById: Map<string, FiberLike>;
}

export type TreeMarkReason = 'stale-snapshot' | 'no-dom' | 'disconnected' | 'blocked';

export type ResolveHostResult =
  | { element: TreeElementLike; reason?: undefined }
  | { element: null; reason: TreeMarkReason };

export interface BuildComponentTreeOptions {
  readonly hook?: DevtoolsHook | null;
  readonly selectedElement?: unknown;
  readonly visitLimit?: number;
  readonly maxNodes?: number;
  readonly isExcluded?: (el: TreeElementLike) => boolean;
}

function isHostElement(value: unknown): value is TreeElementLike {
  if (typeof value !== 'object' || value === null) return false;
  if (typeof HTMLElement !== 'undefined') {
    if (value instanceof HTMLElement) return true;
    if (typeof SVGElement !== 'undefined' && value instanceof SVGElement) return true;
    return false;
  }
  const candidate = value as { nodeType?: unknown; tagName?: unknown };
  return candidate.nodeType === 1 && typeof candidate.tagName === 'string' && candidate.tagName.length > 0;
}

function isExcludedHost(el: TreeElementLike, isExcluded?: (el: TreeElementLike) => boolean): boolean {
  return el.tagName.toUpperCase() === PANEL_HOST_TAG || Boolean(isExcluded?.(el));
}

/**
 * 컴포넌트 Fiber의 대표 HostComponent DOM 요소를 `tree:mark` 용도로 해석한다.
 * 자기 `sibling`은 탐색하지 않고 `componentFiber.child` 서브트리만 DFS로 훑는다(상한 `TREE_HOST_SEARCH_LIMIT`).
 */
export function resolveFiberHostForMark(
  fiber: FiberLike | null | undefined,
  doc: TreeDocumentLike,
  isExcluded?: (el: TreeElementLike) => boolean,
): ResolveHostResult {
  if (!fiber) return { element: null, reason: 'stale-snapshot' };
  if (!fiber.child) return { element: null, reason: 'no-dom' };

  const stack: FiberLike[] = [fiber.child];
  const seen = new Set<FiberLike>([fiber]);
  let steps = 0;
  let sawDisconnected = false;
  let sawBlocked = false;

  while (stack.length > 0 && steps < TREE_HOST_SEARCH_LIMIT) {
    const node = stack.pop();
    if (!node || seen.has(node)) continue;
    seen.add(node);
    steps += 1;

    if (node.tag === HOST_COMPONENT && isHostElement(node.stateNode)) {
      const el = node.stateNode;
      if (isExcludedHost(el, isExcluded)) {
        sawBlocked = true;
      } else if (elementBlockedReason(el, doc) !== null) {
        sawBlocked = true;
      } else if (el.isConnected === false) {
        sawDisconnected = true;
      } else if (typeof el.getRootNode === 'function' && el.getRootNode() !== doc) {
        sawBlocked = true;
      } else {
        return { element: el };
      }
    }

    if (node.sibling) stack.push(node.sibling);
    if (node.child) stack.push(node.child);
  }

  if (sawDisconnected) return { element: null, reason: 'disconnected' };
  if (sawBlocked) return { element: null, reason: 'blocked' };
  return { element: null, reason: 'no-dom' };
}

/** 컴포넌트 Fiber의 연결된 대표 HostComponent DOM 요소를 찾는다(없으면 null). */
export function findPrimaryHostElement(
  componentFiber: FiberLike,
  doc: TreeDocumentLike,
  isExcluded?: (el: TreeElementLike) => boolean,
): TreeElementLike | null {
  return resolveFiberHostForMark(componentFiber, doc, isExcluded).element;
}

function collectRootsFromDom(
  body: TreeElementLike | null,
  roots: Set<FiberLike>,
  visitLimit: number,
  isExcluded?: (el: TreeElementLike) => boolean,
): void {
  if (!body) return;
  const queue: TreeElementLike[] = [body];
  let head = 0;
  let probed = 0;

  while (head < queue.length && probed < TREE_DOM_PROBE_LIMIT) {
    const el = queue[head];
    head += 1;
    probed += 1;

    if (isExcludedHost(el, isExcluded)) continue;

    const fiber = fiberFromNode(el);
    if (fiber) {
      const root = currentTreeRoot(fiber, visitLimit);
      if (root) roots.add(root);
    }

    const children = el.children;
    if (!children) continue;
    for (let i = 0; i < children.length; i += 1) {
      if (queue.length >= TREE_DOM_PROBE_LIMIT) break;
      const child = children[i];
      if (child) queue.push(child);
    }
  }
}

function resolveSelectedComponent(hook: DevtoolsHook | null | undefined, selectedElement: unknown): FiberLike | null {
  if (selectedElement === null || selectedElement === undefined) return null;
  const fiber = fiberFromDevtools(hook, selectedElement) ?? fiberFromNode(selectedElement);
  if (!fiber) return null;
  return isComponentTag(fiber.tag) ? fiber : nearestComponent(fiber);
}

/**
 * 현재 커밋된 React Fiber 트리를 직렬화해 컴포넌트 트리 스냅샷과 `fiberById` 맵을 생성한다(FR-2·NFR-4).
 * DevTools hook 루트를 우선 사용하고, 없으면 `doc.body` 하위 DOM BFS로 폴백한다.
 */
export function buildComponentTree(
  doc: TreeDocumentLike,
  options: BuildComponentTreeOptions = {},
): ComponentTreeBuildResult {
  const visitLimit =
    options.visitLimit !== undefined && Number.isInteger(options.visitLimit) && options.visitLimit > 0
      ? options.visitLimit
      : FIBER_VISIT_LIMIT;
  const maxNodes =
    options.maxNodes !== undefined && Number.isInteger(options.maxNodes) && options.maxNodes > 0
      ? options.maxNodes
      : MAX_TREE_NODES;

  const roots = new Set<FiberLike>(collectFiberRoots(options.hook));
  if (roots.size === 0) {
    collectRootsFromDom(doc.body, roots, visitLimit, options.isExcluded);
  }
  if (roots.size === 0) {
    return {
      snapshot: { supported: false, rootIds: [], nodes: [], selectedNodeId: null, truncated: false },
      fiberById: new Map(),
    };
  }

  const targetComponent = resolveSelectedComponent(options.hook, options.selectedElement);
  const targetAlternate = targetComponent?.alternate ?? null;

  const rootIds: string[] = [];
  const nodes: TreeNodeSnapshot[] = [];
  const nodeById = new Map<string, TreeNodeSnapshot>();
  const fiberById = new Map<string, FiberLike>();
  const typeCounts = new Map<unknown, number>();
  const seen = new Set<FiberLike>();

  let visited = 0;
  let truncated = false;
  let selectedNodeId: string | null = null;

  for (const root of roots) {
    if (truncated) break;
    const stack: Array<{ fiber: FiberLike; parentId: string | null }> = [{ fiber: root, parentId: null }];

    while (stack.length > 0) {
      const entry = stack.pop();
      if (!entry) continue;
      const { fiber, parentId } = entry;
      if (seen.has(fiber)) continue;
      if (visited >= visitLimit) {
        truncated = true;
        break;
      }
      seen.add(fiber);
      visited += 1;

      let nextParentId = parentId;
      if (isComponentTag(fiber.tag)) {
        if (nodes.length >= maxNodes) {
          truncated = true;
          break;
        }
        const id = `n${nodes.length}`;
        const node: TreeNodeSnapshot = {
          id,
          name: componentName(fiber),
          parentId,
          childrenIds: [],
          instanceCount: 1,
          hasDom: findPrimaryHostElement(fiber, doc, options.isExcluded) !== null,
        };
        nodes.push(node);
        nodeById.set(id, node);
        fiberById.set(id, fiber);

        if (parentId === null) {
          rootIds.push(id);
        } else {
          nodeById.get(parentId)?.childrenIds.push(id);
        }

        if (fiber.type !== null && fiber.type !== undefined) {
          typeCounts.set(fiber.type, (typeCounts.get(fiber.type) ?? 0) + 1);
        }

        if (
          selectedNodeId === null &&
          targetComponent !== null &&
          (fiber === targetComponent || (targetAlternate !== null && fiber === targetAlternate))
        ) {
          selectedNodeId = id;
        }

        nextParentId = id;
      }

      if (fiber.sibling) stack.push({ fiber: fiber.sibling, parentId });
      if (fiber.child) stack.push({ fiber: fiber.child, parentId: nextParentId });
    }
  }

  for (const node of nodes) {
    const fiber = fiberById.get(node.id);
    if (fiber && fiber.type !== null && fiber.type !== undefined) {
      node.instanceCount = typeCounts.get(fiber.type) ?? 1;
    }
  }

  return {
    snapshot: {
      supported: true,
      rootIds,
      nodes,
      selectedNodeId,
      truncated,
    },
    fiberById,
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0);
}

function isTreeNodeSnapshot(value: unknown): value is TreeNodeSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const node = value as Record<string, unknown>;
  return (
    typeof node.id === 'string' &&
    node.id.length > 0 &&
    typeof node.name === 'string' &&
    node.name.length > 0 &&
    (node.parentId === null || (typeof node.parentId === 'string' && node.parentId.length > 0)) &&
    isStringArray(node.childrenIds) &&
    typeof node.instanceCount === 'number' &&
    Number.isInteger(node.instanceCount) &&
    node.instanceCount >= 1 &&
    typeof node.hasDom === 'boolean'
  );
}

/** 브리지로 수신한 컴포넌트 트리 스냅샷 화이트리스트 검증. */
export function isComponentTreeSnapshot(value: unknown): value is ComponentTreeSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const snap = value as Record<string, unknown>;
  if (typeof snap.supported !== 'boolean' || typeof snap.truncated !== 'boolean') return false;
  if (snap.selectedNodeId !== null && (typeof snap.selectedNodeId !== 'string' || snap.selectedNodeId.length === 0)) {
    return false;
  }
  if (!isStringArray(snap.rootIds)) return false;
  if (!Array.isArray(snap.nodes) || snap.nodes.length > MAX_TREE_NODES) return false;
  return snap.nodes.every((node) => isTreeNodeSnapshot(node));
}
