import type { ComponentTreeSnapshot, TreeNodeSnapshot } from './component-tree.js';

export const TREE_CSS = `
.tree-root {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tree-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tree-search {
  flex: 1 1 auto;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid #d0d4da;
  border-radius: 4px;
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  color: #1f2328;
  background: #ffffff;
}
.tree-refresh {
  flex: 0 0 auto;
  padding: 3px 8px;
  border: 1px solid #d0d4da;
  border-radius: 4px;
  background: #f6f8fa;
  color: #1f2328;
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.tree-refresh:disabled {
  opacity: 0.6;
  cursor: progress;
}
.tree-banner {
  padding: 4px 6px;
  border: 1px solid #d4a72c;
  border-radius: 4px;
  background: #fff8c5;
  color: #633c01;
  font-size: 11px;
}
.tree-focus-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px 6px;
  border: 1px solid #b6e3ff;
  border-radius: 4px;
  background: #ddf4ff;
  font-size: 11px;
}
.tree-breadcrumb {
  color: #0969da;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tree-focus-clear {
  align-self: flex-start;
  padding: 1px 6px;
  border: 1px solid #0969da;
  border-radius: 4px;
  background: #ffffff;
  color: #0969da;
  font: 11px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.tree-list {
  max-height: 320px;
  overflow: auto;
  border: 1px solid #d0d4da;
  border-radius: 5px;
  padding: 4px 2px;
  background: #ffffff;
}
.tree-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.4;
}
.tree-row:hover {
  background: #f6f8fa;
}
.tree-row.selected {
  background: #ddf4ff;
}
.tree-row.no-dom .tree-name {
  color: #656d76;
}
.tree-toggle {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  background: transparent;
  color: #57606a;
  font: 11px/1 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.tree-toggle-spacer {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
}
.tree-name {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: #1f2328;
  font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.tree-name:disabled {
  cursor: not-allowed;
}
.tree-badge {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  line-height: 1.5;
  white-space: nowrap;
}
.tree-badge-count {
  background: #eaeef2;
  color: #57606a;
}
.tree-badge-nodom {
  background: #f6f8fa;
  border: 1px solid #d0d4da;
  color: #656d76;
}
.tree-focus-btn {
  flex: 0 0 auto;
  padding: 0 5px;
  border: 1px solid #d0d4da;
  border-radius: 3px;
  background: #ffffff;
  color: #57606a;
  font: 10px/1.5 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.tree-focus-btn:hover {
  border-color: #0969da;
  color: #0969da;
}
.tree-empty {
  margin: 0;
  padding: 12px 8px;
  color: #656d76;
  font-size: 12px;
  text-align: center;
}
`;

/** 300px 패널 너비에 맞춘 들여쓰기 폭(px). */
const INDENT_PX = 10;

export interface TreeViewState {
  supported: boolean;
  rootIds: string[];
  nodesById: ReadonlyMap<string, TreeNodeSnapshot>;
  expandedIds: Set<string>;
  selectedNodeId: string | null;
  focusedRootId: string | null;
  query: string;
  truncated: boolean;
}

export interface VisibleTreeRow {
  node: TreeNodeSnapshot;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  selected: boolean;
  focused: boolean;
}

/** `nodeId`의 조상 노드 ID를 루트 → 직계 부모 순으로 돌려준다(자신 제외). */
export function ancestorIds(nodesById: ReadonlyMap<string, TreeNodeSnapshot>, nodeId: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>([nodeId]);
  let current = nodesById.get(nodeId)?.parentId ?? null;
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const parent = nodesById.get(current);
    if (!parent) break;
    result.push(parent.id);
    current = parent.parentId;
  }
  result.reverse();
  return result;
}

/** `targetId`가 `ancestorId` 자신이거나 그 자손인지 판별한다. */
export function isDescendantOrSelf(
  nodesById: ReadonlyMap<string, TreeNodeSnapshot>,
  ancestorId: string,
  targetId: string,
): boolean {
  if (ancestorId === targetId) return nodesById.has(targetId);
  return ancestorIds(nodesById, targetId).includes(ancestorId);
}

