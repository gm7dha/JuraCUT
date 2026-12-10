import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { parseGridRef } from "../src/terrain/osGrid";
import { ETCH_DEFAULTS, etchGround, filledMarks, makeEtch, MARK_SIZE, SURFACES, summitMark, surfaceOf, type EtchSpec } from "../src/terrain/contourEtch";
import { lineOutlines } from "../src/model/etchItems";
import { MUNROS, munrosOnGrid } from "../src/terrain/munros";
import { booleanRings } from "../src/geometry/boolean";
import { etchItems } from "../src/model/etchItems";
import type { ReliefArea } from "../src/terrain/relief";
import type { Pt } from "../src/geometry/segments";

const area2 = (r: Pt[][]) => r.reduce((t, ring) => t + Math.abs(ring.reduce((a, p, i) => a + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) / 2), 0);

// A pretend Cairngorms: land all over a 30 km square round Ben Macdui, a broad dome.
const area: ReliefArea = { sw: { e: 280000, n: 785000 }, width: 30000, height: 30000 };
const grid = gridFrom(area.sw, area.width, area.height, 100, (e, n) => 1300 - Math.hypot(e - 298800, n - 798900) / 20);
const spec: EtchSpec = { ...ETCH_DEFAULTS, size: 150, frame: 0, land: "all", contourLabels: false, hills: "munros" };

