import { describe, expect, it } from 'vitest';
import {
  contentChangeKey,
  diffContentLog,
  markContentStale,
  mergeLoadedContent,
  recordContentChange,
  removeContentChange,
  restoreStaleContent,
  sendableContent,
  settleSentContent,
  type LocalContentChange,
  type LocalRemoveContentChange,
  type LocalTextContentChange,
} from '../src/content-log.js';
import { wordDiff } from '../src/word-diff.js';

function textChange(overrides: Partial<LocalTextContentChange> = {}): LocalTextContentChange {
  const before = overrides.before ?? '지금 시작하기';
  const after = overrides.after ?? '무료로 시작하기';
  return {
    id: 'txt-1',
    kind: 'text',
    source: { file: 'src/App.tsx', line: 12, column: 5, inherited: false },
    selectorHint: 'button.cta',
    before,
    after,
    diff: wordDiff(before, after),
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-11-29T00:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

function removeChange(overrides: Partial<LocalRemoveContentChange> = {}): LocalRemoveContentChange {
  return {
    id: 'rm-1',
    kind: 'remove',
    source: { file: 'src/App.tsx', line: 20, column: 7, inherited: false },
    selectorHint: 'p.notice',
    tag: 'p',
    textPreview: '점검 안내',
    pageUrl: 'http://localhost:5173/',
    createdAt: '2026-11-29T00:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

describe('content-log', () => {
  it('키 형식이 …|#text / …|#remove 규칙을 따른다 (AC-3, FR-6)', () => {
    expect(contentChangeKey(textChange())).toBe('src/App.tsx:12:5|#text');
    expect(contentChangeKey(removeChange())).toBe('src/App.tsx:20:7|#remove');
    expect(
      contentChangeKey(
        textChange({ source: { file: 'src/App.tsx', line: 12, column: 5, inherited: true }, selectorHint: 'span.a' }),
      ),
    ).toBe('src/App.tsx:12:5 (조상)|span.a|#text');
    expect(contentChangeKey(removeChange({ source: null, selectorHint: 'div.banner' }))).toBe(
      '(위치 없음)|div.banner|#remove',
    );
  });

  it('같은 키로 재기록 시 최초 before·id·createdAt·selectorHint를 유지하고 after·diff를 갱신한다 (AC-3)', () => {
    const first = textChange({ id: 'txt-1', before: '지금 시작하기', after: '무료로 시작하기', stale: true });
    const log1 = recordContentChange([], first, true);
    const second = textChange({
      id: 'txt-2',
      before: '무료로 시작하기',
      after: '바로 시작하기',
      selectorHint: 'button.cta.active',
      createdAt: '2026-11-29T01:00:00.000Z',
    });
    const log2 = recordContentChange(log1, second, true);

    expect(log2).toHaveLength(1);
    const entry = log2[0] as LocalTextContentChange;
    expect(entry.id).toBe('txt-1');
    expect(entry.before).toBe('지금 시작하기');
    expect(entry.after).toBe('바로 시작하기');
    expect(entry.selectorHint).toBe('button.cta');
    expect(entry.createdAt).toBe('2026-11-29T00:00:00.000Z');
    expect(entry.stale).toBe(false);
    expect(entry.diff).toEqual(wordDiff('지금 시작하기', '바로 시작하기'));

    // 원래 텍스트로 되돌아가 active=false가 되면 항목을 제거한다.
    const log3 = recordContentChange(log2, textChange({ id: 'txt-3', after: '지금 시작하기' }), false);
    expect(log3).toEqual([]);
  });

  it('sendableContent는 source===null을 제외하고 로컬 전용 필드를 제거한다 (E-9)', () => {
    const withSource = textChange({
      id: 'txt-1',
      fallbackFrom: 'App',
      component: { name: 'Button', via: 'fiber' },
    });
    const noSource = removeChange({ id: 'rm-none', source: null });
    const out = sendableContent([withSource, noSource]);

    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('txt-1');
    expect(out[0]).not.toHaveProperty('stale');
    expect(out[0]).not.toHaveProperty('component');
    expect(out[0]).not.toHaveProperty('fallbackFrom');
  });

  it('settleSentContent·markContentStale·removeContentChange·mergeLoadedContent·diffContentLog가 동작한다', () => {
    const t1 = textChange({ id: 'txt-1', after: 'A' });
    const r1 = removeChange({ id: 'rm-1' });
    const sent = sendableContent([t1, r1]);
    expect(settleSentContent([t1, r1], sent)).toEqual([]);

    // 전송 후 값이 달라진 텍스트 항목은 유지한다.
    const modified = textChange({ id: 'txt-1', after: 'B' });
    expect(settleSentContent([modified], sendableContent([t1]))).toHaveLength(1);

    const staled = markContentStale([t1], new Set([contentChangeKey(t1)]));
    expect(staled[0].stale).toBe(true);
    expect(markContentStale(staled, new Set([contentChangeKey(t1)]))).toBe(staled);

    expect(removeContentChange([t1, r1], 'txt-1')).toEqual([r1]);

    const restored = [textChange({ id: 'old-id', before: '원본', after: '중간', stale: true })];
    const current = [textChange({ id: 'new-id', before: '중간', after: '최종', stale: false })];
    const merged = mergeLoadedContent(restored, current);
    expect(merged.log).toHaveLength(1);
    expect(merged.log[0].id).toBe('old-id');
    expect((merged.log[0] as LocalTextContentChange).before).toBe('원본');
    expect((merged.log[0] as LocalTextContentChange).after).toBe('최종');
    expect(merged.dirty).toEqual(new Set(['old-id']));
    expect(merged.removed).toEqual(new Set(['new-id']));

    const diff = diffContentLog([t1], [r1]);
    expect(diff.dirty).toEqual(new Set(['rm-1']));
    expect(diff.removed).toEqual(new Set(['txt-1']));
  });

  it('restoreStaleContent가 잘못된 항목을 버리고 경로를 정규화하며 stale=true로 표시한다 (AC-6, NFR-6)', () => {
    const validText: LocalContentChange = textChange({
      id: 'txt-abs',
      source: { file: '/Users/dev/app/src/App.tsx', line: 12, column: 5, inherited: false },
      stale: false,
    });
    const validRemove: LocalContentChange = removeChange({
      id: 'rm-abs',
      source: { file: '/Users/dev/app/src/Banner.tsx', line: 3, column: 1, inherited: false },
      stale: false,
    });
    const invalidEntries = [
      null,
      123,
      { id: 'bad-kind', kind: 'move', source: null, selectorHint: 'div', pageUrl: '', createdAt: '' },
      { id: 'bad-text', kind: 'text', source: null, selectorHint: 'p', pageUrl: '', createdAt: '', before: 'a', after: 'b', diff: 'not-array' },
      { id: 'bad-remove', kind: 'remove', source: null, selectorHint: 'p', pageUrl: '', createdAt: '', tag: 'p' },
    ];

    const restored = restoreStaleContent([validText, ...invalidEntries, validRemove], '/Users/dev/app');
    expect(restored).toHaveLength(2);
    expect(restored[0].id).toBe('txt-abs');
    expect(restored[0].source?.file).toBe('src/App.tsx');
    expect(restored[0].stale).toBe(true);
    expect(restored[1].id).toBe('rm-abs');
    expect(restored[1].source?.file).toBe('src/Banner.tsx');
    expect(restored[1].stale).toBe(true);
  });

  it('viewport: contentChangeKey 불변, sendableContent 보존, restoreStaleContent 정제 (INT-022)', () => {
    const withVp = textChange({ id: 'txt-vp', viewport: { width: 820, breakpoint: 'tablet' } });
    const legacy = removeChange({ id: 'rm-legacy' });
    expect(contentChangeKey(withVp)).toBe('src/App.tsx:12:5|#text');

    const sent = sendableContent([withVp, legacy]);
    expect(sent[0].viewport).toEqual({ width: 820, breakpoint: 'tablet' });
    expect(sent[1]).not.toHaveProperty('viewport');

    const broken = { ...textChange({ id: 'txt-bad-vp' }), viewport: { width: -1, breakpoint: 'mobile' } };
    const restored = restoreStaleContent([withVp, broken, legacy]);
    expect(restored.map((c) => c.id)).toEqual(['txt-vp', 'txt-bad-vp', 'rm-legacy']);
    expect(restored[0].viewport).toEqual({ width: 820, breakpoint: 'tablet' });
    expect(restored[1]).not.toHaveProperty('viewport');
    expect(restored[2]).not.toHaveProperty('viewport');
  });
});
