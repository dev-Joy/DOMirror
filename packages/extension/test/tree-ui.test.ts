import { describe, expect, it } from 'vitest';
import type { ComponentTreeSnapshot } from '../src/component-tree.js';
import {
  ancestorIds,
  clearFocus,
  createTreeState,
  focusSubtree,
  isDescendantOrSelf,
  selectTreeNode,
  setTreeQuery,
  toggleExpand,
  visibleTreeRows,
} from '../src/tree-ui.js';

const sampleSnapshot: ComponentTreeSnapshot = {
  supported: true,
  rootIds: ['n0'],
  nodes: [
    { id: 'n0', name: 'App', parentId: null, childrenIds: ['n1', 'n2'], instanceCount: 1, hasDom: true },
    { id: 'n1', name: 'Header', parentId: 'n0', childrenIds: ['n3'], instanceCount: 1, hasDom: true },
    { id: 'n2', name: 'Main', parentId: 'n0', childrenIds: ['n4', 'n5'], instanceCount: 1, hasDom: true },
    { id: 'n3', name: 'NavLink', parentId: 'n1', childrenIds: [], instanceCount: 2, hasDom: true },
    { id: 'n4', name: 'Card', parentId: 'n2', childrenIds: ['n6'], instanceCount: 2, hasDom: true },
    { id: 'n5', name: 'EmptyGuard', parentId: 'n2', childrenIds: [], instanceCount: 1, hasDom: false },
    { id: 'n6', name: 'CardButton', parentId: 'n4', childrenIds: [], instanceCount: 1, hasDom: true },
  ],
  selectedNodeId: null,
  truncated: false,
};

describe('tree-ui 순수 상태 함수 (INT-015)', () => {
  it('초기 스냅샷에서 루트와 1단계 자식을 펼치고 행 목록을 계산한다', () => {
    const state = createTreeState(sampleSnapshot);
    const rows = visibleTreeRows(state);
    // n0(depth 0) → n1(depth 1) → n3(depth 2), n2(depth 1) → n4(depth 2, 접힘), n5(depth 2)
    expect(rows.map((r) => `${r.node.id}:${r.depth}`)).toEqual([
      'n0:0',
      'n1:1',
      'n3:2',
      'n2:1',
      'n4:2',
      'n5:2',
    ]);
  });

  it('toggleExpand로 노드를 접고 펼칠 수 있다', () => {
    let state = createTreeState(sampleSnapshot);
    state = toggleExpand(state, 'n1');
    expect(visibleTreeRows(state).map((r) => r.node.id)).toEqual(['n0', 'n1', 'n2', 'n4', 'n5']);

    state = toggleExpand(state, 'n4');
    expect(visibleTreeRows(state).map((r) => r.node.id)).toEqual(['n0', 'n1', 'n2', 'n4', 'n6', 'n5']);
  });

  it('focusSubtree로 특정 서브트리만 격리하고 clearFocus로 전체 트리에 복귀한다', () => {
    let state = createTreeState(sampleSnapshot);
    state = focusSubtree(state, 'n4');
    expect(state.focusedRootId).toBe('n4');
    expect(visibleTreeRows(state).map((r) => `${r.node.id}:${r.depth}`)).toEqual(['n4:0', 'n6:1']);

    state = clearFocus(state);
    expect(state.focusedRootId).toBeNull();
    expect(visibleTreeRows(state)[0].node.id).toBe('n0');
  });

  it('selectTreeNode는 선택 노드의 조상을 자동 확장하고, 집중 서브트리 외부 선택 시 집중을 자동 해제한다', () => {
    let state = createTreeState(sampleSnapshot);
    state = toggleExpand(state, 'n2'); // n2 접기
    state = focusSubtree(state, 'n1'); // Header 서브트리 집중

    // 집중 서브트리 밖인 n6(CardButton) 선택 → 집중 자동 해제 + 조상 n0, n2, n4 자동 확장
    state = selectTreeNode(state, 'n6');
    expect(state.selectedNodeId).toBe('n6');
    expect(state.focusedRootId).toBeNull();
    expect(state.expandedIds.has('n0')).toBe(true);
    expect(state.expandedIds.has('n2')).toBe(true);
    expect(state.expandedIds.has('n4')).toBe(true);
    expect(visibleTreeRows(state).some((r) => r.node.id === 'n6' && r.selected)).toBe(true);
  });

  it('집중 서브트리 내부 노드 선택 시 집중 상태를 유지한다', () => {
    let state = createTreeState(sampleSnapshot);
    state = focusSubtree(state, 'n2');
    state = selectTreeNode(state, 'n6');
    expect(state.focusedRootId).toBe('n2');
    expect(state.selectedNodeId).toBe('n6');
    expect(isDescendantOrSelf(state.nodesById, 'n2', 'n6')).toBe(true);
    expect(ancestorIds(state.nodesById, 'n6')).toEqual(['n0', 'n2', 'n4']);
  });

  it('검색 필터는 대소문자 무관 매칭 노드와 그 조상 경로만 표시한다', () => {
    let state = createTreeState(sampleSnapshot);
    state = setTreeQuery(state, 'button');
    expect(visibleTreeRows(state).map((r) => r.node.id)).toEqual(['n0', 'n2', 'n4', 'n6']);

    state = setTreeQuery(state, 'nonexistent');
    expect(visibleTreeRows(state)).toEqual([]);
  });

  it('hasDom: false 노드도 트리 탐색·집중이 가능하다', () => {
    let state = createTreeState(sampleSnapshot);
    state = focusSubtree(state, 'n5');
    const rows = visibleTreeRows(state);
    expect(rows).toHaveLength(1);
    expect(rows[0].node.id).toBe('n5');
    expect(rows[0].node.hasDom).toBe(false);
  });

  it('스냅샷 갱신 시 유효한 펼침·검색어·집중 상태를 보존하고 사라진 노드는 정리한다', () => {
    let prev = createTreeState(sampleSnapshot);
    prev = toggleExpand(prev, 'n4');
    prev = setTreeQuery(prev, 'card');
    prev = focusSubtree(prev, 'n2');

    const refreshed = createTreeState(sampleSnapshot, prev);
    expect(refreshed.query).toBe('card');
    expect(refreshed.focusedRootId).toBe('n2');
    expect(refreshed.expandedIds.has('n4')).toBe(true);

    // n2가 사라진 새 스냅샷에서는 집중 상태가 안전하게 해제된다
    const shrunk: ComponentTreeSnapshot = {
      supported: true,
      rootIds: ['n0'],
      nodes: [sampleSnapshot.nodes[0], sampleSnapshot.nodes[1]],
      selectedNodeId: null,
      truncated: false,
    };
    const afterShrink = createTreeState(shrunk, prev);
    expect(afterShrink.focusedRootId).toBeNull();
    expect(afterShrink.expandedIds.has('n4')).toBe(false);
  });
});
