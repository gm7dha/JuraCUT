import { fillMismatch } from "./support/fillRaster";
import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { baseTurn, exaggerationFor, latLonText, makeSlices, rectCorners, simplifyLine, SLICE_DEFAULTS, sliceProblems, sliceView, squareTo, TAB_END } from "../src/terrain/slices";
import { keepLand, stretches } from "../src/terrain/islandLand";
import * as fs from "node:fs";
import { ISLANDS } from "../src/terrain/islands";
import { COMPASS_R, DASH, INFO_SCALE, LOGO_HIGH, NAME_SCALE, isBrandArt } from "../src/terrain/slices";
import { pointInPolygon, type Pt } from "../src/geometry/segments";
import type { ReliefArea } from "../src/terrain/relief";

// A round island 10 km across rising to 500 m, and a small one (2 km, 80 m) to the east.
const area: ReliefArea = { sw: { e: 100000, n: 200000 }, width: 20000, height: 16000 };
const grid = gridFrom(area.sw, area.width, area.height, 50, (e, n) => {
  const big = 500 * (1 - Math.hypot(e - 109000, n - 208000) / 5000);
  const small = 80 * (1 - Math.hypot(e - 116500, n - 208000) / 1000);
  return Math.max(big, small, -20);
});
const spec = { ...SLICE_DEFAULTS, size: 200 };
const area2 = (o: Pt[]) => o.reduce((a, p, i) => a + p[0] * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * p[1], 0) / 2;

describe("island in slices", () => {
  it("checks the sizes", () => {
    expect(sliceProblems(spec)).toEqual([]);
    expect(sliceProblems({ ...spec, fins: 100 })[0]).toMatch(/too many fins/);
  });
  it("makes a fin per line across the land, each standing in slots, its ends on the coast", () => {
    const sl = makeSlices(grid, area, spec);
    const numbers = new Set(sl.fins.map((f) => f.number));
    expect(numbers.size).toBeGreaterThan(25);
    for (const f of sl.fins) {
      // Its ends lie on the coast (within a hair), its middle inside.
      const mid: Pt = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
      expect(sl.coastRings.some((r) => pointInPolygon(mid, r))).toBe(true);
      // The flat outline: closed, bottom at 0, tabs to −thickness, clear of the ends.
      expect(Math.min(...f.outline.map((p) => p[1]))).toBeCloseTo(-spec.thickness);
      for (const c of f.tabs) expect(c - spec.tab / 2).toBeGreaterThanOrEqual(TAB_END - 1e-9);
      expect(Math.abs(area2(f.outline))).toBeGreaterThan(f.length * spec.lift * 0.9);
    }
    // One slot per tab.
    expect(sl.slots.length).toBe(sl.fins.reduce((n, f) => n + f.tabs.length, 0));
    // The tallest fin stands over the summit: lift + 500 m × the height scale.
    expect(sl.tallest).toBeGreaterThan(spec.lift + 400 * sl.upScale);
    expect(sl.tallest).toBeLessThanOrEqual(spec.lift + 500 * sl.upScale + 1e-6);
  });
  it("leaves small islands out when asked, and only the biggest with that choice", () => {
    const all = makeSlices(grid, area, spec);
    expect(all.coastRings.length).toBe(2);
    expect(makeSlices(grid, area, { ...spec, land: "biggest" }).coastRings.length).toBe(1);
    const without = makeSlices(grid, area, { ...spec, smallest: 30 });
    expect(without.coastRings.length).toBe(1);
    expect(without.warnings.join(" ")).toMatch(/1 small island is left out/);
  });
  it("turns the fins: north-west to south-east is square to south-west to north-east", () => {
    const ne = makeSlices(grid, area, { ...spec, angle: 45 });
    const nw = makeSlices(grid, area, { ...spec, angle: 135 });
    const way = (f: { from: Pt; to: Pt }) => Math.atan2(f.to[1] - f.from[1], f.to[0] - f.from[0]);
    expect(Math.abs(Math.sin(way(ne.fins[0]) - Math.PI / 4))).toBeLessThan(1e-9);
    expect(Math.abs(Math.cos(way(ne.fins[0]) - way(nw.fins[0])))).toBeLessThan(1e-9);
  });
  it("makes a base the island's shape, a rectangle with the name, or round", () => {
    const coast = makeSlices(grid, area, spec);
    expect(coast.base.kind).toBe("coast");
    if (coast.base.kind === "coast") {
      expect(coast.base.loops.length).toBe(2);
      // Every slot lies on the base.
      for (const sl of coast.slots) for (const p of sl) expect(coast.base.loops.some((l) => pointInPolygon(p, l))).toBe(true);
    }
    // A big margin joins the islands into one base.
    const joined = makeSlices(grid, area, { ...spec, margin: 25 });
    expect(joined.base.kind === "coast" && joined.base.loops.length).toBe(1);
    const rect = makeSlices(grid, area, { ...spec, base: "rect", name: "Round Island" });
    expect(rect.base.kind).toBe("rect");
    expect(rect.name?.size).toBeGreaterThan(3);
    const round = makeSlices(grid, area, { ...spec, base: "round", name: "Round Island" });
    expect(round.name?.curve).toBeLessThan(0);
  });
  it("sets the height multiplier from a tallest fin, and draws a preview", () => {
    const sl = makeSlices(grid, area, spec);
    const x = exaggerationFor(40, sl.highest, sl.scale);
    const tall = makeSlices(grid, area, { ...spec, exaggeration: x });
    expect(tall.tallest).toBeLessThanOrEqual(spec.lift + 40 + 1e-6);
    expect(tall.tallest).toBeGreaterThan(spec.lift + 35);
    const v = sliceView(sl, 20, 35, 3);
    expect(v.fins.length).toBe(sl.fins.length);
    expect(v.fins.every((f) => f.face.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])))).toBe(true);
  });
  it("simplifies a line without losing its shape", () => {
    const pts: Pt[] = Array.from({ length: 101 }, (_, i) => [i, Math.sin(i / 10) * 5]);
    const s = simplifyLine(pts, 0.05);
    expect(s.length).toBeLessThan(60);
    expect(s[0]).toEqual(pts[0]);
    expect(s[s.length - 1]).toEqual(pts[100]);
  });
});

