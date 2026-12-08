/**
 * Pattern fill (pure): the inside of a closed shape filled with a pattern to cut —
 *  - holes (circles, hexagons or squares) in staggered rows, only where a whole hole fits `margin` clear of the edge
 *    (a speaker grille, a lantern, a lighter panel);
 *  - a living hinge: rows of cuts with bridges between, every other row shifted half a step, so the sheet bends.
 * Holes in the shape (even–odd) are left alone like the outside.
 */
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import type { Outline } from "./types";

export type PatternKind = "circles" | "hexagons" | "squares" | "hinge";
export const PATTERN_KINDS: PatternKind[] = ["circles", "hexagons", "squares", "hinge"];

export interface PatternSpec {
  kind: PatternKind;
  /** Holes: across a hole (mm). */
  size: number;
  /** Holes: material left between neighbours (mm). Hinge: the gap between rows of cuts (mm). */
  gap: number;
  /** Kept clear of the shape's edge (mm). */
  margin: number;
  /** Hinge: how long each cut is, and the bridge left between cuts (mm). */
  cut: number;
  bridge: number;
  /** Hinge: cuts run up and down (the sheet bends left–right), else across. */
  upright: boolean;
}

/** More pieces than this are refused (a pattern that fine would take for ever to cut). */
export const MOST_PATTERN = 6000;

type Ring = Pt[];

export function inside(rings: Ring[], p: Pt): boolean {
  let odd = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) odd = !odd;
    }
  return odd;
}

export function edgeDistance(rings: Ring[], p: Pt): number {
  let best = Infinity;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j];
      const [bx, by] = r[i];
      const dx = bx - ax;
      const dy = by - ay;
      const l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l)) : 0;
      best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
    }
  return best;
}

/** Where an upright line at x is inside the rings (even–odd), as [y0, y1] stretches. */
function stretchesAt(rings: Ring[], x: number): [number, number][] {
  const ys: number[] = [];
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (xi > x !== xj > x) ys.push(yi + ((x - xi) * (yj - yi)) / (xj - xi));
    }
  ys.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < ys.length; k += 2) out.push([ys[k], ys[k + 1]]);
  return out;
}

const line = (a: Pt, b: Pt): Segment => ({ kind: "line", from: a, to: b });
const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i) => line(p, pts[(i + 1) % pts.length])) });

/** The pattern's pieces, or null when there would be more than MOST_PATTERN. An empty list: nothing fits. */
export function patternFill(outlines: readonly Outline[], spec: PatternSpec): Outline[] | null {
  const rings = outlines.filter((o) => o.closed).map((o) => pathPoints(o.segments, true, 0.02));
  if (!rings.length) return [];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return spec.kind === "hinge" ? hinge(rings, [x0, y0, x1, y1], spec) : holes(rings, [x0, y0, x1, y1], spec);
}

function holes(rings: Ring[], box: [number, number, number, number], spec: PatternSpec): Outline[] | null {
  const r = spec.size / 2;
  if (!(r > 0) || spec.gap < 0) return [];
  const [x0, y0, x1, y1] = box;
  // Staggered rows (squares in a plain grid), centred on the shape's box so the pattern sits evenly.
  const pitch = spec.size + spec.gap;
  const stagger = spec.kind !== "squares";
  const rowStep = stagger ? (pitch * Math.sqrt(3)) / 2 : pitch;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const cols = Math.ceil((x1 - x0) / pitch / 2) + 1;
  const rows = Math.ceil((y1 - y0) / rowStep / 2) + 1;
  if ((2 * cols + 1) * (2 * rows + 1) > MOST_PATTERN * 8) return null;
  // How far a hole reaches from its middle (a hexagon's corners, a square's corners).
  const reach = spec.kind === "circles" ? r : spec.kind === "hexagons" ? r / Math.cos(Math.PI / 6) : r * Math.SQRT2;
  const out: Outline[] = [];
  for (let j = -rows; j <= rows; j++)
    for (let i = -cols; i <= cols; i++) {
      const p: Pt = [cx + (i + (stagger && j % 2 ? 0.5 : 0)) * pitch, cy + j * rowStep];
      if (!inside(rings, p) || edgeDistance(rings, p) < reach + spec.margin) continue;
      if (out.length >= MOST_PATTERN) return null;
      if (spec.kind === "circles") out.push({ closed: true, segments: [{ kind: "circle", center: p, radius: r }] });
      else if (spec.kind === "squares") out.push(loop([[p[0] - r, p[1] - r], [p[0] + r, p[1] - r], [p[0] + r, p[1] + r], [p[0] - r, p[1] + r]]));
      else {
        // Flats r from the middle (corners up and down), so neighbours in staggered rows sit flat to flat.
        const R = reach;
        out.push(loop([0, 1, 2, 3, 4, 5].map((k): Pt => [p[0] + R * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), p[1] + R * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)])));
      }
    }
  return out;
}

function hinge(rings: Ring[], box: [number, number, number, number], spec: PatternSpec): Outline[] | null {
  if (!(spec.cut > 0) || !(spec.gap > 0) || spec.bridge < 0) return [];
  // Worked out for upright cuts; for cuts across, x and y are swapped going in and out.
  const swap = (p: Pt): Pt => [p[1], p[0]];
  const rs = spec.upright ? rings : rings.map((r) => r.map(swap));
  const [x0, y0, x1] = spec.upright ? box : [box[1], box[0], box[3], box[2]];
  const step = spec.cut + spec.bridge;
  const lines = Math.floor((x1 - x0 - 2 * spec.margin) / spec.gap);
  if (lines < 1) return [];
  if (lines > MOST_PATTERN) return null;
  const start = (x0 + x1) / 2 - (lines * spec.gap) / 2;
  const out: Outline[] = [];
  for (let k = 0; k <= lines; k++) {
    const x = start + k * spec.gap;
    for (const [a, b] of stretchesAt(rs, x)) {
      const lo = a + spec.margin;
      const hi = b - spec.margin;
      if (hi - lo < spec.cut * 0.25) continue;
      // Every other row shifted half a step; cuts that run past the ends are cut short there (the margin stays solid).
      const shift = k % 2 ? step / 2 : 0;
      const base = y0 + shift;
      for (let y = base + Math.floor((lo - base - spec.cut) / step) * step; y < hi; y += step) {
        const c0 = Math.max(lo, y);
        const c1 = Math.min(hi, y + spec.cut);
        if (c1 - c0 < Math.min(1, spec.cut * 0.25)) continue;
        if (out.length >= MOST_PATTERN) return null;
        const p: Pt = [x, c0];
        const q: Pt = [x, c1];
        out.push({ closed: false, segments: [line(spec.upright ? p : swap(p), spec.upright ? q : swap(q))] });
      }
    }
  }
  return out;
}
