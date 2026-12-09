/**
 * Coast & Contour's lettering engraved whole (geometry/artFill.ts): the brand files' letters are strokes that overlap
 * (as fonts draw them, filled nonzero), and the laser fills engraving even–odd — which left notches where the strokes
 * of the Isle of Man base's "4.5° W · SNAEFELL" crossed. Every isle's name, details, logo and outline, and a whole base
 * through the real export path, are checked on a fine grid: no point inside a stroke left out, no hole filled.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nonzeroFill, positiveFill, signedArea } from "../src/geometry/boolean";
import { filledArt, filledLoops } from "../src/geometry/artFill";
import { pathPoints, type Pt } from "../src/geometry/segments";
import { itemOutlines } from "../src/model/shapes";
import type { Item } from "../src/model/types";
import { laserSvg } from "../src/laser/files";
import { makeSheet } from "../src/laser/sheet";
import { newDocument } from "../src/model/document";
import { CARD_DETAILS } from "../src/model/cardDetails";
import { puzzleBaseItems, PUZZLE_BASE_DEFAULTS } from "../src/model/puzzleBase";
import { fillMismatch } from "./support/fillRaster";

const ids = Object.keys(CARD_DETAILS);
const read = (id: string) => JSON.parse(readFileSync(`public/brand/${id}.json`, "utf8"));

describe("Coast & Contour's lettering, engraved whole", () => {
  it("has a brand file for each of the 14 isles", () => {
    expect(ids.length).toBe(14);
    expect(readdirSync("public/brand").filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", "")).sort()).toEqual([...ids].sort());
  });

  it("finds the overlaps the report was about: the cards' details lines are strokes laid over each other", () => {
    const man = read("man").info.loops as Pt[][];
    // As drawn, even–odd leaves gaps where strokes meet (the 4's stem over its triangle, the E's bars, the A's bar).
    expect(fillMismatch(man, man, 0.01).wrong).toBeGreaterThan(1000);
  });

  it("fills every isle's name, details line, logo and outline as the artwork shows them", () => {
    for (const id of ids) {
      const art = read(id);
      for (const part of ["name", "info", "logo", "outline"]) {
        const loops = art[part].loops as Pt[][];
        const step = part === "logo" || part === "outline" ? 0.05 : 0.01;
        const { inside, wrong } = fillMismatch(loops, filledLoops(loops), step);
        expect(inside, `${id} ${part}`).toBeGreaterThan(1000);
        expect(wrong, `${id} ${part}`).toBe(0);
        // Its box is unchanged, so placing it is too.
        const f = filledArt(art[part]);
        const box = (ls: Pt[][]) => [Math.min(...ls.flat().map((p) => p[0])), Math.max(...ls.flat().map((p) => p[0])), Math.min(...ls.flat().map((p) => p[1])), Math.max(...ls.flat().map((p) => p[1]))];
        box(f.loops).forEach((v, i) => expect(v, `${id} ${part}`).toBeCloseTo(box(loops)[i], 6));
      }
    }
  });

  it("keeps true holes: the inside of the A, the 4, the 6, the 0 and the degree sign", () => {
    const man = read("man").info.loops as Pt[][];
    const filled = filledLoops(man);
    // Holes run the other way round from the letters they're in (outsides anticlockwise, holes clockwise).
    const holes = filled.filter((r) => signedArea(r) < 0);
    expect(holes.length).toBe(4); // the two degree signs, the A and the 6 (the cards' 4s are open at the top)
    expect(filled.filter((r) => signedArea(r) > 0).length).toBe(filled.length - holes.length);
  });

  it("works out the nonzero fill as fonts do: strokes either way round, overlapping or crossing themselves", () => {
    const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    const cw = (r: Pt[]) => [...r].reverse();
    // An upright and a bar over it, both clockwise (as the cards' E): one outline.
    const e = nonzeroFill([cw([[0, 0], [1, 0], [1, 5], [0, 5]]), cw([[0, 2], [3, 2], [3, 3], [0, 3]])]);
    expect(e.length).toBe(1);
    expect(Math.abs(signedArea(e[0]))).toBeCloseTo(5 + 2, 9);
    // A ring with its hole the other way round stays a ring.
    const ring = nonzeroFill([sq(0, 0, 4), cw(sq(1, 1, 2))]);
    expect(ring.length).toBe(2);
    expect(ring.reduce((a, r) => a + signedArea(r), 0)).toBeCloseTo(12, 9);
    // positiveFill is as it was.
    expect(positiveFill([cw(sq(0, 0, 2))]).length).toBe(0);
    expect(positiveFill([sq(0, 0, 2)]).length).toBe(1);
  });

  it("exports the Isle of Man base with every letter whole, as the artwork and the words show them", () => {
    const flat = (it: Item) => itemOutlines(it).map((o) => pathPoints(o.segments, true, 0.002) as Pt[]);
    const boxOf = (ls: Pt[][]) => [Math.min(...ls.flat().map((p) => p[0])), Math.min(...ls.flat().map((p) => p[1])), Math.max(...ls.flat().map((p) => p[0])), Math.max(...ls.flat().map((p) => p[1]))];
    // The raw artwork (as its own files fill it, nonzero) laid over the box it was placed in.
    const over = (raw: Pt[][], box: number[]) => {
      const r = boxOf(raw);
      const k = (box[3] - box[1]) / (r[3] - r[1]);
      return raw.map((l) => l.map(([x, y]): Pt => [box[0] + (x - r[0]) * k, box[1] + (y - r[1]) * k]));
    };
    for (const id of ["man", "arran", "jura", "mull", "scotland"]) {
      const art = read(id);
      let n = 0;
      const items = puzzleBaseItems({ ...PUZZLE_BASE_DEFAULTS, width: 160, height: 120, name: id, details: CARD_DETAILS[id] }, { logo: art.logo, name: art.name }, () => `${id}${n++}`);
      const engravedItems = items.filter((it) => it.op === "engrave");
      // What the engraving should show.
      const wanted: Pt[][] = [];
      for (const it of engravedItems) {
        const loops = flat(it);
        if (it.name.endsWith("— name")) {
          const letters = loops.slice(0, -2);
          wanted.push(...over(art.name.loops, boxOf(letters)), ...loops.slice(-2));
        } else if (it.name.endsWith("Coast & Contour logo")) wanted.push(...over(art.logo.loops, boxOf(loops)));
        else wanted.push(...loops);
      }
      // What the laser gets: the sheet's engraving, filled even–odd, as the SVG and DXF write it.
      const sheet = makeSheet({ ...newDocument(id), items: engravedItems }, { wholeBed: true });
      const engraved = sheet.paths.filter((p) => p.layer === "engrave" && p.closed).map((p) => pathPoints(p.segments, true, 0.002) as Pt[]);
      const { inside, wrong } = fillMismatch(wanted, engraved, 0.02);
      expect(inside, id).toBeGreaterThan(20000);
      // A few samples right on an edge may differ (the artwork's curves are joined as straight pieces).
      expect(wrong / inside, id).toBeLessThan(0.0005);
      expect(laserSvg(sheet)).toMatch(/fill-rule="evenodd"/);
    }
  });
});
