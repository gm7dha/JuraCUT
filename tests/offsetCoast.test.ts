import { describe, expect, it } from "vitest";
import { offsetLoop } from "../src/geometry/offset";
import { offsetArea } from "../src/geometry/offsetArea";
import { positiveFill, signedArea } from "../src/geometry/boolean";
import type { Pt, Segment } from "../src/geometry/segments";
import { insetRings, offsetRings, outlineRings } from "../src/model/combine";
import type { Item } from "../src/model/types";

/** A pretend coastline: a wobbly island with many sea lochs narrower than the offset. */
function coast(): Pt[] {
  const pts: Pt[] = [];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = 1500;
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    let r = 50 + 6 * Math.sin(3 * t) + 3 * Math.sin(11 * t) + (rand() - 0.5) * 0.8;
    // Every 60th point a loch 0.6 mm wide and 8 mm deep.
    if (i % 60 === 30) {
      const w = 0.3 / 50;
      pts.push([r * Math.cos(t - w), r * Math.sin(t - w)], [(r - 8) * Math.cos(t - w), (r - 8) * Math.sin(t - w)], [(r - 8) * Math.cos(t + w), (r - 8) * Math.sin(t + w)], [r * Math.cos(t + w), r * Math.sin(t + w)]);
      continue;
    }
    pts.push([r * Math.cos(t), r * Math.sin(t)]);
  }
  return pts;
}
const asLoop = (pts: Pt[]): Segment[] => pts.map((p, i) => ({ kind: "line", from: p, to: pts[(i + 1) % pts.length] }));

function distanceTo(p: Pt, poly: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

const area = (rings: Pt[][]) => rings.reduce((s, r) => s + signedArea(r), 0);

describe("offsets of detailed shapes (a coastline)", () => {
  const pts = coast();
  const loop = asLoop(pts);
  const island: Item = { id: "a", name: "Arran", op: "cut", kind: "shape", outlines: [{ segments: loop, closed: true }] };

  it("the exact offset gives up on it (why this was needed)", () => {
    expect(offsetLoop(loop, 2)).toBe(null);
  });

  it("moved out: one ring, every corner 2 mm from the coast, the lochs closed over", () => {
    const t = Date.now();
    const rings = outlineRings([island], 2);
    expect(Date.now() - t).toBeLessThan(20_000);
    expect(rings.length).toBe(1);
    for (const p of rings[0]) expect(Math.abs(distanceTo(p, pts) - 2)).toBeLessThan(0.03);
    expect(area(rings)).toBeGreaterThan(Math.abs(signedArea(pts)));
  });

  it("several outlines out, each further on", () => {
    const sets = offsetRings([island], 1.5, false, true, 3);
    expect(sets.length).toBe(3);
    const areas = sets.map(area);
    expect(areas[0] < areas[1] && areas[1] < areas[2]).toBe(true);
  });

  it("moved in: every corner 1 mm inside the coast", () => {
    const rings = insetRings([island], 1);
    expect(rings.length).toBeGreaterThan(0);
    for (const r of rings) for (const p of r) expect(Math.abs(distanceTo(p, pts) - 1)).toBeLessThan(0.03);
    expect(area(rings)).toBeLessThan(Math.abs(signedArea(pts)));
  });

  it("offsetArea of a plain square is the rounded square", () => {
    const sq: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const out = offsetArea(asLoop(sq), 1, 0.001);
    expect(out.length).toBe(1);
    expect(area(out)).toBeCloseTo(100 + 40 + Math.PI, 1);
    const inn = offsetArea(asLoop(sq), -1, 0.001);
    expect(area(inn)).toBeCloseTo(64, 3);
    expect(offsetArea(asLoop(sq), -6, 0.001)).toEqual([]);
  });

  it("positive fill keeps where an outline winds round, not where it crosses back", () => {
    // A figure of eight: the left lobe anticlockwise, the right clockwise.
    const eight: Pt[] = [[0, 0], [2, 1], [2, -1], [0, 0], [-2, 1], [-2, -1]];
    const rings = positiveFill([eight]);
    expect(rings.length).toBe(1);
    expect(Math.max(...rings[0].map((p) => p[0]))).toBeLessThanOrEqual(1e-9);
  });
});

import { withKerf } from "../src/laser/sheet";
describe("kerf on a coastline", () => {
  it("keeps the outline (it used to drop out of the file)", () => {
    const pts = coast();
    const out = withKerf([{ layer: "outer", segments: asLoop(pts), closed: true }], 0.2);
    expect(out.length).toBe(1);
    const corners = out[0].segments.map((s) => (s as { from: Pt }).from);
    for (const p of corners.slice(0, 400)) expect(Math.abs(distanceTo(p, pts) - 0.1)).toBeLessThan(0.01);
  });
});
