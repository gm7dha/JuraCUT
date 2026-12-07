/**
 * How snugly a base's shaped window fits the puzzle (model/baseWindow.ts), measured both ways round real outlines: JuraCAD's
 * Island puzzle pushed together (settle.ts), as its "Make a base in JuraCUT" sends them — a 32 × 19 km Arran-like island
 * (wiggly coast, bays) and the real Isle of Man (its coastline from OpenStreetMap), each with no sea and with a 10 mm border
 * of sea, printed put together on a 256 mm bed (tests/support/pushedOutlines.json.gz, made from JuraCAD's own code).
 *
 * The owner's Arran base was loose: the window was grown on the grid plus half a cell's diagonal and closed on the grid, so
 * the cut sat ~0.3 mm off the puzzle for a room of 0.2 (median 0.29–0.32), and every inlet narrower than 2.4 mm was filled.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Pt } from "../src/geometry/segments";
import { shapedWindow, TONGUE } from "../src/model/baseWindow";
import { USUAL_ROOM } from "../src/model/puzzleBase";
import { shapedWindow as windowV062 } from "./support/windowV062";

const CASES = JSON.parse(gunzipSync(readFileSync("tests/support/pushedOutlines.json.gz")).toString("utf8")) as [string, Pt[][]][];

/** Signed distance from p to the loops' edges (− inside, even–odd). */
function signedTo(p: Pt, loops: Pt[][]): number {
  let best = Infinity;
  let n = 0;
  for (const r of loops)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [a, b] = [r[i], r[j]];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) n++;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
  return n % 2 ? -best : best;
}
/** Points every `step` mm round the loops. */
function along(loops: Pt[][], step = 0.25): Pt[] {
  const out: Pt[] = [];
  for (const r of loops)
    for (let i = 0; i < r.length; i++) {
      const [a, b] = [r[i], r[(i + 1) % r.length]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  return out;
}
const quantile = (v: number[], q: number) => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
};

describe("a shaped window round a real puzzle pushed together", () => {
  for (const [name, rings] of CASES)
    it(`${name}: the room all round, as asked`, () => {
      const w = shapedWindow(rings, 0.2, 0)!;
      expect(w.windows).toBe(1);
      // From the puzzle's edge out to the cut (the gap the owner sees): 0.2 mm, not 0.3.
      const gap = along(rings).map((p) => -signedTo(p, w.loops));
      expect(Math.min(...gap)).toBeGreaterThan(0.15);
      expect(quantile(gap, 0.5)).toBeGreaterThan(0.19);
      expect(quantile(gap, 0.5)).toBeLessThan(0.21);
      expect(quantile(gap, 0.9)).toBeLessThan(0.26);
      // Wider only in inlets too narrow for a tongue of frame (2 × 0.2 + TONGUE across).
      expect(gap.filter((g) => g > 0.5).length / gap.length).toBeLessThan(0.03);
      // From the cut back to the puzzle: the cut never strays far from it.
      const back = along(w.loops).map((p) => signedTo(p, rings));
      expect(quantile(back, 0.5)).toBeGreaterThan(0.19);
      expect(quantile(back, 0.5)).toBeLessThan(0.21);
      expect(quantile(back, 0.99)).toBeLessThan(0.35);
      // The gap's area over the coast's length is its mean width.
      const area = (ls: Pt[][]) => ls.reduce((s, r) => s + r.reduce((t, p, i) => t + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2, 0);
      const length = rings.reduce((s, r) => s + r.reduce((t, p, i) => t + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0), 0);
      expect((area(w.loops) - area(rings)) / length).toBeLessThan(0.24);
    });

  for (const [name, rings] of CASES)
    it(`${name}: the usual room cuts the window 1 mm a side inside v0.62's (the owner's perfect fit)`, () => {
      // The owner offset v0.62's window (room 0.2) 1 mm inward on the real Arran base, and it fitted perfectly.
      const before = windowV062(rings, 0.2, 0)!.loops;
      const now = shapedWindow(rings, USUAL_ROOM, 0)!.loops;
      const inside = along(now).map((p) => -signedTo(p, before));
      expect(quantile(inside, 0.1)).toBeGreaterThan(0.9);
      expect(quantile(inside, 0.5)).toBeGreaterThan(0.97);
      expect(quantile(inside, 0.5)).toBeLessThan(1.07);
      const gap = along(rings).map((p) => -signedTo(p, now));
      expect(quantile(gap, 0.5)).toBeCloseTo(USUAL_ROOM, 1);
    });

  it("a press fit: a room below 0 cuts the window that much inside the puzzle", () => {
    const [name, rings] = CASES[2];
    expect(name).toContain("sea");
    const w = shapedWindow(rings, -0.2, 0)!;
    const gap = along(rings).map((p) => -signedTo(p, w.loops));
    expect(quantile(gap, 0.5)).toBeCloseTo(-0.2, 1);
    expect(quantile(gap, 0.99)).toBeLessThan(-0.15);
  });

  it("keeps a tongue of frame in a bay at least TONGUE wide, and cuts away a thinner one", () => {
    // A 40 × 20 block with a slot 10 mm deep down into it from the top, `slot` wide: the frame pokes into it as a tongue
    // the slot less twice the room wide.
    const block = (slot: number): Pt[] => [
      [0, 0],
      [40, 0],
      [40, 20],
      [20 + slot / 2, 20],
      [20 + slot / 2, 10],
      [20 - slot / 2, 10],
      [20 - slot / 2, 20],
      [0, 20],
    ];
    // 2.2 mm: a 1.8 mm tongue — kept (it used to be cut away with every strip under 2 mm). The cut follows the slot's sides.
    const kept = shapedWindow([block(2.2)], 0.2, 0)!;
    expect(signedTo([20, 15], kept.loops)).toBeGreaterThan(0.85);
    expect(Math.abs(signedTo([20 - 1.1, 15], kept.loops) + 0.2)).toBeLessThan(0.03);
    // 1.2 mm: a 0.8 mm tongue would snap off — the window takes the slot.
    const gone = shapedWindow([block(1.2)], 0.2, 0)!;
    expect(signedTo([20, 15], gone.loops)).toBeLessThan(0);
    expect(TONGUE).toBe(1);
  });
});
