/**
 * The knife: a straight line drawn across shapes splits each one it crosses into pieces, along that line (carried
 * right across the shape). Shapes with an area are split exactly (each side kept as its own pieces, holes and all);
 * open lines are cut where they cross it. Words, QR codes and photos are left whole.
 * Pure: no React, no store.
 */
import { booleanRings, ringsToLoops } from "../geometry/boolean";
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import { piecesOfOutlines } from "./breakApart";
import { itemRings } from "./combine";
import { baseOf, itemBox, itemOutlines } from "./shapes";
import type { Item, Outline, ShapeItem } from "./types";

/** Which side of the line a→b a point is on: + left, − right. */
function side(a: Pt, b: Pt, p: Pt): number {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

/** Do the segments p–q and a–b cross (touching counts)? */
function crosses(a: Pt, b: Pt, p: Pt, q: Pt): boolean {
  const d1 = side(a, b, p);
  const d2 = side(a, b, q);
  const d3 = side(p, q, a);
  const d4 = side(p, q, b);
  return d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0);
}

/** Does the drawn stroke a–b cross this shape's outline anywhere? */
export function knifeCrosses(item: Item, a: Pt, b: Pt): boolean {
  if (item.kind === "picture" || item.kind === "text" || item.kind === "qr") return false;
  for (const o of itemOutlines(item)) {
    const pts = pathPoints(o.segments, o.closed, 0.05) as Pt[];
    const n = pts.length;
    for (let i = 0; i < (o.closed ? n : n - 1); i++) if (crosses(a, b, pts[i], pts[(i + 1) % n])) return true;
  }
  return false;
}

/** The part of a big rectangle round [x0, y0, x1, y1] on one side of the line a→b (a convex polygon). */
function halfPlane(a: Pt, b: Pt, box: [number, number, number, number], left: boolean): Pt[] {
  const [x0, y0, x1, y1] = box;
  const m = Math.max(x1 - x0, y1 - y0) + 10;
  const rect: Pt[] = [
    [x0 - m, y0 - m],
    [x1 + m, y0 - m],
    [x1 + m, y1 + m],
    [x0 - m, y1 + m],
  ];
  const keep = (p: Pt) => (left ? side(a, b, p) >= 0 : side(a, b, p) <= 0);
  const out: Pt[] = [];
  for (let i = 0; i < rect.length; i++) {
    const p = rect[i];
    const q = rect[(i + 1) % rect.length];
    const kp = keep(p);
    const kq = keep(q);
    if (kp) out.push(p);
    if (kp !== kq) {
      const sp = side(a, b, p);
      const sq = side(a, b, q);
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** An open polyline cut where it crosses the line through a and b. */
function cutLine(points: Pt[], a: Pt, b: Pt): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1];
    const q = points[i];
    const sp = side(a, b, p);
    const sq = side(a, b, q);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
      const t = sp / (sp - sq);
      const x: Pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      run.push(x);
      runs.push(run);
      run = [x];
    }
    run.push(q);
  }
  runs.push(run);
  return runs.filter((r) => r.length >= 2);
}

const polyline = (pts: Pt[]): Segment[] => pts.slice(1).map((p, i): Segment => ({ kind: "line", from: pts[i], to: p }));

/**
 * The pieces of one shape cut along the line through a and b, each a list of outlines (a piece with its holes, or
 * one open line), or null when the line doesn't divide it.
 */
export function knifePieces(item: Item, a: Pt, b: Pt): Outline[][] | null {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return null;
  const outlines = itemOutlines(item);
  const closed = outlines.filter((o) => o.closed);
  const open = outlines.filter((o) => !o.closed);
  const pieces: Outline[][] = [];
  let divided = false;
  if (closed.length) {
    const rings = itemRings(item);
    const box = itemBox(item) ?? [0, 0, 0, 0];
    const sides = [true, false].map((left) => (rings.length ? booleanRings(rings, [halfPlane(a, b, box, left)], "intersection") : []));
    if (sides[0].length && sides[1].length) divided = true;
    if (divided) for (const r of sides) pieces.push(...piecesOfOutlines(ringsToLoops(r).map((segments) => ({ segments, closed: true }))));
    else pieces.push(closed);
  }
  for (const o of open) {
    const runs = cutLine(pathPoints(o.segments, false, 0.02) as Pt[], a, b);
    if (runs.length > 1) {
      divided = true;
      for (const r of runs) pieces.push([{ segments: polyline(r), closed: false }]);
    } else pieces.push([o]);
  }
  return divided ? pieces : null;
}

/**
 * Every shape the stroke a–b crosses, cut along the line: the pieces in place of each, named "<name> piece k",
 * in the shape's own group if it had one. `cut` lists the ids that were cut; none = nothing changed.
 */
export function knifeCut(items: readonly Item[], a: Pt, b: Pt, freshId: () => string): { items: Item[]; made: string[]; cut: string[] } {
  const out: Item[] = [];
  const made: string[] = [];
  const cut: string[] = [];
  for (const it of items) {
    const pieces = !it.hidden && !it.locked && knifeCrosses(it, a, b) ? knifePieces(it, a, b) : null;
    if (!pieces || pieces.length < 2) {
      out.push(it);
      continue;
    }
    cut.push(it.id);
    pieces.forEach((outlines, k) => {
      const id = freshId();
      made.push(id);
      const piece: ShapeItem = { ...baseOf(it), id, name: `${it.name} piece ${k + 1}`, kind: "shape", outlines };
      out.push(piece);
    });
  }
  return { items: out, made, cut };
}
