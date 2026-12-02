/**
 * The island's shape from OpenStreetMap's coastline: a sea loch the heights don't show comes out as sea, the coast follows
 * the map's own lines, islands left out by the usual rules lose their coast too, and a coastline for somewhere else
 * (or none) leaves the coast traced from the heights as before.
 */
import { describe, expect, it } from "vitest";
import { pointInPolygon, type Pt } from "../src/geometry/segments";
import { readCoastline } from "../src/terrain/coastOsm";
import { simplifyRing } from "../src/terrain/coastShape";
import { gridFrom } from "../src/terrain/elevation";
import { makeRelief, RELIEF_DEFAULTS, type ReliefArea } from "../src/terrain/relief";
import { makeSlices, SLICE_DEFAULTS } from "../src/terrain/slices";

type XY = [number, number];

// A round island 10 km across rising to 500 m, and a small one (2 km, 80 m) to the east — as in tests/slices.
const area: ReliefArea = { sw: { e: 100000, n: 200000 }, width: 20000, height: 16000 };
const grid = gridFrom(area.sw, area.width, area.height, 50, (e, n) => {
  const big = 500 * (1 - Math.hypot(e - 109000, n - 208000) / 5000);
  const small = 80 * (1 - Math.hypot(e - 116500, n - 208000) / 1000);
  return Math.max(big, small, -20);
});

/** A circle anticlockwise (land inside, on the left), with a sea loch 300 m wide and 3 km deep cut in from the west. */
function bigCoast(): XY[] {
  const pts: XY[] = [];
  const [cx, cy, r] = [109000, 208000, 4995];
  const half = Math.asin(150 / r);
  for (let i = 0; i <= 360; i++) {
    const a = Math.PI + half + ((2 * Math.PI - 2 * half) * i) / 360;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  // In along the loch's south side, round its head, and out along the north side.
  pts.push([cx - r + 3000, cy + 150], [cx - r + 3000, cy - 150]);
  pts.push(pts[0]);
  // Turned round if it came out clockwise (land must be on the left).
  let a2 = 0;
  for (let i = 0; i + 1 < pts.length; i++) a2 += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return a2 > 0 ? pts : pts.reverse();
}
const smallCoast = (): XY[] => Array.from({ length: 49 }, (_, i): XY => [116500 + 995 * Math.cos((i / 48) * 2 * Math.PI), 208000 + 995 * Math.sin((i / 48) * 2 * Math.PI)]);
const coast = [bigCoast(), smallCoast()];

describe("the coastline from OpenStreetMap", () => {
  it("reads coastline ways out of an answer, land on their left", () => {
    const xml = `<osm><node id="1" lat="56" lon="-6"/><node id="2" lat="56.01" lon="-6"/><node id="3" lat="56.02" lon="-6.01"/><way id="9"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="natural" v="coastline"/></way><way id="10"><nd ref="1"/><nd ref="3"/><tag k="highway" v="path"/></way></osm>`;
    const d = readCoastline(xml);
    expect(d.coastline?.length).toBe(1);
    expect(d.coastline?.[0].length).toBe(3);
    expect(readCoastline("<osm></osm>").coastline).toBeUndefined();
  });
  it("simplifies a ring without moving it more than asked", () => {
    const r: Pt[] = Array.from({ length: 400 }, (_, i) => [50 * Math.cos((i / 400) * 2 * Math.PI), 50 * Math.sin((i / 400) * 2 * Math.PI)]);
    const s = simplifyRing(r, 0.05);
    expect(s.length).toBeLessThan(200);
    expect(s.length).toBeGreaterThan(20);
    // Every dropped point lies within the tolerance of the kept outline (checked against the nearest kept piece).
    for (const p of r) {
      let best = Infinity;
      for (let i = 0; i < s.length; i++) {
        const [a, b] = [s[i], s[(i + 1) % s.length]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
        best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]));
      }
      expect(best).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });
  it("slices: the sea loch the heights don't show is sea, no fin crosses it, and the coast is the map's", () => {
    const spec = { ...SLICE_DEFAULTS, size: 200, land: "biggest" as const };
    const plain = makeSlices(grid, area, spec);
    expect(plain.coastFrom).toBe("heights");
    const sl = makeSlices(grid, area, spec, coast);
    expect(sl.coastFrom).toBe("map");
    expect(sl.coastRings.length).toBe(1);
    // Inside the loch: not land by the coast, and no fin stands there.
    const k = sl.scale;
    // Find the board's origin from the map: the coast's westernmost point is the circle's (less the loch).
    const xs = sl.coastRings[0].map((p) => p[0]);
    const west = Math.min(...xs);
    const ys = sl.coastRings[0].map((p) => p[1]);
    const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    const inLoch: Pt = [west + 1500 * k, mid];
    expect(pointInPolygon(inLoch, sl.coastRings[0])).toBe(false);
    expect(pointInPolygon([west + 4000 * k, mid], sl.coastRings[0])).toBe(true);
    for (const f of sl.fins) {
      // No fin's line passes through the loch's middle.
      const [a, b] = [f.from, f.to];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((inLoch[0] - a[0]) * dx + (inLoch[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      expect(Math.hypot(a[0] + dx * t - inLoch[0], a[1] + dy * t - inLoch[1])).toBeGreaterThan(0.2 * k * 150);
    }
    // "Include them" keeps the small island's coast too.
    const both = makeSlices(grid, area, { ...spec, land: "islands" }, coast);
    expect(both.coastRings.length).toBe(2);
  });
  it("relief: the coast follows the map, the loch left as sea", () => {
    const spec = { ...RELIEF_DEFAULTS, size: 200, land: "biggest" as const };
    const r = makeRelief(grid, area, spec, coast);
    expect(r.coastFrom).toBe("map");
    expect(r.coast.length).toBe(1);
    // The loch's head reaches 3 km in from the west coast: the coast has points that far in.
    const pts = r.coast[0].map((s) => (s as { from: Pt }).from);
    const xs = pts.map((p) => p[0]);
    const west = Math.min(...xs);
    const k = (Math.max(...xs) - west) / 9990;
    expect(xs.some((x) => Math.abs(x - west - 3000 * k) < 0.5)).toBe(true);
  });
  it("a coastline for somewhere else isn't used: the heights decide, and it says so", () => {
    const away = coast.map((w) => w.map(([e, n]): XY => [e + 40000, n]));
    const sl = makeSlices(grid, area, { ...SLICE_DEFAULTS, size: 200 }, [[[90000, 190000], [90000, 230000]], ...away]);
    expect(sl.coastFrom).toBe("heights");
    // With none at all, the same as before.
    const none = makeSlices(grid, area, { ...SLICE_DEFAULTS, size: 200 }, null);
    expect(none.coastFrom).toBe("heights");
    expect(none.coastRings).toEqual(makeSlices(grid, area, { ...SLICE_DEFAULTS, size: 200 }).coastRings);
  });
});
