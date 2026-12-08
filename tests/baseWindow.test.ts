/**
 * A base board's window shaped to the puzzle (model/baseWindow.ts): grown by the room all round, close windows joined,
 * finger notches at the sides, a wiggly coast cut cleanly; and the base made with it (model/puzzleBase.ts).
 */
import { describe, expect, it } from "vitest";
import type { Pt } from "../src/geometry/segments";
import { BRIDGE, ringArea, ringsBox, shapedWindow } from "../src/model/baseWindow";
import { boardSize, NOTCH_R, puzzleBaseItems, PUZZLE_BASE_DEFAULTS, STRIP, windowShape, type PuzzleBaseSpec } from "../src/model/puzzleBase";
import { itemBox, itemOutlines } from "../src/model/shapes";
import { puzzleBaseText, readPuzzleBase } from "../src/link/juraLink";

function distTo(p: Pt, loops: Pt[][]): number {
  let best = Infinity;
  for (const r of loops)
    for (let i = 0; i < r.length; i++) {
      const [a, b] = [r[i], r[(i + 1) % r.length]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
  return best;
}
function inside(p: Pt, loops: Pt[][]): boolean {
  let n = 0;
  for (const r of loops)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [a, b] = [r[i], r[j]];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) n++;
    }
  return n % 2 === 1;
}
/** Whether any two sides of the loops cross (not counting neighbours). */
function selfCrossing(loops: Pt[][]): boolean {
  const segs: [Pt, Pt, number, number][] = [];
  loops.forEach((r, k) => r.forEach((p, i) => segs.push([p, r[(i + 1) % r.length], k, i])));
  const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => {
    const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const [a, b, ka, ia] = segs[i];
      const [c, d, kb, ib] = segs[j];
      if (ka === kb && (Math.abs(ia - ib) <= 1 || Math.abs(ia - ib) === loops[ka].length - 1)) continue;
      if (cross(a, b, c, d)) return true;
    }
  return false;
}
const circle = (cx: number, cy: number, r: number, n = 64, wobble = 0, k = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    const rr = r + wobble * Math.sin(k * a);
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  });
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

