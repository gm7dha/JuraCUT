import { describe, expect, it } from "vitest";

import { defaultValues, designProblems, LIBRARY, makeDesign } from "../src/library/designs";
import { groupDesigns, searchDesigns } from "../src/library/browse";
import {
  braceOutline, LIFT, legArch, legOutline, logoPlace, SEAT, specOf, standPlan, standProblems, type StandSpec,
} from "../src/library/displayStand";
import { crossesItself, insidePolygon, signedArea } from "../src/library/outlines";
import { laserPaths } from "../src/laser/sheet";
import { DEFAULT_MATERIAL } from "../src/model/document";
import { itemBox, itemOutlines } from "../src/model/shapes";

const design = LIBRARY.find((d) => d.id === "display-stand")!;
const values = (v: Record<string, unknown> = {}) => ({ ...defaultValues(design, { ...DEFAULT_MATERIAL, thickness: 6 }), ...(v as Record<string, number | boolean>) });
const spec = (v: Record<string, unknown> = {}): StandSpec => specOf(values(v));
const make = (v: Record<string, unknown> = {}) => makeDesign(design, DEFAULT_MATERIAL, values(v), []);

const SIZES: Record<string, unknown>[] = [
  {},
  { angle: 55 },
  { angle: 80 },
  { width: 120, height: 100 },
  { width: 400, height: 300, thickness: 3 },
  { width: 300, height: 150, angle: 60, board: 9, thickness: 9 },
];