/** 스냅샷으로 트리 상태를 생성한다. 이전 상태가 있으면 펼침·검색어·집중 루트를 가능한 범위에서 보존한다. */
export function createTreeState(snapshot: ComponentTreeSnapshot, prev?: TreeViewState): TreeViewState {
  const nodesById = new Map<string, TreeNodeSnapshot>();
  for (const node of snapshot.nodes) nodesById.set(node.id, node);

  const expandedIds = new Set<string>();
  if (prev) {
    for (const id of prev.expandedIds) {
      if (nodesById.has(id)) expandedIds.add(id);
    }
  } else {
    // 초기 진입 시 루트와 1단계 자식을 펼쳐 계층 구조를 즉시 파악할 수 있게 한다.
    for (const rootId of snapshot.rootIds) {
      const root = nodesById.get(rootId);
      if (!root) continue;
      expandedIds.add(root.id);
      for (const childId of root.childrenIds) {
        if (nodesById.has(childId)) expandedIds.add(childId);
      }
    }
  }

  let focusedRootId: string | null =
    prev?.focusedRootId && nodesById.has(prev.focusedRootId) ? prev.focusedRootId : null;

  const rawSelected =
    snapshot.selectedNodeId !== null && nodesById.has(snapshot.selectedNodeId)
      ? snapshot.selectedNodeId
      : prev?.selectedNodeId && nodesById.has(prev.selectedNodeId)
        ? prev.selectedNodeId
        : null;

  if (rawSelected !== null) {
    for (const aid of ancestorIds(nodesById, rawSelected)) expandedIds.add(aid);
    if (focusedRootId !== null && !isDescendantOrSelf(nodesById, focusedRootId, rawSelected)) {
      focusedRootId = null;
    }
  }

  return {
    supported: snapshot.supported,
    rootIds: [...snapshot.rootIds],
    nodesById,
    expandedIds,
    selectedNodeId: rawSelected,
    focusedRootId,
    query: prev?.query ?? '',
    truncated: snapshot.truncated,
  };
}

/** 특정 노드의 펼침/접기 상태를 토글한다. */
export function toggleExpand(state: TreeViewState, nodeId: string): TreeViewState {
  if (!state.nodesById.has(nodeId)) return state;
  const expandedIds = new Set(state.expandedIds);
  if (expandedIds.has(nodeId)) expandedIds.delete(nodeId);
  else expandedIds.add(nodeId);
  return { ...state, expandedIds };
}

/** 지정 노드를 최상위 루트로 삼아 서브트리 집중 모드로 전환한다(FR-4). */
export function focusSubtree(state: TreeViewState, nodeId: string): TreeViewState {
  if (!state.nodesById.has(nodeId)) return state;
  const expandedIds = new Set(state.expandedIds);
  expandedIds.add(nodeId);
  return { ...state, focusedRootId: nodeId, expandedIds };
}

/** 서브트리 집중을 해제하고 전체 트리로 복귀한다(FR-4). */
export function clearFocus(state: TreeViewState): TreeViewState {
  if (state.focusedRootId === null) return state;
  return { ...state, focusedRootId: null };
}

/** 검색 필터 문자열을 갱신한다. */
export function setTreeQuery(state: TreeViewState, query: string): TreeViewState {
  if (state.query === query) return state;
  return { ...state, query };
}

/**
 * 노드를 선택 상태로 갱신하고 조상 노드를 자동 확장한다(FR-5).
 * 집중 서브트리 밖의 노드가 선택되면 전체 트리로 자동 해제한다.
 */
export function selectTreeNode(state: TreeViewState, nodeId: string | null): TreeViewState {
  if (nodeId === null || !state.nodesById.has(nodeId)) {
    return { ...state, selectedNodeId: null };
  }
  const expandedIds = new Set(state.expandedIds);
  for (const aid of ancestorIds(state.nodesById, nodeId)) expandedIds.add(aid);

  const focusedRootId =
    state.focusedRootId !== null && !isDescendantOrSelf(state.nodesById, state.focusedRootId, nodeId)
      ? null
      : state.focusedRootId;

  return {
    ...state,
    expandedIds,
    selectedNodeId: nodeId,
    focusedRootId,
  };
}