describe("putting the slices on the bed", () => {
  it("gives a base group (outline, slots, coast scored, numbers) and a group per fin with its number", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    const s = { ...spec, base: "rect" as const, name: "Round Island" };
    const sl = makeSlices(grid, area, s);
    let k = 0;
    const items = sliceItems(sl, s, "Round Island", () => `i${k++}`, 600);
    const groups = new Set(items.map((it) => it.group));
    expect(groups.size).toBe(sl.fins.length + 1);
    expect(items.filter((it) => it.name.includes("— fin ") && it.kind === "shape").length).toBe(sl.fins.length);
    expect(items.find((it) => it.name.endsWith("— coast"))?.op).toBe("score");
    const slots = items.find((it) => it.name.endsWith("— slots"));
    expect(slots?.kind === "shape" && slots.outlines.length).toBe(sl.slots.length);
    expect(items.some((it) => it.kind === "text" && it.text === "Round Island")).toBe(true);
    // Everything starts 10 mm in from the corner, nothing overlaps on the bed's front edge.
    const boxes = items.map(itemBox).filter((b): b is [number, number, number, number] => !!b);
    expect(Math.min(...boxes.map((b) => b[0]))).toBeCloseTo(10, 0);
    expect(Math.min(...boxes.map((b) => b[1]))).toBeCloseTo(10, 0);
  });
  it("lifts the low ground with the hills' curve, the highest staying put", () => {
    const flat = makeSlices(grid, area, spec);
    const lifted = makeSlices(grid, area, { ...spec, curve: 0.5 });
    const mean = (sl: typeof flat) => sl.fins.reduce((a, f) => a + f.profile.reduce((b, p) => b + p[1], 0) / f.profile.length, 0) / sl.fins.length;
    expect(mean(lifted)).toBeGreaterThan(mean(flat) + 2);
    expect(Math.abs(lifted.tallest - flat.tallest)).toBeLessThan(2);
  });
});

describe("crossed fins (an egg-crate grid)", () => {
  const s = { ...spec, crossed: true, fins: 20 };
  const sl = makeSlices(grid, area, s);
  const A = sl.fins.filter((f) => f.set === 0);
  const B = sl.fins.filter((f) => f.set === 1);
  const cross = (f: (typeof sl.fins)[number], g: (typeof sl.fins)[number]) => {
    const d1: Pt = [(f.to[0] - f.from[0]) / f.length, (f.to[1] - f.from[1]) / f.length];
    const d2: Pt = [(g.to[0] - g.from[0]) / g.length, (g.to[1] - g.from[1]) / g.length];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    const [dx, dy] = [g.from[0] - f.from[0], g.from[1] - f.from[1]];
    return { t: (dx * d2[1] - dy * d2[0]) / den, u: (dx * d1[1] - dy * d1[0]) / den };
  };
  it("makes a second set square to the first, labelled A… and B…", () => {
    expect(A.length).toBeGreaterThan(15);
    expect(B.length).toBeGreaterThan(15);
    expect(A[0].label.startsWith("A") && B[0].label.startsWith("B")).toBe(true);
    const way = (f: (typeof sl.fins)[number]) => Math.atan2(f.to[1] - f.from[1], f.to[0] - f.from[0]);
    expect(Math.abs(Math.cos(way(A[0]) - way(B[0])))).toBeLessThan(1e-9);
  });
  it("joins every crossing with halving joints that interlock: the A fin solid below the half, the B fin above it", () => {
    let joints = 0;
    for (const f of A)
      for (const g of B) {
        const { t, u } = cross(f, g);
        if (t < 0 || t > f.length || u < 0 || u > g.length) continue;
        joints++;
        // Both fins list it…
        expect(f.crossings.some((x) => Math.abs(x - t) < 1e-6)).toBe(true);
        expect(g.crossings.some((x) => Math.abs(x - u) < 1e-6)).toBe(true);
        // …and between them fill the height there exactly once.
        const inF = (z: number) => pointInPolygon([t, z], f.outline);
        const inG = (z: number) => pointInPolygon([u, z], g.outline);
        // g's top edge exactly at the joint (its profile, read between points).
        const k = g.profile.findIndex((p) => p[0] >= u);
        const [p0, p1] = [g.profile[Math.max(0, k - 1)], g.profile[Math.max(0, k)]];
        const topG = p1[0] === p0[0] ? p1[1] : p0[1] + ((p1[1] - p0[1]) * (u - p0[0])) / (p1[0] - p0[0]);
        for (let z = 0.3; z < topG - 0.3; z += 0.25) expect(inF(z) !== inG(z), `fin ${f.label} × ${g.label} at ${z.toFixed(2)} mm`).toBe(true);
      }
    expect(joints).toBeGreaterThan(100);
  });
  it("stops a fin short of another where they'd meet at its end, and keeps tabs clear of the joints", () => {
    for (const f of sl.fins)
      for (const g of sl.fins) {
        if (f.set === g.set) continue;
        const { t, u } = cross(f, g);
        if (u < -0.01 || u > g.length + 0.01) continue;
        // Where g passes f's line, f either has a joint (well inside) or ends clear of g's face.
        const atEnd = Math.min(Math.abs(t), Math.abs(t - f.length));
        const joint = f.crossings.some((x) => Math.abs(x - t) < 1e-6);
        if (!joint && t > -2 && t < f.length + 2) expect(atEnd, `${f.label} ends ${atEnd} mm from ${g.label}`).toBeGreaterThanOrEqual(s.thickness / 2 + s.fit);
      }
    for (const f of B) for (const c of f.tabs) for (const x of f.crossings) expect(Math.abs(c - x)).toBeGreaterThanOrEqual(s.tab / 2 + (s.thickness + s.fit) / 2 + 1 - 1e-9);
  });
  it("turns a rectangular base: just big enough for the coast and margin, name turned with it, laid square on the bed", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox, itemOutlines } = await import("../src/model/shapes");
    expect(baseTurn(370)).toBeCloseTo(10);
    expect(baseTurn(-190)).toBeCloseTo(170);
    expect(baseTurn(undefined)).toBe(0);
    expect(squareTo(135)).toBeCloseTo(-45);
    expect(squareTo(90)).toBe(0);
    expect(squareTo(30)).toBeCloseTo(30);
    const plain = makeSlices(grid, area, { ...spec, base: "rect", name: "Round Island" });
    // Missing and 0 are the same as before.
    expect(makeSlices(grid, area, { ...spec, base: "rect", name: "Round Island", baseAngle: 0 }).base).toEqual(plain.base);
    for (const turn of [30, -60, 125]) {
      const s = { ...spec, base: "rect" as const, name: "Round Island", baseAngle: turn };
      const sl = makeSlices(grid, area, s);
      const b = sl.base;
      expect(b.kind).toBe("rect");
      if (b.kind !== "rect") continue;
      expect(b.angle).toBeCloseTo(turn);
      // Every coast point inside, at least the margin from each side; the sides touch the margin (tight).
      const corners = rectCorners(b);
      const B = (turn * Math.PI) / 180;
      const [ux, uy, vx, vy] = [Math.cos(B), Math.sin(B), -Math.sin(B), Math.cos(B)];
      const us = corners.map(([x, y]) => x * ux + y * uy);
      const vs = corners.map(([x, y]) => x * vx + y * vy);
      const pts = sl.coastRings.flat();
      const pu = pts.map(([x, y]) => x * ux + y * uy);
      const pv = pts.map(([x, y]) => x * vx + y * vy);
      expect(Math.min(...pu) - Math.min(...us)).toBeCloseTo(s.margin, 6);
      expect(Math.max(...us) - Math.max(...pu)).toBeCloseTo(s.margin, 6);
      expect(Math.max(...vs) - Math.max(...pv)).toBeCloseTo(s.margin, 6);
      // The name's band at the turned bottom, the name turned too and inside the board.
      expect(Math.min(...pv) - Math.min(...vs)).toBeGreaterThan(s.margin + 5);
      expect(sl.name?.angle).toBeCloseTo(turn);
      expect(pointInPolygon(sl.name!.at, corners)).toBe(true);
      // Every slot sits inside the board.
      for (const slot of sl.slots) for (const p of slot) expect(pointInPolygon(p, corners)).toBe(true);
      // On the bed the base is laid square: its box is just w × h, and the slots stay inside it.
      let k = 0;
      const items = sliceItems(sl, s, "Round Island", () => `i${k++}`, 600);
      const board = items.find((it) => it.name.endsWith("— base"))!;
      const box = itemBox(board)!;
      expect(box[2] - box[0]).toBeCloseTo(b.w, 3);
      expect(box[3] - box[1]).toBeCloseTo(b.h, 3);
      const slots = items.find((it) => it.name.endsWith("— slots"))!;
      const sb = itemBox(slots)!;
      expect(sb[0]).toBeGreaterThan(box[0]);
      expect(sb[2]).toBeLessThan(box[2]);
      const name = items.find((it) => it.kind === "text" && it.text === "Round Island");
      expect(name?.kind === "text" && Math.abs(name.angle)).toBeLessThan(1e-6);
      expect(itemOutlines(board).length).toBe(1);
    }
  });
  it("for a listed island: 'main island only' cuts off islets the heights join to it; 'include them' keeps islands but not the mainland", () => {
    // An island (round, middle 20, 20) joined to the mainland (off the east edge) by a strip, a free islet to the north,
    // and an islet to the south joined to it by a thin neck (listed as other land).
    const [nx, ny] = [60, 42];
    const make = () => {
      const g = new Uint8Array(nx * ny);
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const [x, y] = [i + 0.5, j + 0.5];
          const on = Math.hypot(x - 20, y - 20) < 10 || x > 54 || (y > 19 && y < 21 && x > 28) || Math.hypot(x - 20, y - 37) < 2.5 || Math.hypot(x - 20, y - 4) < 2.5 || (x > 19.5 && x < 21 && y > 5 && y < 11);
          g[j * nx + i] = on ? 1 : 0;
        }
      return g;
    };
    const only = { keep: [[20.5, 20.5] as Pt], apart: [[20.5, 4.5] as Pt], reach: 3, apartReach: 3, widest: 6 };
    const count = (g: Uint8Array) => stretches(nx, ny, (c) => g[c] === 1).count;
    const at = (g: Uint8Array, x: number, y: number) => g[Math.floor(y) * nx + Math.floor(x)];
    const biggest = make();
    keepLand(biggest, nx, ny, "biggest", [], only);
    expect(count(biggest)).toBe(1);
    expect([at(biggest, 20, 20), at(biggest, 20, 4), at(biggest, 20, 37), at(biggest, 58, 20)]).toEqual([1, 0, 0, 0]);
    const islands = make();
    const words: string[] = [];
    keepLand(islands, nx, ny, "islands", words, only);
    expect([at(islands, 20, 20), at(islands, 20, 4), at(islands, 20, 37), at(islands, 58, 20)]).toEqual([1, 1, 1, 0]);
    expect(count(islands)).toBe(3);
    expect(words.join(" ")).toMatch(/mainland/);
    const all = make();
    keepLand(all, nx, ny, "all", [], only);
    expect(all).toEqual(make());
  });
});

