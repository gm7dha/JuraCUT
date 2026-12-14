import { describe, expect, it } from "vitest";
import { swappedShapes } from "../src/model/modifyMore";
import { itemBox, makeCircle, makePolygon } from "../src/model/shapes";
import type { Item } from "../src/model/types";

describe("swapping shapes", () => {
  const hex = { ...makePolygon("h", 0, 0, 10, 6), name: "Hex" } as Item;
  const holes = [makeCircle("a", 50, 50, 3), makeCircle("b", 100, 20, 5)] as Item[];
  const items = [...holes, hex];
  it("puts a copy of the first picked where each other one was, fitted to it", () => {
    const done = swappedShapes(items, ["h", "a", "b"], "fit")!;
    expect(done.added).toHaveLength(2);
    expect(done.items.some((it) => it.id === "a" || it.id === "b")).toBe(false);
    expect(done.items.find((it) => it.id === "h")).toBeTruthy();
    const boxes = done.added.map((id) => itemBox(done.items.find((it) => it.id === id)!)!);
    const mid = (b: number[]) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    expect(mid(boxes[0])[0]).toBeCloseTo(50);
    expect(mid(boxes[0])[1]).toBeCloseTo(50);
    expect(Math.max(boxes[0][2] - boxes[0][0], boxes[0][3] - boxes[0][1])).toBeCloseTo(6);
    expect(Math.max(boxes[1][2] - boxes[1][0], boxes[1][3] - boxes[1][1])).toBeCloseTo(10);
    // In the old ones' places in the list.
    expect(done.items.map((it) => it.id).slice(0, 2)).toEqual(done.added);
  });
  it("keeps the new shape's own size when asked", () => {
    const done = swappedShapes(items, ["h", "a"], "keep")!;
    const b = itemBox(done.items.find((it) => it.id === done.added[0])!)!;
    const hb = itemBox(hex)!;
    expect(b[2] - b[0]).toBeCloseTo(hb[2] - hb[0]);
  });
  it("needs two pieces", () => {
    expect(swappedShapes(items, ["h"], "fit")).toBeNull();
  });
});
