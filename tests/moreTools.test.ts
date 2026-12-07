import { describe, expect, it } from "vitest";

import { BASIC_SHAPES, cloudOutline, heartOutline } from "../src/library/basicShapes";
import { defaultValues, LIBRARY, makeDesign } from "../src/library/designs";
import { groupDesigns, searchDesigns } from "../src/library/browse";
import { gridLines, gridMove, onGrid, readGrid, GRID_DEFAULTS } from "../src/model/grid";
import { makeSheet, sheetsByProcess } from "../src/laser/sheet";
import { laserSvg } from "../src/laser/files";
import { DEFAULT_MATERIAL, newDocument } from "../src/model/document";
import { itemBox, itemOutlines, makeCircle, makeLine, makeRect } from "../src/model/shapes";
import { pathPoints, type Pt } from "../src/geometry/segments";
import type { Item } from "../src/model/types";

const area = (pts: Pt[]) => pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0) / 2;

describe("the grid", () => {
  it("reads kept settings carefully", () => {
    expect(readGrid(null)).toEqual(GRID_DEFAULTS);
    expect(readGrid("not json")).toEqual(GRID_DEFAULTS);
    expect(readGrid(JSON.stringify({ show: false, snap: true, step: 5 }))).toEqual({ show: false, snap: true, step: 5, nudge: 1 });
    expect(readGrid(JSON.stringify({ step: 7 })).step).toBe(GRID_DEFAULTS.step);
  });

  it("snaps values and moves to the grid", () => {
    expect(onGrid(12.4, 5)).toBe(10);
    expect(onGrid(12.6, 5)).toBe(15);
    expect(onGrid(0.26, 0.5)).toBe(0.5);
    // A box at 3.2, 7.9 moved by about 10, 10 lands its corner on the 5 mm grid.
    const [dx, dy] = gridMove([3.2, 7.9, 20, 20], 10.1, 9.7, 5);
    expect(3.2 + dx).toBeCloseTo(15, 9);
    expect(7.9 + dy).toBeCloseTo(20, 9);
  });

  it("draws only the lines far enough apart to see", () => {
    expect(gridLines(10, 2)).toEqual({ minor: 10, major: 50 });
    expect(gridLines(1, 3)).toEqual({ minor: null, major: 5 });
    expect(gridLines(1, 0.5)).toEqual({ minor: null, major: null });
    expect(gridLines(0.5, 20)).toEqual({ minor: 0.5, major: 5 });
  });
});

describe("basic shapes", () => {
  it("are in their own section, first, and found by searching", () => {
    expect(groupDesigns(LIBRARY)[0].group).toBe("Basic shapes");
    expect(searchDesigns("heart")[0].id).toBe("heart");
    expect(searchDesigns("speech").map((d) => d.id)).toContain("speech-bubble");
  });

  for (const d of BASIC_SHAPES) {
    it(`makes a ${d.name.toLowerCase()} at the size typed, one closed outline that doesn't cross itself`, () => {
      const v = { ...defaultValues(d, DEFAULT_MATERIAL), width: 90, height: 45 };
      const made = makeDesign(d, DEFAULT_MATERIAL, v, []);
      const main = made.items[0];
      const b = itemBox(main)!;
      expect(b[2] - b[0]).toBeCloseTo(90, 0);
      expect(b[3] - b[1]).toBeCloseTo(45, 0);
      expect(b[0]).toBeCloseTo(10, 6);
      const outlines = itemOutlines(main);
      expect(outlines).toHaveLength(1);
      expect(outlines[0].closed).toBe(true);
      const pts = pathPoints(outlines[0].segments, true, 0.05);
      expect(Math.abs(area(pts))).toBeGreaterThan(90 * 45 * 0.3);
      // Each piece joins on to the next.
      const segs = outlines[0].segments;
      segs.forEach((s, i) => {
        const next = segs[(i + 1) % segs.length];
        const end = "to" in s ? s.to : null;
        const start = "from" in next ? next.from : null;
        expect(Math.hypot(end![0] - start![0], end![1] - start![1])).toBeLessThan(1e-5);
      });
    });
  }

  it("puts the tag's hole inside the tag, grouped with it", () => {
    const d = BASIC_SHAPES.find((x) => x.id === "gift-tag")!;
    const made = makeDesign(d, DEFAULT_MATERIAL, defaultValues(d, DEFAULT_MATERIAL), []);
    expect(made.items).toHaveLength(2);
    const [tag, hole] = made.items.map((it) => itemBox(it)!);
    expect(hole[0] > tag[0] && hole[2] < tag[2] && hole[1] > tag[1] && hole[3] < tag[3]).toBe(true);
    expect(made.items[0].group).toBe(made.items[1].group);
  });

  it("draws a heart with its dip at the top and its point at the bottom", () => {
    const pts = pathPoints(heartOutline(60, 50).segments, true, 0.05);
    const bottom = pts.reduce((a, p) => (p[1] < a[1] ? p : a));
    expect(bottom[0]).toBeCloseTo(30, 0);
    // Straight down the middle from the top, the first edge met is the dip, well below the top.
    const middle = pts.filter((p) => Math.abs(p[0] - 30) < 1.5).map((p) => p[1]);
    expect(Math.max(...middle)).toBeLessThan(45);
    expect(pathPoints(cloudOutline(80, 50).segments, true, 0.05).length).toBeGreaterThan(30);
  });
});

describe("one file per process", () => {
  it("splits the sheet by process, every file the same size with its lines where they were", () => {
    const doc = newDocument();
    const items: Item[] = [
      makeRect("cut", 10, 10, 50, 30),
      makeCircle("hole", 30, 25, 5),
      { ...makeLine("score", 15, 15, 55, 15), op: "score" },
      { ...makeRect("eng", 20, 30, 10, 5), op: "engrave" },
    ];
    const sheet = makeSheet({ ...doc, items });
    const parts = sheetsByProcess(sheet);
    expect(parts.map((p) => p.process)).toEqual(["engraving", "scoring", "cutting"]);
    expect(parts.map((p) => p.sheet.paths.length)).toEqual([1, 1, 2]);
    for (const p of parts) expect(p.sheet.size).toEqual(sheet.size);
    expect(parts[2].sheet.paths.every((p) => p.layer === "inner" || p.layer === "outer")).toBe(true);
    // The files say the same width and height.
    const sizes = parts.map((p) => /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(laserSvg(p.sheet, {}))![0]);
    expect(new Set(sizes).size).toBe(1);
    // Nothing scored: no scoring file.
    expect(sheetsByProcess(makeSheet({ ...doc, items: [items[0]] })).map((p) => p.process)).toEqual(["cutting"]);
  });
});
