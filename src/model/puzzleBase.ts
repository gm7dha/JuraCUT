/**
 * A base for a printed puzzle (pure; the owner's wish, for JuraCAD's Island puzzle): two laser-cut boards the finished
 * puzzle sits in. A laser can't cut a pocket part-way through, so the "recess" is a FRAME board with the puzzle's
 * rectangle cut right through it (the puzzle's size + `clearance` each side, with a finger notch half-way up each side so
 * the puzzle can be lifted out), glued onto a BACKING board of the same outside size (or none, when it goes on something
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
import { makeRect, makeShape, makeText } from "./shapes";
import type { Item, Outline } from "./types";

export interface PuzzleBaseSpec {
  /** The finished puzzle's outside size, put together (mm). */
  width: number;
  height: number;
  /** Room each side between the puzzle and the window (mm). */
  clearance: number;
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
   * is then cut to them, grown by the clearance (`shapedWindow`). Missing: a rectangle.
   */
  windows?: Pt[][];
}

/**
 * The usual room round the puzzle (mm), for every base — shaped or rectangle, sent or typed — until the owner sets another:
 * NEGATIVE, from the owner's test cut. v0.62's coast-shaped Arran window (about 0.3 mm off the puzzle pushed together, as
 * JuraCAD models it) was about 1 mm too big all round on the real print and laser cut; offset 1 mm inward it fitted
 * perfectly — 0.3 − 1 = −0.7. The window is now cut exactly the room off the modelled puzzle, so −0.7 reproduces that fit.
 * (The modelled outline and the window's maths agree to a few hundredths: the rest is the real print and cut — the
 * printed puzzle a little smaller than modelled, the beam's kerf when exported without the allowance.)
 */
export const USUAL_ROOM = -0.7;

export const PUZZLE_BASE_DEFAULTS: PuzzleBaseSpec = {
  width: 160,
  height: 230,
  clearance: USUAL_ROOM,
  margin: 12,
  frame: 3,
  backing: 3,
  radius: 4,
  notches: true,
  engrave: true,
  name: "",
  details: "",
};

/** The room round the puzzle a base's window may have (mm). */
export const LEAST_ROOM = -1.5;
export const MOST_ROOM = 2;
/** Where the room the owner chose last is kept (localStorage), as the window's room for the next base. */
export const ROOM_KEY = "juracut.baseRoom";

/** The room kept in the browser (as stored), or the usual USUAL_ROOM when there's none or it's odd. */
export function readRoom(stored: string | null | undefined): number {
  const v = stored === null || stored === undefined || stored.trim() === "" ? NaN : Number(stored);
  return Number.isFinite(v) && v >= LEAST_ROOM && v <= MOST_ROOM ? Math.round(v * 1000) / 1000 : USUAL_ROOM;
}

/** What JuraCAD sent about the puzzle's size (juraLink.ts `PuzzleBaseInfo`'s sizes). */
export interface SentSize {
  width: number;
  height: number;
  windows?: Pt[][];
  pushed?: { width: number; height: number; windows?: Pt[][] };
}

/**
 * The size, shape and room the window starts with from what JuraCAD sent: pushed together when it says, else the size as
 * built; with `room` (the room the owner chose last — USUAL_ROOM at first) either way. `shaped` false: a rectangle.
 */
export function sizeFromSent(sent: SentSize, shaped = true, room = USUAL_ROOM): Pick<PuzzleBaseSpec, "width" | "height" | "clearance" | "windows"> {
  const p = sent.pushed;
  // A shaped window pushed together needs the shape pushed together too; without it, the shape as built.
  const wantShape = shaped && !!sent.windows;
  if (p && (!wantShape || p.windows)) return { width: p.width, height: p.height, clearance: room, ...(wantShape && p.windows ? { windows: p.windows } : {}) };
  return { width: sent.width, height: sent.height, clearance: room, ...(shaped && sent.windows ? { windows: sent.windows } : {}) };
}

/** Coast & Contour's artwork the base can use: loops in mm, y up (slices.ts' BrandArt parts). */
export interface BaseArt {
  logo?: { w: number; h: number; loops: Pt[][] };
  /** The isle's own name in the logos' capitals (only when the base is for that isle). */
  name?: { w: number; h: number; loops: Pt[][] };
}

