import type { WordDiffPart } from '@domirror/shared';

/** 토큰 수 곱 상한(200 × 200). 넘으면 전체 삭제·삽입으로 대체한다(E-5). */
export const WORD_DIFF_MAX_CELLS = 40_000;

function tokenize(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? [];
}

function pushPart(parts: WordDiffPart[], op: WordDiffPart['op'], text: string): void {
  if (text.length === 0) return;
  const last = parts[parts.length - 1];
  if (last && last.op === op) {
    last.text += text;
    return;
  }
  parts.push({ op, text });
}

/**
 * 공백 경계 토큰 기준 단어 단위 diff(FR-4).
 * 불변식: `equal+delete` 연결은 `before`, `equal+insert` 연결은 `after`와 같다.
 */
export function wordDiff(before: string, after: string): WordDiffPart[] {
  if (before === after) return before === '' ? [] : [{ op: 'equal', text: before }];

  const a = tokenize(before);
  const b = tokenize(after);
  const m = a.length;
  const n = b.length;

  if (m * n > WORD_DIFF_MAX_CELLS) {
    const out: WordDiffPart[] = [];
    if (before.length > 0) out.push({ op: 'delete', text: before });
    if (after.length > 0) out.push({ op: 'insert', text: after });
    return out;
  }

  const cols = n + 1;
  const dp = new Uint32Array((m + 1) * cols);
  for (let i = m - 1; i >= 0; i--) {
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[row + j] = dp[nextRow + j + 1] + 1;
      } else {
        const down = dp[nextRow + j];
        const right = dp[row + j + 1];
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const out: WordDiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pushPart(out, 'equal', a[i]);
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      pushPart(out, 'delete', a[i]);
      i++;
    } else {
      pushPart(out, 'insert', b[j]);
      j++;
    }
  }
  while (i < m) pushPart(out, 'delete', a[i++]);
  while (j < n) pushPart(out, 'insert', b[j++]);

  return out;
}