describe("turning a shape about a point", () => {
  it("turns every point rigidly, for a lopsided shape at any angle", async () => {
    const { makeShape, rotatedItemAbout, itemOutlines } = await import("../src/model/shapes");
    const tri: Pt[] = [[0, 0], [30, 0], [2, 10]];
    const shape = makeShape("t", "t", [{ closed: true, segments: tri.map((p, i) => ({ kind: "line" as const, from: p, to: tri[(i + 1) % 3] })) }]);
    const about: Pt = [50, -20];
    for (const a of [15, 37, -120, 90]) {
      const turned = rotatedItemAbout(shape, a, about);
      const r = (a * Math.PI) / 180;
      const want = tri.map(([x, y]): Pt => [about[0] + (x - about[0]) * Math.cos(r) - (y - about[1]) * Math.sin(r), about[1] + (x - about[0]) * Math.sin(r) + (y - about[1]) * Math.cos(r)]);
      const got = itemOutlines(turned)[0].segments.map((s) => (s as { from: Pt }).from);
      got.forEach((p, i) => {
        expect(p[0]).toBeCloseTo(want[i][0], 6);
        expect(p[1]).toBeCloseTo(want[i][1], 6);
      });
    }
  });
});

describe("choosing islands, lone islands' fins, and the base's details", () => {
  const names = [
    { name: "Little Isle", e: 116500, n: 208300, place: "islet" },
    { name: "Big Isle", e: 109000, n: 208000, place: "island" },
    { name: "Ben Big", e: 109100, n: 208050, place: "peak", ele: 503 },
  ];
  it("lists the islands with their names, and leaves out the ones unticked", () => {
    const s = { ...spec, land: "islands" as const };
    const sl = makeSlices(grid, area, s, null, names);
    expect(sl.islands.map((x) => [x.name, x.main, x.kept])).toEqual([
      ["Big Isle", true, true],
      ["Little Isle", false, true],
    ]);
    expect(sl.coastRings.length).toBe(2);
    const small = sl.islands[1];
    const without = makeSlices(grid, area, { ...s, leaveOut: [small.key] }, null, names);
    expect(without.coastRings.length).toBe(1);
    expect(without.islands[1].kept).toBe(false);
    expect(without.islands[1].why).toBe("chosen");
    // The key stays the same as the settings change.
    expect(makeSlices(grid, area, { ...s, size: 150, fins: 12 }, null, names).islands[1].key).toBe(small.key);
    // Leaving out every island leaves them all (there'd be nothing to make).
    expect(makeSlices(grid, area, { ...s, leaveOut: sl.islands.map((x) => x.key) }, null, names).coastRings.length).toBe(2);
  });
  it("gives an island the fin lines miss a fin of its own", () => {
    for (const fins of [3, 4, 5, 6]) {
      const sl = makeSlices(grid, area, { ...spec, land: "islands", fins }, null, names);
      for (const x of sl.islands) expect(x.fins, `${x.name} with ${fins} fins`).toBeGreaterThan(0);
      for (const f of sl.fins) expect(f.length).toBeGreaterThanOrEqual(9 - 1e-9);
    }
  });
  it("puts the details and a north arrow on a rectangular base, all inside it", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    expect(latLonText(55.5833, -5.2)).toBe("55°35' N  5°12' W");
    expect(latLonText(-0.999, 0.5)).toBe("1°00' S  0°30' E");
    for (const baseAngle of [0, 30]) {
      const s = { ...spec, base: "rect" as const, name: "Big Isle", details: true, baseAngle };
      const sl = makeSlices(grid, area, s, null, names);
      expect(sl.info?.text).toMatch(/Highest point: Ben Big, 503 m/);
      expect(sl.info?.text).toMatch(/Heights ×/);
      expect(sl.compass).not.toBeNull();
      const b = sl.base;
      if (b.kind !== "rect") throw new Error("rect");
      const corners = rectCorners(b);
      for (const p of [sl.info!.at, sl.name!.at, sl.compass!.at]) expect(pointInPolygon(p, corners)).toBe(true);
      // On the bed (laid square), the details, arrow and name sit inside the board and clear of each other.
      let k = 0;
      const items = sliceItems(sl, s, "Big Isle", () => `i${k++}`, 600);
      const box = itemBox(items.find((it) => it.name.endsWith("— base"))!)!;
      const boxes = ["— details", "— name", "— north arrow", "— north"].map((n) => itemBox(items.find((it) => it.name.endsWith(n))!)!);
      for (const q of boxes) {
        expect(q[0]).toBeGreaterThan(box[0]);
        expect(q[2]).toBeLessThan(box[2]);
        expect(q[1]).toBeGreaterThan(box[1]);
      }
      const [details, title, arrow] = boxes;
      expect(details[3]).toBeLessThan(title[1]);
      expect(Math.max(details[2], title[2])).toBeLessThan(arrow[0]);
    }
    // Without the tick, no details (and the base as before).
    const plain = makeSlices(grid, area, { ...spec, base: "rect", name: "Big Isle" }, null, names);
    expect(plain.info).toBeNull();
    expect(plain.compass).toBeNull();
    expect(plain.base).toEqual(makeSlices(grid, area, { ...spec, base: "rect", name: "Big Isle" }).base);
  });
});

