import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { exaggerationFor, makeSlices, simplifyLine, SLICE_DEFAULTS, sliceProblems, sliceView, TAB_END } from "../src/terrain/slices";
import { pointInPolygon, type Pt } from "../src/geometry/segments";
import type { ReliefArea } from "../src/terrain/relief";

// A round island 10 km across rising to 500 m, and a small one (2 km, 80 m) to the east.
const area: ReliefArea = { sw: { e: 100000, n: 200000 }, width: 20000, height: 16000 };
const grid = gridFrom(area.sw, area.width, area.height, 50, (e, n) => {
  const big = 500 * (1 - Math.hypot(e - 109000, n - 208000) / 5000);
  const small = 80 * (1 - Math.hypot(e - 116500, n - 208000) / 1000);
  return Math.max(big, small, -20);
});
const spec = { ...SLICE_DEFAULTS, size: 200 };
const area2 = (o: Pt[]) => o.reduce((a, p, i) => a + p[0] * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * p[1], 0) / 2;

describe("island in slices", () => {
  it("checks the sizes", () => {
    expect(sliceProblems(spec)).toEqual([]);
    expect(sliceProblems({ ...spec, fins: 100 })[0]).toMatch(/too many fins/);
  });
  it("makes a fin per line across the land, each standing in slots, its ends on the coast", () => {
    const sl = makeSlices(grid, area, spec);
    const numbers = new Set(sl.fins.map((f) => f.number));
    expect(numbers.size).toBeGreaterThan(25);
    for (const f of sl.fins) {
      // Its ends lie on the coast (within a hair), its middle inside.
      const mid: Pt = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
      expect(sl.coastRings.some((r) => pointInPolygon(mid, r))).toBe(true);
      // The flat outline: closed, bottom at 0, tabs to −thickness, clear of the ends.
      expect(Math.min(...f.outline.map((p) => p[1]))).toBeCloseTo(-spec.thickness);
      for (const c of f.tabs) expect(c - spec.tab / 2).toBeGreaterThanOrEqual(TAB_END - 1e-9);
      expect(Math.abs(area2(f.outline))).toBeGreaterThan(f.length * spec.lift * 0.9);
    }
    // One slot per tab.
    expect(sl.slots.length).toBe(sl.fins.reduce((n, f) => n + f.tabs.length, 0));
    // The tallest fin stands over the summit: lift + 500 m × the height scale.
    expect(sl.tallest).toBeGreaterThan(spec.lift + 400 * sl.upScale);
    expect(sl.tallest).toBeLessThanOrEqual(spec.lift + 500 * sl.upScale + 1e-6);
  });
  it("leaves small islands out when asked, and only the biggest with that choice", () => {
    const all = makeSlices(grid, area, spec);
    expect(all.coastRings.length).toBe(2);
    expect(makeSlices(grid, area, { ...spec, land: "biggest" }).coastRings.length).toBe(1);
    const without = makeSlices(grid, area, { ...spec, smallest: 30 });
    expect(without.coastRings.length).toBe(1);
    expect(without.warnings.join(" ")).toMatch(/1 small island is left out/);
  });
  it("turns the fins: north-west to south-east is square to south-west to north-east", () => {
    const ne = makeSlices(grid, area, { ...spec, angle: 45 });
    const nw = makeSlices(grid, area, { ...spec, angle: 135 });
    const way = (f: { from: Pt; to: Pt }) => Math.atan2(f.to[1] - f.from[1], f.to[0] - f.from[0]);
    expect(Math.abs(Math.sin(way(ne.fins[0]) - Math.PI / 4))).toBeLessThan(1e-9);
    expect(Math.abs(Math.cos(way(ne.fins[0]) - way(nw.fins[0])))).toBeLessThan(1e-9);
  });
  it("makes a base the island's shape, a rectangle with the name, or round", () => {
    const coast = makeSlices(grid, area, spec);
    expect(coast.base.kind).toBe("coast");
    if (coast.base.kind === "coast") {
      expect(coast.base.loops.length).toBe(2);
      // Every slot lies on the base.
      for (const sl of coast.slots) for (const p of sl) expect(coast.base.loops.some((l) => pointInPolygon(p, l))).toBe(true);
    }
    // A big margin joins the islands into one base.
    const joined = makeSlices(grid, area, { ...spec, margin: 25 });
    expect(joined.base.kind === "coast" && joined.base.loops.length).toBe(1);
    const rect = makeSlices(grid, area, { ...spec, base: "rect", name: "Round Island" });
    expect(rect.base.kind).toBe("rect");
    expect(rect.name?.size).toBeGreaterThan(3);
    const round = makeSlices(grid, area, { ...spec, base: "round", name: "Round Island" });
    expect(round.name?.curve).toBeLessThan(0);
  });
  it("sets the height multiplier from a tallest fin, and draws a preview", () => {
    const sl = makeSlices(grid, area, spec);
    const x = exaggerationFor(40, sl.highest, sl.scale);
    const tall = makeSlices(grid, area, { ...spec, exaggeration: x });
    expect(tall.tallest).toBeLessThanOrEqual(spec.lift + 40 + 1e-6);
    expect(tall.tallest).toBeGreaterThan(spec.lift + 35);
    const v = sliceView(sl, 20, 35, 3);
    expect(v.fins.length).toBe(sl.fins.length);
    expect(v.fins.every((f) => f.face.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])))).toBe(true);
  });
  it("simplifies a line without losing its shape", () => {
    const pts: Pt[] = Array.from({ length: 101 }, (_, i) => [i, Math.sin(i / 10) * 5]);
    const s = simplifyLine(pts, 0.05);
    expect(s.length).toBeLessThan(60);
    expect(s[0]).toEqual(pts[0]);
    expect(s[s.length - 1]).toEqual(pts[100]);
  });
});

