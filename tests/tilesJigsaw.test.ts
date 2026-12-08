import { describe, expect, it } from "vitest";
import { jigsawInside, splitIntoTiles } from "../src/model/tilesJigsaw";
import { itemBox, makeRect } from "../src/model/shapes";
import { itemArea } from "../src/model/measure";
import { dryRun, useStore } from "../src/model/store";
import { newDocument } from "../src/model/document";
import type { Item } from "../src/model/types";

let n = 0;
const fresh = () => `t${++n}`;
let g = 0;
const group = () => `g${++g}`;

describe("split into tiles", () => {
  const big = makeRect("big", 0, 0, 500, 250);
  it("a 500 × 250 sign into 200 × 200 tiles: 3 across, 2 up, the area kept, each tile within its size", () => {
    const r = splitIntoTiles([big], 200, 200, 10, fresh, group)!;
    expect([r.across, r.up]).toEqual([3, 2]);
    expect(r.items).toHaveLength(6);
    const area = r.items.reduce((s, it) => s + itemArea(it), 0);
    expect(area).toBeCloseTo(500 * 250, 3);
    for (const it of r.items) {
      const b = itemBox(it)!;
      expect(b[2] - b[0]).toBeLessThanOrEqual(200 + 1e-6);
      expect(b[3] - b[1]).toBeLessThanOrEqual(200 + 1e-6);
    }
    // Laid apart: the second tile starts 10 mm after the first ends.
    const xs = r.items.map((it) => itemBox(it)!).filter((b) => b[1] < 1).map((b) => b[0]).sort((a, b) => a - b);
    expect(xs).toEqual([0, 210, 420]);
  });
  it("a ring keeps its hole in every tile; a line is clipped; photos are left", () => {
    const ring: Item = {
      id: "ring",
      name: "Ring",
      op: "cut",
      kind: "shape",
      outlines: [
        { closed: true, segments: [{ kind: "circle", center: [100, 100], radius: 90 }] },
        { closed: true, segments: [{ kind: "circle", center: [100, 100], radius: 40 }] },
      ],
    };
    const line: Item = { id: "ln", name: "Line", op: "score", kind: "line", x1: 0, y1: 100, x2: 200, y2: 100 } as Item;
    const r = splitIntoTiles([ring, line], 100, 100, 0, fresh, group)!;
    const area = r.items.filter((it) => it.name.startsWith("Ring")).reduce((s, it) => s + itemArea(it), 0);
    expect(area).toBeCloseTo(Math.PI * (90 * 90 - 40 * 40), -1);
    expect(r.items.filter((it) => it.name.startsWith("Line"))).toHaveLength(2);
    expect(r.skipped).toBe(0);
  });
});

describe("jigsaw inside a shape", () => {
  it("cuts inside a circle only, reaching just past its edge", () => {
    const out = jigsawInside([{ closed: true, segments: [{ kind: "circle", center: [50, 50], radius: 40 }] }], { pattern: "classic", pieces: 4, seed: 3 })!;
    expect(out.lines.length).toBeGreaterThan(3);
    for (const o of out.lines)
      for (const s of o.segments)
        if (s.kind === "line") for (const p of [s.from, s.to]) expect(Math.hypot(p[0] - 50, p[1] - 50)).toBeLessThanOrEqual(40.5);
  });
  it("in the store: grouped with the shape", () => {
    const doc = { ...newDocument(), items: [makeRect("a", 10, 10, 100, 60)] };
    useStore.setState({ history: { past: [], present: doc, future: [] }, selection: ["a"] });
    const after = dryRun((s) => s.jigsawSelected({ pattern: "wavy", pieces: 4, seed: 1 })).after.items;
    expect(after).toHaveLength(2);
    expect(after[0].group).toBeTruthy();
    expect(after[0].group).toBe(after[1].group);
  });
  it("in the store: tiles replace the shape and are selected", () => {
    const doc = { ...newDocument(), items: [makeRect("a", 0, 0, 1000, 100)] };
    useStore.setState({ history: { past: [], present: doc, future: [] }, selection: ["a"] });
    const r = dryRun((s) => s.tilesSelected(590, 290, 10));
    expect(r.after.items).toHaveLength(2);
    expect(r.message).toMatch(/2 tiles/);
  });
});
