import { describe, expect, it } from "vitest";

import { flippedUpDown, invertedSelection, openShapes, sameSize, scaledSelection, sizedSelection } from "../src/model/transform";
import { dashedOutlines, MOST_DASHES, pointCount, simplifiedOutlines } from "../src/model/lineTools";
import { boxOf } from "../src/model/arrange";
import { itemBox, itemOutlines, makeCircle, makeLine, makeRect, makeShape } from "../src/model/shapes";
import { pathLength } from "../src/model/measure";
import type { Item, Outline } from "../src/model/types";
import type { Pt } from "../src/geometry/segments";

const box = (items: Item[], ids: string[]) => boxOf(items, ids)!.map((v) => Math.round(v * 1e6) / 1e6);
const poly = (pts: Pt[], closed = true): Outline => ({ closed, segments: pts.slice(0, closed ? pts.length : -1).map((p, i) => ({ kind: "line", from: p, to: pts[(i + 1) % pts.length] })) });

describe("sizing, scaling and flipping the selection", () => {
  const items: Item[] = [makeRect("a", 10, 10, 40, 20), makeCircle("b", 80, 20, 10)];
  const ids = ["a", "b"];

  it("sizes the whole selection from its bottom-left corner, in proportion or not", () => {
    // Box 10,10 → 90,30: 80 × 20.
    expect(box(items, ids)).toEqual([10, 10, 90, 30]);
    const even = sizedSelection(items, ids, 160, 0, true, "w")!;
    expect(box(even, ids)).toEqual([10, 10, 170, 50]);
    const stretched = sizedSelection(items, ids, 40, 30, false, "h")!;
    expect(box(stretched, ids)).toEqual([10, 10, 50, 40]);
    expect(sizedSelection(items, ids, 80, 20, true, "w")).toBeNull();
  });

  it("scales about the middle by a percentage", () => {
    const half = scaledSelection(items, ids, 50)!;
    expect(box(half, ids)).toEqual([30, 15, 70, 25]);
    expect(scaledSelection(items, ids, 100)).toBeNull();
    expect(scaledSelection(items, ids, 0)).toBeNull();
  });

  it("flips each piece top to bottom about its own middle", () => {
    const tri = makeShape("t", "Triangle", [poly([[0, 0], [10, 0], [0, 20]])]);
    const [f] = flippedUpDown([tri], ["t"]);
    expect(itemBox(f)).toEqual(itemBox(tri));
    const pts = itemOutlines(f)[0].segments.map((s) => (s.kind === "line" ? s.from : [0, 0]));
    const has = (q: number[]) => pts.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9);
    expect(has([0, 20]) && has([10, 20]) && has([0, 0])).toBe(true);
  });

  it("makes pieces as wide or tall as the first one picked, keeping their shape", () => {
    const three: Item[] = [makeRect("k", 0, 0, 50, 10), makeRect("p", 100, 0, 25, 25), makeCircle("q", 200, 50, 5)];
    const w = sameSize(three, ["k", "p", "q"], "w")!;
    expect(itemBox(w[0])).toEqual(itemBox(three[0]));
    const [p, q] = [itemBox(w[1])!, itemBox(w[2])!];
    expect(p[2] - p[0]).toBeCloseTo(50, 9);
    expect(p[3] - p[1]).toBeCloseTo(50, 9);
    expect(q[2] - q[0]).toBeCloseTo(50, 9);
    // Kept in place (by its middle).
    expect((p[0] + p[2]) / 2).toBeCloseTo(112.5, 9);
    const h = sameSize(three, ["p", "k"], "h")!;
    expect(itemBox(h[0])![3] - itemBox(h[0])![1]).toBeCloseTo(25, 9);
    expect(sameSize(three, ["k"], "w")).toBeNull();
  });

  it("inverts the selection (whole groups, never hidden or locked shapes) and finds open shapes", () => {
    const all: Item[] = [
      makeRect("a", 0, 0, 1, 1),
      { ...makeRect("b", 0, 0, 1, 1), group: "g" },
      { ...makeRect("c", 0, 0, 1, 1), group: "g" },
      { ...makeRect("d", 0, 0, 1, 1), hidden: true },
      { ...makeRect("e", 0, 0, 1, 1), locked: true },
      makeLine("f", 0, 0, 5, 5),
    ];
    expect(invertedSelection(all, ["a"]).sort()).toEqual(["b", "c", "f"]);
    expect(invertedSelection(all, ["b"]).sort()).toEqual(["a", "f"]);
    expect(openShapes(all)).toEqual(["f"]);
  });
});

describe("simplifying and perforating lines", () => {
  // A wobbly circle of 400 tiny steps.
  const wobbly: Pt[] = Array.from({ length: 400 }, (_, i) => {
    const a = (i / 400) * 2 * Math.PI;
    const r = 30 + 0.01 * Math.sin(i * 7);
    return [r * Math.cos(a), r * Math.sin(a)];
  });

  it("takes points out while keeping the line within the tolerance", () => {
    const r = simplifiedOutlines([poly(wobbly)], 0.05, false);
    expect(r.before).toBe(400);
    expect(r.after).toBeLessThan(80);
    // Every point it keeps lies on the old line.
    for (const s of r.outlines[0].segments) if (s.kind === "line") expect(Math.abs(Math.hypot(...s.from) - 30)).toBeLessThan(0.05);
    // Its length barely changes.
    expect(pathLength(r.outlines[0].segments, true)).toBeCloseTo(2 * Math.PI * 30, 0);
    const smooth = simplifiedOutlines([poly(wobbly)], 0.05, true);
    expect(smooth.outlines[0].segments.some((s) => s.kind === "bezier")).toBe(true);
  });

  it("straightens an open line and leaves a shape that can't get simpler alone", () => {
    const zig: Pt[] = Array.from({ length: 101 }, (_, i) => [i, (i % 2) * 0.001]);
    const r = simplifiedOutlines([poly(zig, false)], 0.01, false);
    expect(r.after).toBe(2);
    const square = [poly([[0, 0], [10, 0], [10, 10], [0, 10]])];
    const same = simplifiedOutlines(square, 0.5, false);
    expect(same.after).toBe(same.before);
    expect(same.outlines[0]).toBe(square[0]);
    expect(pointCount(square)).toBe(4);
  });

  it("breaks lines into evenly spaced dashes", () => {
    const straight = [poly([[0, 0], [100, 0]], false)];
    const d = dashedOutlines(straight, 5, 5)!;
    expect(d).toHaveLength(10);
    for (const o of d) expect(pathLength(o.segments, false)).toBeCloseTo(5, 6);
    expect(d[1].segments[0].kind === "line" && d[1].segments[0].from).toEqual([10, 0]);
    // A closed square's dashes follow round its corners and its last gap matches the rest.
    const sq = [poly([[0, 0], [40, 0], [40, 40], [0, 40]])];
    const ds = dashedOutlines(sq, 7, 4)!;
    expect(ds).toHaveLength(15);
    const total = ds.reduce((n, o) => n + pathLength(o.segments, false), 0);
    expect(total).toBeCloseTo((160 * 7) / 11, 6);
    expect(ds.some((o) => o.segments.length > 1)).toBe(true);
    // A line too short to break stays as it is; far too many dashes is refused.
    expect(dashedOutlines([poly([[0, 0], [3, 0]], false)], 5, 5)).toHaveLength(1);
    expect(dashedOutlines([poly([[0, 0], [MOST_DASHES * 1, 0]], false)], 0.2, 0.2)).toBeNull();
  });
});