describe("display stand", () => {
  it("is in its own section of the library, and found by searching", () => {
    expect(design.group).toBe("Display stands");
    expect(groupDesigns(LIBRARY).at(-1)!.group).toBe("Display stands");
    expect(searchDesigns("display stand")[0].id).toBe("display-stand");
    expect(searchDesigns("coast contour").map((d) => d.id)).toContain("display-stand");
  });

  it("makes two legs and a brace with the logo engraved on it", () => {
    expect(designProblems(design, DEFAULT_MATERIAL, values())).toEqual([]);
    const made = make();
    expect(made.items.map((i) => [i.name, i.op ?? "cut"])).toEqual([
      ["Stand leg 1", "cut"],
      ["Stand leg 2", "cut"],
      ["Stand brace", "cut"],
      ["Stand brace — Coast & Contour logo", "engrave"],
    ]);
    // The logo goes with the brace.
    expect(made.items[2].group).toBeTruthy();
    expect(made.items[3].group).toBe(made.items[2].group);
    const paths = laserPaths(made.items);
    expect(paths.filter((p) => p.layer === "outer")).toHaveLength(3);
    expect(paths.filter((p) => p.layer === "engrave").length).toBeGreaterThan(0);
    // The logo lies inside the brace.
    const brace = itemBox(made.items[2])!;
    const logo = itemBox(made.items[3])!;
    expect(logo[0]).toBeGreaterThan(brace[0]);
    expect(logo[2]).toBeLessThan(brace[2]);
    expect(logo[1]).toBeGreaterThan(brace[1]);
  });

  it("is plain: straight legs and a straight-topped brace, and the logo can be left off", () => {
    expect(make({ logo: false }).items.map((i) => i.name)).toEqual(["Stand leg 1", "Stand leg 2", "Stand brace"]);
    const s = spec();
    const p = standPlan(s);
    // The leg: toe, lip (2), notch (2), summit, shoulder (2), the slot (4), heel (2).
    expect(legOutline(s)).toHaveLength(13);
    const brace = braceOutline(s).pts;
    expect(Math.max(...brace.map((q) => q[1]))).toBeCloseTo(p.shoulder, 9);
    expect(brace.filter((q) => q[1] > 0 && q[1] !== p.shoulder / 2)).toHaveLength(2);
  });

  for (const v of SIZES) {
    it(`holds the board, hidden behind it, and slots together (${JSON.stringify(v)})`, () => {
      const s = spec(v);
      expect(standProblems(s)).toEqual([]);
      const p = standPlan(s);
      const leg = legOutline(s);
      const { pts: brace, inner } = braceOutline(s);
      for (const poly of [leg, brace]) {
        expect(crossesItself(poly)).toBe(false);
        expect(signedArea(poly)).toBeGreaterThan(0);
        expect(Math.min(...poly.map((q) => q[1]))).toBeCloseTo(0, 9);
      }
      // How far a point is in front of the board's back face (w), and up it (u).
      const w = ([x, y]: [number, number]) => x * p.sin + (y - LIFT) * p.cos;
      const u = ([x, y]: [number, number]) => -x * p.cos + (y - LIFT) * p.sin;
      // The notch: the board's thickness + the clearance wide, square to the board.
      expect(w(leg[3]) - w(leg[4])).toBeCloseTo(s.board + s.clearance, 6);
      expect(u(leg[3])).toBeCloseTo(0, 6);
      expect(u(leg[4])).toBeCloseTo(0, 6);
      // The leg's front edge is the board's back face, from its bottom to the summit.
      expect(w(p.summit)).toBeCloseTo(0, 6);
      expect(u(p.summit)).toBeCloseTo(p.support, 6);
      // Nothing of the leg is in front of the board's back face except the lip, under SEAT up the board.
      const lipTop = Math.max(...leg.filter((q) => w(q) > 1e-6).map((q) => u(q)));
      expect(lipTop).toBeCloseTo(SEAT, 6);
      for (const q of leg) if (u(q) > SEAT + 1e-6) expect(w(q)).toBeLessThanOrEqual(1e-6);
      // Seen from the front, the stand stays well inside the board: below its top and between its sides.
      expect(p.summit[1]).toBeLessThan(p.boardTop - 20);
      expect(Math.max(...brace.map((q) => q[1]))).toBeLessThan(p.summit[1]);
      expect(p.length).toBeLessThanOrEqual(s.width - 10);
      // The brace stands behind the board everywhere it's tall.
      const braceTop = Math.max(...brace.map((q) => q[1]));
      expect(w([p.braceAt + s.thickness / 2, braceTop])).toBeLessThan(0);
      // Halving joints: the leg's slot down from its shoulder to half way, the brace's up from its bottom to half way,
      // both the stand's thickness wide, the brace's at the legs' places.
      const legSlot = leg.filter((q) => Math.abs(q[1] - p.shoulder / 2) < 1e-9);
      expect(legSlot).toHaveLength(2);
      expect(Math.abs(legSlot[0][0] - legSlot[1][0])).toBeCloseTo(s.thickness - s.kerf, 5);
      expect((legSlot[0][0] + legSlot[1][0]) / 2).toBeCloseTo(p.braceAt, 5);
      const braceSlots = brace.filter((q) => Math.abs(q[1] - p.shoulder / 2) < 1e-9);
      expect(braceSlots).toHaveLength(4);
      expect((braceSlots[0][0] + braceSlots[1][0]) / 2).toBeCloseTo(-p.spread / 2, 5);
      expect((braceSlots[2][0] + braceSlots[3][0]) / 2).toBeCloseTo(p.spread / 2, 5);
      // The brace is at least the shoulder's height where it crosses a leg, so the leg's slot is filled.
      for (const x of [-p.spread / 2, p.spread / 2]) {
        for (const dx of [-s.thickness / 2, s.thickness / 2]) expect(insidePolygon([x + dx * 0.99, p.shoulder - 0.01], brace)).toBe(true);
      }
      expect(inner[0]).toBeGreaterThan(-p.spread / 2 + s.thickness / 2);
      // The arch under the leg stays between the joint and the toe, with material over it.
      const [a0, a1] = legArch(s);
      expect(a0).toBeGreaterThan(p.braceAt + s.thickness / 2);
      expect(a1).toBeLessThan(p.toe[0]);
      // It stands: the board's middle (with fins standing out in front, about 0.15 of its height and at most 35 mm, as heavy as the board: their middle half way out) is between the toe and the heel.
      const middle = -(s.height / 2) * p.cos + (Math.min(35, 0.15 * s.height) / 2) * p.sin;
      expect(middle).toBeLessThan(p.toe[0] - 5);
      expect(-(s.height / 2) * p.cos).toBeGreaterThan(p.rear + 20);
    });
  }

  it("rounds the corners, leaving the notch and the joints square", () => {
    const made = make();
    const leg = itemOutlines(made.items[0])[0];
    const brace = itemOutlines(made.items[2])[0];
    const arcs = (o: typeof leg) => o.segments.filter((g) => g.kind === "arc").length;
    // Leg: toe, lip (2), summit, shoulder, heel (2) rounded + the arch; brace: 4 corners + the arch.
    expect(arcs(leg)).toBe(8);
    expect(arcs(brace)).toBe(5);
    // Every piece joins up end to start.
    for (const o of [leg, brace])
      o.segments.forEach((g, i) => {
        const next = o.segments[(i + 1) % o.segments.length];
        const end = g.kind === "line" || g.kind === "arc" ? g.to : null;
        const start = next.kind === "line" || next.kind === "arc" ? next.from : null;
        expect(Math.hypot(end![0] - start![0], end![1] - start![1])).toBeLessThan(1e-5);
      });
    // The notch and slot corners are still exactly where they were.
    const s = spec();
    const p = standPlan(s);
    const ends = leg.segments.map((g) => (g.kind === "line" || g.kind === "arc" ? g.from : [NaN, NaN]));
    const x0 = Math.min(...ends.map((q) => q[0]));
    const placedLeg = legOutline(s).map(([x, y]) => [x - p.rear + x0, y]);
    for (const k of [3, 4, 7, 8, 9, 10]) expect(ends.some((q) => Math.hypot(q[0] - placedLeg[k][0], q[1] - placedLeg[k][1] - ends.reduce((m, e) => Math.min(m, e[1]), Infinity)) < 1e-5)).toBe(true);
    // Square when asked.
    const square = make({ round: 0 });
    expect(arcs(itemOutlines(square.items[0])[0])).toBe(1);
    expect(arcs(itemOutlines(square.items[2])[0])).toBe(1);
  });

  it("fits the logo under the skyline, between the legs", () => {
    const s = spec();
    const place = logoPlace(s)!;
    const { inner } = braceOutline(s);
    expect(place.h).toBeGreaterThanOrEqual(8);
    expect(place.x).toBeGreaterThan(inner[0]);
    expect(-place.x).toBeLessThan(inner[1]);
    expect(place.y + place.h).toBeLessThan(standPlan(s).shoulder);
  });

  it("says plainly when the board is too small or the brace would show", () => {
    expect(standProblems(spec({ width: 90 })).join(" ")).toMatch(/at least 100 mm wide/);
    expect(standProblems(spec({ height: 60 })).join(" ")).toMatch(/at least 80 mm tall/);
    expect(standProblems(spec({ width: 1000, height: 800 })).join(" ")).toMatch(/bed/);
    expect(standProblems(spec({ kerf: 3.5 })).join(" ")).toMatch(/slot allowance/);
  });

  it("puts everything on the bed with its defaults", () => {
    for (const it of make().items) {
      const b = itemBox(it)!;
      expect(b[0]).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(itemOutlines(it).length).toBeGreaterThan(0);
    }
  });
});
