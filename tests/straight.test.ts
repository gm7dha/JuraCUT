import { describe, expect, it } from "vitest";
import { squareEnd, steppedEnd, straightAxis, straightDraw, straightMove } from "../src/model/straight";

describe("keeping moves and lines straight", () => {
  it("moves only the way it went further", () => {
    expect(straightMove([30, 4])).toEqual([30, 0]);
    expect(straightMove([-3, -12])).toEqual([0, -12]);
    expect(straightAxis([5, 5])).toBe("x");
  });
  it("puts a line's angle in 15° steps, its length kept", () => {
    const e = steppedEnd([10, 10], [10 + 50 * Math.cos(0.5), 10 + 50 * Math.sin(0.5)]);
    // 0.5 rad ≈ 28.6° → 30°.
    expect(e[0]).toBeCloseTo(10 + 50 * Math.cos(Math.PI / 6), 5);
    expect(e[1]).toBeCloseTo(10 + 25, 5);
    expect(steppedEnd([0, 0], [0, 0])).toEqual([0, 0]);
    expect(steppedEnd([0, 0], [-20, 1])[1]).toBeCloseTo(0, 6);
  });
  it("makes boxes square whichever way they're dragged", () => {
    expect(squareEnd([0, 0], [30, -10])).toEqual([30, -30]);
    expect(squareEnd([5, 5], [-5, 25])).toEqual([-15, 25]);
    expect(straightDraw("ellipse", [0, 0], [4, 9])).toEqual([9, 9]);
    expect(straightDraw("circle", [0, 0], [4, 9])).toEqual([4, 9]);
  });
});
