import { describe, expect, it } from "vitest";
import { cornerRadii, eachSized, sharedRadius, sharedSize } from "../src/model/transform";
import { itemBox, makeCircle, makeRect } from "../src/model/shapes";
import type { Item } from "../src/model/types";

const rect = (id: string, x: number, y: number, w: number, h: number): Item => makeRect(id, x, y, w, h);

describe("sizing each shape on its own", () => {
  const items = [rect("a", 0, 0, 20, 10), rect("b", 50, 50, 40, 30)];
  it("makes each one as wide as typed, about its own middle", () => {
    const out = eachSized(items, ["a", "b"], "w", 30, false)!;
    const a = itemBox(out[0])!;
    const b = itemBox(out[1])!;
    expect(a[2] - a[0]).toBeCloseTo(30);
    expect(a[3] - a[1]).toBeCloseTo(10);
    expect((a[0] + a[2]) / 2).toBeCloseTo(10);
    expect(b[2] - b[0]).toBeCloseTo(30);
    expect((b[0] + b[2]) / 2).toBeCloseTo(70);
    expect(sharedSize(out, ["a", "b"], "w")).toBeCloseTo(30);
    expect(sharedSize(out, ["a", "b"], "h")).toBeNull();
  });
  it("keeps their proportions when asked", () => {
    const out = eachSized(items, ["a", "b"], "h", 15, true)!;
    const b = itemBox(out[1])!;
    expect(b[3] - b[1]).toBeCloseTo(15);
    expect(b[2] - b[0]).toBeCloseTo(20);
  });
  it("leaves pieces already that size alone, and says when nothing changes", () => {
    expect(eachSized(items, ["a"], "w", 20, false)).toBeNull();
    const c = makeCircle("c", 0, 0, 5) as Item;
    expect(eachSized([c], ["c"], "w", 10, true)).toBeNull();
  });
  it("rounds every rectangle's corners, held to half the short side", () => {
    expect(sharedRadius(items, ["a", "b"])).toBe(0);
    const out = cornerRadii(items, ["a", "b"], 8)!;
    expect((out[0] as { radius: number }).radius).toBe(5);
    expect((out[1] as { radius: number }).radius).toBe(8);
    expect(sharedRadius(out, ["a", "b"])).toBeNull();
    const c = makeCircle("c", 0, 0, 5) as Item;
    expect(sharedRadius([c], ["c"])).toBeUndefined();
  });
});
