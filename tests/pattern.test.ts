import { describe, expect, it } from "vitest";
import { patternFill, type PatternSpec } from "../src/model/pattern";
import type { Outline } from "../src/model/types";
import type { Pt, Segment } from "../src/geometry/segments";

const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i): Segment => ({ kind: "line", from: p, to: pts[(i + 1) % pts.length] })) });
const square = loop([[0, 0], [100, 0], [100, 60], [0, 60]]);
const base: PatternSpec = { kind: "circles", size: 6, gap: 2, margin: 3, cut: 15, bridge: 3, upright: true };

describe("pattern fill", () => {
  it("circles stay whole inside the margin, never overlapping", () => {
    const out = patternFill([square], base)!;
    expect(out.length).toBeGreaterThan(50);
    const cs = out.map((o) => o.segments[0]).filter((s): s is Extract<Segment, { kind: "circle" }> => s.kind === "circle");
    expect(cs.length).toBe(out.length);
    for (const c of cs) {
      expect(c.center[0] - 3).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(c.center[0] + 3).toBeLessThanOrEqual(97 + 1e-9);
      expect(c.center[1] - 3).toBeGreaterThanOrEqual(3 - 1e-9);
    }
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) expect(Math.hypot(cs[i].center[0] - cs[j].center[0], cs[i].center[1] - cs[j].center[1])).toBeGreaterThanOrEqual(8 - 1e-6);
  });
  it("leaves a hole in the shape empty", () => {
    const hole = loop([[30, 20], [70, 20], [70, 40], [30, 40]]);
    const out = patternFill([square, hole], base)!;
    for (const o of out) {
      const c = o.segments[0] as Extract<Segment, { kind: "circle" }>;
      expect(c.center[0] > 27 && c.center[0] < 73 && c.center[1] > 17 && c.center[1] < 43).toBe(false);
    }
  });
  it("hexagons and squares are closed loops of the right size", () => {
    const hex = patternFill([square], { ...base, kind: "hexagons" })![0];
    expect(hex.closed && hex.segments.length).toBe(6);
    const sq = patternFill([square], { ...base, kind: "squares" })![0];
    const xs = sq.segments.map((s) => (s.kind === "line" ? s.from[0] : 0));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6);
  });
  it("a living hinge: upright cuts the margin clear of the edge, rows shifted, bridges between", () => {
    const out = patternFill([square], { ...base, kind: "hinge", gap: 2 })!;
    const lines = out.map((o) => o.segments[0] as Extract<Segment, { kind: "line" }>);
    expect(lines.every((l) => l.from[0] === l.to[0] && l.from[1] >= 3 - 1e-9 && l.to[1] <= 57 + 1e-9)).toBe(true);
    expect(lines.every((l) => l.to[1] - l.from[1] <= 15 + 1e-9)).toBe(true);
    const xs = [...new Set(lines.map((l) => l.from[0]))].sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThan(40);
    expect(xs[0]).toBeGreaterThanOrEqual(3);
    // Neighbouring rows don't start their cuts at the same places.
    const starts = (x: number) => lines.filter((l) => l.from[0] === x).map((l) => Math.round(l.from[1] * 100)).join();
    expect(starts(xs[1])).not.toBe(starts(xs[2]));
    const across = patternFill([square], { ...base, kind: "hinge", upright: false })!;
    expect(across.every((o) => o.segments[0].kind === "line" && (o.segments[0] as { from: Pt; to: Pt }).from[1] === (o.segments[0] as { from: Pt; to: Pt }).to[1])).toBe(true);
  });
  it("refuses one too fine to be useful", () => {
    expect(patternFill([loop([[0, 0], [2000, 0], [2000, 2000], [0, 2000]])], { ...base, size: 0.5, gap: 0.2 })).toBeNull();
  });
});
