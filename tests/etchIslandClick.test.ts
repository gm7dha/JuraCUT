import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { ETCH_DEFAULTS, etchGround, makeEtch, type EtchSpec } from "../src/terrain/contourEtch";
import { islandAt, type ReliefArea } from "../src/terrain/relief";

// A big island in the west and a small one far to the east, which stretches the land's box.
const area: ReliefArea = { sw: { e: 100000, n: 200000 }, width: 30000, height: 12000 };
const hill = (e: number, n: number, ce: number, cn: number, r: number, h: number) => h * (1 - Math.hypot(e - ce, n - cn) / r);
const grid = gridFrom(area.sw, area.width, area.height, 50, (e, n) => Math.max(hill(e, n, 106000, 206000, 5000, 400), hill(e, n, 126000, 206000, 2000, 200), -20));
const spec = (over: Partial<EtchSpec> = {}): EtchSpec => ({ ...ETCH_DEFAULTS, size: 200, frame: 0, name: "", ...over });
const etchOf = (s: EtchSpec) => makeEtch(etchGround(grid, area, s), s, null, grid, []);

describe("clicking islands on the contour etch", () => {
  it("finds the island under a point on the board, and the nearest within reach", () => {
    const etch = etchOf(spec());
    expect(etch.islands.filter((x) => x.kept)).toHaveLength(2);
    const at = (e: number, n: number, reach = 0) => islandAt(etch.islandGrid, etch.origin, etch.scale, (e - etch.origin.e) * etch.scale, (n - etch.origin.n) * etch.scale, reach);
    const big = at(106000, 206000);
    const small = at(126000, 206000);
    expect(big).toBeTruthy();
    expect(small).toBeTruthy();
    expect(big).not.toBe(small);
    expect(at(116000, 206000)).toBeNull();
    // Just off the small island's shore, within reach.
    expect(at(128300, 206000, 3)).toBe(small);
  });

  it("leaving out the island that sets the size makes the rest fill the board, and shows where it was", () => {
    const both = etchOf(spec());
    const small = both.islands.find((x) => x.kept && !x.main)!;
    const one = etchOf(spec({ leaveOut: [small.key] }));
    expect(Math.max(both.width, both.height)).toBeGreaterThan(195);
    expect(Math.max(one.width, one.height)).toBeGreaterThan(195);
    // The big island is ~10 km across of the land's ~22 km: about twice as big once it's alone.
    expect(one.scale / both.scale).toBeGreaterThan(1.9);
    expect(one.islands.find((x) => x.key === small.key)?.why).toBe("chosen");
    expect(both.leftOut).toHaveLength(0);
    expect(one.leftOut.length).toBeGreaterThan(0);
    // The left-out island's outline sits where it would be, off to the east of the board, and clicks back on.
    const xs = one.leftOut.flat().map((p) => p[0]);
    expect(Math.min(...xs)).toBeGreaterThan(one.width);
    const mid: [number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, one.height / 2];
    expect(islandAt(one.islandGrid, one.origin, one.scale, mid[0], mid[1])).toBe(small.key);
  });
});