describe("Coast & Contour's name, details and logo on the base", () => {
  const read = (id: string) => JSON.parse(fs.readFileSync(new URL(`../public/brand/${id}.json`, import.meta.url), "utf8"));
  it("has artwork for the packaged isles: a 110 mm logo, the name in the logos' capitals and the card's details line", () => {
    const files = fs.readdirSync(new URL("../public/brand/", import.meta.url)).filter((f: string) => f.endsWith(".json"));
    // The owner's 13 isles, and Scotland (made the same way from Shetland's box logo and card).
    expect(files.length).toBe(14);
    expect(files).toContain("scotland.json");
    for (const f of files) {
      const id = f.replace(/\.json$/, "");
      expect(ISLANDS.some((p) => p.id === id), id).toBe(true);
      const a = read(id);
      expect(isBrandArt(a), id).toBe(true);
      const xs = a.logo.loops.flat().map((p: number[]) => p[0]);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(105);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(110.01);
      // COAST & CONTOUR between two rules: wide and low, the island's name under it left out.
      const ys = a.logo.loops.flat().map((p: number[]) => p[1]);
      expect(Math.max(...ys) - Math.min(...ys), id).toBeLessThan(21);
      // The name: one line of capitals at the box's 6.5 mm; the details: one line about 1.6 mm tall as on the card.
      expect(a.name.h, id).toBeGreaterThan(6.4);
      expect(a.name.h, id).toBeLessThan(7);
      expect(a.name.w, id).toBeGreaterThan(30);
      expect(a.info.h, id).toBeLessThan(2.2);
      expect(a.info.w, id).toBeGreaterThan(40);
      // The card's island outline, about 25 mm across at most.
      expect(Math.max(a.outline.w, a.outline.h), id).toBeGreaterThan(17);
      expect(Math.max(a.outline.w, a.outline.h), id).toBeLessThan(30);
    }
    expect(isBrandArt({ logo: { loops: [[[0, 0], [1, "x"]]] }, name: { loops: [] }, info: { loops: [] } })).toBe(false);
    expect(isBrandArt({ logo: { loops: [] }, card: { loops: [] } })).toBe(false);
  });
  it("puts the logo top left as tall as the arrow top right, and the name with the details below it centred under the island", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    const art = read("arran");
    for (const [size, baseAngle] of [[200, 0], [120, 0], [60, 0], [200, 25]] as const) {
      const s = { ...spec, size, base: "rect" as const, name: "Isle of Arran", details: true, brand: true, baseAngle };
      const sl = makeSlices(grid, area, s, null, [], art);
      expect(sl.brand).not.toBeNull();
      expect(sl.name).toBeNull();
      expect(sl.info).toBeNull();
      const b = sl.base;
      if (b.kind !== "rect") throw new Error("rect");
      const corners = rectCorners(b);
      for (const p of [...sl.brand!.logo.flat(), ...sl.brand!.name.flat(), ...sl.brand!.info.flat(), ...sl.brand!.outline.flat(), sl.compass!.at]) expect(pointInPolygon(p, corners)).toBe(true);
      // Laid square on the bed: name above details, centred on the board below the coast; logo top left, arrow top right.
      let k = 0;
      const items = sliceItems(sl, s, "Isle of Arran", () => `i${k++}`, 600);
      expect(items.some((it) => it.name.endsWith("— island card"))).toBe(false);
      const get = (n: string) => itemBox(items.find((it) => it.name.endsWith(n))!)!;
      const [board, name, info, logo, arrow, coastBox, shape] = [get("— base"), get("— island name"), get("— island details"), get("— Coast & Contour logo"), get("— north arrow"), get("— coast"), get("— island outline")];
      // The island's outline in the bottom left corner, clear of the words and below the coast.
      expect(shape[0]).toBeGreaterThan(board[0]);
      expect(shape[1]).toBeGreaterThan(board[1]);
      expect(shape[2]).toBeLessThan(Math.min(name[0], info[0]));
      expect(shape[3]).toBeLessThan(coastBox[1]);
      expect(shape[0] - board[0]).toBeLessThan(10);
      const middle = (r: number[]) => (r[0] + r[2]) / 2;
      for (const r of [name, info]) expect(Math.abs(middle(r) - middle(board))).toBeLessThan(0.5);
      expect(logo[3] - logo[1]).toBeCloseTo(LOGO_HIGH * COMPASS_R, 1);
      expect(name[3] - name[1]).toBeCloseTo(art.name.h * NAME_SCALE, 1);
      // A dash either side of the name: it's wider than the letters by two dashes and their gaps.
      expect(name[2] - name[0]).toBeCloseTo(art.name.w * NAME_SCALE + 2 * (DASH.long + DASH.gap) * art.name.h * NAME_SCALE, 1);
      expect(info[3] - info[1]).toBeCloseTo(art.info.h * INFO_SCALE, 1);
      // The card's lettering with its overlapping strokes joined: the laser's even–odd fill shows every stroke whole.
      if (size === 200 && baseAngle === 0) expect(fillMismatch(sl.brand!.info, sl.brand!.info, 0.02).wrong).toBe(0);
      expect(info[1]).toBeGreaterThan(board[1]);
      expect(info[3]).toBeLessThan(name[1]);
      expect(name[3]).toBeLessThan(coastBox[1]);
      expect(name[0]).toBeGreaterThan(board[0]);
      expect(name[2]).toBeLessThan(board[2]);
      // Top corners: logo left, arrow right, both inside the board and above the coast.
      expect(logo[0]).toBeGreaterThan(board[0]);
      expect(logo[3]).toBeLessThan(board[3]);
      expect(logo[2]).toBeLessThan(arrow[0]);
      expect(arrow[2]).toBeLessThan(board[2]);
      expect(arrow[1]).toBeGreaterThan(name[3]);
      if (baseAngle === 0) {
        // No coast under the logo within 2 mm.
        const lp = sl.brand!.logo.flat();
        const [lx0, lx1, ly0] = [Math.min(...lp.map((p) => p[0])), Math.max(...lp.map((p) => p[0])), Math.min(...lp.map((p) => p[1]))];
        for (const [x, y] of sl.coastRings.flat()) if (x > lx0 - 2 && x < lx1 + 2) expect(y).toBeLessThan(ly0 - 1.9);
      }
    }
    // Without the artwork (an island not in the pack), the details layout as before.
    const plain = makeSlices(grid, area, { ...spec, base: "rect", name: "Isle of Arran", details: true, brand: true }, null, []);
    expect(plain.brand).toBeNull();
    expect(plain.info).not.toBeNull();
  });
});

