import type { DiffLine, TextDiffSummary } from './types';

/**
 * Pure LCS line-level text diff (zero dependencies).
 * Falls back cleanly to positional comparison for very large documents (>400 lines/page)
 * so browser memory stays predictable.
 */
export function computeLineDiff(leftText: string, rightText: string): TextDiffSummary {
  const left = leftText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());
  const right = rightText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());

  if (left.length === 1 && left[0] === '' && right.length === 1 && right[0] === '') {
    return { lines: [], added: 0, removed: 0, unchanged: 0 };
  }

  const m = left.length;
  const n = right.length;

  // Guard memory for giant pages
  if (m * n > 160000) {
    const lines: DiffLine[] = [];
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      if (i < m && i < n && left[i] === right[i]) {
        lines.push({ type: 'same', text: left[i], leftLine: i + 1, rightLine: i + 1 });
        unchanged++;
      } else {
        if (i < m) {
          lines.push({ type: 'removed', text: left[i], leftLine: i + 1 });
          removed++;
        }
        if (i < n) {
          lines.push({ type: 'added', text: right[i], rightLine: i + 1 });
          added++;
        }
      }
    }
    return { lines, added, removed, unchanged };
  }

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        left[i] === right[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (left[i] === right[j]) {
      lines.push({ type: 'same', text: left[i], leftLine: i + 1, rightLine: j + 1 });
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'removed', text: left[i], leftLine: i + 1 });
      removed++;
      i++;
    } else {
      lines.push({ type: 'added', text: right[j], rightLine: j + 1 });
      added++;
      j++;
    }
  }

  while (i < m) {
    lines.push({ type: 'removed', text: left[i], leftLine: i + 1 });
    removed++;
    i++;
  }
  while (j < n) {
    lines.push({ type: 'added', text: right[j], rightLine: j + 1 });
    added++;
    j++;
  }

  return { lines, added, removed, unchanged };
}
