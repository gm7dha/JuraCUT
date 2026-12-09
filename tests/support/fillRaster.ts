/**
 * Fill rules compared on a grid (tests only): how many sample points are inside `shown` by the nonzero rule (as fonts,
 * PDFs and the brand artwork's own files fill it) but not by even–odd in `filled` (as the laser and JuraCUT's files fill
 * engraving), or the other way round. 0 = the engraving shows exactly what the artwork does.
 */
import type { Pt } from "../../src/geometry/segments";

function crossings(y: number, loops: Pt[][]): [number, number][] {
  const xs: [number, number][] = [];
  for (const l of loops)
    for (let i = 0; i < l.length; i++) {
      const [x1, y1] = l[i];
      const [x2, y2] = l[(i + 1) % l.length];
      if (y1 <= y !== y2 <= y) xs.push([x1 + ((y - y1) * (x2 - x1)) / (y2 - y1), y2 > y1 ? 1 : -1]);
    }
  return xs.sort((a, b) => a[0] - b[0]);
}

function inside(x: number, xs: [number, number][], nonzero: boolean): boolean {
  let w = 0;
  let c = 0;
  for (const [xx, d] of xs) {
    if (xx > x) break;
    w += d;
    c++;
  }
  return nonzero ? w !== 0 : c % 2 === 1;
}

export function fillMismatch(shown: Pt[][], filled: Pt[][], step: number): { inside: number; wrong: number } {
  const pts = shown.flat();
  if (!pts.length) return { inside: 0, wrong: 0 };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let n = 0;
  let wrong = 0;
  // Rows set off from round numbers, so no row runs exactly along an edge.
  for (let y = y0 + step / 2 + 1.234e-6; y < y1; y += step) {
    const a = crossings(y, shown);
    const b = crossings(y, filled);
    for (let x = x0 + step / 2 + 0.987e-6; x < x1; x += step) {
      const nz = inside(x, a, true);
      if (nz) n++;
      if (nz !== inside(x, b, false)) wrong++;
    }
  }
  return { inside: n, wrong };
}