describe("laying the pieces out on sheets of material", () => {
  it("puts the base on its own sheet and packs every fin onto fin sheets, inside their edges", async () => {
    const { sliceOnSheets, SHEET_EDGE } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    const s = { ...spec, base: "rect" as const, name: "Round Island" };
    const sl = makeSlices(grid, area, s);
    for (const fins of [[600, 300], [300, 200]] as [number, number][]) {
      let k = 0;
      const laid = sliceOnSheets(sl, s, "Round Island", () => `i${k++}`, { base: [600, 300], fins });
      expect(laid.problems).toEqual([]);
      const sheets = laid.items.filter((it) => it.sheet);
      expect(sheets.length).toBe(laid.sheets);
      expect(laid.sheets).toBe(1 + laid.finSheets);
      // Every fin is there once, each piece inside its own sheet's edges and in its group.
      expect(laid.items.filter((it) => it.kind === "shape" && / — fin [^ ]+$/.test(it.name)).length).toBe(sl.fins.length);
      for (const sh of sheets) {
        const sb = itemBox(sh)!;
        const members = laid.items.filter((it) => it.group === sh.group && !it.sheet);
        expect(members.length).toBeGreaterThan(0);
        for (const it of members) {
          const b = itemBox(it)!;
          expect(b[0]).toBeGreaterThanOrEqual(sb[0] + SHEET_EDGE - 0.6);
          expect(b[1]).toBeGreaterThanOrEqual(sb[1] + SHEET_EDGE - 0.6);
          expect(b[2]).toBeLessThanOrEqual(sb[2] - SHEET_EDGE + 0.6);
          expect(b[3]).toBeLessThanOrEqual(sb[3] - SHEET_EDGE + 0.6);
        }
      }
      // The base sheet holds the base and nothing else.
      expect(laid.items.filter((it) => it.group === sheets[0].group && it.name.endsWith("— base")).length).toBe(1);
      expect(laid.items.some((it) => it.group === sheets[0].group && / — fin /.test(it.name))).toBe(false);
    }
    // Smaller fin sheets take more of them.
    let k = 0;
    const big = sliceOnSheets(sl, s, "R", () => `a${k++}`, { base: [600, 300], fins: [600, 300] }).finSheets;
    const small = sliceOnSheets(sl, s, "R", () => `b${k++}`, { base: [600, 300], fins: [250, 150] }).finSheets;
    expect(small).toBeGreaterThan(big);
  });
  it("turns the base when that's what fits, and says when something is too big", async () => {
    const { sliceOnSheets } = await import("../src/model/sliceItems");
    const s = { ...spec, base: "rect" as const, name: "" };
    const sl = makeSlices(grid, area, s);
    const b = sl.base.kind === "rect" ? sl.base : null;
    if (!b) throw new Error("rect");
    let k = 0;
    // A sheet only big enough with the base turned a quarter turn.
    const turned = sliceOnSheets(sl, s, "R", () => `c${k++}`, { base: [b.h + 12, b.w + 12], fins: [600, 300] });
    expect(turned.problems).toEqual([]);
    const small = sliceOnSheets(sl, s, "R", () => `d${k++}`, { base: [100, 100], fins: [60, 60] });
    expect(small.problems.some((p) => /bigger than the base sheet/.test(p))).toBe(true);
    expect(small.problems.some((p) => /too long for a 60 × 60 mm sheet/.test(p))).toBe(true);
  });
  it("never cuts a sheet's outline, and exports a sheet's pieces where they sit on it", async () => {
    const { sliceOnSheets } = await import("../src/model/sliceItems");
    const { makeSheet, laserPaths } = await import("../src/laser/sheet");
    const { itemBox } = await import("../src/model/shapes");
    const { newDocument, parseDocument, serializeDocument } = await import("../src/model/document");
    const s = { ...spec, base: "rect" as const, name: "" };
    const sl = makeSlices(grid, area, s);
    let k = 0;
    const laid = sliceOnSheets(sl, s, "R", () => `e${k++}`, { base: [600, 300], fins: [400, 250] });
    const sheet2 = laid.items.filter((it) => it.sheet)[1];
    const onIt = laid.items.filter((it) => it.group === sheet2.group);
    expect(laserPaths([sheet2])).toEqual([]);
    const doc = { ...newDocument(), items: laid.items };
    const out = makeSheet(doc, { items: onIt, sheetBox: itemBox(sheet2)! });
    expect(out.size[0]).toBeCloseTo(400, 6);
    expect(out.size[1]).toBeCloseTo(250, 6);
    // Saved and opened again, the sheet is still a sheet.
    const back = parseDocument(JSON.parse(serializeDocument(doc)));
    expect(back!.items.filter((it) => it.sheet).length).toBe(laid.sheets);
  });
});

