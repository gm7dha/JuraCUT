import { describe, expect, it } from "vitest";
import { pathPoints, type Pt, type Segment } from "../src/geometry/segments";
import { resizedSlots } from "../src/model/slots";
import { twoPointMove } from "../src/model/twoPoint";
import { warpedOutlines, warpPoint, type WarpSettings } from "../src/model/warp";
import type { Outline } from "../src/model/types";
import { dryRun, useStore } from "../src/model/store";
import { newDocument } from "../src/model/document";
import { makeCircle, makeRect, itemBox } from "../src/model/shapes";

const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i): Segment => ({ kind: "line", from: p, to: pts[(i + 1) % pts.length] })) });
const apply = (m: number[], p: Pt): Pt => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
const area = (pts: Pt[]) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const near = (p: Pt, q: Pt) => { expect(p[0]).toBeCloseTo(q[0]); expect(p[1]).toBeCloseTo(q[1]); };
const W: WarpSettings = { mode: "bend", bend: 90, taper: 50, skew: 30, waveHeight: 2, waves: 3 };

describe("two-point turn and scale", () => {
  it("keeps the pivot and puts the point along the new direction", () => {
    const r = twoPointMove([10, 10], [20, 10], [10, 30], false)!;
    expect(r.angle).toBeCloseTo(90);
    expect(r.factor).toBe(1);
    near(apply(r.m, [10, 10]), [10, 10]);
    near(apply(r.m, [20, 10]), [10, 20]);
  });
  it("scaled, lands the point exactly where clicked", () => {
    const r = twoPointMove([0, 0], [10, 0], [6, 8], true)!;
    expect(r.factor).toBeCloseTo(1);
    const s = twoPointMove([5, 5], [15, 5], [5, -15], true)!;
    expect(s.factor).toBeCloseTo(2);
    near(apply(s.m, [15, 5]), [5, -15]);
  });
  it("refuses a point on the pivot", () => {
    expect(twoPointMove([1, 1], [1, 1], [5, 5], true)).toBeNull();
  });
  it("in the store: a circle stays a circle, turned and scaled about the pivot", () => {
    const doc = { ...newDocument(), items: [makeCircle("a", 20, 0, 5)] };
    useStore.setState({ history: { past: [], present: doc, future: [] }, selection: ["a"] });
    const r = dryRun((s) => s.twoPointSelected([0, 0], [20, 0], [0, 40], true));
    const c = r.after.items[0];
    expect(c.kind).toBe("circle");
    if (c.kind === "circle") {
      expect(c.cx).toBeCloseTo(0);
      expect(c.cy).toBeCloseTo(40);
      expect(c.r).toBeCloseTo(10);
    }
  });
});

describe("warp and bend", () => {
  const box: [number, number, number, number] = [0, 0, 100, 20];
  it("bend: the bottom edge keeps its length round the arch, and the middle stays put", () => {
    near(warpPoint([50, 0], box, W), [50, 0]);
    const a = warpPoint([0, 0], box, W);
    const b = warpPoint([100, 0], box, W);
    // 90° of arc 100 long: radius 200/π, chord R·√2.
    const R = 100 / (Math.PI / 2);
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(R * Math.SQRT2, 6);
    expect(a[1]).toBeLessThan(0); // an arch: the ends come down
    expect(warpPoint([30, 7], box, { ...W, bend: 0 })).toEqual([30, 7]);
  });
  it("taper: the bottom stays, the top is the given share as wide", () => {
    const t = { ...W, mode: "taper" as const };
    expect(warpPoint([0, 0], box, t)).toEqual([0, 0]);
    expect(warpPoint([0, 20], box, t)[0]).toBeCloseTo(25);
    expect(warpPoint([100, 20], box, t)[0]).toBeCloseTo(75);
  });
  it("skew and wave", () => {
    expect(warpPoint([0, 20], box, { ...W, mode: "skew" })[0]).toBeCloseTo(10 * Math.tan(Math.PI / 6));
    expect(warpPoint([100 / 12, 5], box, { ...W, mode: "wave" })[1]).toBeCloseTo(7);
  });
  it("a rectangle bent stays one closed loop; its straight sides are cut short so they bend", () => {
    const rect = loop([[0, 0], [100, 0], [100, 20], [0, 20]]);
    const [o] = warpedOutlines([rect], box, W, 1);
    expect(o.closed).toBe(true);
    expect(o.segments.length).toBeGreaterThan(200);
    const pts = pathPoints(o.segments, true, 0.01);
    // Area of an annular sector: θ/2 (R2² − R1²).
    const R = 100 / (Math.PI / 2);
    expect(Math.abs(area(pts))).toBeCloseTo((Math.PI / 4) * ((R + 20) ** 2 - R ** 2), -1);
  });
});

describe("resize slots and tabs", () => {
  // A 60 × 30 plate with a notch 3 wide, 10 deep in the top edge, and a tab 3 wide sticking up 5 from it.
  const plate = loop([[0, 0], [60, 0], [60, 30], [40, 30], [40, 35], [37, 35], [37, 30], [23, 30], [23, 20], [20, 20], [20, 30], [0, 30]]);
  it("widens both, each kept centred where it was", () => {
    const r = resizedSlots([plate], 3, 4, 0.1);
    expect(r.count).toBe(2);
    const pts = r.outlines[0].segments.map((s) => (s.kind === "line" ? s.from : [0, 0]));
    expect(pts.some((p) => p[0] === [40.5, 35][0] && p[1] === [40.5, 35][1])).toBe(true);
    expect(pts.some((p) => p[0] === [36.5, 35][0] && p[1] === [36.5, 35][1])).toBe(true);
    expect(pts.some((p) => p[0] === [23.5, 20][0] && p[1] === [23.5, 20][1])).toBe(true);
    expect(pts.some((p) => p[0] === [19.5, 20][0] && p[1] === [19.5, 20][1])).toBe(true);
    // The loop still closes, and the plate's own corners didn't move.
    const segs = r.outlines[0].segments;
    segs.forEach((s, i) => {
      const next = segs[(i + 1) % segs.length];
      if (s.kind === "line" && next.kind === "line") expect(s.to).toEqual(next.from);
    });
    expect(pts.some((p) => p[0] === [60, 0][0] && p[1] === [60, 0][1])).toBe(true);
    expect(pts.some((p) => p[0] === [0, 30][0] && p[1] === [0, 30][1])).toBe(true);
  });
  it("narrows a rectangular hole the same way, and leaves other widths alone", () => {
    const hole = loop([[10, 10], [13, 10], [13, 40], [10, 40]]);
    const r = resizedSlots([hole], 3, 2, 0.05);
    expect(r.count).toBe(1); // a hole 3 wide is one slot
    const xs = r.outlines[0].segments.map((s) => (s.kind === "line" ? s.from[0] : 0));
    expect(Math.min(...xs)).toBeCloseTo(10.5);
    expect(Math.max(...xs)).toBeCloseTo(12.5);
    expect(resizedSlots([hole], 6, 8, 0.1).count).toBe(0);
  });
  it("in the store: a rectangle with a notch becomes a shape; a plain rectangle is left with a message", () => {
    const doc = { ...newDocument(), items: [{ id: "p", name: "Plate", op: "cut" as const, kind: "shape" as const, outlines: [plate] }, makeRect("r", 0, 50, 30, 3)] };
    useStore.setState({ history: { past: [], present: doc, future: [] }, selection: ["p"] });
    const r = dryRun((s) => s.resizeSlotsSelected(3, 6, 0.1));
    expect(r.message).toMatch(/2 slots/);
    expect(itemBox(r.after.items[0])![2]).toBe(60);
  });
});
