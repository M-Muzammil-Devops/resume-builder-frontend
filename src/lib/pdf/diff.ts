/**
 * Word diff for Compare PDF (Myers O(ND), trimmed prefix/suffix, capped edit distance).
 * Returns the edit script as runs of equal / deleted / inserted token indices.
 */
export type Op = { t: "eq" | "del" | "ins"; a: number; b: number };

function myers(a: string[], b: string[], a0: number, a1: number, b0: number, b1: number, maxD: number): Op[] | null {
  const n = a1 - a0;
  const m = b1 - b0;
  const max = Math.min(n + m, maxD);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found >= 0) break;
  }
  if (found < 0) return null;
  // Backtrack.
  const ops: Op[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const t = trace[d];
    const get = (k: number) => t[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1;
    const prevX = get(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ t: "eq", a: a0 + --x, b: b0 + --y });
    }
    if (x === prevX) ops.push({ t: "ins", a: a0 + x, b: b0 + --y });
    else ops.push({ t: "del", a: a0 + --x, b: b0 + y });
  }
  while (x > 0 && y > 0) ops.push({ t: "eq", a: a0 + --x, b: b0 + --y });
  return ops.reverse();
}

/** Full edit script between token lists. `null` when the documents differ too much to diff in time. */
export function diffTokens(a: string[], b: string[], maxD = 1500): Op[] | null {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length;
  let eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const mid = myers(a, b, s, ea, s, eb, maxD);
  if (!mid) return null;
  const head: Op[] = Array.from({ length: s }, (_, i) => ({ t: "eq", a: i, b: i }));
  const tail: Op[] = Array.from({ length: a.length - ea }, (_, i) => ({ t: "eq", a: ea + i, b: eb + i }));
  return [...head, ...mid, ...tail];
}