import { fitsWrongly } from "../src/terrain/finKeys";

describe("keyed tabs on a real board", () => {
  for (const crossed of [false, true]) {
    it(`makes each fin fit only its own slots, the right way round (${crossed ? "crossed" : "one set"}), so they need no numbers`, async () => {
      const s = { ...spec, keyed: true, crossed, numbers: false };
      const sl = makeSlices(grid, area, s);
      const fit = s.fit;
      // The slots as cut in the base, sorted into rows along each fin's line (worked out from the shapes alone).
      const rows = new Map<string, { x: number; v: number }[]>();
      const lineOf = (f: (typeof sl.fins)[number]) => {
        const L = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
        const dir: Pt = [(f.to[0] - f.from[0]) / L, (f.to[1] - f.from[1]) / L];
        return { dir, key: `${f.set}:${f.number}` };
      };
      for (const slot of sl.slots) {
        const c: Pt = [slot.reduce((a, p) => a + p[0], 0) / 4, slot.reduce((a, p) => a + p[1], 0) / 4];
        const f = sl.fins.find((g) => {
          const { dir } = lineOf(g);
          const off = (c[0] - g.from[0]) * -dir[1] + (c[1] - g.from[1]) * dir[0];
          const along = (c[0] - g.from[0]) * dir[0] + (c[1] - g.from[1]) * dir[1];
          return Math.abs(off) < 0.01 && along > 0 && along < g.length;
        })!;
        const { dir, key } = lineOf(f);
        const lens = [0, 1, 2, 3].map((k) => {
          const [p, q] = [slot[k], slot[(k + 1) % 4]];
          return Math.abs((q[0] - p[0]) * dir[0] + (q[1] - p[1]) * dir[1]);
        });
        rows.set(key, [...(rows.get(key) ?? []), { x: c[0] * dir[0] + c[1] * dir[1], v: Math.max(...lens) - fit }]);
      }
      let keyed = 0;
      for (const f of sl.fins) {
        // The fin's tabs as cut: matching its slots' sizes.
        expect(f.tabWidths.length).toBe(f.tabs.length);
        if (!f.keyed) continue;
        keyed++;
        const { dir, key } = lineOf(f);
        const tabs = f.tabs.map((c, k) => ({ c, w: f.tabWidths[k] }));
        const home = f.from[0] * dir[0] + f.from[1] * dir[1];
        for (const [line, row] of rows) {
          if (crossed || keyed > 6) {
            // The exact check (tested against brute force in tests/finKeys); brute force for the first few only, as all of
            // them would take minutes.
            expect(fitsWrongly(tabs, f.length, row, fit, line === key ? home : null), `fin ${f.label} into row ${line}`).toBe(false);
            continue;
          }
          const turnedToo = (shift: number, turned: boolean) =>
            tabs.every((t) => {
              const c = shift + (turned ? f.length - t.c : t.c);
              return row.some((m) => c - t.w / 2 >= m.x - (m.v + fit + 0.4) / 2 - 1e-6 && c + t.w / 2 <= m.x + (m.v + fit + 0.4) / 2 + 1e-6);
            });
          const xs = row.map((m) => m.x);
          for (const turned of [false, true])
            for (let shift = Math.min(...xs) - f.length - 10; shift <= Math.max(...xs) + 10; shift += 0.1) {
              if (!turned && line === key && Math.abs(shift - home) <= fit + 0.4) continue;
              expect(turnedToo(shift, turned), `fin ${f.label} into row ${line}${turned ? " turned round" : ""} at ${shift.toFixed(2)}`).toBe(false);
            }
        }
      }
      // Every fin with room for two tabs of the usual sizes is keyed, on this round (symmetrical, so hard) island; the
      // rest — slivers with room for one tab, and crossed fins whose foot is all joints — keep their numbers.
      for (const f of sl.fins) if (!f.keyed) expect(f.tabs.length < 2 || f.length < 30, `fin ${f.label} (${f.length.toFixed(0)} mm, ${f.tabs.length} tabs)`).toBe(true);
      expect(keyed).toBeGreaterThan(crossed ? 25 : 30);
      const { sliceItems } = await import("../src/model/sliceItems");
      let k = 0;
      const items = sliceItems(sl, s, "Round Isle", () => `i${k++}`, 600);
      const numbered = items.filter((it) => / — fin \S+ number$/.test(it.name)).length;
      const unkeyed = sl.fins.filter((f) => !f.keyed);
      expect(numbered).toBeLessThanOrEqual(unkeyed.length);
      expect(sl.labels.length).toBe(unkeyed.length);

    });
  }
});

describe("numbers out of sight", () => {
  for (const [crossed, keyed] of [[false, false], [false, true], [true, true]] as const)
    it(`puts the base's numbers inside the island under their fins, and the fins' on their tabs (${crossed ? "crossed" : "one set"}${keyed ? ", keyed" : ""})`, async () => {
      const s = { ...spec, crossed, keyed, numbers: true };
      const sl = makeSlices(grid, area, s);
      expect(sl.labels.length).toBe(keyed ? sl.fins.filter((f) => !f.keyed).length : sl.fins.length);
      for (const l of sl.labels) {
        const f = sl.fins.find((g) => g.label === l.text)!;
        // Inside the coast, on the fin's own line (or, for a sliver with no room, just beside it), not over a slot, and
        // no taller than the fin is thick.
        expect(sl.coastRings.some((r) => pointInPolygon(l.at, r)), `number ${l.text} outside the island`).toBe(true);
        const L = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
        const dir: Pt = [(f.to[0] - f.from[0]) / L, (f.to[1] - f.from[1]) / L];
        const along = (l.at[0] - f.from[0]) * dir[0] + (l.at[1] - f.from[1]) * dir[1];
        const off = (l.at[0] - f.from[0]) * -dir[1] + (l.at[1] - f.from[1]) * dir[0];
        const beside = Math.abs(off) > 1e-6;
        if (beside) expect(Math.abs(off), `number ${l.text} off its fin`).toBeCloseTo(s.thickness / 2 + l.size / 2 + 0.6, 6);
        expect(along).toBeGreaterThan(1);
        expect(along).toBeLessThan(f.length - 1);
        expect(l.size).toBeLessThanOrEqual(s.thickness);
        const half = (l.text.length * l.size * 0.72 + 1) / 2;
        if (!beside) for (const [k, c] of f.tabs.entries()) expect(Math.abs(c - along) >= f.tabWidths[k] / 2 + half - 1e-6, `number ${l.text} over a slot`).toBe(true);
      }
      const { sliceItems } = await import("../src/model/sliceItems");
      const { itemBox } = await import("../src/model/shapes");
      let k = 0;
      const items = sliceItems(sl, s, "Round Isle", () => `i${k++}`, 600);
      for (const f of sl.fins) {
        const num = items.find((it) => it.name.endsWith(`— fin ${f.label} number`));
        if (!num || !f.tabs.some((_, j) => f.tabWidths[j] >= 7)) continue;
        // On a tab: wholly below the base's top (y < 0 in the fin's own drawing, before it's laid out) — compare with
        // the fin's outline laid out beside it: the number's top is below the fin's foot line.
        const fin = items.find((it) => it.name.endsWith(`— fin ${f.label}`))!;
        const [nb, fb] = [itemBox(num)!, itemBox(fin)!];
        expect(nb[3], `fin ${f.label}'s number`).toBeLessThan(fb[1] + s.thickness);
      }
    });
});

