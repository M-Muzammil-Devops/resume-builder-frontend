/**
 * BUG-1662: symbols for forms and reviews, as vector paths in a 24 × 24 box (y down, like SVG), so
 * they look the same in the editor and the saved PDF without needing a font that has the glyph.
 */
export type SymbolKey = "check" | "cross" | "dot" | "star" | "circle" | "arrow";

export const SYMBOLS: Record<SymbolKey, { label: string; d: string; fill: boolean }> = {
  check: { label: "Check mark ✓", d: "M4 12.5 L9.5 18 L20 6", fill: false },
  cross: { label: "Cross ✗", d: "M6 6 L18 18 M18 6 L6 18", fill: false },
  dot: { label: "Dot ●", d: "M12 6 A6 6 0 1 1 11.99 6 Z", fill: true },
  circle: { label: "Circle ○", d: "M12 4 A8 8 0 1 1 11.99 4 Z", fill: false },
  star: { label: "Star ★", d: "M12 2.5 L14.9 8.8 L21.8 9.5 L16.6 14.1 L18.1 20.9 L12 17.4 L5.9 20.9 L7.4 14.1 L2.2 9.5 L9.1 8.8 Z", fill: true },
  arrow: { label: "Arrow →", d: "M3 12 L19 12 M13 6 L19 12 L13 18", fill: false },
};

export const SYMBOL_KEYS = Object.keys(SYMBOLS) as SymbolKey[];

/** Squiggly underline path across width w at height y (amplitude a, wavelength 2·a·2). */
export function squigglePath(w: number, y: number, a: number): string {
  const step = Math.max(1.5, a * 2);
  let d = `M0 ${y.toFixed(2)}`;
  let up = true;
  for (let x = step; x <= w + 0.01; x += step) {
    d += ` L${Math.min(x, w).toFixed(2)} ${(y + (up ? -a : a)).toFixed(2)}`;
    up = !up;
  }
  return d;
}