describe("a window shaped to the puzzle", () => {
  it("is the outline grown by the room all round", () => {
    const shape = [rect(0, 0, 40, 30)];
    const w = shapedWindow(shape, 0.4, 0)!;
    expect(w.windows).toBe(1);
    expect(w.loose).toBe(0);
    // Every point of the puzzle's edge is at least the room from the cut, and inside the window.
    for (let t = 0; t <= 40; t += 0.37) for (const p of [[t, 0], [t, 30]] as Pt[]) {
      expect(inside(p, w.loops)).toBe(true);
      expect(distTo(p, w.loops)).toBeGreaterThan(0.4 - 0.06);
    }
    // …and not much more (a corner rounds by the room; the grid adds a little).
    const b = ringsBox(w.loops)!;
    expect(b[0]).toBeGreaterThan(-0.4 - 0.25);
    expect(b[2]).toBeLessThan(40.4 + 0.25);
    expect(ringArea(w.loops[0])).toBeGreaterThan(0);
  });

  it("cuts a very wiggly coast cleanly, its narrow inlets filled", () => {
    // A coast that wobbles 3 mm in and out 40 times round: inlets far narrower than the bridge.
    const coast = circle(60, 60, 50, 2000, 3, 40);
    const w = shapedWindow([coast], 0.4, NOTCH_R)!;
    expect(w.windows).toBe(1);
    expect(selfCrossing(w.loops)).toBe(false);
    for (const p of coast) {
      expect(inside(p, w.loops)).toBe(true);
      expect(distTo(p, w.loops)).toBeGreaterThan(0.4 - 0.06);
    }
    // Simplified to a sane size.
    expect(w.loops.reduce((n, r) => n + r.length, 0)).toBeLessThan(5000);
  });

  it("joins windows nearer each other than a strip of board can be, and keeps a far islet's own", () => {
    const close = shapedWindow([rect(0, 0, 20, 20), rect(20 + 0.8 + BRIDGE * 0.5, 0, 40, 20)], 0.4, 0)!;
    expect(close.windows).toBe(1);
    const apart = shapedWindow([rect(0, 0, 20, 20), rect(26, 0, 46, 20)], 0.4, 0)!;
    expect(apart.windows).toBe(2);
    // An island and a far islet.
    const islet = shapedWindow([circle(40, 40, 30, 200, 2, 7), circle(100, 5, 3, 40)], 0.4, NOTCH_R)!;
    expect(islet.windows).toBe(2);
    // A strip of board between two windows is never thinner than the bridge.
    for (const p of apart.loops[0]) if (!inside(p, [apart.loops[1]])) expect(distTo(p, [apart.loops[1]])).toBeGreaterThan(BRIDGE - 0.1);
  });

  it("covers an islet inside a lagoon (rings are each filled on their own)", () => {
    const w = shapedWindow([circle(30, 30, 25, 120), circle(30, 30, 3, 30)], 0.4, 0)!;
    expect(w.windows).toBe(1);
    expect(w.loose).toBe(0);
  });

  it("puts finger notches where the window comes nearest the frame's sides", () => {
    // A blob with a cape sticking out west at y 10 and east at y 50.
    const shape: Pt[] = [
      [10, 0],
      [60, 0],
      [60, 45],
      [75, 50],
      [60, 55],
      [60, 60],
      [10, 60],
      [10, 15],
      [-5, 10],
      [10, 5],
    ];
    const w = shapedWindow([shape], 0.4, NOTCH_R)!;
    expect(w.notches.length).toBe(2);
    const [west, east] = w.notches;
    expect(west[0]).toBeLessThan(-5);
    expect(Math.abs(west[1] - 10)).toBeLessThan(1);
    expect(east[0]).toBeGreaterThan(75);
    expect(Math.abs(east[1] - 50)).toBeLessThan(1);
    // The notch reaches its radius into the frame beyond the cape.
    const b = ringsBox(w.loops)!;
    expect(b[0]).toBeLessThan(-5 - NOTCH_R + 0.5);
    expect(b[2]).toBeGreaterThan(75 + NOTCH_R - 0.5);
    expect(shapedWindow([shape], 0.4, 0)!.notches).toEqual([]);
  });
});

describe("the base with a shaped window", () => {
  const windows: Pt[][] = [circle(60, 70, 58, 600, 2, 23).map(([x, y]): Pt => [x + 0, y]), circle(130, 6, 4, 40)];
  const box = ringsBox(windows)!;
  const moved = windows.map((r) => r.map(([x, y]): Pt => [x - box[0], y - box[1]]));
  const spec: PuzzleBaseSpec = { ...PUZZLE_BASE_DEFAULTS, width: box[2] - box[0], height: box[3] - box[1], name: "Isle", windows: moved };

  it("cuts the puzzle's shape through the frame, inside the board", () => {
    const items = puzzleBaseItems(spec, null, (() => {
      let n = 0;
      return () => `i${n++}`;
    })());
    const win = items.find((it) => it.name.includes("window"))!;
    const outlines = itemOutlines(win);
    expect(outlines.length).toBe(windowShape(spec)!.loops.length);
    expect(windowShape(spec)!.windows).toBe(2);
    const [W, H] = boardSize(spec);
    const b = itemBox(win)!;
    expect(b[0]).toBeGreaterThan(2);
    expect(b[2]).toBeLessThan(W - 2);
    expect(b[1]).toBeGreaterThan(STRIP);
    expect(b[3]).toBeLessThan(H - 2);
    // The board is the outline's box plus the margins and the strip, as for a rectangle (no room: the window is exact).
    expect(W).toBeCloseTo(spec.width + 2 * spec.margin, 6);
  });

  it("is the rectangle again without an outline", () => {
    expect(windowShape({ ...spec, windows: undefined })).toBeNull();
  });

  it("comes from JuraCAD's parcel", () => {
    const b = readPuzzleBase(puzzleBaseText({ width: spec.width, height: spec.height, name: "Isle", seaTop: 3, windows: moved }))!;
    expect(b.windows!.length).toBe(2);
    expect(b.seaTop).toBe(3);
  });
});
