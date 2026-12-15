/**
 * The area a loop covers when moved out (d > 0) or in (d < 0) by |d|, for any loop however detailed — a coastline with
 * bays narrower than the move, letters with fine serifs. `offsetLoop` (offset.ts) gives exact curves but gives up on such
 * loops (its moved sides cross over each other). This works from what an offset is: every point within |d| of the line —
 * a rounded strip along each side, all of them joined (where any winds round) — added to the shape, or taken from it.
 *
 * Rings out: outsides anticlockwise, holes clockwise, as boolean.ts gives them.
 */
import { pathPoints, type Pt, type Segment } from "./segments";
import { booleanRings, positiveFill, signedArea, unionOfSets } from "./boolean";

const EPS = 1e-9;

/** Points along an arc about `c` from angle a0 to a1, no further than `tol` off the true circle. */
function arcPoints(c: Pt, r: number, a0: number, a1: number, tol: number): Pt[] {
  const step = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - tol / r)));
  const n = Math.max(1, Math.min(64, Math.ceil(Math.abs(a1 - a0) / Math.max(step, 1e-3))));
  const out: Pt[] = [];
  for (let k = 1; k < n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}

/** A rounded strip |d| wide either side of a→b (a "capsule"), anticlockwise. */
function capsule(a: Pt, b: Pt, r: number, tol: number): Pt[] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const nx = Math.sin(ang) * r;
  const ny = -Math.cos(ang) * r;
  // Right side forwards, round b, left side back, round a.
  const ring: Pt[] = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]];
  ring.push(...arcPoints(b, r, ang - Math.PI / 2, ang + Math.PI / 2, tol));
  ring.push([b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]);
  ring.push(...arcPoints(a, r, ang + Math.PI / 2, ang + (3 * Math.PI) / 2, tol));
  return ring;
}

/** The ground within |d| of the loop's line: a rounded strip along every side, joined. */
function band(poly: Pt[], r: number, tol: number): Pt[][] {
  const strips: Pt[][] = [];
  for (let i = 0; i < poly.length; i++) strips.push(capsule(poly[i], poly[(i + 1) % poly.length], r, tol));
  return strips;
}

/**
 * The area of one closed loop moved by d (see the top of the file): out = the loop's area and every point within d of
 * its line; in = the loop's area less every point within |d| of its line. Empty when moving in leaves nothing.
 */
export function offsetArea(loop: Segment[], d: number, tol = 0.01): Pt[][] {
  let poly = pathPoints(loop, true, tol).slice();
  // Drop repeated points (a closed path may give its start again at the end).
  poly = poly.filter((p, i) => {
    const q = poly[(i + poly.length - 1) % poly.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > EPS;
  });
  if (poly.length < 3) return [];
  if (signedArea(poly) < 0) poly.reverse();
  if (Math.abs(d) < EPS) return [poly];
  // Every ring anticlockwise, so their union is simply where any of them winds round.
  const strips = band(poly, Math.abs(d), tol);
  if (d > 0) return strips.length > RUN ? unionOfSets([[poly], ...inRuns(strips)]) : positiveFill([poly, ...strips]);
  return booleanRings([poly], strips.length > RUN ? unionOfSets(inRuns(strips)) : positiveFill(strips), "difference");
}

/** Strips this many at a time: neighbours along the line are the ones that overlap, so each run is filled on its own
 * (quick), and then the runs are joined — rather than every piece of thousands of strips being judged together. */
const RUN = 32;

function inRuns(strips: Pt[][]): Pt[][][] {
  const runs: Pt[][][] = [];
  for (let i = 0; i < strips.length; i += RUN) {
    // Overlapping the next run by a couple of strips, so where two runs meet both cover it with the same strips.
    const filled = positiveFill(strips.slice(i, Math.min(strips.length, i + RUN + 2)).concat(i + RUN + 2 > strips.length ? strips.slice(0, Math.max(0, i + RUN + 2 - strips.length)) : []));
    if (filled.length) runs.push(filled);
  }
  return runs;
}
