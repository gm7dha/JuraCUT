/**
 * Resize slots and tabs (as LightBurn's Resize Slots & Tabs): for cutting a design in material of another thickness.
 * A slot or tab is a straight stretch of an outline (its bottom, or its end) about `from` wide, with straight sides
 * square to it, which run on into straight lines along it — a notch in an edge, a finger, a rectangular hole. Each one
 * found is made `to` wide, its sides moved apart (or together) evenly, so it stays centred where it was.
 */
import type { Pt, Segment } from "../geometry/segments";
import type { Outline } from "./types";

type Line = Extract<Segment, { kind: "line" }>;
const isLine = (s: Segment | undefined): s is Line => !!s && s.kind === "line";
const len = (s: Line) => Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]);
const dir = (s: Line): Pt => {
  const l = len(s) || 1;
  return [(s.to[0] - s.from[0]) / l, (s.to[1] - s.from[1]) / l];
};
const SQUARE = 0.01;
const shift = (p: Pt, d: Pt, by: number): Pt => [p[0] + d[0] * by, p[1] + d[1] * by];

/** The outlines with slots and tabs `from` wide (± `tolerance`) made `to` wide, and how many were changed. */
export function resizedSlots(outlines: Outline[], from: number, to: number, tolerance: number): { outlines: Outline[]; count: number } {
  let count = 0;
  const out = outlines.map((o): Outline => {
    const segs = o.segments.map((s) => ({ ...s })) as Segment[];
    const n = segs.length;
    if (n < (o.closed ? 4 : 5)) return o;
    const at = (i: number) => (o.closed ? segs[((i % n) + n) % n] : segs[i]);
    const used = new Set<number>();
    const key = (i: number) => (o.closed ? ((i % n) + n) % n : i);
    let changed = false;
    for (let i = 0; i < n; i++) {
      const B = at(i);
      const A = at(i - 1);
      const C = at(i + 1);
      const before = at(i - 2);
      const after = at(i + 2);
      if (!isLine(B) || !isLine(A) || !isLine(C) || !isLine(before) || !isLine(after)) continue;
      // The lines either side may be shared with the next slot (a tab beside a notch); the slot itself may not.
      if ([i - 1, i, i + 1].some((k) => used.has(key(k)))) continue;
      const w = len(B);
      if (Math.abs(w - from) > tolerance || w < 1e-6) continue;
      const d = dir(B);
      const da = dir(A);
      const dc = dir(C);
      const db = dir(before);
      const dd = dir(after);
      const dot = (p: Pt, q: Pt) => p[0] * q[0] + p[1] * q[1];
      const cross = (p: Pt, q: Pt) => p[0] * q[1] - p[1] * q[0];
      // Sides square to it; the lines it sits in run along it.
      if (Math.abs(dot(d, da)) > SQUARE || Math.abs(dot(d, dc)) > SQUARE) continue;
      if (Math.abs(cross(d, db)) > SQUARE || Math.abs(cross(d, dd)) > SQUARE) continue;
      const delta = (to - w) / 2;
      // Room on the lines either side for the sides to move into.
      if (len(before) - delta * dot(db, d) <= 1e-6 || len(after) - delta * dot(dd, d) <= 1e-6) continue;
      // The side before it moves back along d, the side after it on along d; the lines they meet follow.
      before.to = shift(before.to, d, -delta);
      A.from = shift(A.from, d, -delta);
      A.to = shift(A.to, d, -delta);
      B.from = shift(B.from, d, -delta);
      B.to = shift(B.to, d, delta);
      C.from = shift(C.from, d, delta);
      C.to = shift(C.to, d, delta);
      after.from = shift(after.from, d, delta);
      for (const k of [i - 1, i, i + 1]) used.add(key(k));
      count++;
      changed = true;
    }
    return changed ? { closed: o.closed, segments: segs } : o;
  });
  return { outlines: out, count };
}
