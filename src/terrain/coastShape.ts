/**
 * The island's shape from OpenStreetMap's coastline (pure). The heights only say roughly where the shore is (a dot every
 * 50 m or so for a big island, blurred where land meets sea), so a coast traced from them comes out rounded: sea lochs
 * closed off, headlands and skerries smoothed away. The map's coastline is exact: it decides which cells are land
 * (`landFromCoast`, which the usual rules then work on — which islands are kept, which are too small), and its own lines,
 * for the land those rules kept (`keptRings`), are the coast that's cut.
 */
import type { Pt, Segment } from "../geometry/segments";
import type { GridPoint } from "./osGrid";
import { coastAgrees, coastMask, coastRings } from "./coastline";

type XY = [number, number];

export interface CoastLand {
  /** Land (1) per cell, from the coastline. */
  mask: Uint8Array;
  /** The land's rings (OS grid m): anticlockwise round land, clockwise round sea inside it — land always on the left. */
  rings: XY[][];
}

/**
 * The land on a grid of `cellM`-metre cells (`nx` × `ny` from `sw`) by the coastline `ways` (OS grid m), or null when
 * there's no coastline here, it has a gap, or it doesn't agree with the heights (for somewhere else, say).
 */
export function landFromCoast(ways: XY[][] | null | undefined, sw: GridPoint, cellM: number, nx: number, ny: number, heightOf: (c: number) => number): CoastLand | null {
  if (!ways?.length) return null;
  const rings = coastRings(ways, { x0: sw.e, y0: sw.n, x1: sw.e + nx * cellM, y1: sw.n + ny * cellM });
  if (!rings) return null;
  const mask = coastMask(ways, sw, cellM, nx, ny);
  if (!mask || !mask.some((v) => v)) return null;
  if (!coastAgrees(mask, heightOf, { nx, ny, cellM })) return null;
  return { mask, rings };
}

/** How many places round a ring are looked at to judge whether its land was kept. */
const SAMPLES = 64;

/**
 * The rings whose land was kept, on the board: each ring is judged by the land on its left, looked at a little way in
 * (three quarters of a cell) at SAMPLES places round it — kept when at least half of them are land in the end (`landAt`,
 * OS grid m). Each is moved onto the board (`toBoard`), simplified within `tol` mm, and dropped when it encloses less
 * than `least` mm².
 */
export function keptRings(rings: XY[][], landAt: (e: number, n: number) => boolean, cellM: number, toBoard: (e: number, n: number) => Pt, tol: number, least: number): Pt[][] {
  const out: Pt[][] = [];
  const reach = cellM * 0.75;
  for (const r0 of rings) {
    const r = r0.length > 1 && r0[0][0] === r0[r0.length - 1][0] && r0[0][1] === r0[r0.length - 1][1] ? r0.slice(0, -1) : r0;
    if (r.length < 3) continue;
    // Perimeter, then samples spread evenly along it.
    const cum: number[] = [0];
    for (let i = 0; i < r.length; i++) {
      const [p, q] = [r[i], r[(i + 1) % r.length]];
      cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
    const total = cum[r.length];
    if (!(total > 0)) continue;
    let land = 0;
    let looked = 0;
    let seg = 0;
    for (let k = 0; k < SAMPLES; k++) {
      const d = ((k + 0.5) / SAMPLES) * total;
      while (seg + 1 < r.length && cum[seg + 1] < d) seg++;
      const [p, q] = [r[seg], r[(seg + 1) % r.length]];
      const len = cum[seg + 1] - cum[seg];
      if (!(len > 0)) continue;
      const t = (d - cum[seg]) / len;
      const [ux, uy] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      looked++;
      if (landAt(p[0] + (q[0] - p[0]) * t - uy * reach, p[1] + (q[1] - p[1]) * t + ux * reach)) land++;
    }
    if (!looked || land * 2 < looked) continue;
    const board = simplifyRing(r.map(([e, n]) => toBoard(e, n)), tol);
    if (board.length < 3 || Math.abs(ringArea(board)) < least) continue;
    out.push(board);
  }
  return out;
}

/** The signed area (mm², + anticlockwise). */
export function ringArea(r: Pt[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [p, q] = [r[i], r[(i + 1) % r.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** A closed ring with points nearer than `tol` to the line between their kept neighbours dropped (Douglas–Peucker). */
export function simplifyRing(r: Pt[], tol: number): Pt[] {
  if (r.length < 4) return r;
  // Split at the first point and the one furthest from it; each half simplified as an open line.
  let far = 0;
  let fd = -1;
  for (let i = 1; i < r.length; i++) {
    const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2;
    if (d > fd) [fd, far] = [d, i];
  }
  const keep = new Uint8Array(r.length);
  keep[0] = keep[far] = 1;
  const at = (i: number) => r[i % r.length];
  const stack: [number, number][] = [
    [0, far],
    [far, r.length],
  ];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const [A, B] = [at(a), at(b)];
    const [dx, dy] = [B[0] - A[0], B[1] - A[1]];
    const L2 = dx * dx + dy * dy;
    let best = -1;
    let bd = t2;
    for (let i = a + 1; i < b; i++) {
      const P = r[i];
      let d: number;
      if (L2 === 0) d = (P[0] - A[0]) ** 2 + (P[1] - A[1]) ** 2;
      else {
        const c = (P[0] - A[0]) * dy - (P[1] - A[1]) * dx;
        d = (c * c) / L2;
      }
      if (d > bd) [bd, best] = [d, i];
    }
    if (best < 0) continue;
    keep[best] = 1;
    stack.push([a, best], [best, b]);
  }
  return r.filter((_, i) => keep[i]);
}

/** How closely (mm on the board) the map's coastline is followed: far finer than the laser's beam. */
export const COAST_TOLERANCE = 0.05;

/** Said when there's a coastline but it can't be used. */
export const COAST_NOT_USED = "OpenStreetMap's coastline here doesn't match the heights (or has a gap), so the coast is traced from the heights instead — narrow sea lochs may come out filled in.";

/** A closed ring as straight pieces. */
export const ringSegments = (r: Pt[]): Segment[] => r.map((p, i) => ({ kind: "line" as const, from: p, to: r[(i + 1) % r.length] }));