describe("the alignment line", () => {
  for (const crossed of [false, true])
    it(`crosses every fin once, at a tick off its middle and clear of its slots, inside the island (${crossed ? "crossed" : "one set"})`, async () => {
      const s = { ...spec, crossed, alignLine: true, keyed: false, numbers: false };
      const sl = makeSlices(grid, area, s);
      expect(sl.alignLines.length).toBeGreaterThan(0);
      const segs = sl.alignLines.flatMap((r) => r.slice(1).map((q, i) => [r[i], q] as [Pt, Pt]));
      for (const f of sl.fins) {
        expect(f.mark, `fin ${f.label}`).toBeDefined();
        const m = f.mark!;
        // Off its middle, the same way for every fin of a set, so the tick says which way round it goes.
        const share = m / f.length;
        if ((f.set ?? 0) === 0) expect(share).toBeLessThan(0.45);
        else expect(share).toBeGreaterThan(0.55);
        // Clear of its slots wherever the fin has room for that (a sliver may be all tab and joint).
        const room = (x: number) => x > 1 && x < f.length - 1 && f.tabs.every((c, k) => Math.abs(c - x) >= f.tabWidths[k] / 2 + 1.5) && f.crossings.every((c) => Math.abs(c - x) >= s.thickness / 2 + 1.5);
        const anyRoom = Array.from({ length: Math.ceil(f.length * 4) }, (_, i) => i / 4).some(room);
        if (anyRoom) expect(room(m), `fin ${f.label}'s tick over a slot`).toBe(true);
        // The line passes through the fin's tick.
        const dir: Pt = [(f.to[0] - f.from[0]) / f.length, (f.to[1] - f.from[1]) / f.length];
        const p: Pt = [f.from[0] + dir[0] * m, f.from[1] + dir[1] * m];
        const near = Math.min(
          ...segs.map(([a, b]) => {
            const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
            const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
          }),
        );
        // (A row's longest fin is on the line; its other fins have a dash across them there.)
        if (sl.fins.filter((g) => (g.set ?? 0) === (f.set ?? 0)).length > 1) expect(near, `fin ${f.label}'s tick`).toBeLessThan(1e-6);
      }
      // Every bit of the line is inside the island.
      for (const [a, b] of segs) expect(sl.coastRings.some((r) => pointInPolygon([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r))).toBe(true);
      const { sliceItems } = await import("../src/model/sliceItems");
      let k = 0;
      const items = sliceItems(sl, s, "Round Isle", () => `i${k++}`, 600);
      expect(items.filter((it) => it.name.endsWith("— alignment line") && it.op === "score").length).toBe(1);
      expect(items.filter((it) => / tick$/.test(it.name) && it.op === "score").length).toBe(sl.fins.length);
      expect(items.some((it) => /number/.test(it.name))).toBe(false);
    });
});

describe("a base of its own thickness", () => {
  it("makes the tabs reach just through a thicker base, the slots still the fins' width", async () => {
    const thin = makeSlices(grid, area, { ...spec, thickness: 3 });
    const s = { ...spec, thickness: 3, baseThickness: 6, numbers: true };
    const sl = makeSlices(grid, area, s);
    for (const f of sl.fins) {
      const lowest = Math.min(...f.outline.map((p) => p[1]));
      if (f.tabs.length) expect(lowest, `fin ${f.label}`).toBeCloseTo(-6, 9);
    }
    // The base and its slots are just as with a 3 mm base: only the tabs got longer.
    expect(sl.slots).toEqual(thin.slots);
    expect(sl.base).toEqual(thin.base);
    // A fin's number on a tab sits below the base's top, within the deeper tab.
    const { sliceItems } = await import("../src/model/sliceItems");
    const { itemBox } = await import("../src/model/shapes");
    let k = 0;
    const items = sliceItems(sl, s, "Round Isle", () => `i${k++}`, 600);
    let onTabs = 0;
    for (const f of sl.fins) {
      const num = items.find((it) => it.name.endsWith(`— fin ${f.label} number`));
      const fin = items.find((it) => it.name.endsWith(`— fin ${f.label}`));
      if (!num || !fin || !f.tabWidths.some((w) => w >= 7)) continue;
      onTabs++;
      const [nb, fb] = [itemBox(num)!, itemBox(fin)!];
      // Between the tab's bottom (the fin's lowest point) and the base's top, 6 mm above it.
      expect(nb[1]).toBeGreaterThan(fb[1]);
      expect(nb[3]).toBeLessThan(fb[1] + 6);
    }
    expect(onTabs).toBeGreaterThan(0);
    // Missing = the fins' thickness, as before.
    expect(makeSlices(grid, area, { ...spec, thickness: 3 }).fins[0].outline).toEqual(thin.fins[0].outline);
    expect(sliceProblems({ ...spec, baseThickness: 40 }).some((p) => /base's thickness/.test(p))).toBe(true);
  });
});

describe("a build guide instead of numbers on the base", () => {
  it("leaves the base clean but keeps the fins' numbers, and the guide places every numbered fin", async () => {
    const { sliceItems } = await import("../src/model/sliceItems");
    const { buildGuide, GUIDE_NUMBER } = await import("../src/model/sliceGuide");
    const s = { ...spec, numbers: true, keyed: false, alignLine: false };
    const sl = makeSlices(grid, area, s);
    expect(sl.labels.length).toBeGreaterThan(20);
    let k = 0;
    const plain = sliceItems(sl, s, "Round Island", () => `i${k++}`, 600);
    const clean = sliceItems(sl, { ...s, guide: true }, "Round Island", () => `j${k++}`, 600);
    const baseNumbers = (items: typeof plain) => items.filter((i) => / — number /.test(i.name)).length;
    const finNumbers = (items: typeof plain) => items.filter((i) => / — fin .* number$/.test(i.name)).length;
    expect(baseNumbers(plain)).toBe(sl.labels.length);
    expect(baseNumbers(clean)).toBe(0);
    expect(finNumbers(clean)).toBe(finNumbers(plain));
    expect(finNumbers(clean)).toBeGreaterThan(0);
    const guide = buildGuide(sl, s, "Round Island")!;
    expect(guide.numbers).toBe(sl.labels.length);
    // Every number is in the guide, big enough to read, and the base and slots are drawn.
    for (const l of sl.labels) expect(guide.svg).toContain(`>${l.text}</text>`);
    expect(guide.svg).toContain(`font-size="${GUIDE_NUMBER}"`);
    expect((guide.svg.match(/<line /g) ?? []).length).toBe(sl.labels.length);
    expect(guide.svg).toMatch(/^<svg [^>]*width="[\d.]+mm" height="[\d.]+mm"/);
    expect(guide.width).toBeGreaterThan(spec.size);
  });
  it("has nothing to show when no fin is numbered", async () => {
    const { buildGuide } = await import("../src/model/sliceGuide");
    const s = { ...spec, numbers: false, keyed: false, alignLine: true };
    expect(buildGuide(makeSlices(grid, area, s), s, "Round Island")).toBeNull();
  });
});

describe("Scotland", () => {
  it("stops at the English border and leaves the north of Ireland out", async () => {
    const { latLonToGrid } = await import("../src/terrain/osGrid");
    const { leaveOutLand, onlyCells } = await import("../src/terrain/islandLand");
    const sc = ISLANDS.find((i) => i.id === "scotland")!;
    const cell = 500;
    const only = onlyCells(sc.only!, sc.sw, cell);
    const nx = Math.ceil(sc.width / cell);
    const ny = Math.ceil(sc.height / cell);
    const kept = (lat: number, lon: number) => {
      const g = latLonToGrid({ lat, lon });
      const [i, j] = [Math.floor((g.e - sc.sw.e) / cell), Math.floor((g.n - sc.sw.n) / cell)];
      const land = new Uint8Array(nx * ny);
      land[j * nx + i] = 1;
      leaveOutLand(land, nx, ny, only.leaveOut!);
      return land[j * nx + i] === 1;
    };
    // Scottish towns either side of the border, the far islands, and Galloway and Kintyre near Ireland.
    for (const [la, lo] of [[54.988, -3.26], [54.995, -3.065], [55.18, -2.81], [55.477, -2.555], [55.648, -2.255], [55.871, -2.09], [54.636, -4.857], [55.29, -5.8], [57.81, -8.58], [60.85, -0.88], [59.53, -1.63]])
      expect(kept(la, lo), `${la}, ${lo}`).toBe(true);
    // English towns (Bowness-on-Solway, Carlisle, Kielder, Wooler, Berwick) and Ireland (Rathlin, Larne, Malin Head).
    for (const [la, lo] of [[54.953, -3.215], [54.893, -2.933], [55.233, -2.583], [55.546, -2.016], [55.771, -2.003], [55.29, -6.2], [54.85, -5.82], [55.38, -7.37]])
      expect(kept(la, lo), `${la}, ${lo}`).toBe(false);
  });
  it("keeps the mainland and its islands but not land beyond the outlines", () => {
    // A strip of land along the bottom of a small grid, crossed by an outline: what's inside goes, the rest stays.
    const [nx, ny] = [20, 10];
    const land = new Uint8Array(nx * ny).fill(1);
    const warnings: string[] = [];
    keepLand(land, nx, ny, "all", warnings, { keep: [], apart: [], reach: 1, widest: 1, leaveOut: [[[0, 0], [10, 0], [10, 10], [0, 10]]] });
    expect(land.reduce((a, b) => a + b, 0)).toBe(10 * ny);
    expect(land[0]).toBe(0);
    expect(land[nx - 1]).toBe(1);
  });
});

describe("fins with even gaps", () => {
  it("puts a fin every two thicknesses, as many as fit, the gaps as wide as the fins", () => {
    for (const [thickness, angle] of [[3, 0], [4, 90], [6, 45]] as const) {
      const s = { ...SLICE_DEFAULTS, thickness, angle, evenGaps: true, fins: 7 };
      const sl = makeSlices(grid, area, s);
      // Each fin's line, as a distance across the fins' way.
      const A = (angle * Math.PI) / 180;
      const across = (p: Pt) => -p[0] * Math.sin(A) + p[1] * Math.cos(A);
      const rows = [...new Set(sl.fins.map((f) => Math.round(across(f.from) * 1000) / 1000))].sort((a, b) => a - b);
      expect(rows.length, `${thickness} mm`).toBeGreaterThan(7);
      for (let i = 1; i < rows.length; i++) {
        const steps = (rows[i] - rows[i - 1]) / (2 * thickness);
        expect(Math.abs(steps - Math.round(steps)), `${thickness} mm`).toBeLessThan(0.002);
      }
      expect(sl.spacing).toBeCloseTo(2 * thickness, 6);
      // Thicker material: fewer fins.
      if (thickness === 3) expect(sliceProblems(s)).toEqual([]);
    }
    const thin = makeSlices(grid, area, { ...SLICE_DEFAULTS, thickness: 3, evenGaps: true });
    const thick = makeSlices(grid, area, { ...SLICE_DEFAULTS, thickness: 6, evenGaps: true });
    expect(thick.fins.length).toBeLessThan(thin.fins.length);
  });

  it("moves the fins sideways by the shift, keeping the pitch and adding any that then fit", () => {
    const rowsOf = (shift: number) => {
      const sl = makeSlices(grid, area, { ...SLICE_DEFAULTS, thickness: 3, angle: 0, evenGaps: true, shift });
      return [...new Set(sl.fins.map((f) => Math.round(f.from[1] * 1000) / 1000))].sort((a, b) => a - b);
    };
    const centred = rowsOf(0);
    expect(rowsOf(0)).toEqual(centred);
    for (const shift of [1.2, -2.5, 3]) {
      const moved = rowsOf(shift);
      // Every fin is `shift` (to within whole pitches) from a centred one.
      for (const r of moved) {
        const k = (r - centred[0] - shift) / 6;
        expect(Math.abs(k - Math.round(k)), `shift ${shift}`).toBeLessThan(0.002);
      }
      expect(Math.abs(moved.length - centred.length), `shift ${shift}`).toBeLessThanOrEqual(1);
    }
    // No shift is the same as before shifts existed.
    const plain = makeSlices(grid, area, { ...SLICE_DEFAULTS, evenGaps: true });
    expect(JSON.stringify(makeSlices(grid, area, { ...SLICE_DEFAULTS, evenGaps: true, shift: 0 }))).toBe(JSON.stringify(plain));
  });

  it("leaves the old way exactly as it was when not asked for", () => {
    const a = makeSlices(grid, area, { ...SLICE_DEFAULTS });
    const b = makeSlices(grid, area, { ...SLICE_DEFAULTS, evenGaps: false });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});