describe("putting the slices on the bed", () => {
  it("gives a base group (outline, slots, coast scored, numbers) and a group per fin with its number", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    const s = { ...spec, base: "rect" as const, name: "Round Island" };
    const sl = makeSlices(grid, area, s);
    let k = 0;
    const items = sliceItems(sl, s, "Round Island", () => `i${k++}`, 600);
    const groups = new Set(items.map((it) => it.group));
    expect(groups.size).toBe(sl.fins.length + 1);
    expect(items.filter((it) => it.name.includes("— fin ") && it.kind === "shape").length).toBe(sl.fins.length);
    expect(items.find((it) => it.name.endsWith("— coast"))?.op).toBe("score");
    const slots = items.find((it) => it.name.endsWith("— slots"));
    expect(slots?.kind === "shape" && slots.outlines.length).toBe(sl.slots.length);
    expect(items.some((it) => it.kind === "text" && it.text === "Round Island")).toBe(true);
    // Everything starts 10 mm in from the corner, nothing overlaps on the bed's front edge.
    const boxes = items.map(itemBox).filter((b): b is [number, number, number, number] => !!b);
    expect(Math.min(...boxes.map((b) => b[0]))).toBeCloseTo(10, 0);
    expect(Math.min(...boxes.map((b) => b[1]))).toBeCloseTo(10, 0);
  });
  it("lifts the low ground with the hills' curve, the highest staying put", () => {
    const flat = makeSlices(grid, area, spec);
    const lifted = makeSlices(grid, area, { ...spec, curve: 0.5 });
    const mean = (sl: typeof flat) => sl.fins.reduce((a, f) => a + f.profile.reduce((b, p) => b + p[1], 0) / f.profile.length, 0) / sl.fins.length;
    expect(mean(lifted)).toBeGreaterThan(mean(flat) + 2);
    expect(Math.abs(lifted.tallest - flat.tallest)).toBeLessThan(2);
  });
});

