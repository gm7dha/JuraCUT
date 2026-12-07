import { describe, expect, it } from "vitest";

import { atOrigin, freeMyShapeName, MOST_MY_SHAPES, myShapesText, readMyShapes, withMyShape, withoutMyShape } from "../src/model/myShapes";
import { withoutSpecks } from "../src/model/lineTools";
import { repeatStep } from "../src/model/transform";
import { readGrid } from "../src/model/grid";
import { itemBox, makeCircle, makeRect, movedItem } from "../src/model/shapes";
import type { Outline } from "../src/model/types";
import type { Pt } from "../src/geometry/segments";

const square = (x: number, y: number, s: number): Outline => {
  const p: Pt[] = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  return { closed: true, segments: p.map((a, i) => ({ kind: "line", from: a, to: p[(i + 1) % 4] })) };
};

describe("My shapes", () => {
  const logo = [makeRect("a", 50, 60, 20, 10), makeCircle("b", 55, 65, 2)];

  it("saves shapes moved to the corner, under a tidy name, and reads them back carefully", () => {
    const list = withMyShape([], "  Coast   logo ", logo);
    expect(Array.isArray(list)).toBe(true);
    const saved = list as ReturnType<typeof readMyShapes>;
    expect(saved[0].name).toBe("Coast logo");
    expect(itemBox(saved[0].items[0])![0]).toBeCloseTo(0, 9);
    expect(itemBox(saved[0].items[0])![1]).toBeCloseTo(0, 9);
    const back = readMyShapes(myShapesText(saved));
    expect(back).toHaveLength(1);
    expect(back[0].items).toHaveLength(2);
    // Damaged or odd entries are left out.
    expect(readMyShapes("nonsense")).toEqual([]);
    expect(readMyShapes(JSON.stringify([{ name: "x", items: [{ kind: "nope" }] }, { items: [] }, 5]))).toEqual([]);
  });

  it("replaces a shape of the same name in its place, adds new ones first, and deletes", () => {
    let list = withMyShape([], "One", logo) as ReturnType<typeof readMyShapes>;
    list = withMyShape(list, "Two", logo) as typeof list;
    expect(list.map((m) => m.name)).toEqual(["Two", "One"]);
    list = withMyShape(list, "one", [logo[0]]) as typeof list;
    expect(list.map((m) => m.name)).toEqual(["Two", "one"]);
    expect(list[1].items).toHaveLength(1);
    expect(withoutMyShape(list, "Two").map((m) => m.name)).toEqual(["one"]);
    expect(freeMyShapeName(list, "Two")).toBe("Two 2");
    expect(freeMyShapeName(list, "")).toBe("My shape");
  });

  it("refuses what can't be saved", () => {
    expect(withMyShape([], "", logo)).toMatch(/name/);
    expect(withMyShape([], "Empty", [])).toMatch(/Select/);
    const full = Array.from({ length: MOST_MY_SHAPES }, (_, k) => ({ name: `S${k}`, items: atOrigin([logo[0]])! }));
    expect(withMyShape(full, "One more", logo)).toMatch(/up to/);
  });
});

describe("removing tiny bits", () => {
  it("takes out closed bits under size² and lines shorter than size", () => {
    const dot = square(0, 0, 0.5);
    const big = square(10, 10, 20);
    const crumb: Outline = { closed: false, segments: [{ kind: "line", from: [0, 0], to: [0.4, 0] }] };
    const line: Outline = { closed: false, segments: [{ kind: "line", from: [0, 0], to: [5, 0] }] };
    const r = withoutSpecks([dot, big, crumb, line], 1);
    expect(r.removed).toBe(2);
    expect(r.outlines).toEqual([big, line]);
    expect(withoutSpecks([big], 1).removed).toBe(0);
  });
});

describe("duplicating again", () => {
  it("repeats the step from the shapes copied to their copies once the copy has been moved", () => {
    const orig = makeRect("o", 0, 0, 10, 10);
    const copy = movedItem({ ...orig, id: "c" }, 25, 0);
    const items = [orig, copy];
    expect(repeatStep(items, ["c"], { from: ["o"], to: ["c"] })).toEqual([25, 0]);
    // Picked something else, or the original's gone: the usual step.
    expect(repeatStep(items, ["o"], { from: ["o"], to: ["c"] })).toBeNull();
    expect(repeatStep([copy], ["c"], { from: ["o"], to: ["c"] })).toBeNull();
    expect(repeatStep(items, ["c"], null)).toBeNull();
  });

  it("keeps the arrow-key step setting with the grid's", () => {
    expect(readGrid(JSON.stringify({ nudge: 0.5 })).nudge).toBe(0.5);
    expect(readGrid(JSON.stringify({ nudge: 3 })).nudge).toBe(1);
  });
});
