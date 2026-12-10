/**
 * A base for a printed puzzle (model/puzzleBase.ts): a frame board with the puzzle's rectangle cut through it (notches to
 * lift it out), the engraving in a strip under it, a backing board; JuraCAD's parcel read (link/juraLink.ts).
 */
import { describe, expect, it } from "vitest";
import { boardSize, frameNote, NOTCH_R, puzzleBaseItems, puzzleBaseProblems, PUZZLE_BASE_DEFAULTS, sizeFromSent, STRIP, windowOutline, windowSize, wordsFit, type PuzzleBaseSpec } from "../src/model/puzzleBase";
import { itemBox, itemOutlines } from "../src/model/shapes";
import { baseDetails, CARD_DETAILS, cardDetailsFor, ordinaryCase, sameWords, wordsFromSent } from "../src/model/cardDetails";
import { BRAND_ISLANDS, BRAND_NAMES, isleLettering, detailsCaps, LEAST_DETAILS_CAPS, LEAST_LOGO_H, LOGO_H } from "../src/model/puzzleBase";
import { readFileSync } from "node:fs";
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

  it("cuts a window exactly the puzzle's size, in a frame that leaves the margin and the strip", () => {
    const [ww, wh] = windowSize(SPEC);
    expect(ww).toBe(168.5);
    expect(wh).toBe(246);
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

  it("sets the details as the owner's Arran base has them: plain Inter, mixed case, single dots", () => {
    // Every isle with artwork has a line, and the base asks for Scotland's too.
    for (const id of BRAND_ISLANDS) expect(cardDetailsFor(id), id).toBeTruthy();
    expect(Object.keys(CARD_DETAILS).sort()).toEqual([...BRAND_ISLANDS].sort());
    expect(cardDetailsFor("arran")).toBe("55.6° N · 5.3° W · Goat Fell 874 m");
    expect(cardDetailsFor("jura")).toBe("55.9° N · 5.9° W · Beinn an Òir 785 m");
    expect(cardDetailsFor("man")).toBe("54.2° N · 4.5° W · Snaefell 621 m");
    expect(cardDetailsFor("mull")).toBe("56.5° N · 5.9° W · Ben More 966 m");
    expect(cardDetailsFor("scotland")).toBe("56.8° N · 4.2° W · Ben Nevis 1,345 m");
    expect(cardDetailsFor("nowhere")).toBeNull();
    expect(cardDetailsFor("toString")).toBeNull();
    for (const l of Object.values(CARD_DETAILS)) {
      expect(l).not.toMatch(/ {2}/);
      expect(l.split(" · ").length).toBe(3);
      expect(l.split(" · ")[2]).toMatch(/\p{Ll}/u);
    }
    expect(sameWords("55.9° N  ·  5.9° W   ·   BEINN AN ÒIR 785 m", CARD_DETAILS.jura)).toBe(true);
    // Older JuraCADs send the cards' capitals and wide dots: made the base's style.
    expect(baseDetails("56.8° N  ·  4.2° W   ·   BEN NEVIS 1,345 m")).toBe("56.8° N · 4.2° W · Ben Nevis 1,345 m");
    expect(baseDetails("55.9° N  ·  5.9° W   ·   BEINN AN ÒIR 785 m")).toBe("55.9° N · 5.9° W · Beinn an Òir 785 m");
    expect(baseDetails("57.1° N  ·  5.0° W   ·   SGÙRR NA CÌCHE 1,040 m")).toBe("57.1° N · 5.0° W · Sgùrr na Cìche 1,040 m");
    expect(baseDetails("57.1° N  ·  5.0° W   ·   HIGHEST POINT 402 m")).toBe("57.1° N · 5.0° W · Highest point 402 m");
    expect(baseDetails("My own words")).toBe("My own words");
    expect(ordinaryCase("Already Written")).toBe("Already Written");
    // Engraved as words in Inter regular (the default font), whatever the isle, centred, inside the strip.
    const jura = JSON.parse(readFileSync("public/brand/jura.json", "utf8"));
    const art = { logo: jura.logo, name: jura.name };
    const spec = { ...SPEC, name: "Jura", details: CARD_DETAILS.jura };
    const items = puzzleBaseItems(spec, art, ids());
    const details = items.find((it) => it.name === "Jura — details")!;
    expect(details.kind === "text" && details.text).toBe(CARD_DETAILS.jura);
    expect(details.kind === "text" && details.font).toBe("inter-regular");
    expect(details.op).toBe("engrave");
    const box = itemBox(details)!;
    expect(box[3]).toBeLessThan(SPEC.margin + STRIP);
    // Centred on a wide base.
    const wideSpec = { ...spec, width: 300 };
    const wd = itemBox(puzzleBaseItems(wideSpec, art, ids()).find((it) => it.name === "Jura — details")!)!;
    expect(Math.abs((wd[0] + wd[2]) / 2 - boardSize(wideSpec)[0] / 2)).toBeLessThan(0.05);
    // 2.6 mm capitals on a wide base; made smaller to fit between the logo and the arrow on a narrow one.
    expect(detailsCaps({ ...spec, width: 260 }, art)).toBe(2.6);
    const narrow = { ...spec, width: 60 };
    expect(detailsCaps(narrow, art)).toBeLessThan(2.6);
    expect(detailsCaps(narrow, art)).toBeGreaterThanOrEqual(LEAST_DETAILS_CAPS);
    expect(wordsFit(spec, true, art)).toEqual([]);
    // Without the isle's own name artwork: Montserrat Bold capitals spaced as the artwork's are, a dash either side.
    const plain = puzzleBaseItems({ ...spec, name: "Isle of Arran" }, null, ids());
    const nameItem = plain.find((it) => it.name.endsWith("— name"))!;
    expect(nameItem.kind === "text" && nameItem.font).toBe("montserrat-bold");
    expect(nameItem.kind === "text" && nameItem.letterSpacing).toBeGreaterThan(1);
  });

  it("sets a typed name in exactly the lettering of the isles' own names: each letter's size and place within a hair", () => {
    // Every isle whose name artwork is spaced as the others (Lewis and Harris was squeezed to fit its box).
    for (const [id, words] of Object.entries(BRAND_NAMES).filter(([id]) => id !== "lewis-harris")) {
      const a = JSON.parse(readFileSync(`public/brand/${id}.json`, "utf8"));
      const spec = { ...SPEC, width: 320, name: words, details: "" };
      const fromArt = puzzleBaseItems(spec, { logo: a.logo, name: a.name }, ids()).find((it) => it.name.endsWith("— name"))!;
      const typed = puzzleBaseItems(spec, { logo: a.logo }, ids()).filter((it) => it.name.endsWith("— name"))[0];
      const outer = (boxes: number[][]) => boxes.filter((b) => !boxes.some((o) => o !== b && o[0] <= b[0] + 1e-6 && o[2] >= b[2] - 1e-6 && o[1] <= b[1] + 1e-6 && o[3] >= b[3] - 1e-6)).sort((p, q) => p[0] - q[0]);
      const boxOf = (o: ReturnType<typeof itemOutlines>[number]) => {
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const sg of o.segments) for (const p of "mid" in sg ? [sg.from, sg.mid, sg.to] : "from" in sg ? [sg.from, sg.to] : []) [x0, y0, x1, y1] = [Math.min(x0, p[0]), Math.min(y0, p[1]), Math.max(x1, p[0]), Math.max(y1, p[1])];
        return [x0, y0, x1, y1];
      };
      // The artwork's letters (its two dashes are the thin bars, left out); the typed letters from the font.
      const artBoxes = outer(itemOutlines(fromArt).map(boxOf).filter((b) => b[3] - b[1] > 1));
      const typedBoxes = outer(itemOutlines(typed).map(boxOf));
      expect(typedBoxes.length).toBe(artBoxes.length);
      for (let i = 0; i < artBoxes.length; i++)
        for (let k = 0; k < 4; k++) expect(Math.abs(typedBoxes[i][k] - artBoxes[i][k]), `${id} letter ${i} side ${k}`).toBeLessThan(0.08);
    }
  });

  it("starts with the words typed in JuraCAD, else the island card's line", () => {
    const loch = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "Loch Ness", details: "57.3° N · 4.5° W · Loch Ness · 56 km²", edited: ["name", "details"] }))!;
    expect(wordsFromSent(loch)).toEqual({ name: "Loch Ness", details: "57.3° N · 4.5° W · Loch Ness · 56 km²" });
    expect(wordsFromSent({ name: "Isle of Arran", details: "anything", islandId: "arran" }).details).toBe(CARD_DETAILS.arran);
    expect(wordsFromSent({ name: "Isle of Arran", details: "55.6° N · 5.3° W · Goat Fell summit", islandId: "arran", edited: ["details"] }).details).toBe("55.6° N · 5.3° W · Goat Fell summit");
    // Older JuraCADs' capitals still tidied.
    expect(wordsFromSent({ name: "X", details: "56.8° N  ·  4.2° W   ·   BEN NEVIS 1,345 m" }).details).toBe("56.8° N · 4.2° W · Ben Nevis 1,345 m");
    // A grid-reference base: no artwork, the name in the isles' lettering.
    const items = puzzleBaseItems({ ...SPEC, width: 200, name: "NN 166 712", details: "56.8° N · 5.0° W · Ben Nevis 1,345 m" }, null, ids());
    expect(items.find((it) => it.name.endsWith("— name"))).toMatchObject({ kind: "text", text: "NN 166 712", font: "montserrat-bold" });
  });

  it("uses an isle's own lettering only while its name is the isle's", () => {
    expect(isleLettering("Isle of Arran", "arran")).toBe(true);
    expect(isleLettering("arran", "arran")).toBe(true);
    expect(isleLettering("Jura", "jura")).toBe(true);
    expect(isleLettering("Lewis & Harris", "lewis-harris")).toBe(true);
    // Sent by JuraCAD for the isle and not typed there: its artwork (Britain's "GREAT BRITAIN").
    expect(isleLettering("Britain and Ireland", "great-britain", { name: "Britain and Ireland" })).toBe(true);
    expect(isleLettering("Britain and Ireland", "great-britain", { name: "Britain and Ireland", edited: ["name"] })).toBe(false);
    expect(isleLettering("Lamlash", "arran", { name: "Isle of Arran" })).toBe(false);
    expect(isleLettering("Loch Ness", undefined)).toBe(false);
  });

  it("never lets the engraving run into itself: the words keep clear of the logo and the north arrow", () => {
    for (const id of ["arran", "man", "jura", "lewis-harris", "scotland"]) {
      const a = JSON.parse(readFileSync(`public/brand/${id}.json`, "utf8"));
      const art = { logo: a.logo, name: a.name };
      for (const width of [120, 160, 200, 260, 320]) {
        const spec = { ...SPEC, width, name: id, details: CARD_DETAILS[id] };
        const engraved = puzzleBaseItems(spec, art, ids()).filter((it) => it.op === "engrave");
        const boxes = engraved.map((it) => ({ name: it.name, b: itemBox(it)! }));
        const fits = wordsFit(spec, true, art).length === 0;
        const logo = boxes.find((x) => x.name.endsWith("logo"))!.b;
        const arrow = boxes.find((x) => x.name.endsWith("north arrow"))!.b;
        expect(logo[3] - logo[1], `${id} ${width}`).toBeGreaterThanOrEqual(LEAST_LOGO_H - 0.01);
        expect(logo[3] - logo[1], `${id} ${width}`).toBeLessThanOrEqual(LOGO_H + 0.01);
        if (!fits) continue;
        for (const w of boxes.filter((x) => x.name.endsWith("— name") || x.name.endsWith("— details"))) {
          expect(w.b[0], `${id} ${width} ${w.name}`).toBeGreaterThan(logo[2] + 1);
          expect(w.b[2], `${id} ${width} ${w.name}`).toBeLessThan(arrow[0] - 1);
        }
      }
      // Too narrow for the words: said, never quietly run together.
      expect(wordsFit({ ...SPEC, width: 120, name: id, details: CARD_DETAILS[id] }, true, art).length).toBeGreaterThan(0);
    }
  });

  it("has a card line for every isle JuraCAD lists that has artwork, with the artwork in public/brand", () => {
    for (const id of BRAND_ISLANDS) {
      const a = JSON.parse(readFileSync(`public/brand/${id}.json`, "utf8"));
      expect(a.info.loops.length, id).toBeGreaterThan(20);
    }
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
  it("is cut exactly to the size pushed together, when JuraCAD sends it (its base fit gap is the room)", () => {
    const sent = readPuzzleBase(puzzleBaseText({ width: 168.5, height: 246, name: "Arran", pushed: { width: 167.2, height: 242.6 }, baseFit: 0.02 }))!;
    expect(sent.baseFit).toBe(0.02);
    const size = sizeFromSent(sent);
    expect(size).toEqual({ width: 167.2, height: 242.6 });
    expect(windowSize({ ...SPEC, ...size })).toEqual([167.2, 242.6]);
  });
  it("follows the shape pushed together; a rectangle of it unticked", () => {
    const sent = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80), pushed: { width: 99, height: 78, windows: sq(99, 78) } }))!;
    expect(sizeFromSent(sent)).toEqual({ width: 99, height: 78, windows: sq(99, 78) });
    expect(sizeFromSent(sent, false)).toEqual({ width: 99, height: 78 });
  });
  it("keeps the size as built from an older JuraCAD, or a shape it couldn't push together", () => {
    const old = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80) }))!;
    expect(old.baseFit).toBeUndefined();
    expect(sizeFromSent(old)).toEqual({ width: 100, height: 80, windows: sq(100, 80) });
    const noShape = readPuzzleBase(puzzleBaseText({ width: 100, height: 80, name: "", windows: sq(100, 80), pushed: { width: 99, height: 78 } }))!;
    expect(sizeFromSent(noShape)).toEqual({ width: 100, height: 80, windows: sq(100, 80) });
  });
  it("has no room to set: nothing about it kept in the browser or the spec", () => {
    expect("clearance" in PUZZLE_BASE_DEFAULTS).toBe(false);
    expect(puzzleBaseProblems(SPEC)).toEqual([]);
  });
});
