import { describe, expect, it } from "vitest";
import { readSize, sizeFields, withSize } from "../src/model/drawnSize";
import { makeCircle, makeEllipse, makeLine, makePolygon, makeRect } from "../src/model/shapes";

describe("typing a size after drawing", () => {
  it("offers the sizes each shape is drawn by", () => {
    expect(sizeFields(makeRect("a", 0, 0, 40.004, 20)).map((f) => [f.key, f.value])).toEqual([["w", 40], ["h", 20]]);
    expect(sizeFields(makeCircle("c", 0, 0, 12.5)).map((f) => f.value)).toEqual([25]);
    expect(sizeFields(makeEllipse("e", 0, 0, 10, 5)).map((f) => f.value)).toEqual([20, 10]);
    expect(sizeFields(makeLine("l", 0, 0, 3, 4))[0].value).toBe(5);
  });
  it("puts the typed sizes in, keeping the corner, middle or start", () => {
    const r = withSize(makeRect("a", 10, 20, 40, 20), { w: 60 });
    expect(r).toMatchObject({ x: 10, y: 20, w: 60, h: 20 });
    expect(withSize(makeCircle("c", 5, 5, 10), { d: 30 })).toMatchObject({ cx: 5, cy: 5, r: 15 });
    expect(withSize(makePolygon("p", 0, 0, 10, 6, 90), { d: 50 })).toMatchObject({ r: 25, sides: 6 });
    expect(withSize(makeEllipse("e", 0, 0, 10, 5), { w: 30, h: 8 })).toMatchObject({ rx: 15, ry: 4 });
    const l = withSize(makeLine("l", 1, 1, 4, 5), { len: 10 })!;
    expect(l).toMatchObject({ x1: 1, y1: 1 });
    if (l.kind === "line") {
      expect(l.x2).toBeCloseTo(7);
      expect(l.y2).toBeCloseTo(9);
    }
    expect(withSize(makeRect("a", 0, 0, 40, 20), { w: 40 })).toBeNull();
  });
  it("reads numbers with a point or a comma, and nothing else", () => {
    expect(readSize("12.5")).toBe(12.5);
    expect(readSize(" 12,5 ")).toBe(12.5);
    expect(readSize("0")).toBeNull();
    expect(readSize("abc")).toBeNull();
  });
});