/** 현재 펼침·집중·검색 상태를 반영해 화면에 렌더링할 행 목록을 계산한다. */
export function visibleTreeRows(state: TreeViewState): VisibleTreeRow[] {
  if (!state.supported) return [];
  const startIds =
    state.focusedRootId !== null && state.nodesById.has(state.focusedRootId)
      ? [state.focusedRootId]
      : state.rootIds;
  const query = state.query.trim().toLowerCase();

  let visibleIds: Set<string> | null = null;
  if (query !== '') {
    visibleIds = new Set<string>();
    const markMatching = (id: string, visiting: Set<string>): boolean => {
      if (visiting.has(id)) return false;
      const node = state.nodesById.get(id);
      if (!node) return false;
      visiting.add(id);
      let matched = node.name.toLowerCase().includes(query);
      for (const childId of node.childrenIds) {
        if (markMatching(childId, visiting)) matched = true;
      }
      visiting.delete(id);
      if (matched) visibleIds?.add(id);
      return matched;
    };
    const visiting = new Set<string>();
    for (const rootId of startIds) markMatching(rootId, visiting);
  }

  const rows: VisibleTreeRow[] = [];
  const seen = new Set<string>();

  const walk = (id: string, depth: number): void => {
    if (seen.has(id)) return;
    if (visibleIds !== null && !visibleIds.has(id)) return;
    const node = state.nodesById.get(id);
    if (!node) return;
    seen.add(id);

    const hasChildren = node.childrenIds.length > 0;
    const expanded = visibleIds !== null ? hasChildren : state.expandedIds.has(id);
    rows.push({
      node,
      depth,
      hasChildren,
      expanded,
      selected: state.selectedNodeId === id,
      focused: state.focusedRootId === id,
    });

    if (expanded) {
      for (const childId of node.childrenIds) walk(childId, depth + 1);
    }
  };

  for (const rootId of startIds) walk(rootId, 0);
  return rows;
}

export interface TreeViewCallbacks {
  onHover(node: TreeNodeSnapshot | null): void;
  onSelect(node: TreeNodeSnapshot): void;
  onRefresh(): void;
}

export interface TreeView {
  setSnapshot(snapshot: ComponentTreeSnapshot): void;
  selectNode(nodeId: string | null): void;
  setLoading(loading: boolean): void;
  getState(): TreeViewState | null;
  dispose(): void;
}

/**
 * `<domirror-panel>` 내부 `트리` 탭 UI 렌더러(NFR-2: `textContent` 전용, `innerHTML` 0건).
 */