/** The isles Coast & Contour has artwork for (public/brand/<id>.json): only those are asked for. */
export const BRAND_ISLANDS = ["ailsa-craig", "anglesey", "arran", "great-britain", "islay", "jura", "lewis-harris", "man", "mull", "orkney", "shetland", "skye", "wight"];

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
  if (!(s.clearance >= LEAST_ROOM && s.clearance <= MOST_ROOM)) out.push(`The room round the puzzle should be between ${LEAST_ROOM} and ${MOST_ROOM} mm.`);
  if (!(s.margin >= 5 && s.margin <= 100)) out.push("The frame round the window should be between 5 and 100 mm.");
  if (!(s.frame >= 1 && s.frame <= 25)) out.push("The frame board should be between 1 and 25 mm thick.");
  if (!(s.backing >= 0 && s.backing <= 25)) out.push("The backing board should be between 0 (none) and 25 mm thick.");
  if (!(s.radius >= 0 && s.radius <= 30)) out.push("The corners' rounding should be between 0 and 30 mm.");
  if (s.notches && s.margin < NOTCH_R + 4) out.push(`Finger notches need a frame at least ${NOTCH_R + 4} mm wide at the sides — widen it, or leave the notches off.`);
  return out;
}

/** The window's size (mm): the puzzle with its room each side. */
export const windowSize = (s: PuzzleBaseSpec): [number, number] => [s.width + 2 * s.clearance, s.height + 2 * s.clearance];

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

/** The window shaped to the puzzle's outline, worked out once per outline, clearance and notches (it takes a moment). */
let lastShape: { windows: Pt[][]; clearance: number; notches: boolean; made: ShapedWindow | null } | null = null;
export function windowShape(s: PuzzleBaseSpec): ShapedWindow | null {
  if (!s.windows?.length) return null;
  if (lastShape && lastShape.windows === s.windows && lastShape.clearance === s.clearance && lastShape.notches === s.notches) return lastShape.made;
  const made = shapedWindow(s.windows, s.clearance, s.notches ? NOTCH_R : 0);
  lastShape = { windows: s.windows, clearance: s.clearance, notches: s.notches, made };
  return made;
}

/** The window's outlines with its lower-left corner at (x0, y0): the puzzle's own shape grown by the room, else the rectangle. */
function windowLoops(s: PuzzleBaseSpec, x0: number, y0: number, ww: number, wh: number): Outline[] {
  const shaped = windowShape(s);
  if (!shaped) return [windowOutline(x0, y0, x0 + ww, y0 + wh, s.notches)];
  const [dx, dy] = [x0 + s.clearance, y0 + s.clearance];
  return shaped.loops.map((l) => loop(l.map(([x, y]): Pt => [x + dx, y + dy])));
}

/** Artwork moved so its lower-left corner is at (x, y) and scaled to `h` tall. */
function placeArt(a: { w: number; h: number; loops: Pt[][] }, x: number, y: number, h: number): { w: number; loops: Pt[][] } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of a.loops) for (const [px, py] of l) [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
  const k = y1 > y0 ? h / (y1 - y0) : 1;
  return { w: (x1 - x0) * k, loops: a.loops.map((l) => l.map(([px, py]): Pt => [x + (px - x0) * k, y + (py - y0) * k])) };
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
    const mid = W / 2;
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
      frame.push({ ...makeText(freshId(), mid, nameY, words, NAME_CAPS), name: `${label} — name`, align: "centre", font: "inter-bold" });
      // A dash either side of the name (its width estimated: bold capitals are about 0.72 of their height across).
      const half = (words.length * NAME_CAPS * 0.72) / 2;
      const [dash, gap, t] = [NAME_CAPS * 1.3, NAME_CAPS * 0.65, NAME_CAPS * 0.11];
      const yd = nameY + NAME_CAPS / 2;
      const bar = (a: number, b: number): Pt[] => [[a, yd - t / 2], [b, yd - t / 2], [b, yd + t / 2], [a, yd + t / 2]];
      frame.push({ ...makeShape(freshId(), `${label} — name dashes`, [bar(mid - half - gap - dash, mid - half - gap), bar(mid + half + gap, mid + half + gap + dash)].map(loop)), op: "engrave" });
    }
    if (s.details.trim()) frame.push({ ...makeText(freshId(), mid, nameY - DETAILS_CAPS - 3, s.details.trim(), DETAILS_CAPS), name: `${label} — details`, align: "centre" });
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
      const h = Math.min(STRIP - 8, 14);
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
export function wordsFit(s: PuzzleBaseSpec, withLogo: boolean): string[] {
  const [W] = boardSize(s);
  const room = W - 2 * s.margin - 2 * (ARROW_R * 1.3 + 4) - (withLogo ? 2 * 30 : 0);
  const out: string[] = [];
  const name = s.name.trim();
  if (s.engrave && name && name.length * NAME_CAPS * 0.72 + 2 * NAME_CAPS * 1.95 > room) out.push("The name is wider than the room beside the north arrow: make it shorter, or the frame wider.");
  if (s.engrave && s.details.trim().length * DETAILS_CAPS * 0.6 > room) out.push("The details line is wider than the room beside the north arrow: make it shorter, or the frame wider.");
  return out;
}
