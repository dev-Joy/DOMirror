import { diffPropsTreePaths, type PropsTreeEntry, type PropsTreeNode } from './props-tree.js';

/** 실시간 Props 폴링 기본 주기(ms). */
export const LIVE_POLL_INTERVAL_MS = 1000;

export const PROPS_INSPECTOR_CSS = `
.props-box {
  margin: 0 0 8px;
  padding: 6px 8px;
  border: 1px solid #d0d4da;
  border-radius: 6px;
  background: #f6f8fa;
}
.props-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 0 0 4px;
}
.props-title {
  font-size: 12px;
  font-weight: 600;
  color: #1f2328;
}
.props-actions {
  display: flex;
  gap: 4px;
}
.props-btn {
  padding: 1px 6px;
  border: 1px solid #d0d4da;
  border-radius: 4px;
  background: #ffffff;
  color: #1f2328;
  font: 11px/1.5 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.props-btn[aria-pressed='true'] {
  border-color: #0969da;
  background: #0969da;
  color: #ffffff;
}
.props-empty {
  margin: 0;
  color: #59636e;
  font-size: 12px;
}
.props-tree {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 180px;
  overflow: auto;
  font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
}
.props-tree ul {
  list-style: none;
  margin: 0;
  padding-left: 12px;
}
.props-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
  padding: 1px 2px;
  border-radius: 3px;
  word-break: break-all;
}
.props-row.props-expandable {
  cursor: pointer;
}
.props-row.props-expandable:hover {
  background: #eaeef2;
}
.props-row.props-changed {
  background: #fff8c5;
}
.props-caret {
  display: inline-block;
  width: 10px;
  flex: none;
  color: #59636e;
  text-align: center;
}
.props-key {
  color: #0550ae;
  font-weight: 600;
}
.props-val {
  color: #1f2328;
}
.props-val[data-kind='string'] { color: #0a3069; }
.props-val[data-kind='number'],
.props-val[data-kind='boolean'],
.props-val[data-kind='bigint'] { color: #0550ae; }
.props-val[data-kind='null'],
.props-val[data-kind='undefined'],
.props-val[data-kind='masked'] { color: #59636e; }
.props-val[data-kind='function'],
.props-val[data-kind='element'],
.props-val[data-kind='dom'] { color: #8250df; }
.props-val[data-kind='error'],
.props-val[data-kind='circular'] { color: #cf222e; }
.props-more {
  padding: 1px 2px 1px 16px;
  color: #59636e;
  font-style: italic;
}
`;

export interface LivePollOptions {
  intervalMs?: number;
  onTick: () => Promise<void> | void;
  shouldStop?: () => boolean;
  shouldPause?: () => boolean;
  onStop?: () => void;
}

export interface LivePollController {
  isRunning(): boolean;
  start(): boolean;
  stop(): void;
  dispose(): void;
}

/**
 * DOM 무의존 실시간 폴링 컨트롤러(INT-016).
 * `inProgress` 중복 방지, `shouldStop()` 즉시 중단, `shouldPause()` 스킵, `dispose()` 완전 정리를 보장한다.
 */
