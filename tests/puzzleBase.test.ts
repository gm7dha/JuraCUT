/**
 * A base for a printed puzzle (model/puzzleBase.ts): a frame board with the puzzle's rectangle cut through it (notches to
 * lift it out), the engraving in a strip under it, a backing board; JuraCAD's parcel read (link/juraLink.ts).
 */
import { describe, expect, it } from "vitest";
import { boardSize, frameNote, LEAST_ROOM, MOST_ROOM, NOTCH_R, readRoom, puzzleBaseItems, puzzleBaseProblems, PUSHED_CLEARANCE, PUZZLE_BASE_DEFAULTS, sizeFromSent, STRIP, windowOutline, windowSize, wordsFit, type PuzzleBaseSpec } from "../src/model/puzzleBase";
import { itemBox, itemOutlines } from "../src/model/shapes";
import { puzzleBaseText, readMessage, readPuzzleBase } from "../src/link/juraLink";

const SPEC: PuzzleBaseSpec = { ...PUZZLE_BASE_DEFAULTS, width: 168.5, height: 246, name: "Scotland", details: "56°49' N  4°12' W · Highest point 1,345 m · Scale 1:2,800,000" };
const ids = () => {
  let n = 0;
  return () => `i${n++}`;
};

describe("a base for a printed puzzle", () => {
  it("starts with a 3 mm frame on a 3 mm backing", () => {
    expect(PUZZLE_BASE_DEFAULTS.frame).toBe(3);
    expect(PUZZLE_BASE_DEFAULTS.backing).toBe(3);
    expect(puzzleBaseProblems(SPEC)).toEqual([]);
  });

  it("cuts a window the puzzle's size plus the room each side, in a frame that leaves the margin and the strip", () => {
    const [ww, wh] = windowSize(SPEC);
    expect(ww).toBeCloseTo(168.5 + 2 * SPEC.clearance, 9);
    expect(wh).toBeCloseTo(246 + 2 * SPEC.clearance, 9);
    expect(boardSize(SPEC)).toEqual([ww + 2 * SPEC.margin, wh + 2 * SPEC.margin + STRIP]);
    expect(boardSize({ ...SPEC, engrave: false })).toEqual([ww + 2 * SPEC.margin, wh + 2 * SPEC.margin]);
    const items = puzzleBaseItems(SPEC, null, ids());
    const window = items.find((it) => it.name.includes("window"))!;
    expect(window.op).toBe("cut");
    const b = itemBox(window)!;
    // The notches reach out of the window's sides; up and down it's the window exactly.
    expect(b[1]).toBeCloseTo(SPEC.margin + STRIP, 6);
    expect(b[3] - b[1]).toBeCloseTo(wh, 6);
    expect(b[2] - b[0]).toBeCloseTo(ww + 2 * NOTCH_R, 6);
    const flat = puzzleBaseItems({ ...SPEC, notches: false }, null, ids()).find((it) => it.name.includes("window"))!;
    const fb = itemBox(flat)!;
    expect(fb[2] - fb[0]).toBeCloseTo(ww, 6);
  });

  it("makes the window one closed outline, notches and all", () => {
    const o = windowOutline(0, 0, 100, 80, true);
    expect(o.closed).toBe(true);
    for (let i = 0; i < o.segments.length; i++) {
      const a = o.segments[i] as { to: [number, number] };
      const b = o.segments[(i + 1) % o.segments.length] as { from: [number, number] };
      expect(a.to).toEqual(b.from);
    }
  });

  it("groups the frame and the backing apart, the backing the same size and only when asked", () => {
    const items = puzzleBaseItems(SPEC, null, ids());
    const groups = [...new Set(items.map((it) => it.group))];
    expect(groups.length).toBe(2);
    const backing = items.filter((it) => it.group === groups[1]);
    expect(backing.length).toBe(1);
    const [W, H] = boardSize(SPEC);
    const bb = itemBox(backing[0])!;
    expect([bb[2] - bb[0], bb[3] - bb[1]].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([W, H]);
    expect(bb[1]).toBeGreaterThan(H);
    expect(new Set(puzzleBaseItems({ ...SPEC, backing: 0 }, null, ids()).map((it) => it.group)).size).toBe(1);
  });

  it("engraves the name with dashes, the details and the north arrow under the window, clear of it", () => {
    const items = puzzleBaseItems(SPEC, null, ids());
    const engraved = items.filter((it) => it.op === "engrave");
    expect(engraved.map((it) => it.name.replace("Scotland — ", "")).sort()).toEqual(["details", "name", "name dashes", "north", "north arrow"]);
    const name = engraved.find((it) => it.name.endsWith("name"));
    expect(name && name.kind === "text" && name.text).toBe("SCOTLAND");
    for (const it of engraved.filter((x) => x.kind === "shape")) expect(itemBox(it)![3]).toBeLessThan(SPEC.margin + STRIP);
    // With Coast & Contour's logo and the isle's own name artwork.
    const square = (x: number, y: number) => [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as [number, number][];
    const art = { logo: { w: 10, h: 5, loops: [square(0, 0), square(5, 2)] }, name: { w: 30, h: 6.5, loops: [square(0, 0), square(20, 5.5)] } };
    const branded = puzzleBaseItems(SPEC, art, ids()).filter((it) => it.op === "engrave");
    expect(branded.some((it) => it.name.endsWith("Coast & Contour logo"))).toBe(true);
    expect(branded.some((it) => it.kind === "text" && it.name.endsWith("name"))).toBe(false);
    const nameArt = branded.find((it) => it.name.endsWith("— name"))!;
    expect(itemOutlines(nameArt).length).toBe(4);
    expect(puzzleBaseItems({ ...SPEC, engrave: false }, art, ids()).some((it) => it.op === "engrave")).toBe(false);
  });

  it("says when the frame doesn't match the puzzle's sea", () => {
    expect(frameNote(3, 3)).toBeNull();
    expect(frameNote(3.05, 3)).toBeNull();
    expect(frameNote(6, 3)).toMatch(/3 mm below/);
    expect(frameNote(3, 4.2)).toMatch(/1.2 mm above/);
    expect(frameNote(3, undefined)).toMatch(/Sit in a base/);
  });

  it("asks for sizes within reason and room for the notches and the words", () => {
    expect(puzzleBaseProblems({ ...SPEC, width: 5 })[0]).toMatch(/between 20 and 1000/);
    expect(puzzleBaseProblems({ ...SPEC, margin: 8 }).some((p) => /Finger notches/.test(p))).toBe(true);
    expect(puzzleBaseProblems({ ...SPEC, margin: 8, notches: false })).toEqual([]);
    expect(wordsFit(SPEC, false)).toEqual([]);
    expect(wordsFit({ ...SPEC, width: 40 }, true).length).toBe(2);
  });

  it("is filled in from JuraCAD's parcel", () => {
    const text = puzzleBaseText({ width: 168.5, height: 246, seaTop: 3, name: "Scotland", islandId: "scotland" });
    expect(readPuzzleBase(text)).toEqual({ width: 168.5, height: 246, seaTop: 3, name: "Scotland", islandId: "scotland" });
    const m = readMessage({ type: "parcel", tab: "t", parcel: { id: "p", from: "juracad", to: "juracut", name: "Scotland", kind: "puzzle-base", content: text } });
    expect(m?.type).toBe("parcel");
    expect(readMessage({ type: "parcel", tab: "t", parcel: { id: "p", from: "juracad", to: "juracut", name: "x", kind: "zip", content: "" } })).toBeNull();
  });
});

describe("a window for the puzzle pushed together", () => {
  const sq = (w: number, h: number): [number, number][][] => [
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
  ];
  it("is cut to the size pushed together with a little room, when JuraCAD sends it", () => {
    const sent = readPuzzleBase(puzzleBaseText({ width: 168.5, height: 246, name: "Arran", pushed: { width: 167.2, height: 242.6 } }))!;
    const size = sizeFromSent(sent);
    expect(size).toEqual({ width: 167.2, height: 242.6, clearance: PUSHED_CLEARANCE });
    const [ww, wh] = windowSize({ ...SPEC, ...size });
    expect(ww).toBeCloseTo(167.2 + 2 * PUSHED_CLEARANCE, 9);
    // 3.4 mm shorter as built + 0.8 room: the 4 mm gap at the top is gone.
    expect(wh).toBeCloseTo(243, 9);
  });
  it("follows the shape pushed together; a rectangle of it unticked", () => {
    const sent = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80), pushed: { width: 99, height: 78, windows: sq(99, 78) } }))!;
    expect(sizeFromSent(sent)).toEqual({ width: 99, height: 78, clearance: PUSHED_CLEARANCE, windows: sq(99, 78) });
    expect(sizeFromSent(sent, false)).toEqual({ width: 99, height: 78, clearance: PUSHED_CLEARANCE });
  });
  it("keeps the size as built and the usual room from an older JuraCAD, or a shape it couldn't push together", () => {
    const old = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80) }))!;
    expect(sizeFromSent(old)).toEqual({ width: 100, height: 80, clearance: PUZZLE_BASE_DEFAULTS.clearance, windows: sq(100, 80) });
    const noShape = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80), pushed: { width: 99, height: 78 } }))!;
    expect(sizeFromSent(noShape)).toEqual({ width: 100, height: 80, clearance: PUZZLE_BASE_DEFAULTS.clearance, windows: sq(100, 80) });
  });
  it("starts with the room chosen last (kept in the browser), 0.2 at first; a press fit below 0 is allowed", () => {
    expect(readRoom(null)).toBe(PUSHED_CLEARANCE);
    expect(readRoom("")).toBe(PUSHED_CLEARANCE);
    expect(readRoom("nonsense")).toBe(PUSHED_CLEARANCE);
    expect(readRoom("0.35")).toBe(0.35);
    expect(readRoom("-0.1")).toBe(-0.1);
    expect(readRoom("5")).toBe(PUSHED_CLEARANCE);
    expect(readRoom("-1")).toBe(PUSHED_CLEARANCE);
    const sent = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80), pushed: { width: 99, height: 78, windows: sq(99, 78) } }))!;
    expect(sizeFromSent(sent, true, 0.35).clearance).toBe(0.35);
    // An older JuraCAD's size as built keeps its usual room.
    const old = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "" }))!;
    expect(sizeFromSent(old, true, 0.35).clearance).toBe(PUZZLE_BASE_DEFAULTS.clearance);
    expect(puzzleBaseProblems({ ...SPEC, clearance: LEAST_ROOM })).toEqual([]);
    expect(puzzleBaseProblems({ ...SPEC, clearance: MOST_ROOM })).toEqual([]);
    expect(puzzleBaseProblems({ ...SPEC, clearance: -0.5 }).length).toBe(1);
    expect(puzzleBaseProblems({ ...SPEC, clearance: 2.5 }).length).toBe(1);
  });
});
