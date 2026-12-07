/**
 * Two line tools (v0.62, as LightBurn's Optimise shape and Perforation): pure.
 *
 * - `simplifiedOutlines`: fewer points — each outline walked as points, then every point dropped whose leaving keeps
 *   the line within `tolerance` mm (Douglas–Peucker; a closed loop split at its first and furthest points, as tracing
 *   does), then optionally drawn as smooth curves through what's left (sharp turns stay corners). For shapes from
 *   tracing or other programs with thousands of tiny steps: smoother cuts, and quicker for the laser.
 * - `dashedOutlines`: each line as dashes `dash` long with `gap` between — a perforated fold line, a tear-off edge,
 *   a dotted score. Every outline starts with a dash; a closed loop's last gap is evened out.
 */
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import { douglasPeucker, simplifyLoop, smoothLoop } from "../geometry/trace";
import type { Outline } from "./types";

/** How finely curves are walked before simplifying, as a share of the tolerance. */
const WALK = 0.25;
/** The fewest dashes a line is cut into (shorter lines keep a single dash). */
export const LEAST_DASH = 0.2;
export const LEAST_GAP = 0.2;
/** More dashes than this and the tool says no (a 600 mm bed's worth of 0.2 mm dashes is plenty). */
export const MOST_DASHES = 50000;

const line = (a: Pt, b: Pt): Segment => ({ kind: "line", from: a, to: b });

/** How many corners (points) an outline is drawn with, for the "before and after" counts. */
export function pointCount(outlines: readonly Outline[]): number {
  return outlines.reduce((n, o) => n + o.segments.length + (o.closed ? 0 : 1), 0);
}

export interface Simplified {
  outlines: Outline[];
  before: number;
  after: number;
}

export function simplifiedOutlines(outlines: readonly Outline[], tolerance: number, smooth: boolean): Simplified {
  const tol = Math.max(0.001, tolerance);
  const out: Outline[] = outlines.map((o) => {
    const pts = pathPoints(o.segments, o.closed, tol * WALK);
    if (o.closed) {
      if (pts.length < 4) return o;
      const kept = simplifyLoop(pts, tol);
      if (kept.length < 3) return o;
      const segments = smooth ? smoothLoop(kept) : kept.map((p, i) => line(p, kept[(i + 1) % kept.length]));
      return { segments, closed: true };
    }
    if (pts.length < 3) return o;
    const kept = douglasPeucker(pts, tol);
    return { segments: kept.slice(1).map((p, i) => line(kept[i], p)), closed: false };
  });
  const before = pointCount(outlines);
  const after = pointCount(out);
  // Never make a shape worse: if nothing got fewer points, hand the outlines back as they were.
  return after < before ? { outlines: out, before, after } : { outlines: [...outlines], before, after: before };
}

/** Each outline as dashes; null when that would be more than MOST_DASHES. */
export function dashedOutlines(outlines: readonly Outline[], dash: number, gap: number): Outline[] | null {
  const d = Math.max(LEAST_DASH, dash);
  const g = Math.max(LEAST_GAP, gap);
  const out: Outline[] = [];
  for (const o of outlines) {
    const pts = pathPoints(o.segments, o.closed, 0.01);
    if (o.closed && pts.length) pts.push(pts[0]);
    const lengths = [0];
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengths[lengths.length - 1] ?? 0;
    if (!(total > 1e-9)) continue;
    if (total <= d + g) {
      out.push({ segments: o.segments, closed: o.closed });
      continue;
    }
    // A closed loop: whole dash-and-gap steps, stretched a little so the last gap meets the first dash.
    let step = d + g;
    let dl = d;
    if (o.closed) {
      const n = Math.max(1, Math.round(total / step));
      const k = total / (n * step);
      step *= k;
      dl *= k;
    }
    if (total / step > MOST_DASHES || out.length > MOST_DASHES) return null;
    const at = (s: number): Pt => {
      let lo = 0;
      let hi = lengths.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (lengths[mid] <= s) lo = mid;
        else hi = mid;
      }
      const span = lengths[hi] - lengths[lo] || 1;
      const t = (s - lengths[lo]) / span;
      return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
    };
    let first = 0;
    for (let s = 0; s < total - 1e-9; s += step) {
      const e = Math.min(total, s + dl);
      // The dash follows the line round its bends: every point between its ends, then the ends.
      while (first < lengths.length && lengths[first] <= s) first++;
      const inner: Pt[] = [];
      for (let i = first; i < lengths.length && lengths[i] < e; i++) inner.push(pts[i]);
      const run = [at(s), ...inner, at(e)];
      out.push({ segments: run.slice(1).map((p, i) => line(run[i], p)), closed: false });
    }
  }
  return out.length > MOST_DASHES ? null : out;
}

/**
 * Tiny bits taken out (v0.65, for traced pictures and imported drawings): closed outlines enclosing less than
 * `size`² mm² and open lines shorter than `size` mm. The count says how many went.
 */
export function withoutSpecks(outlines: readonly Outline[], size: number): { outlines: Outline[]; removed: number } {
  const keep = outlines.filter((o) => {
    const pts = pathPoints(o.segments, o.closed, 0.02);
    if (o.closed) {
      let a = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return Math.abs(a / 2) >= size * size;
    }
    let l = 0;
    for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return l >= size;
  });
  return { outlines: keep, removed: outlines.length - keep.length };
}
