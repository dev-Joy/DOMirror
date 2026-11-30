import { describe, expect, it } from 'vitest';
import { WORD_DIFF_MAX_CELLS, wordDiff } from '../src/word-diff.js';

function reconstruct(parts: ReturnType<typeof wordDiff>): { before: string; after: string } {
  let before = '';
  let after = '';
  for (const part of parts) {
    if (part.op === 'equal') {
      before += part.text;
      after += part.text;
    } else if (part.op === 'delete') {
      before += part.text;
    } else {
      after += part.text;
    }
  }
  return { before, after };
}

describe('wordDiff', () => {
  it('단어 교체를 delete·insert·equal로 분해한다 (AC-1)', () => {
    expect(wordDiff('지금 시작하기', '무료로 시작하기')).toEqual([
      { op: 'delete', text: '지금' },
      { op: 'insert', text: '무료로' },
      { op: 'equal', text: ' 시작하기' },
    ]);
  });

  it('같은 문자열·빈 문자열을 처리한다', () => {
    expect(wordDiff('', '')).toEqual([]);
    expect(wordDiff('동일', '동일')).toEqual([{ op: 'equal', text: '동일' }]);
    expect(wordDiff('', '추가')).toEqual([{ op: 'insert', text: '추가' }]);
    expect(wordDiff('삭제', '')).toEqual([{ op: 'delete', text: '삭제' }]);
  });

  it('다양한 문자열 쌍에서 재조합 불변식을 만족한다 (AC-1)', () => {
    const pairs: [string, string][] = [
      ['Hello world!', 'Hello   DOMirror world!'],
      ['a b c d e', 'a x c y e z'],
      ['  앞뒤 공백  ', '앞뒤\t공백\n변경'],
      ['한글과 English 123 섞임', '한글과 TypeScript 456 섞임'],
      ['반복 반복 반복', '반복 다른 반복'],
    ];

    // 결정적 의사난수 문자열 쌍 50건 추가
    let seed = 0x12345678;
    const nextInt = (max: number): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % max;
    };
    const vocab = ['alpha', 'beta', 'gamma', '한글', '123', ' ', '  ', '\n'];
    const gen = (): string => {
      const len = nextInt(20);
      let s = '';
      for (let i = 0; i < len; i++) s += vocab[nextInt(vocab.length)];
      return s;
    };
    for (let i = 0; i < 50; i++) pairs.push([gen(), gen()]);

    for (const [before, after] of pairs) {
      const parts = wordDiff(before, after);
      expect(reconstruct(parts)).toEqual({ before, after });
      // 인접 동일 op가 병합되어 있어야 한다.
      for (let i = 1; i < parts.length; i++) {
        expect(parts[i].op).not.toBe(parts[i - 1].op);
      }
    }
  });

  it('토큰 수 곱이 상한(200×200)을 넘으면 전체 delete·insert로 폴백한다 (AC-2, E-5)', () => {
    // 각 101단어 + 100공백 = 201토큰 → 201 × 201 = 40,401 > 40,000
    const before = Array.from({ length: 101 }, (_, i) => `a${i}`).join(' ');
    const after = Array.from({ length: 101 }, (_, i) => `b${i}`).join(' ');
    expect(WORD_DIFF_MAX_CELLS).toBe(40_000);

    const start = performance.now();
    const parts = wordDiff(before, after);
    const elapsed = performance.now() - start;

    expect(parts).toEqual([
      { op: 'delete', text: before },
      { op: 'insert', text: after },
    ]);
    expect(reconstruct(parts)).toEqual({ before, after });
    expect(elapsed).toBeLessThan(200);
  });
});
