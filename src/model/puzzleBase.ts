/**
 * A base for a printed puzzle (pure; the owner's wish, for JuraCAD's Island puzzle): two laser-cut boards the finished
 * puzzle sits in. A laser can't cut a pocket part-way through, so the "recess" is a FRAME board with the puzzle's
 * rectangle cut right through it (exactly the puzzle's size, with a finger notch half-way up each side so the puzzle can
 * be lifted out), glued onto a BACKING board of the same outside size (or none, when it goes on something
 * else). The puzzle drops through the frame onto the backing; printed with its sea's top as high as the frame is thick
 * (JuraCAD's "Sit in a base"), the sea is flush with the frame. Round the window, the frame carries Coast & Contour's
 * engraving as Island in slices has it: the name with a dash either side, the details line under it, the north arrow
 * and the logo, in a strip along the bottom.
 *
 * JuraCAD sends the size (and the sea's height, name, details, island) over the link (juraLink.ts, "puzzle-base"), which
 * opens this window filled in. It's a JuraCUT tool, not a library design shared with JuraCAD: it only makes sense
 * beside a printed puzzle, and it uses Coast & Contour's artwork.
 */
import type { Pt, Segment } from "../geometry/segments";
import { shapedWindow, type ShapedWindow } from "./baseWindow";
import { filledLoops } from "../geometry/artFill";
import { itemBox, makeRect, makeShape, makeText } from "./shapes";
import type { Item, Outline } from "./types";

export interface PuzzleBaseSpec {
  /**
   * The puzzle's size (mm): the window is cut exactly this size. From JuraCAD, the puzzle pushed together as if printed with
   * its "base fit gap" (0.13 mm at first) — the room the window needs is in that, so there's no room to set here.
   */
  width: number;
  height: number;
  /** The frame round the window, at the sides and top (mm). */
  margin: number;
  /** The frame board's thickness (mm): the puzzle's sea sits flush with it when printed that high. */
  frame: number;
  /** The backing board's thickness (mm); 0 = no backing (it goes on something else). */
  backing: number;
  /** The boards' corners rounded (mm). */
  radius: number;
  /** A finger notch half-way up each side of the window, to lift the puzzle out. */
  notches: boolean;
  /** The engraving: name, details, north arrow (and Coast & Contour's logo, when it's to hand). */
  engrave: boolean;
  name: string;
  details: string;
  /**
   * The puzzle's own outline from above when it isn't a rectangle (JuraCAD's island following the coast, with or without a
   * border of sea): outside loops, mm, their box's lower-left corner at (0, 0) and `width` × `height` that box. The window
   * is then cut exactly to them (`shapedWindow`). Missing: a rectangle.
   */
  windows?: Pt[][];
}

export const PUZZLE_BASE_DEFAULTS: PuzzleBaseSpec = {
  width: 160,
  height: 230,
  margin: 12,
  frame: 3,
  backing: 3,
  radius: 4,
  notches: true,
  engrave: true,
  name: "",
  details: "",
};

/** What JuraCAD sent about the puzzle's size (juraLink.ts `PuzzleBaseInfo`'s sizes). */
export interface SentSize {
  width: number;
  height: number;
  windows?: Pt[][];
  pushed?: { width: number; height: number; windows?: Pt[][] };
}

/**
 * The size and shape the window is cut to from what JuraCAD sent — exactly, no room added: pushed together when it says,
 * else the size as built. `shaped` false: a rectangle.
 */
export function sizeFromSent(sent: SentSize, shaped = true): Pick<PuzzleBaseSpec, "width" | "height" | "windows"> {
  const p = sent.pushed;
  // A shaped window pushed together needs the shape pushed together too; without it, the shape as built.
  const wantShape = shaped && !!sent.windows;
  if (p && (!wantShape || p.windows)) return { width: p.width, height: p.height, ...(wantShape && p.windows ? { windows: p.windows } : {}) };
  return { width: sent.width, height: sent.height, ...(shaped && sent.windows ? { windows: sent.windows } : {}) };
}