export function createTreeView(container: HTMLElement, callbacks: TreeViewCallbacks): TreeView {
  const root = document.createElement('div');
  root.className = 'tree-root';

  const toolbar = document.createElement('div');
  toolbar.className = 'tree-toolbar';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'tree-search';
  searchInput.placeholder = '컴포넌트 검색…';
  searchInput.setAttribute('aria-label', '컴포넌트 검색');

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'tree-refresh';
  refreshBtn.textContent = '새로고침';

  toolbar.append(searchInput, refreshBtn);

  const banner = document.createElement('div');
  banner.className = 'tree-banner';
  banner.textContent = '일부 노드 생략됨';
  banner.hidden = true;

  const focusBar = document.createElement('div');
  focusBar.className = 'tree-focus-bar';
  focusBar.hidden = true;

  const breadcrumb = document.createElement('div');
  breadcrumb.className = 'tree-breadcrumb';

  const clearFocusBtn = document.createElement('button');
  clearFocusBtn.type = 'button';
  clearFocusBtn.className = 'tree-focus-clear';
  clearFocusBtn.textContent = '전체 트리 보기';

  focusBar.append(breadcrumb, clearFocusBtn);

  const list = document.createElement('div');
  list.className = 'tree-list';
  list.setAttribute('role', 'tree');

  root.append(toolbar, banner, focusBar, list);
  container.replaceChildren(root);

  let state: TreeViewState | null = null;
  let disposed = false;

  const render = (scrollToSelected: boolean): void => {
    if (disposed) return;
    if (!state || !state.supported) {
      banner.hidden = true;
      focusBar.hidden = true;
      const empty = document.createElement('p');
      empty.className = 'tree-empty';
      empty.textContent = 'React 컴포넌트 트리를 찾지 못했습니다.';
      list.replaceChildren(empty);
      return;
    }

    banner.hidden = !state.truncated;

    if (state.focusedRootId !== null) {
      const focused = state.nodesById.get(state.focusedRootId);
      if (focused) {
        const trail = [
          ...ancestorIds(state.nodesById, focused.id).map((id) => state?.nodesById.get(id)?.name ?? id),
          focused.name,
        ];
        breadcrumb.textContent = trail.join(' › ');
        breadcrumb.title = trail.join(' › ');
        focusBar.hidden = false;
      } else {
        focusBar.hidden = true;
      }
    } else {
      focusBar.hidden = true;
    }

    const rows = visibleTreeRows(state);
    if (rows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'tree-empty';
      empty.textContent = state.query.trim() !== '' ? '검색 결과가 없습니다.' : '표시할 컴포넌트가 없습니다.';
      list.replaceChildren(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    let selectedRowEl: HTMLDivElement | null = null;

    for (const row of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'tree-row';
      if (row.selected) rowEl.classList.add('selected');
      if (!row.node.hasDom) rowEl.classList.add('no-dom');
      rowEl.setAttribute('role', 'treeitem');
      rowEl.setAttribute('aria-selected', row.selected ? 'true' : 'false');
      rowEl.dataset.nodeId = row.node.id;
      rowEl.style.paddingLeft = `${4 + row.depth * INDENT_PX}px`;

      if (row.hasChildren) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'tree-toggle';
        toggleBtn.textContent = row.expanded ? '▾' : '▸';
        toggleBtn.setAttribute('aria-label', row.expanded ? '접기' : '펼치기');
        toggleBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          if (!state) return;
          state = toggleExpand(state, row.node.id);
          render(false);
        });
        rowEl.append(toggleBtn);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'tree-toggle-spacer';
        rowEl.append(spacer);
      }

      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'tree-name';
      nameBtn.textContent = row.node.name;
      nameBtn.title = row.node.name;
      if (!row.node.hasDom) {
        nameBtn.disabled = true;
      } else {
        nameBtn.addEventListener('click', () => {
          callbacks.onSelect(row.node);
        });
        nameBtn.addEventListener('focus', () => {
          callbacks.onHover(row.node);
        });
        nameBtn.addEventListener('blur', () => {
          callbacks.onHover(null);
        });
      }
      rowEl.append(nameBtn);

      if (row.node.instanceCount >= 2) {
        const countBadge = document.createElement('span');
        countBadge.className = 'tree-badge tree-badge-count';
        countBadge.textContent = `×${row.node.instanceCount}`;
        rowEl.append(countBadge);
      }

      if (!row.node.hasDom) {
        const noDomBadge = document.createElement('span');
        noDomBadge.className = 'tree-badge tree-badge-nodom';
        noDomBadge.textContent = 'DOM 없음';
        rowEl.append(noDomBadge);
      }

      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'tree-focus-btn';
      focusBtn.textContent = '집중';
      focusBtn.title = `${row.node.name} 서브트리 집중`;
      focusBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!state) return;
        state = focusSubtree(state, row.node.id);
        render(false);
      });
      rowEl.append(focusBtn);

      rowEl.addEventListener('mouseenter', () => {
        callbacks.onHover(row.node.hasDom ? row.node : null);
      });

      if (row.selected) selectedRowEl = rowEl;
      fragment.append(rowEl);
    }

    list.replaceChildren(fragment);
    if (scrollToSelected && selectedRowEl) {
      selectedRowEl.scrollIntoView?.({ block: 'nearest' });
    }
  };

  const onSearchInput = (): void => {
    if (!state) return;
    state = setTreeQuery(state, searchInput.value);
    render(false);
  };

  const onRefreshClick = (): void => {
    callbacks.onRefresh();
  };

  const onClearFocusClick = (): void => {
    if (!state) return;
    state = clearFocus(state);
    render(false);
  };

  const onListLeave = (): void => {
    callbacks.onHover(null);
  };

  searchInput.addEventListener('input', onSearchInput);
  refreshBtn.addEventListener('click', onRefreshClick);
  clearFocusBtn.addEventListener('click', onClearFocusClick);
  list.addEventListener('mouseleave', onListLeave);

  return {
    setSnapshot(snapshot: ComponentTreeSnapshot) {
      if (disposed) return;
      const prevSelected = state?.selectedNodeId ?? null;
      state = createTreeState(snapshot, state ?? undefined);
      searchInput.value = state.query;
      render(state.selectedNodeId !== null && state.selectedNodeId !== prevSelected);
    },
    selectNode(nodeId: string | null) {
      if (disposed || !state) return;
      state = selectTreeNode(state, nodeId);
      render(nodeId !== null);
    },
    setLoading(loading: boolean) {
      if (disposed) return;
      refreshBtn.disabled = loading;
      refreshBtn.textContent = loading ? '조회 중…' : '새로고침';
    },
    getState() {
      return state;
    },
    dispose() {
      disposed = true;
      searchInput.removeEventListener('input', onSearchInput);
      refreshBtn.removeEventListener('click', onRefreshClick);
      clearFocusBtn.removeEventListener('click', onClearFocusClick);
      list.removeEventListener('mouseleave', onListLeave);
      container.replaceChildren();
    },
  };
}
