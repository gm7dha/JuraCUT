import { describe, expect, it } from "vitest";
import { borderAround, fillCounts, hangingHoles, mirroredCopies } from "../src/model/modifyMore";
import { combinedRings } from "../src/model/combine";
import { itemBox, makeCircle, makeRect, makeText } from "../src/model/shapes";
import { dryRun, useStore } from "../src/model/store";
import { newDocument } from "../src/model/document";
import { signedArea } from "../src/geometry/boolean";

const box = (it: Parameters<typeof itemBox>[0]) => itemBox(it)!.map((v) => Math.round(v * 1000) / 1000);

describe("mirrored copy", () => {
  const a = makeRect("a", 10, 10, 20, 10);
  const c = makeCircle("c", 25, 30, 5);
  it("to the right, touching: the selection's box reflected across its right edge, kinds kept, new ids", () => {
    const made = mirroredCopies([a, c], [a, c], "right", 0);
    expect(made).toHaveLength(2);
    expect(made[0].kind).toBe("rect");
    expect(made[1].kind).toBe("circle");
    expect(box(made[0])).toEqual([30, 10, 50, 20]);
    // The circle was 5 in from the right edge (x 20–30): its mirror image is 5 past it.
    expect(box(made[1])).toEqual([30, 25, 40, 35]);
    expect(made.every((m) => m.id !== "a" && m.id !== "c")).toBe(true);
  });
  it("above with a gap, words read backwards", () => {
    const t = makeText("t", 0, 0, "Hi", 10);
    const [m] = mirroredCopies([t], [t], "above", 4);
    const b = itemBox(t)!;
    const mb = itemBox(m)!;
    expect(mb[1]).toBeCloseTo(b[3] + 4, 3);
    expect(mb[3] - mb[1]).toBeCloseTo(b[3] - b[1], 3);
  });
});

describe("border, holes, filling the bed", () => {
  const a = makeRect("a", 10, 10, 40, 20);
  it("a rounded rectangle clear by the margin, its radius held to what fits", () => {
    const b = borderAround([a], "rounded", 5, 100, "b")!;
    expect(box(b)).toEqual([5, 5, 55, 35]);
    expect(b.kind === "rect" && b.radius).toBe(15);
  });
  it("a circle through the corners plus the margin; an oval with the box's shape", () => {
    const c = borderAround([a], "circle", 2, 0, "c")!;
    expect(c.kind === "circle" && c.r).toBeCloseTo(Math.hypot(20, 10) + 2);
    const o = borderAround([a], "oval", 0, 0, "o")!;
    // The oval passes through the box's corners.
    if (o.kind === "ellipse") expect((20 / o.rx) ** 2 + (10 / o.ry) ** 2).toBeCloseTo(1);
  });
  it("hanging holes their edge the given distance in", () => {
    const [h] = hangingHoles([a], "top", 4, 3, ["h"]);
    expect(box(h)).toEqual([28, 23, 32, 27]);
    expect(hangingHoles([a], "corners", 4, 3, ["h1", "h2"]).map(box)).toEqual([[13, 23, 17, 27], [43, 23, 47, 27]]);
  });
  it("fills the bed from where the selection is", () => {
    expect(fillCounts([10, 10, 50, 30], [600, 300], 5, 5)).toEqual([13, 11]);
    expect(fillCounts([10, 10, 590, 30], [600, 300], 5, 5)).toEqual([1, 11]);
  });
});

describe("in the store", () => {
  it("a border and holes are grouped with the shape; tabs go on cut shapes only", () => {
    const words = { ...makeText("w", 20, 20, "Hi", 10) };
    const doc = { ...newDocument(), items: [makeRect("a", 10, 10, 40, 20), words] };
    useStore.setState({ history: { past: [], present: doc, future: [] }, selection: ["a", "w"] });
    const b = dryRun((s) => s.borderSelected("rect", 5, 0)).after.items;
    expect(b).toHaveLength(3);
    expect(new Set(b.map((it) => it.group)).size).toBe(1);
    const t = dryRun((s) => s.tabsSelected(3, 0.8)).after.items;
    expect(t[0].tabs).toBe(3);
    expect(t[1].tabs).toBeUndefined();
  });
  it("without the overlap: two overlapping squares leave two L shapes' worth of area", () => {
    const rings = combinedRings([makeRect("a", 0, 0, 20, 20), makeRect("b", 10, 10, 20, 20)], "apart")!;
    const area = rings.reduce((s, r) => s + signedArea(r), 0);
    expect(Math.abs(area)).toBeCloseTo(400 + 400 - 2 * 100);
  });
});
