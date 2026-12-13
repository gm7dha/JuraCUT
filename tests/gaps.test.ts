import { describe, expect, it } from "vitest";
import { gapsAround } from "../src/model/gaps";

describe("gaps round a moved shape", () => {
  it("measures to the nearest shape it lines up with on each side, else the bed's edge", () => {
    const box: [number, number, number, number] = [100, 100, 150, 140];
    const others: [number, number, number, number][] = [
      [20, 110, 80, 130], // left, 20 away
      [60, 90, 90, 150], // left, nearer: 10 away
      [170, 0, 200, 50], // right but below: doesn't line up
      [120, 160, 130, 170], // above, 20 away
    ];
    const g = gapsAround(box, others, [600, 300]);
    const left = g.find((x) => x.to[0] < 100)!;
    expect(left.length).toBeCloseTo(10);
    expect(left.from).toEqual([100, 120]);
    // The bed's right edge is 450 away: further than is shown.
    expect(g.find((x) => x.to[0] > 150)).toBeUndefined();
    expect(g.find((x) => x.to[1] > 140)!.length).toBeCloseTo(20);
  });
  it("leaves out sides with nothing near and shapes touching", () => {
    const g = gapsAround([100, 100, 150, 140], [[150, 100, 200, 140]], [600, 300]);
    expect(g.some((x) => x.from[0] === 150 && x.to[0] > 150)).toBe(false);
    const up = g.find((x) => x.to[1] > 140)!;
    expect(up.toBed).toBe(true);
    expect(up.length).toBeCloseTo(160);
    const down = g.find((x) => x.to[1] < 100)!;
    expect(down.length).toBeCloseTo(100);
  });
});
