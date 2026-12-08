import { describe, expect, it } from "vitest";
import { autoRowGap, bendHinge, bendZone, type BendSpec } from "../src/model/hingeBend";
import { itemOutlines, makeRect } from "../src/model/shapes";
import { newDocument } from "../src/model/document";
import { useStore } from "../src/model/store";
import type { Outline, ShapeItem } from "../src/model/types";

const panel = () => itemOutlines(makeRect("p", 0, 0, 200, 80));
const spec = (over: Partial<BendSpec> = {}): BendSpec => ({ thickness: 3, radius: 15, angle: 90, at: 0.5, upright: true, cut: 15, bridge: 3, gap: 0, margin: 3, ...over });
const xsOf = (cuts: Outline[]) => cuts.map((c) => (c.segments[0] as { from: [number, number] }).from[0]);

describe("living hinge for a bend", () => {
  it("is as wide as the curve through the middle of the sheet", () => {
    // 90° round a 15 mm inside radius in 3 mm ply: (15 + 1.5) × π/2.
    expect(bendZone(3, 15, 90)).toBeCloseTo(16.5 * Math.PI / 2, 9);
    expect(bendZone(6, 30, 180)).toBeCloseTo(33 * Math.PI, 9);
  });

  it("puts the rows only in that strip, centred where asked", () => {
    const r = bendHinge(panel(), spec());
    const xs = xsOf(r.cuts!);
    const zone = bendZone(3, 15, 90);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(100 - zone / 2 - 1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(100 + zone / 2 + 1e-6);
    expect(new Set(xs.map((x) => x.toFixed(4))).size).toBe(r.rows);
    // Cuts keep clear of the panel's top and bottom.
    for (const c of r.cuts!) for (const s of c.segments) for (const p of [(s as any).from, (s as any).to]) expect(p[1] >= 3 - 1e-6 && p[1] <= 77 + 1e-6).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it("spaces rows for the thickness, enough of them to curve smoothly", () => {
    const zone = bendZone(3, 15, 90);
    const g = autoRowGap(3, zone);
    expect(g).toBeLessThanOrEqual(0.6 * 3 + 1e-9);
    expect(Math.floor(zone / g) + 1).toBeGreaterThanOrEqual(12);
  });

  it("slides the strip back onto the panel near an edge", () => {
    const r = bendHinge(panel(), spec({ at: 0 }));
    expect(Math.min(...xsOf(r.cuts!))).toBeGreaterThanOrEqual(-1e-6);
  });

  it("runs across when asked", () => {
    const tall = itemOutlines(makeRect("p", 0, 0, 80, 200));
    const r = bendHinge(tall, spec({ upright: false }));
    for (const c of r.cuts!) {
      const s = c.segments[0] as { from: [number, number]; to: [number, number] };
      expect(s.from[1]).toBeCloseTo(s.to[1], 9);
    }
  });

  it("warns about a tight bend and too few rows, and refuses one bigger than the panel", () => {
    const tight = bendHinge(panel(), spec({ radius: 4 }));
    expect(tight.cuts).not.toBeNull();
    expect(tight.warnings.some((w) => w.includes("tight"))).toBe(true);
    const few = bendHinge(panel(), spec({ gap: 5 }));
    expect(few.warnings.some((w) => w.includes("rows"))).toBe(true);
    const huge = bendHinge(panel(), spec({ radius: 200, angle: 180 }));
    expect(huge.cuts).toBeNull();
    expect(huge.problem).toMatch(/only 200 mm across/);
  });

  it("the store adds the cuts grouped with the panel, using the design's thickness", () => {
    const p = makeRect("p", 0, 0, 200, 80);
    useStore.setState({ history: { past: [], present: { ...newDocument(), items: [p] }, future: [] }, selection: ["p"] });
    useStore.getState().bendSelected(spec());
    const items = useStore.getState().history.present.items;
    expect(items).toHaveLength(2);
    const bend = items[1] as ShapeItem;
    expect(bend.name).toBe(`Bend in ${p.name}`);
    expect(bend.op).toBe("cut");
    expect(bend.group).toBeDefined();
    expect(items[0].group).toBe(bend.group);
  });
});