/** Coast & Contour's artwork the base can use: loops in mm, y up (slices.ts' BrandArt parts). */
export interface BaseArt {
  logo?: { w: number; h: number; loops: Pt[][] };
  /** The isle's own name in the logos' capitals (only when the base is for that isle). */
  name?: { w: number; h: number; loops: Pt[][] };
}

/** The isles Coast & Contour has artwork for (public/brand/<id>.json): only those are asked for. */
export const BRAND_ISLANDS = ["ailsa-craig", "anglesey", "arran", "great-britain", "islay", "jura", "lewis-harris", "man", "mull", "orkney", "scotland", "shetland", "skye", "wight"];

/** The engraving strip along the frame's bottom (mm), below the window's margin. */
export const STRIP = 22;
/** A finger notch's radius (mm). */
export const NOTCH_R = 8;
/** Space between the frame and the backing as they're laid out (mm). */
const BOARD_GAP = 10;
/** The name's capitals, and the details line's (mm). */
export const NAME_CAPS = 6.5;
export const DETAILS_CAPS = 2.6;
/** The north arrow's length (mm). */
export const ARROW_R = 6;

export function puzzleBaseProblems(s: PuzzleBaseSpec): string[] {
  const out: string[] = [];
  if (!(s.width >= 20 && s.width <= 1000 && s.height >= 20 && s.height <= 1000)) out.push("The puzzle should be between 20 and 1000 mm each way.");
  if (!(s.margin >= 5 && s.margin <= 100)) out.push("The frame round the window should be between 5 and 100 mm.");
  if (!(s.frame >= 1 && s.frame <= 25)) out.push("The frame board should be between 1 and 25 mm thick.");
  if (!(s.backing >= 0 && s.backing <= 25)) out.push("The backing board should be between 0 (none) and 25 mm thick.");
  if (!(s.radius >= 0 && s.radius <= 30)) out.push("The corners' rounding should be between 0 and 30 mm.");
  if (s.notches && s.margin < NOTCH_R + 4) out.push(`Finger notches need a frame at least ${NOTCH_R + 4} mm wide at the sides — widen it, or leave the notches off.`);
  return out;
}

/** The window's size (mm): exactly the puzzle's. */
export const windowSize = (s: PuzzleBaseSpec): [number, number] => [s.width, s.height];

/** The boards' outside size (mm). */
export function boardSize(s: PuzzleBaseSpec): [number, number] {
  const [w, h] = windowSize(s);
  return [w + 2 * s.margin, h + 2 * s.margin + (s.engrave ? STRIP : 0)];
}

/** What a frame of this thickness says next to the puzzle's sea height (null when they agree, to a tenth of a mm). */
export function frameNote(frame: number, seaTop: number | undefined): string | null {
  if (seaTop === undefined) return "The puzzle wasn't printed for a flush fit: its sea will sit wherever its base puts it. In JuraCAD tick “Sit in a base” with the frame's thickness for the sea to be level with the frame.";
  if (Math.abs(frame - seaTop) <= 0.1) return null;
  return `The puzzle's sea is ${round(seaTop)} mm above its underside, but the frame is ${round(frame)} mm thick: the sea will sit ${frame > seaTop ? `${round(frame - seaTop)} mm below` : `${round(seaTop - frame)} mm above`} the frame. Use a ${round(seaTop)} mm frame, or print the puzzle again with its sea at ${round(frame)} mm.`;
}

const round = (v: number) => Math.round(v * 100) / 100;
const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] })) });