export function createLivePollController(options: LivePollOptions): LivePollController {
  const intervalMs = options.intervalMs ?? LIVE_POLL_INTERVAL_MS;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let inProgress = false;
  let disposed = false;

  const stop = (): void => {
    running = false;
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const tick = (): void => {
    if (disposed || !running) return;
    if (options.shouldStop?.()) {
      stop();
      options.onStop?.();
      return;
    }
    if (options.shouldPause?.() || inProgress) return;
    inProgress = true;
    Promise.resolve()
      .then(() => options.onTick())
      .catch(() => undefined)
      .finally(() => {
        inProgress = false;
      });
  };

  return {
    isRunning() {
      return running;
    },
    start() {
      if (disposed) return false;
      if (running) return true;
      if (options.shouldStop?.()) {
        options.onStop?.();
        return false;
      }
      running = true;
      timer = setInterval(tick, intervalMs);
      return true;
    },
    stop,
    dispose() {
      disposed = true;
      stop();
    },
  };
}

/** 트리 경로의 펼침/접힘 상태를 불변 집합으로 토글한다. */
export function toggleExpandedPath(expanded: ReadonlySet<string>, path: string): Set<string> {
  const next = new Set(expanded);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  return next;
}

export interface PropsInspectorHandlers {
  onRefresh(): void;
  onToggleLive(enabled: boolean): void;
}

export interface PropsInspectorState {
  visible: boolean;
  tree?: PropsTreeNode;
  live: boolean;
  resetExpanded?: boolean;
}

export interface PropsInspector {
  update(state: PropsInspectorState): void;
  dispose(): void;
}

function isExpandable(node: PropsTreeNode): boolean {
  if (node.kind !== 'object' && node.kind !== 'array') return false;
  return (node.entries !== undefined && node.entries.length > 0) || (node.truncatedCount !== undefined && node.truncatedCount > 0);
}

/**
 * Shadow DOM 내부 중첩 Props 인스펙터 UI(INT-016).
 * XSS 방지를 위해 `innerHTML`을 사용하지 않고 `createElement` + `textContent`만 사용한다.
 */
export function createPropsInspector(container: HTMLElement, handlers: PropsInspectorHandlers): PropsInspector {
  let expandedPaths = new Set<string>();
  let prevTree: PropsTreeNode | undefined;
  let currentState: PropsInspectorState = { visible: false, live: false };
  let disposed = false;

  const renderEntries = (
    entries: readonly PropsTreeEntry[],
    prefix: string,
    changedPaths: ReadonlySet<string>,
  ): HTMLUListElement => {
    const ul = document.createElement('ul');
    if (prefix === '') {
      ul.className = 'props-tree';
      ul.setAttribute('role', 'tree');
    } else {
      ul.setAttribute('role', 'group');
    }

    for (const entry of entries) {
      const path = prefix ? `${prefix}.${entry.key}` : entry.key;
      const expandable = isExpandable(entry.node);
      const expanded = expandable && expandedPaths.has(path);

      const li = document.createElement('li');
      li.setAttribute('role', 'treeitem');
      if (expandable) li.setAttribute('aria-expanded', expanded ? 'true' : 'false');

      const row = document.createElement('div');
      row.className = 'props-row';
      if (expandable) {
        row.classList.add('props-expandable');
        row.tabIndex = 0;
        const onToggle = (): void => {
          if (disposed) return;
          expandedPaths = toggleExpandedPath(expandedPaths, path);
          render(changedPaths);
        };
        row.addEventListener('click', onToggle);
        row.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggle();
          }
        });
      }
      if (changedPaths.has(path)) row.classList.add('props-changed');

      const caret = document.createElement('span');
      caret.className = 'props-caret';
      caret.textContent = expandable ? (expanded ? '▾' : '▸') : '';

      const keySpan = document.createElement('span');
      keySpan.className = 'props-key';
      keySpan.textContent = `${entry.key}:`;

      const valSpan = document.createElement('span');
      valSpan.className = 'props-val';
      valSpan.dataset.kind = entry.node.kind;
      valSpan.textContent = entry.node.preview;

      row.append(caret, keySpan, valSpan);
      li.append(row);

      if (expandable && expanded) {
        const childList = renderEntries(entry.node.entries ?? [], path, changedPaths);
        if (entry.node.truncatedCount && entry.node.truncatedCount > 0) {
          const more = document.createElement('li');
          more.className = 'props-more';
          more.textContent = `+${entry.node.truncatedCount} more`;
          childList.append(more);
        }
        li.append(childList);
      }

      ul.append(li);
    }

    return ul;
  };

  const render = (changedPaths: ReadonlySet<string>): void => {
    if (disposed) return;
    if (!currentState.visible) {
      container.replaceChildren();
      return;
    }

    const box = document.createElement('div');
    box.className = 'props-box';

    const head = document.createElement('div');
    head.className = 'props-head';

    const title = document.createElement('span');
    title.className = 'props-title';
    title.textContent = 'Props';

    const actions = document.createElement('div');
    actions.className = 'props-actions';

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'props-btn';
    refreshBtn.textContent = '새로고침';
    refreshBtn.addEventListener('click', () => {
      if (!disposed) handlers.onRefresh();
    });

    const liveBtn = document.createElement('button');
    liveBtn.type = 'button';
    liveBtn.className = 'props-btn';
    liveBtn.textContent = '실시간';
    liveBtn.setAttribute('aria-pressed', currentState.live ? 'true' : 'false');
    liveBtn.addEventListener('click', () => {
      if (!disposed) handlers.onToggleLive(!currentState.live);
    });

    actions.append(refreshBtn, liveBtn);
    head.append(title, actions);
    box.append(head);

    const tree = currentState.tree;
    const entries = tree?.entries ?? [];
    if (entries.length === 0 && (!tree?.truncatedCount || tree.truncatedCount <= 0)) {
      const empty = document.createElement('p');
      empty.className = 'props-empty';
      empty.textContent = 'props 없음';
      box.append(empty);
    } else {
      const list = renderEntries(entries, '', changedPaths);
      if (tree?.truncatedCount && tree.truncatedCount > 0) {
        const more = document.createElement('li');
        more.className = 'props-more';
        more.textContent = `+${tree.truncatedCount} more`;
        list.append(more);
      }
      box.append(list);
    }

    container.replaceChildren(box);
  };

  return {
    update(state) {
      if (disposed) return;
      if (state.resetExpanded) {
        expandedPaths = new Set<string>();
        prevTree = undefined;
      }
      const changedPaths = state.visible && state.tree ? diffPropsTreePaths(prevTree, state.tree) : new Set<string>();
      prevTree = state.visible ? state.tree : undefined;
      currentState = state;
      render(changedPaths);
    },
    dispose() {
      disposed = true;
      expandedPaths.clear();
      prevTree = undefined;
      container.replaceChildren();
    },
  };
}