describe("crossed fins (an egg-crate grid)", () => {
  const s = { ...spec, crossed: true, fins: 20 };
  const sl = makeSlices(grid, area, s);
  const A = sl.fins.filter((f) => f.set === 0);
  const B = sl.fins.filter((f) => f.set === 1);
  const cross = (f: (typeof sl.fins)[number], g: (typeof sl.fins)[number]) => {
    const d1: Pt = [(f.to[0] - f.from[0]) / f.length, (f.to[1] - f.from[1]) / f.length];
    const d2: Pt = [(g.to[0] - g.from[0]) / g.length, (g.to[1] - g.from[1]) / g.length];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    const [dx, dy] = [g.from[0] - f.from[0], g.from[1] - f.from[1]];
    return { t: (dx * d2[1] - dy * d2[0]) / den, u: (dx * d1[1] - dy * d1[0]) / den };
  };
  it("makes a second set square to the first, labelled A… and B…", () => {
    expect(A.length).toBeGreaterThan(15);
    expect(B.length).toBeGreaterThan(15);
    expect(A[0].label.startsWith("A") && B[0].label.startsWith("B")).toBe(true);
    const way = (f: (typeof sl.fins)[number]) => Math.atan2(f.to[1] - f.from[1], f.to[0] - f.from[0]);
    expect(Math.abs(Math.cos(way(A[0]) - way(B[0])))).toBeLessThan(1e-9);
  });
  it("joins every crossing with halving joints that interlock: the A fin solid below the half, the B fin above it", () => {
    let joints = 0;
    for (const f of A)
      for (const g of B) {
        const { t, u } = cross(f, g);
        if (t < 0 || t > f.length || u < 0 || u > g.length) continue;
        joints++;
        // Both fins list it…
        expect(f.crossings.some((x) => Math.abs(x - t) < 1e-6)).toBe(true);
        expect(g.crossings.some((x) => Math.abs(x - u) < 1e-6)).toBe(true);
        // …and between them fill the height there exactly once.
        const inF = (z: number) => pointInPolygon([t, z], f.outline);
        const inG = (z: number) => pointInPolygon([u, z], g.outline);
        // g's top edge exactly at the joint (its profile, read between points).
        const k = g.profile.findIndex((p) => p[0] >= u);
        const [p0, p1] = [g.profile[Math.max(0, k - 1)], g.profile[Math.max(0, k)]];
        const topG = p1[0] === p0[0] ? p1[1] : p0[1] + ((p1[1] - p0[1]) * (u - p0[0])) / (p1[0] - p0[0]);
        for (let z = 0.3; z < topG - 0.3; z += 0.25) expect(inF(z) !== inG(z), `fin ${f.label} × ${g.label} at ${z.toFixed(2)} mm`).toBe(true);
      }
    expect(joints).toBeGreaterThan(100);
  });
  it("stops a fin short of another where they'd meet at its end, and keeps tabs clear of the joints", () => {
    for (const f of sl.fins)
      for (const g of sl.fins) {
        if (f.set === g.set) continue;
        const { t, u } = cross(f, g);
        if (u < -0.01 || u > g.length + 0.01) continue;
        // Where g passes f's line, f either has a joint (well inside) or ends clear of g's face.
        const atEnd = Math.min(Math.abs(t), Math.abs(t - f.length));
        const joint = f.crossings.some((x) => Math.abs(x - t) < 1e-6);
        if (!joint && t > -2 && t < f.length + 2) expect(atEnd, `${f.label} ends ${atEnd} mm from ${g.label}`).toBeGreaterThanOrEqual(s.thickness / 2 + s.fit);
      }
    for (const f of B) for (const c of f.tabs) for (const x of f.crossings) expect(Math.abs(c - x)).toBeGreaterThanOrEqual(s.tab / 2 + (s.thickness + s.fit) / 2 + 1 - 1e-9);
  });
});