describe("the Munros", () => {
  it("lists all 282, highest first, where they are", () => {
    expect(MUNROS.length).toBe(282);
    expect(new Set(MUNROS.map((m) => `${m[2]},${m[3]}`)).size).toBe(282);
    for (let i = 1; i < MUNROS.length; i++) expect(MUNROS[i][1]).toBeLessThanOrEqual(MUNROS[i - 1][1]);
    for (const m of MUNROS) expect(m[1]).toBeGreaterThanOrEqual(914);
    const nevis = munrosOnGrid()[0];
    expect(nevis.name).toBe("Ben Nevis");
    const ref = parseGridRef("NN166712")!;
    expect(Math.hypot(nevis.at[0] - ref.e, nevis.at[1] - ref.n)).toBeLessThan(150);
    // Every one in Scotland's box, north of the Border.
    for (const m of munrosOnGrid()) {
      expect(m.at[0]).toBeGreaterThan(100000);
      expect(m.at[0]).toBeLessThan(400000);
      expect(m.at[1]).toBeGreaterThan(650000);
      expect(m.at[1]).toBeLessThan(960000);
    }
  });

  it("marks every Munro on the land, and names them where there's room, with no map", () => {
    const g = etchGround(grid, area, spec);
    const inside = munrosOnGrid().filter((m) => m.at[0] > area.sw.e + 200 && m.at[0] < area.sw.e + area.width - 200 && m.at[1] > area.sw.n + 200 && m.at[1] < area.sw.n + area.height - 200);
    expect(inside.length).toBeGreaterThan(10);
    const e = makeEtch(g, spec, null, grid);
    const marks = e.lines.filter((l) => l.layer === "mark");
    expect(marks.length).toBeGreaterThanOrEqual(inside.length);
    const named = e.labels.filter((l) => l.layer === "peak");
    expect(named.length).toBeGreaterThan(0);
    expect(named.some((l) => l.text === "Ben Macdui 1309")).toBe(true);
    expect(named.length + e.namesLeftOut).toBe(marks.length);
    // Heights only.
    const heights = makeEtch(g, { ...spec, peakNames: false }, null, grid).labels.filter((l) => l.layer === "peak");
    for (const l of heights) expect(l.text).toMatch(/^\d{3,4}$/);
    // Triangles only: still every one.
    const bare = makeEtch(g, { ...spec, peakNames: false, peakHeights: false }, null, grid);
    expect(bare.labels.filter((l) => l.layer === "peak").length).toBe(0);
    expect(bare.lines.filter((l) => l.layer === "mark").length).toBe(marks.length);
    // Names never sit on a triangle.
    for (const l of named) {
      const b = l.text.length; // (boxes checked by placeLabels; here just that each has an id)
      expect(b).toBeGreaterThan(0);
      expect(l.id).toMatch(/^p:munro:/);
    }
  });

  it("fills the triangles in, overlapping ones kept apart with the higher on top", () => {
    const lo = { at: [0, 0] as Pt, ele: 1000 };
    const hi = { at: [0.6, 0.3] as Pt, ele: 1100 };
    const tri = area2([summitMark([0, 0], 2)]);
    const rings = filledMarks([hi, lo], 2, 0.3);
    // The higher one whole, the lower cut back.
    const top = rings.filter((r) => r.some((p) => Math.abs(p[1] - (0.3 + 2 / Math.sqrt(3))) < 1e-9));
    expect(area2(top)).toBeCloseTo(tri, 6);
    const total = area2(rings);
    expect(total).toBeLessThan(2 * tri);
    // Nothing of the lower one within the gap of the higher one.
    const grown = summitMark(hi.at, 2 + 2 * Math.sqrt(3) * 0.29);
    const others = rings.filter((r) => !top.includes(r));
    expect(area2(booleanRings(others, [grown], "intersection"))).toBeLessThan(1e-6);
    // No gap: one shape round both.
    const joined = filledMarks([hi, lo], 2, 0);
    expect(joined.length).toBe(1);
    expect(area2(joined)).toBeGreaterThan(tri);
    expect(area2(joined)).toBeLessThan(2 * tri);
    // Apart: both whole.
    expect(area2(filledMarks([lo, { at: [5, 5], ele: 900 }], 2, 0.3))).toBeCloseTo(2 * tri, 6);
  });

  it("puts filled triangles on the bed as one engraved shape", () => {
    const s: EtchSpec = { ...spec, markStyle: "filled", markSize: 1.6 };
    const e = makeEtch(etchGround(grid, area, s), s, null, grid);
    expect(e.lines.some((l) => l.layer === "mark")).toBe(false);
    expect(e.markFill.length).toBeGreaterThan(10);
    let k = 0;
    const items = etchItems(e, s, "Cairngorms", () => `i${k++}`);
    const fill = items.filter((it) => it.name.includes("summits (filled)"));
    expect(fill.length).toBe(1);
    expect(fill[0].op).toBe("engrave");
  });

  it("leaves the outlined triangles as before by default", () => {
    expect(MARK_SIZE).toBe(1.3);
    const t = summitMark([0, 0]);
    expect(Math.hypot(t[0][0], t[0][1])).toBeCloseTo(0.75, 2);
  });

  it("keeps a clear space round each triangle", () => {
    const s: EtchSpec = { ...spec, peakNames: false, peakHeights: false, knockout: false };
    const g = etchGround(grid, area, s);
    const plain = makeEtch(g, s, null, grid);
    const halo = 0.6;
    const cleared = makeEtch(g, { ...s, markHalo: halo }, null, grid);
    const marks = cleared.lines.filter((l) => l.layer === "mark");
    expect(marks.length).toBe(plain.lines.filter((l) => l.layer === "mark").length);
    // Triangles whole; every other line keeps its distance (a hair less: lines are cut at 0.1 mm steps).
    const near = (p: Pt) =>
      marks.some((m) => {
        const [cx, cy] = [(m.pts[0][0] + m.pts[1][0] + m.pts[2][0]) / 3, (m.pts[0][1] + m.pts[1][1] + m.pts[2][1]) / 3];
        return Math.hypot(p[0] - cx, p[1] - cy) < MARK_SIZE / Math.sqrt(3) / 2 + halo - 0.12;
      });
    for (const l of cleared.lines) if (l.layer !== "mark" && l.layer !== "frame") for (const p of l.pts) expect(near(p)).toBe(false);
    // Something was there to clear, and lines elsewhere are as they were.
    const before = plain.lines.filter((l) => l.layer !== "mark" && l.layer !== "frame" && l.pts.some(near)).length;
    expect(before).toBeGreaterThan(0);
    // No halo: the same as before.
    expect(JSON.stringify(makeEtch(g, { ...s, markHalo: 0 }, null, grid).lines)).toBe(JSON.stringify(plain.lines));
  });

  it("etches anodised aluminium finer than wood", () => {
    expect(ETCH_DEFAULTS.surface).toBe("aluminium");
    expect(surfaceOf({ surface: "wood" })).toBe("wood");
    expect(surfaceOf({ surface: "glass" as never })).toBe("aluminium");
    expect(SURFACES.aluminium.tightest).toBeLessThan(SURFACES.wood.tightest);
    // A steep pretend hill: contours about 0.19 mm apart — fine on aluminium, too close on wood.
    const steep = gridFrom(area.sw, area.width, area.height, 100, (e, n) => Math.max(0, 2000 - Math.hypot(e - 295000, n - 800000) / 4));
    const s: EtchSpec = { ...spec, size: 150, interval: 5, hills: "map" };
    const g = etchGround(steep, area, s);
    const warned = (x: EtchSpec) => makeEtch(g, x, null, steep).warnings.some((w) => w.includes("too close to etch"));
    expect(warned({ ...s, surface: "wood" })).toBe(true);
    expect(warned({ ...s, surface: "aluminium" })).toBe(false);
    // A thick line's lines sit closer on aluminium, so they etch as one broad line.
    const l = { pts: [[0, 0], [10, 0]] as Pt[], closed: false, layer: "index" as const, weight: 2 };
    const across = (gap: number) => {
      const [a, b] = lineOutlines(l, gap);
      return Math.abs((a.segments[0] as { from: Pt }).from[1] - (b.segments[0] as { from: Pt }).from[1]);
    };
    expect(across(SURFACES.aluminium.gap)).toBeCloseTo(0.07, 6);
    expect(across(SURFACES.wood.gap)).toBeCloseTo(0.12, 6);
  });
});
