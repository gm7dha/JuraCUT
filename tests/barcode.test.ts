import { describe, expect, it } from "vitest";
import { barcodeBars, barcodeProblem, CODE128_PATTERNS, code128, code128Values, readCode128 } from "../src/geometry/barcode";

describe("Code 128", () => {
  it("has a sound table: 107 different patterns of 11 modules (13 for stop), bars even, spaces odd", () => {
    expect(CODE128_PATTERNS.length).toBe(107);
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    CODE128_PATTERNS.forEach((p, v) => {
      const w = [...p].map(Number);
      expect(w.reduce((a, b) => a + b, 0)).toBe(v === 106 ? 13 : 11);
      const bars = w.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
      const spaces = w.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
      if (v !== 106) {
        expect(bars % 2).toBe(0);
        expect(spaces % 2).toBe(1);
      }
    });
  });
  it("codes the standard example: \"Wikipedia\" in code set B", () => {
    // Start B 104, W=55 i=73 k=75 i p=80 e=69 d=68 i a=65 → check (104 + 55 + 2·73 + … + 9·65) mod 103 = 3281 mod 103 = 88.
    expect(code128Values("Wikipedia")).toEqual([104, 55, 73, 75, 73, 80, 69, 68, 73, 65, 88, 106]);
  });
  it("uses code set C for an even run of digits, and reads back", () => {
    expect(code128Values("1234")?.slice(0, 3)).toEqual([105, 12, 34]);
    for (const t of ["1234", "ABC-123", "Coast & Contour", "0042", "x"]) expect(readCode128(code128(t)!)).toBe(t);
  });
  it("lays bars out in mm with quiet zones", () => {
    const b = barcodeBars("ABC", 60)!;
    expect(b.bars[0].x).toBeCloseTo(10 * b.module, 9);
    const last = b.bars[b.bars.length - 1];
    expect(last.x + last.w + 10 * b.module).toBeCloseTo(60, 9);
  });
  it("refuses what can't be coded", () => {
    expect(barcodeProblem("")).toMatch(/Type/);
    expect(barcodeProblem("é")).toMatch(/can't go/);
    expect(code128("é")).toBe(null);
  });
});
