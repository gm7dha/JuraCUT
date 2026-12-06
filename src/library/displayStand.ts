/**
 * The display stand (the owner's wish: for Coast & Contour's Island in slices and contour etches — boards finished
 * 6 mm thick — shown leaning back, the stand out of sight from the front). JuraCUT's own (no JuraCAD twin): it
 * engraves the brand's logo (brandLogo.ts). Pure.
 *
 * Three pieces that slot together, no glue: two legs and a brace. Each leg stands on its edge behind the board, square
 * to it: its front edge leans back at the display angle and the board rests on it, its bottom sits in a notch at the
 * leg's toe (a small lip in front stops it sliding), and its back edge comes down from the summit at the top of the
 * front edge as a mountain ridge. The brace stands behind the board, across both legs (a halving joint at each: the
 * brace's slots go up from its bottom, the legs' down from their shoulders), its top a skyline of peaks between the
 * legs and the logo engraved under them. Seen from the front only the two lips (the leg's thickness wide) show under
 * the board.
 *
 * Leg coordinates: x forwards (towards whoever looks at the board), y up, the table at y = 0; the board's bottom back
 * corner at (0, LIFT). Brace coordinates: x across, y up, its middle at x = 0.
 */
import type { Pt, Segment } from "../geometry/segments";
import { makeShape } from "../model/shapes";
import type { Item, Outline } from "../model/types";
import { BRAND_LOGO } from "./brandLogo";
import { inRows, loopOf, mm, n, placed, r6, take, type LibraryDesign, type Values } from "./kit";

/** How far the board's bottom sits above the table (the leg's material under the notch). */
export const LIFT = 4;
/** How far up the board the lip in front of it reaches (from the notch's floor, along the board). */
export const SEAT = 6;
/** The lip's thickness in front of the board. */
export const LIP = 4;
/** The share of the board's height the legs hold it up to (their summits stay well below its top). */
export const SUPPORT = 0.55;
/** The share of the board's width between the legs' middles. */
export const SPREAD = 0.55;
/** The brace's arch underneath (and the leg's): how high it rises. */
export const ARCH = 5;

/** The leg's ridge, top to bottom: share of the way back (from the summit to the shoulder), share of the height left. */
const RIDGE: [number, number][] = [
  [0, 1], [0.16, 0.78], [0.26, 0.83], [0.44, 0.48], [0.55, 0.54], [0.74, 0.2], [0.84, 0.24], [1, 0],
];
/** The brace's skyline, left to right between the legs: share of the way across, share of the peaks' height. */
const SKYLINE: [number, number][] = [
  [0, 0], [0.1, 0.25], [0.18, 0.18], [0.32, 0.7], [0.4, 0.55], [0.52, 1], [0.62, 0.62], [0.7, 0.72], [0.82, 0.35], [0.9, 0.42], [1, 0],
];

export interface StandSpec {
  /** The board's width and height (up its face), and thickness. */
  width: number;
  height: number;
  board: number;
  /** Degrees back from upright… measured from the table: 90 = upright. */
  angle: number;
  /** The stand's sheet thickness. */
  thickness: number;
  /** Room round the board in its notch. */
  clearance: number;
  /** The halving slots are drawn this much narrower (0 when Export's kerf does it). */
  kerf: number;
  mountains: boolean;
  logo: boolean;
}

export const specOf = (v: Values): StandSpec => ({
  width: n(v, "width"),
  height: n(v, "height"),
  board: n(v, "board"),
  angle: n(v, "angle"),
  thickness: n(v, "thickness"),
  clearance: n(v, "clearance"),
  kerf: n(v, "kerf"),
  mountains: v.mountains !== false,
  logo: v.logo !== false,
});

