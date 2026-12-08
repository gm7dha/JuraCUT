/**
 * Words fitted inside a shape: made as big as will fit (keeping their shape) and placed in the roomiest part of it, at
 * least `margin` mm from its edges and clear of its holes. For signs and tags: type the words, draw the plaque, fit.
 * Pure.
 */
import { pathPoints, type Pt } from "../geometry/segments";
import { edgeDistance, inside } from "./pattern";
import { scaledItem } from "./resize";
import { itemBox, itemOutlines, movedItem } from "./shapes";
import type { Item, TextItem } from "./types";

/** Does a w × h box centred on c fit inside the rings, `margin` clear of every edge and with no hole inside it? */
function boxFits(rings: Pt[][], c: Pt, w: number, h: number, margin: number): boolean {
  const x0 = c[0] - w / 2;
  const y0 = c[1] - h / 2;
  const x1 = x0 + w;
  const y1 = y0 + h;
  // Along its sides, often enough that nothing can poke in unseen.
  const step = Math.max(Math.min(w, h) / 12, 1e-3);
  const along = (a: Pt, b: Pt) => {
    const n = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i <= n; i++) {
      const p: Pt = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (!inside(rings, p) || edgeDistance(rings, p) < margin) return false;
    }
    return true;
  };
  if (!along([x0, y0], [x1, y0]) || !along([x1, y0], [x1, y1]) || !along([x1, y1], [x0, y1]) || !along([x0, y1], [x0, y0])) return false;
  // No outline (a hole, a bay) reaching into it.
  for (const r of rings) for (const p of r) if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) return false;
  return true;
}

/** The point inside the rings furthest from their edges, found on a grid (with the box's middle as a first guess). */
function roomiest(rings: Pt[][], box: [number, number, number, number]): Pt[] {
  const [x0, y0, x1, y1] = box;
  const out: Pt[] = [[(x0 + x1) / 2, (y0 + y1) / 2]];
  let best: Pt | null = null;
  let far = -1;
  const n = 40;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const p: Pt = [x0 + ((x1 - x0) * (i + 0.5)) / (n + 1), y0 + ((y1 - y0) * (j + 0.5)) / (n + 1)];
      if (!inside(rings, p)) continue;
      const d = edgeDistance(rings, p);
      if (d > far) {
        far = d;
        best = p;
      }
    }
  if (best) out.push(best);
  return out;
}

/**
 * `words` scaled (with their spacing and curve) and moved to fit inside `shape`; null when the shape has no area or
 * not even small words fit.
 */
export function wordsFittedInto(words: TextItem, shape: Item, margin: number): TextItem | null {
  const rings = itemOutlines(shape)
    .filter((o) => o.closed)
    .map((o) => pathPoints(o.segments, true, 0.05) as Pt[])
    .filter((r) => r.length >= 3);
  const sb = itemBox(shape);
  const wb = itemBox(words);
  if (!rings.length || !sb || !wb) return null;
  const bw = wb[2] - wb[0];
  const bh = wb[3] - wb[1];
  if (bw <= 0 || bh <= 0) return null;
  // The biggest the words could be: their box as big as the shape's.
  const most = Math.min((sb[2] - sb[0]) / bw, (sb[3] - sb[1]) / bh);
  let bestScale = 0;
  let bestCentre: Pt | null = null;
  for (const c of roomiest(rings, sb)) {
    if (!boxFits(rings, c, bw * most * 1e-3, bh * most * 1e-3, margin)) continue;
    let lo = most * 1e-3;
    let hi = most;
    for (let k = 0; k < 32; k++) {
      const mid = (lo + hi) / 2;
      if (boxFits(rings, c, bw * mid, bh * mid, margin)) lo = mid;
      else hi = mid;
    }
    if (lo > bestScale) {
      bestScale = lo;
      bestCentre = c;
    }
  }
  if (!bestCentre || bestScale <= 0) return null;
  const s = bestScale;
  const fitted = scaledItem(words, s, s, [words.x, words.y]) as TextItem;
  const nb = itemBox(fitted);
  if (!nb) return null;
  return movedItem(fitted, bestCentre[0] - (nb[0] + nb[2]) / 2, bestCentre[1] - (nb[1] + nb[3]) / 2) as TextItem;
}