/** The window: a rectangle (x0, y0)–(x1, y1), with a half-round finger notch out of the middle of each side when asked. */
export function windowOutline(x0: number, y0: number, x1: number, y1: number, notches: boolean): Outline {
  if (!notches) return loop([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  const ym = (y0 + y1) / 2;
  const r = Math.min(NOTCH_R, (y1 - y0) / 4);
  const segs: Segment[] = [
    { kind: "line", from: [x0, y0], to: [x1, y0] },
    { kind: "line", from: [x1, y0], to: [x1, ym - r] },
    { kind: "arc", from: [x1, ym - r], mid: [x1 + r, ym], to: [x1, ym + r] },
    { kind: "line", from: [x1, ym + r], to: [x1, y1] },
    { kind: "line", from: [x1, y1], to: [x0, y1] },
    { kind: "line", from: [x0, y1], to: [x0, ym + r] },
    { kind: "arc", from: [x0, ym + r], mid: [x0 - r, ym], to: [x0, ym - r] },
    { kind: "line", from: [x0, ym - r], to: [x0, y0] },
  ];
  return { closed: true, segments: segs };
}

/** The window shaped to the puzzle's outline — exactly, no room added — worked out once per outline and notches (it takes a moment). */
let lastShape: { windows: Pt[][]; notches: boolean; made: ShapedWindow | null } | null = null;
export function windowShape(s: PuzzleBaseSpec): ShapedWindow | null {
  if (!s.windows?.length) return null;
  if (lastShape && lastShape.windows === s.windows && lastShape.notches === s.notches) return lastShape.made;
  const made = shapedWindow(s.windows, 0, s.notches ? NOTCH_R : 0);
  lastShape = { windows: s.windows, notches: s.notches, made };
  return made;
}

/** The window's outlines with its lower-left corner at (x0, y0): the puzzle's own shape, else the rectangle. */
function windowLoops(s: PuzzleBaseSpec, x0: number, y0: number, ww: number, wh: number): Outline[] {
  const shaped = windowShape(s);
  if (!shaped) return [windowOutline(x0, y0, x0 + ww, y0 + wh, s.notches)];
  const [dx, dy] = [x0, y0];
  return shaped.loops.map((l) => loop(l.map(([x, y]): Pt => [x + dx, y + dy])));
}

/**
 * The details line as engraved (the owner's chosen style, from their Arran base): plain words in Inter (regular), mixed
 * case, centred under the name — for every isle and every other area alike.
 */
function detailsItem(s: PuzzleBaseSpec, x: number, y: number, caps: number, id: string, label: string) {
  return { ...makeText(id, x, y, s.details.trim(), caps), name: `${label} — details`, align: "centre" as const };
}

/** The details line's width on the base (mm) at capitals `caps` tall, measured from the letters themselves. */
function detailsWidth(s: PuzzleBaseSpec, caps = DETAILS_CAPS): number {
  if (!s.details.trim()) return 0;
  const box = itemBox(detailsItem(s, 0, 0, caps, "w", ""));
  return box ? box[2] - box[0] : 0;
}

/**
 * The name when no artwork of the isle's own is to hand (another place, or a name typed): Montserrat Bold capitals, the
 * lettering of Coast & Contour's own island names (scripts/brand/README.md), at the same size and spacing as the artwork —
 * so "LOCH NESS" looks exactly like "ISLE OF ARRAN".
 */
function nameItem(words: string, x: number, y: number, id: string, label: string) {
  return { ...makeText(id, x, y, words, NAME_LETTER_CAPS), name: `${label} — name`, align: "centre" as const, font: NAME_FONT, letterSpacing: NAME_SPACING };
}
/** The isles' names' lettering: Montserrat Bold. */
export const NAME_FONT = "montserrat-bold" as const;
/**
 * The artwork is scaled so its letters' full height (an O or S dips below the line and rises above the capitals) is
 * NAME_CAPS: Montserrat's capitals are 700 of the 724 units an O spans, so typed capitals are that share of NAME_CAPS.
 */
export const NAME_LETTER_CAPS = round((NAME_CAPS * 700) / 724);
/**
 * Extra room between the name's letters (mm): Coast & Contour's names are spaced 0.2308 × the capitals' height (fitted to
 * every isle's artwork letter by letter, to 0.015 mm: Arran, Skye, Man, Jura, Mull, Wight…).
 */
export const NAME_TRACKING = 0.2308;
/** How far an O dips below the baseline, at the artwork's size (mm): 12 of 724 units. */
const NAME_DIP = (NAME_CAPS * 12) / 724;
export const NAME_SPACING = round(NAME_LETTER_CAPS * NAME_TRACKING);

/** What each isle's name artwork spells (public/brand/<id>.json's `name`). */
export const BRAND_NAMES: Record<string, string> = {
  "ailsa-craig": "AILSA CRAIG",
  anglesey: "ANGLESEY",
  arran: "ISLE OF ARRAN",
  "great-britain": "GREAT BRITAIN",
  islay: "ISLAY",
  jura: "ISLE OF JURA",
  "lewis-harris": "LEWIS AND HARRIS",
  man: "ISLE OF MAN",
  mull: "ISLE OF MULL",
  orkney: "ORKNEY",
  scotland: "SCOTLAND",
  shetland: "SHETLAND",
  skye: "ISLE OF SKYE",
  wight: "ISLE OF WIGHT",
};

const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleUpperCase("en-GB");

/**
 * Whether the base's name is the isle's own, so its artwork lettering is engraved: the name reads as what the artwork
 * spells (with or without "Isle of"), or it's the name JuraCAD sent for that isle and nobody typed it there.
 */
export function isleLettering(name: string, islandId: string | undefined, sent?: { name: string; edited?: string[] } | null): boolean {
  const own = islandId && Object.prototype.hasOwnProperty.call(BRAND_NAMES, islandId) ? BRAND_NAMES[islandId] : null;
  if (!own || !name.trim()) return false;
  const n = plain(name);
  if (n === own || `ISLE OF ${n}` === own || n.replace(/ & /g, " AND ") === own) return true;
  return !!sent && !sent.edited?.includes("name") && n === plain(sent.name);
}

/** The logo's usual height on the strip, and the least it's made to leave room for the words (mm). */
export const LOGO_H = Math.min(STRIP - 8, 14);
export const LEAST_LOGO_H = 8;
/** Coast & Contour's logo's width for its height (the brand files' logo: 106 × 19.5 mm). */
const LOGO_ASPECT = 106.04 / 19.53;
/** Room kept between the logo and the words, and for the north arrow at the right (mm). */
const LOGO_GAP = 4;
const ARROW_ROOM = ARROW_R * 1.3 + 4;

/** The name's width as engraved, dashes and all (mm). */
function nameWidth(s: PuzzleBaseSpec, art: BaseArt | null | undefined): number {
  const name = s.name.trim();
  if (!name) return 0;
  const dashes = 2 * NAME_CAPS * 1.95;
  if (art?.name) return (art.name.w * NAME_CAPS) / (art.name.h || 1) + dashes;
  const box = itemBox(nameItem(name.toUpperCase(), 0, 0, "w", ""));
  return (box ? box[2] - box[0] : name.length * NAME_CAPS) + dashes;
}

/**
 * Where things go along the strip (mm from the board's left): the logo (when there is one) at the left, `logoH` tall —
 * made smaller, down to LEAST_LOGO_H, when the words need the room —, the north arrow at the right, and the words
 * between: centred on the board when they fit there clear of both, else in the middle of the room between them (they
 * used to be centred whatever, and on a narrow board ran over the logo — and where two engravings overlap, the laser's
 * even–odd fill leaves a gap).
 */
export function stripLayout(s: PuzzleBaseSpec, art: BaseArt | null | undefined, withLogo = !!art?.logo): { logoH: number; logoW: number; left: number; right: number; mid: number } {
  const [W] = boardSize(s);
  const aspect = art?.logo ? art.logo.w / (art.logo.h || 1) : LOGO_ASPECT;
  const right = W - s.margin - ARROW_ROOM;
  const need = Math.max(nameWidth(s, art), detailsWidth(s, DETAILS_CAPS));
  let logoH = withLogo ? LOGO_H : 0;
  if (withLogo) {
    const fits = (h: number) => right - (s.margin + h * aspect + LOGO_GAP) >= need;
    if (!fits(logoH)) logoH = Math.max(LEAST_LOGO_H, Math.min(LOGO_H, (right - s.margin - LOGO_GAP - need) / aspect));
  }
  const logoW = logoH * aspect;
  const left = s.margin + Math.max(withLogo ? logoW + LOGO_GAP : 0, ARROW_ROOM);
  const half = need / 2;
  const mid = W / 2 - half >= left - 1e-9 && W / 2 + half <= right + 1e-9 ? W / 2 : (left + right) / 2;
  return { logoH, logoW, left, right, mid };
}

/** The room across the strip between the logo (when there is one) and the north arrow (mm). */
function wordsRoom(s: PuzzleBaseSpec, art: BaseArt | null | undefined, withLogo = !!art?.logo): number {
  const l = stripLayout(s, art, withLogo);
  return l.right - l.left;
}

/** The least the details' capitals are made to fit the room (mm): smaller won't engrave cleanly. */
export const LEAST_DETAILS_CAPS = 1.8;

/** The details' capitals (mm): DETAILS_CAPS, made smaller (down to LEAST_DETAILS_CAPS) for a long line on a narrow base. */
export function detailsCaps(s: PuzzleBaseSpec, art: BaseArt | null | undefined): number {
  const w = detailsWidth(s, 1);
  if (!(w > 0)) return DETAILS_CAPS;
  return Math.max(LEAST_DETAILS_CAPS, Math.min(DETAILS_CAPS, wordsRoom(s, art) / w));
}

/** Artwork moved so its lower-left corner is at (x, y) and scaled to `h` tall. */
function placeArt(a: { w: number; h: number; loops: Pt[][] }, x: number, y: number, h: number): { w: number; loops: Pt[][] } {
  // Strokes that overlap in the artwork (as fonts draw letters) joined first: the laser fills engraving even–odd, which
  // would leave a notch wherever two strokes cross (artFill.ts).
  const loops = filledLoops(a.loops);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of loops) for (const [px, py] of l) [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
  const k = y1 > y0 ? h / (y1 - y0) : 1;
  return { w: (x1 - x0) * k, loops: loops.map((l) => l.map(([px, py]): Pt => [x + (px - x0) * k, y + (py - y0) * k])) };
}

/**
 * The base's shapes, the frame at (0, 0) and the backing above it: each board its own group. `freshId` gives new ids.
 * The frame: its outline (cut), the window (cut), and the engraving; the backing: its outline (cut).
 */
export function puzzleBaseItems(s: PuzzleBaseSpec, art: BaseArt | null, freshId: () => string): Item[] {
  const label = s.name.trim() || "Puzzle";
  const [W, H] = boardSize(s);
  const [ww, wh] = windowSize(s);
  const bottom = s.engrave ? STRIP : 0;
  const [x0, y0] = [s.margin, s.margin + bottom];
  const frameGroup = freshId();
  const frame: Item[] = [
    { ...makeRect(freshId(), 0, 0, W, H), name: `${label} — base frame (${round(s.frame)} mm board)`, radius: s.radius },
    { ...makeShape(freshId(), `${label} — window for the puzzle`, windowLoops(s, x0, y0, ww, wh)) },
  ];
  if (s.engrave) {
    // The strip: the name over the details, centred; the north arrow at the right; the logo at the left when it's to hand.
    const layout = stripLayout(s, art);
    const mid = layout.mid;
    const top = s.margin + bottom - 2;
    const words = s.name.trim().toUpperCase();
    const nameY = s.details.trim() ? top - NAME_CAPS - 3 : top - NAME_CAPS - (STRIP - NAME_CAPS) / 2 + 2;
    if (art?.name) {
      // The isle's own name artwork, a dash either side (as "— ARRAN —" on the box).
      const a = placeArt(art.name, 0, nameY, NAME_CAPS);
      const dash = NAME_CAPS * 1.3;
      const gap = NAME_CAPS * 0.65;
      const t = NAME_CAPS * 0.11;
      const total = a.w + 2 * (dash + gap);
      const left = mid - total / 2;
      const yd = nameY + NAME_CAPS / 2;
      const moved = a.loops.map((l) => l.map(([px, py]): Pt => [px + left + dash + gap, py]));
      frame.push({ ...makeShape(freshId(), `${label} — name`, [...moved, [[left, yd - t / 2], [left + dash, yd - t / 2], [left + dash, yd + t / 2], [left, yd + t / 2]] as Pt[], [[left + total - dash, yd - t / 2], [left + total, yd - t / 2], [left + total, yd + t / 2], [left + total - dash, yd + t / 2]] as Pt[]].map(loop)), op: "engrave" });
    } else if (words) {
      // On the artwork's line: its box starts where an O dips below the capitals' baseline.
      // Centred by its letters, as the artwork is (the font centres by the letters' widths, side bearings and all).
      const first = nameItem(words, mid, nameY + NAME_DIP, freshId(), label);
      const fb = itemBox(first);
      const item = fb ? { ...first, x: first.x + mid - (fb[0] + fb[2]) / 2 } : first;
      frame.push(item);
      // A dash either side of the name, as with the artwork.
      const box = itemBox(item);
      const half = box ? Math.max(mid - box[0], box[2] - mid) : (words.length * NAME_CAPS * 1.05) / 2;
      const [dash, gap, t] = [NAME_CAPS * 1.3, NAME_CAPS * 0.65, NAME_CAPS * 0.11];
      const yd = nameY + NAME_CAPS / 2;
      const bar = (a: number, b: number): Pt[] => [[a, yd - t / 2], [b, yd - t / 2], [b, yd + t / 2], [a, yd + t / 2]];
      frame.push({ ...makeShape(freshId(), `${label} — name dashes`, [bar(mid - half - gap - dash, mid - half - gap), bar(mid + half + gap, mid + half + gap + dash)].map(loop)), op: "engrave" });
    }
    // The details: plain words in Inter under the name, made smaller to fit a narrow base.
    const caps = detailsCaps(s, art);
    if (s.details.trim()) frame.push(detailsItem(s, mid, nameY - caps - 3, caps, freshId(), label));
    // The north arrow: a kite pointing up the board (north), with an N over its tip, at the strip's right.
    const r = ARROW_R;
    const [cx, cy] = [W - s.margin - r * 0.6, top - STRIP / 2 - 1];
    const kite: Pt[] = [
      [cx, cy + r],
      [cx - r * 0.38, cy - r * 0.62],
      [cx, cy - r * 0.3],
      [cx + r * 0.38, cy - r * 0.62],
    ];
    frame.push({ ...makeShape(freshId(), `${label} — north arrow`, [loop(kite)]), op: "engrave" });
    frame.push({ ...makeText(freshId(), cx, cy + r + 0.8, "N", Math.max(2, r * 0.42)), name: `${label} — north`, align: "centre", font: "inter-bold" });
    if (art?.logo) {
      const h = layout.logoH;
      const a = placeArt(art.logo, s.margin, top - STRIP / 2 - h / 2 - 1, h);
      frame.push({ ...makeShape(freshId(), `${label} — Coast & Contour logo`, a.loops.map(loop)), op: "engrave" });
    }
  }
  const out = frame.map((it) => ({ ...it, group: frameGroup }));
  if (s.backing > 0) {
    const backGroup = freshId();
    out.push({ ...makeRect(freshId(), 0, H + BOARD_GAP, W, H), name: `${label} — base backing (${round(s.backing)} mm board)`, radius: s.radius, group: backGroup });
  }
  return out;
}

/** How long the name and details may be before they crowd the arrow and logo (characters). */
export function wordsFit(s: PuzzleBaseSpec, withLogo: boolean, art?: BaseArt | null): string[] {
  const room = wordsRoom(s, art, withLogo || !!art?.logo);
  const out: string[] = [];
  const name = s.name.trim();
  const beside = withLogo || art?.logo ? "between the logo and the north arrow" : "beside the north arrow";
  if (s.engrave && name && nameWidth(s, art) > room + 0.01) out.push(`The name is wider than the room ${beside}: make it shorter, or the frame wider.`);
  if (s.engrave && s.details.trim() && detailsWidth(s, LEAST_DETAILS_CAPS) > room + 0.01) out.push(`The details line is wider than the room ${beside}: make it shorter, or the frame wider.`);
  return out;
}
