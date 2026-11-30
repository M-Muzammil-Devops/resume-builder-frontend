/** Page-range helpers shared by Split / Extract / Remove (1-based page numbers in the UI). */

/** "1-3, 5, 8-" -> [[1,3],[5,5],[8,total]]. Throws a friendly Error on bad input. */
export function parseRanges(input: string, total: number): Array<[number, number]> {
  const text = input.replace(/\s+/g, "");
  if (!text) throw new Error("Enter at least one page or range, e.g. 1-3, 5.");
  const out: Array<[number, number]> = [];
  for (const part of text.split(",")) {
    if (!part) continue;
    const m = /^(\d*)-(\d*)$/.exec(part);
    let a: number;
    let b: number;
    if (m) {
      a = m[1] ? Number(m[1]) : 1;
      b = m[2] ? Number(m[2]) : total;
    } else if (/^\d+$/.test(part)) {
      a = b = Number(part);
    } else {
      throw new Error(`"${part}" is not a page or range. Use numbers like 1-3, 5.`);
    }
    if (a < 1 || b < 1 || a > total || b > total) throw new Error(`Pages must be between 1 and ${total}.`);
    if (a > b) [a, b] = [b, a];
    out.push([a, b]);
  }
  if (!out.length) throw new Error("Enter at least one page or range, e.g. 1-3, 5.");
  return out;
}

/** Ranges -> sorted unique 1-based page list. */
export function pagesOf(ranges: Array<[number, number]>): number[] {
  const set = new Set<number>();
  for (const [a, b] of ranges) for (let p = a; p <= b; p++) set.add(p);
  return [...set].sort((x, y) => x - y);
}

/** [1,2,3,5,7,8] -> "1-3, 5, 7-8". */
export function formatPages(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (i + 1 < sorted.length && sorted[i + 1] === sorted[i] + 1) i++;
    parts.push(start === sorted[i] ? String(start) : `${start}-${sorted[i]}`);
  }
  return parts.join(", ");
}

/** Split every N pages -> ranges. */
export function everyN(total: number, n: number): Array<[number, number]> {
  const size = Math.max(1, Math.floor(n));
  const out: Array<[number, number]> = [];
  for (let a = 1; a <= total; a += size) out.push([a, Math.min(total, a + size - 1)]);
  return out;
}

/** "My file.pdf" -> "My file". */
export function baseName(name: string): string {
  return (name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[\\/:*?"<>|]+/g, "_").trim() || "document").slice(0, 80);
}