/** Everything the pieces' shapes are worked out from. */
export function standPlan(s: StandSpec) {
  const a = (s.angle * Math.PI) / 180;
  const [sin, cos] = [Math.sin(a), Math.cos(a)];
  const t = s.thickness;
  /** A point `u` up the board's back face from its bottom corner and `w` out in front of it. */
  const P = (u: number, w: number): Pt => [r6(-u * cos + w * sin), r6(LIFT + u * sin + w * cos)];
  const gap = s.board + s.clearance;
  const front = gap + LIP;
  const support = Math.min(SUPPORT * s.height, s.height - 15);
  const summit = P(support, 0);
  /** The brace's straight-topped height (the legs' shoulders): the joint is half of it each. */
  const shoulder = Math.max(30, 3 * t + 10);
  const peaks = Math.max(0, Math.min(40, summit[1] - 10 - shoulder));
  const run = Math.max(25, 0.45 * (summit[1] - shoulder));
  const ridgeEnd = summit[0] - run;
  const braceAt = ridgeEnd - (t / 2 + 6);
  const rear = braceAt - t / 2 - 12;
  const toe: Pt = [r6(P(-(LIFT + front * cos) / sin, front)[0]), 0];
  // Across: the legs' middles `spread` apart, the brace reaching `ear` past each.
  const ear = Math.max(10, 1.5 * t);
  const spread = Math.max(60, Math.min(SPREAD * s.width, s.width - t - 2 * ear - 30));
  const length = spread + t + 2 * ear;
  return { sin, cos, t, P, gap, front, support, summit, shoulder, peaks, run, ridgeEnd, braceAt, rear, toe, ear, spread, length, boardTop: LIFT + s.height * sin };
}

/** A closed outline of lines, with an arc wherever `arcs` marks the corner after which one starts (mid, to). */
function outlineOf(pts: Pt[], arcs: Map<number, [Pt, Pt]> = new Map()): Outline {
  const segments: Segment[] = [];
  for (let i = 0; i < pts.length; i++) {
    const arc = arcs.get(i);
    const to = pts[(i + 1) % pts.length];
    segments.push(arc ? { kind: "arc", from: pts[i], mid: arc[0], to: arc[1] } : { kind: "line", from: pts[i], to });
  }
  return { segments, closed: true };
}

/** The leg's outline (anticlockwise from its toe on the table). */
export function legOutline(s: StandSpec): Pt[] {
  const p = standPlan(s);
  const { P, gap, front, t, shoulder } = p;
  const slot = t - s.kerf;
  const ridge: Pt[] = (s.mountains ? RIDGE : [[0, 1], [1, 0]] as [number, number][]).map(([f, h]): Pt => [r6(p.summit[0] - f * p.run), r6(shoulder + h * (p.summit[1] - shoulder))]);
  return [
    p.toe,
    P(SEAT, front),
    P(SEAT, gap),
    P(0, gap),
    P(0, 0),
    ...ridge,
    [r6(p.braceAt + slot / 2), shoulder],
    [r6(p.braceAt + slot / 2), r6(shoulder / 2)],
    [r6(p.braceAt - slot / 2), r6(shoulder / 2)],
    [r6(p.braceAt - slot / 2), shoulder],
    [r6(p.rear), shoulder],
    [r6(p.rear), 0],
  ];
}

/** Where the leg's arch underneath starts and ends (it stands on its toe and its heel). */
export function legArch(s: StandSpec): [number, number] {
  const p = standPlan(s);
  return [r6(p.braceAt + s.thickness / 2 + 8), r6(Math.min(-10, p.toe[0] - 14))];
}

