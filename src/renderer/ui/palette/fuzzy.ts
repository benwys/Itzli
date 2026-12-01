/**
 * Diacritic- and case-insensitive fuzzy matcher (Obsidian / fzy style) returning a score and
 * merged `[start, end)` highlight ranges in the original target string.
 */

export interface FuzzyMatch {
  score: number;
  matches: [number, number][];
}

const SPECIAL_FOLD: Record<string, string> = {
  ł: 'l',
  Ł: 'l',
  ø: 'o',
  Ø: 'o',
  đ: 'd',
  Đ: 'd',
  ß: 's',
};

function foldChar(ch: string): string {
  const special = SPECIAL_FOLD[ch];
  if (special) return special;
  const nfd = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (nfd[0] ?? ch).toLowerCase();
}

function isWordSeparator(ch: string): boolean {
  return ch === ' ' || ch === '/' || ch === '\\' || ch === '-' || ch === '_' || ch === '.' || ch === ':' || ch === '(';
}

function isUpperCaseLetter(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

function isLowerCaseLetter(ch: string): boolean {
  return ch !== ch.toUpperCase() && ch === ch.toLowerCase();
}

function mergeRanges(ranges: [number, number][]): [number, number][] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([curr[0], curr[1]]);
    }
  }
  return merged;
}

function matchSubsequence(query: string, text: string): FuzzyMatch | null {
  const qLen = query.length;
  const tLen = text.length;
  if (qLen === 0) return { score: 0, matches: [] };
  if (qLen > tLen) return null;

  const normQ: string[] = new Array<string>(qLen);
  for (let i = 0; i < qLen; i++) normQ[i] = foldChar(query[i]);

  const normT: string[] = new Array<string>(tLen);
  const boundaryBonus: number[] = new Array<number>(tLen);
  for (let j = 0; j < tLen; j++) {
    const ch = text[j];
    normT[j] = foldChar(ch);
    if (j === 0) {
      boundaryBonus[j] = 24;
    } else {
      const prev = text[j - 1];
      if (isWordSeparator(prev)) boundaryBonus[j] = 18;
      else if (isLowerCaseLetter(prev) && isUpperCaseLetter(ch)) boundaryBonus[j] = 14;
      else boundaryBonus[j] = 0;
    }
  }

  // Quick subsequence pre-check.
  let qi = 0;
  for (let ti = 0; ti < tLen && qi < qLen; ti++) {
    if (normT[ti] === normQ[qi]) qi++;
  }
  if (qi < qLen) return null;

  const NEG_INF = -1e9;
  // M[i * tLen + j]: best score matching query[0..i] ending exactly at text[j].
  // P[i * tLen + j]: previous matched text index for backtracking.
  const M = new Float64Array(qLen * tLen).fill(NEG_INF);
  const P = new Int32Array(qLen * tLen).fill(-1);

  for (let i = 0; i < qLen; i++) {
    const row = i * tLen;
    const prevRow = (i - 1) * tLen;
    const qCh = normQ[i];
    const qOrig = query[i];

    let bestPrevScore = NEG_INF;
    let bestPrevIdx = -1;

    for (let j = 0; j < tLen; j++) {
      if (i > 0 && j > 0) {
        const candidate = M[prevRow + (j - 1)];
        // Prefer closer previous match when scores tie.
        const decayed = bestPrevScore - 0.5;
        if (candidate > decayed) {
          bestPrevScore = candidate;
          bestPrevIdx = j - 1;
        } else {
          bestPrevScore = decayed;
        }
      }

      if (normT[j] !== qCh) continue;

      const exactBonus = text[j] === qOrig ? 1 : text[j].toLowerCase() === qOrig.toLowerCase() ? 0.5 : 0;

      if (i === 0) {
        M[row + j] = boundaryBonus[j] + exactBonus - j * 0.5;
        P[row + j] = -1;
      } else if (j > 0) {
        let best = NEG_INF;
        let fromIdx = -1;

        // Option 1: contiguous run from j - 1.
        const prevContig = M[prevRow + (j - 1)];
        if (prevContig > NEG_INF / 2) {
          const score = prevContig + 22 + exactBonus;
          best = score;
          fromIdx = j - 1;
        }

        // Option 2: jump from best earlier match at some k < j.
        if (bestPrevIdx >= 0 && bestPrevScore > NEG_INF / 2) {
          const score = bestPrevScore + boundaryBonus[j] + exactBonus - 2;
          if (score > best) {
            best = score;
            fromIdx = bestPrevIdx;
          }
        }

        M[row + j] = best;
        P[row + j] = fromIdx;
      }
    }
  }

  // Pick best end position on last row.
  const lastRow = (qLen - 1) * tLen;
  let bestScore = NEG_INF;
  let endIdx = -1;
  for (let j = 0; j < tLen; j++) {
    if (M[lastRow + j] > bestScore) {
      bestScore = M[lastRow + j];
      endIdx = j;
    }
  }
  if (endIdx < 0 || bestScore <= NEG_INF / 2) return null;

  const indices: number[] = new Array<number>(qLen);
  let cur = endIdx;
  for (let i = qLen - 1; i >= 0; i--) {
    indices[i] = cur;
    cur = P[i * tLen + cur];
  }

  const ranges: [number, number][] = [];
  let start = indices[0];
  let end = start + 1;
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] === end) {
      end++;
    } else {
      ranges.push([start, end]);
      start = indices[i];
      end = start + 1;
    }
  }
  ranges.push([start, end]);

  // Slight preference for tighter / shorter targets.
  const lengthPenalty = (tLen - qLen) * 0.05;
  return { score: bestScore - lengthPenalty, matches: ranges };
}

/**
 * Matches `query` against `text` using case- and diacritic-insensitive fuzzy matching.
 * Supports multi-word queries in any order (in-order subsequence scores higher).
 */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  if (!trimmed) return { score: 0, matches: [] };

  const direct = matchSubsequence(trimmed, text);
  if (direct) return direct;

  const tokens = trimmed.split(' ');
  if (tokens.length <= 1) return null;

  let totalScore = 0;
  const allRanges: [number, number][] = [];
  for (const token of tokens) {
    const m = matchSubsequence(token, text);
    if (!m) return null;
    totalScore += m.score;
    allRanges.push(...m.matches);
  }
  return {
    score: totalScore * 0.7,
    matches: mergeRanges(allRanges),
  };
}
