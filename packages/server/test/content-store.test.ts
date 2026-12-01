import type { ContentChangeInput } from '@domirror/shared';
import { describe, expect, it } from 'vitest';
import { ContentChangeStore } from '../src/content-store.js';

function textChange(id: string, after = '새 문구'): ContentChangeInput {
  return {
    id,
    kind: 'text',
    source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
    selectorHint: 'p.lead',
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-12-01T00:00:00.000Z',
    before: '기존 문구',
    after,
    diff: [
      { op: 'delete', text: '기존' },
      { op: 'insert', text: '새' },
      { op: 'equal', text: ' 문구' },
    ],
  };
}

describe('ContentChangeStore', () => {
  it('upsert는 pending으로 저장하고 id를 순서대로 반환한다', () => {
    const store = new ContentChangeStore();
    expect(store.upsert([textChange('a'), textChange('b')])).toEqual(['a', 'b']);
    expect(store.pendingCount()).toBe(2);
    expect(store.listPending().map((c) => c.status)).toEqual(['pending', 'pending']);
  });

  it('markApplied는 applied·notFound를 나누고 멱등하게 동작한다', () => {
    const store = new ContentChangeStore();
    store.upsert([textChange('a'), textChange('b')]);
    expect(store.markApplied(['a', 'a', 'x'])).toEqual({ applied: ['a'], notFound: ['x'] });
    expect(store.listPending().map((c) => c.id)).toEqual(['b']);
    expect(store.pendingCount()).toBe(1);
  });

  it('setStatus는 in_progress 전환·pending 복귀·미존재 notFound·중복 제거를 처리한다 (INT-026 AC-2)', () => {
    const store = new ContentChangeStore();
    store.upsert([textChange('a'), textChange('b')]);

    expect(store.setStatus(['a', 'a', 'missing'], 'in_progress')).toEqual({
      updated: ['a'],
      notFound: ['missing'],
    });
    expect(store.listPending().map((c) => c.id)).toEqual(['b']);
    expect(store.pendingCount()).toBe(1);
    expect(store.listStatuses()).toEqual([
      { id: 'a', status: 'in_progress' },
      { id: 'b', status: 'pending' },
    ]);

    expect(store.setStatus(['a'], 'pending')).toEqual({ updated: ['a'], notFound: [] });
    expect(store.listPending().map((c) => c.id)).toEqual(['a', 'b']);
    expect(store.pendingCount()).toBe(2);
  });

  it('in_progress 항목에 같은 id를 재전송하면 pending으로 리셋한다 (INT-026 E-8)', () => {
    const store = new ContentChangeStore();
    store.upsert([textChange('a', '1차')]);
    store.setStatus(['a'], 'in_progress');
    expect(store.pendingCount()).toBe(0);

    store.upsert([textChange('a', '2차')]);
    expect(store.pendingCount()).toBe(1);
    expect(store.listStatuses()).toEqual([{ id: 'a', status: 'pending' }]);
  });
});