/** The brace's outline (anticlockwise from its bottom left corner), and the stretch between the legs (for the logo). */
export function braceOutline(s: StandSpec): { pts: Pt[]; arch: [number, number]; inner: [number, number] } {
  const p = standPlan(s);
  const { t, shoulder, spread, length } = p;
  const slot = t - s.kerf;
  const half = length / 2;
  const legL = -spread / 2;
  const legR = spread / 2;
  const notch = (x: number): Pt[] => [
    [r6(x - slot / 2), 0],
    [r6(x - slot / 2), r6(shoulder / 2)],
    [r6(x + slot / 2), r6(shoulder / 2)],
    [r6(x + slot / 2), 0],
  ];
  const inner: [number, number] = [r6(legL + t / 2 + 3), r6(legR - t / 2 - 3)];
  const sky: Pt[] = s.mountains && p.peaks > 0
    ? [...SKYLINE].reverse().map(([f, h]): Pt => [r6(inner[0] + f * (inner[1] - inner[0])), r6(shoulder + h * p.peaks)])
    : [];
  const arch: [number, number] = [r6(legL + t / 2 + 8), r6(legR - t / 2 - 8)];
  const pts: Pt[] = [
    [r6(-half), 0],
    ...notch(legL),
    [arch[0], 0],
    [arch[1], 0],
    ...notch(legR),
    [r6(half), 0],
    [r6(half), shoulder],
    ...sky,
    [r6(-half), shoulder],
  ];
  return { pts, arch, inner };
}

/** The logo's place on the brace: its height and bottom-left corner (null when there's no room for it). */
export function logoPlace(s: StandSpec): { h: number; x: number; y: number } | null {
  const p = standPlan(s);
  const { inner } = braceOutline(s);
  const aspect = BRAND_LOGO.w / BRAND_LOGO.h;
  const room = inner[1] - inner[0] - 10;
  const h = Math.min(room / aspect, p.shoulder - ARCH - 8, 14);
  if (h < 5) return null;
  return { h: r6(h), x: r6(-(h * aspect) / 2), y: r6(ARCH + 4 + (p.shoulder - ARCH - 8 - h) / 2) };
}

const archAt = (pts: Pt[], from: Pt, to: Pt, up: number): Map<number, [Pt, Pt]> => {
  const i = pts.findIndex((q) => q[0] === from[0] && q[1] === from[1]);
  return new Map([[i, [[r6((from[0] + to[0]) / 2), up], to] as [Pt, Pt]]]);
};

export function standProblems(s: StandSpec): string[] {
  const out: string[] = [];
  const p = standPlan(s);
  if (s.width < 100) out.push("The board must be at least 100 mm wide for the stand to fit behind it.");
  if (s.height < 80) out.push("The board must be at least 80 mm tall.");
  if (p.length > s.width - 10) out.push(`The brace would show past the board's sides: make the board wider than ${mm(Math.ceil(p.length + 10))}.`);
  if (p.summit[1] - p.shoulder < 25) out.push("The board is too short for the stand behind it: make it taller, or lean it back less.");
  if (s.kerf >= s.thickness / 2) out.push("The slot allowance must be less than half the stand's thickness.");
  const legDepth = p.toe[0] - p.rear;
  if (legDepth > 580 || p.summit[1] > 290) out.push("The legs are too big for the laser's bed: make the board shorter.");
  if (p.length > 580) out.push("The brace is too long for the laser's bed: make the board narrower.");
  return out;
}

/** How the board looks from the front: what shows of the stand (for the notes). */
export function frontShows(s: StandSpec): string {
  const p = standPlan(s);
  const lipTop = p.P(SEAT, p.front)[1];
  return `From the front only the two lips show, ${mm(s.thickness)} wide and about ${mm(Math.round(lipTop))} tall, under the board's bottom edge.`;
}

