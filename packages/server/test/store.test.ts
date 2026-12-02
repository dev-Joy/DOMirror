import type { StyleChangeInput } from '@domirror/shared';
import { describe, expect, it } from 'vitest';
import { ChangeStore } from '../src/store.js';

function change(id: string, after = '16px'): StyleChangeInput {
  return {
    id,
    source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
    selectorHint: 'div.card',
    property: 'padding',
    before: { authored: '8px', computed: '8px' },
    after,
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-11-16T00:00:00.000Z',
  };
}

describe('ChangeStore', () => {
  it('upsert는 pending으로 저장하고 id를 순서대로 반환한다', () => {
    const store = new ChangeStore();
    expect(store.upsert([change('a'), change('b')])).toEqual(['a', 'b']);
    expect(store.pendingCount()).toBe(2);
    expect(store.listPending().map((c) => c.status)).toEqual(['pending', 'pending']);
  });

  it('같은 id는 덮어쓴다', () => {
    const store = new ChangeStore();
    store.upsert([change('a', '16px')]);
    store.upsert([change('a', '24px')]);
    expect(store.listPending()).toHaveLength(1);
    expect(store.listPending()[0]?.after).toBe('24px');
  });

  it('applied 이후 같은 id를 다시 받으면 pending으로 되돌린다', () => {
    const store = new ChangeStore();
    store.upsert([change('a')]);
    store.markApplied(['a']);
    store.upsert([change('a', '24px')]);
    expect(store.listPending().map((c) => c.id)).toEqual(['a']);
  });

  it('markApplied는 applied·notFound를 나누고 대기 목록에서 뺀다', () => {
    const store = new ChangeStore();
    store.upsert([change('a'), change('b')]);
    expect(store.markApplied(['a', 'x'])).toEqual({ applied: ['a'], notFound: ['x'] });
    expect(store.listPending().map((c) => c.id)).toEqual(['b']);
    expect(store.pendingCount()).toBe(1);
  });

  it('markApplied는 멱등이며 중복 id를 한 번만 보고한다', () => {
    const store = new ChangeStore();
    store.upsert([change('a')]);
    store.markApplied(['a']);
    expect(store.markApplied(['a', 'a'])).toEqual({ applied: ['a'], notFound: [] });
    expect(store.pendingCount()).toBe(0);
  });

  it('token 필드는 upsert 시 보존되고, token 없는 같은 id로 덮어쓰면 제거된다 (INT-018 AC-7)', () => {
    const store = new ChangeStore();
    store.upsert([{ ...change('a', 'var(--space-4)'), token: { name: '--space-4', value: '16px' } }]);
    expect(store.listPending()[0]?.token).toEqual({ name: '--space-4', value: '16px' });

    store.upsert([change('a', '24px')]);
    expect(store.listPending()[0]?.after).toBe('24px');
    expect(store.listPending()[0]).not.toHaveProperty('token');
  });

  it('setStatus는 in_progress 전환·pending 복귀·미존재 notFound·중복 제거를 처리한다 (INT-026 AC-2)', () => {
    const store = new ChangeStore();
    store.upsert([change('a'), change('b')]);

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
    const store = new ChangeStore();
    store.upsert([change('a', '16px')]);
    store.setStatus(['a'], 'in_progress');
    expect(store.pendingCount()).toBe(0);

    store.upsert([change('a', '24px')]);
    expect(store.pendingCount()).toBe(1);
    expect(store.listStatuses()).toEqual([{ id: 'a', status: 'pending' }]);
  });

  it('source.origin·externalPackage·cssContext·before 레이어 메타를 손실 없이 저장·조회한다', () => {
    const store = new ChangeStore();
    store.upsert([
      {
        ...change('ext-1', '#2563eb'),
        source: {
          file: 'src/App.tsx',
          line: 12,
          column: 5,
          inherited: true,
          origin: 'node_modules',
          externalPackage: '@mui/material',
        },
        before: {
          authored: '#1976d2',
          computed: 'rgb(25, 118, 210)',
          layer: 'mui',
          unlayered: false,
          important: true,
        },
        cssContext: {
          documentLayers: ['theme', 'base', 'mui'],
          winningLayer: 'mui',
          winningUnlayered: false,
          winningImportant: true,
        },
      },
    ]);

    const stored = store.listPending()[0];
    expect(stored?.source.origin).toBe('node_modules');
    expect(stored?.source.externalPackage).toBe('@mui/material');
    expect(stored?.before).toEqual({
      authored: '#1976d2',
      computed: 'rgb(25, 118, 210)',
      layer: 'mui',
      unlayered: false,
      important: true,
    });
    expect(stored?.cssContext).toEqual({
      documentLayers: ['theme', 'base', 'mui'],
      winningLayer: 'mui',
      winningUnlayered: false,
      winningImportant: true,
    });
  });
});