export const displayStand: LibraryDesign = {
  id: "display-stand",
  name: "Display stand",
  group: "Display stands",
  icon:
    '<path d="M34 40 L22 8" stroke-width="3" />' +
    '<path d="M36 40h2l-4-10" opacity=".7"/><path d="M8 40h28" /><path d="M30 24 L26 27 L24 25 L20 31 L17 30 L13 36 L10 36 L8 40" opacity=".7"/>',
  description:
    "A stand for Coast & Contour's island slices and contour etches, out of sight behind the board: two legs with a mountain ridge on their backs and a brace across them with a skyline of peaks and the Coast & Contour logo engraved on it. The three pieces slot together, no glue. The board leans back at the angle you choose (70° from the table is the usual for display), its bottom sitting in a notch at the legs' toes.",
  inputs: (m) => [
    { key: "width", label: "Board width", kind: "number", unit: "mm", default: 250, min: 100, max: 1000, help: "The width of the board you'll stand on it." },
    { key: "height", label: "Board height", kind: "number", unit: "mm", default: 200, min: 80, max: 1000, help: "From the board's bottom edge to its top, up its face." },
    { key: "board", label: "Board thickness", kind: "number", unit: "mm", default: 6, min: 1, max: 30, help: "How thick the board is where it sits in the notch: 6 mm for a slices base or an etch on 6 mm sheet." },
    { key: "angle", label: "Lean (degrees from the table)", kind: "count", default: 70, min: 55, max: 80, help: "90 would be upright. 70 (leaning back 20°) suits a shelf or table; 60 shows it more from above. Much steeper than 75 and island slices with tall fins lean forward enough to tip." },
    { key: "thickness", label: "Stand thickness", kind: "number", unit: "mm", default: m.thickness || 6, min: 2, max: 12, help: "The sheet you cut the stand from. Measure it: 6 mm plywood is often 5.8–6.2 mm." },
    { key: "clearance", label: "Room round the board", kind: "number", unit: "mm", default: 0.5, min: 0, max: 3, help: "The notch is this much wider than the board, so it drops in easily." },
    { key: "mountains", label: "Mountain ridge and skyline", kind: "toggle", default: true, help: "The legs' backs and the brace's top cut as mountains. Off: plain straight edges." },
    { key: "logo", label: "Coast & Contour logo", kind: "toggle", default: true, help: "Engraved on the brace, under its peaks." },
    { key: "kerf", label: "Slot allowance", kind: "number", unit: "mm", default: 0, min: 0, max: 1, help: "The joints' slots are drawn this much narrower so they fit snugly. Leave at 0 if you tick “Allow for the kerf” when you export." },
  ],
  problems: (v) => standProblems(specOf(v)),
  make: (v, ids) => {
    const s = specOf(v);
    const leg = legOutline(s);
    const [a0, a1] = legArch(s);
    const legPts: Pt[] = [...leg];
    // The arch under the leg: between the heel and the toe, along the table.
    const heelIdx = legPts.length - 1;
    legPts.splice(heelIdx + 1, 0, [a0, 0], [a1, 0]);
    const legArcs = archAt(legPts, [a0, 0], [a1, 0], ARCH);
    const legs = [1, 2].map((k) => makeShape(take(ids), `Stand leg ${k}`, [outlineOf(legPts, legArcs)]));
    const brace = braceOutline(s);
    const braceArcs = archAt(brace.pts, [brace.arch[0], 0], [brace.arch[1], 0], ARCH);
    const group = take(ids);
    const braceItem: Item = { ...makeShape(take(ids), "Stand brace", [outlineOf(brace.pts, braceArcs)]), group };
    const pieces: Item[][] = [[legs[0]], [legs[1]]];
    const notes = [
      "3 pieces: two legs and the brace. Stand the legs on their edges, slide the brace down over them (its slots onto theirs), then sit the board's bottom edge in the notches at the legs' toes and lean it back.",
      frontShows(s),
    ];
    const place = s.logo ? logoPlace(s) : null;
    if (place) {
      const k = place.h / BRAND_LOGO.h;
      const loops = BRAND_LOGO.loops.map((l) => loopOf(l.map(([x, y]): Pt => [r6(place.x + x * k), r6(place.y + y * k)])));
      pieces.push([braceItem, { ...makeShape(take(ids), "Stand brace — Coast & Contour logo", loops), op: "engrave", group }]);
      notes.push("Turn the brace so the logo faces the back: it's seen from behind and from the sides.");
    } else {
      pieces.push([braceItem]);
      if (s.logo) notes.push("The brace is too small for the logo, so it's left off.");
    }
    return { items: placed(inRows(pieces, 6)), notes };
  },
};

export const DISPLAY_STANDS: LibraryDesign[] = [displayStand];
