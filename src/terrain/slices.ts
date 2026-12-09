/**
 * Island in slices (pure): a real island as a row of standing plywood fins, each one slice of the land along a line —
 * its top edge the ground along that line, its ends the coast — slotted into a base board. Seen from above, the fins'
 * ends trace the island's own coastline. Heights come from the same tiles as the Island relief.
 *
 * Board coordinates are mm, x right (east), y up (north). A fin is cut flat: x along it, y up from the board's surface,
 * its tabs reaching down through the base's slots.
 */
import { keyTabs, type KeyFin } from "./finKeys";
import { pathPoints, pointInPolygon, type Pt, type Segment } from "../geometry/segments";
import { filledLoops } from "../geometry/artFill";
import { heightAt, type HeightGrid } from "./elevation";
import { distanceTransform, fillEnclosed, keepLand, onlyCells, stretches, type IslandLand } from "./islandLand";
import { leaveOutIslands, listIslands, type IslandInfo, type NamedPoint } from "./islandList";
import { gridToLatLon } from "./osGrid";
import { clipToRings, RingIndex, traceMask, type ReliefArea } from "./relief";
import { COAST_NOT_USED, COAST_TOLERANCE, keptRings, landFromCoast, ringSegments } from "./coastShape";

export type SliceBase = "coast" | "rect" | "round";

export interface SliceSpec {
  /** The island's longer side on the board (mm). */
  size: number;
  /** The fins' material thickness (mm) — and the base's too, unless `baseThickness` says otherwise. */
  thickness: number;
  /**
   * The base's thickness (mm; missing = the same as the fins): the tabs reach exactly through it, so fins of 3 mm
   * plywood can stand in a 6 mm walnut base.
   */
  baseThickness?: number;
  /** How many lines of fins across the island. */
  fins: number;
  /**
   * Fins spaced with a gap as wide as the fins between each (a fin, a gap, a fin…), and as many as fit across the island;
   * `fins` is then ignored (missing = `fins` lines spread evenly, as before).
   */
  evenGaps?: boolean;
  /** With even gaps: how far the fins are moved sideways from centred (mm, across them; missing = 0), and the
   * second set's (crossed). Any fin that then fits at either side is added. */
  shift?: number;
  shift2?: number;
  /**
   * The way the fins run, degrees anticlockwise from west–east: 0 west–east, 90 south–north, 45 south-west to north-east,
   * 135 north-west to south-east.
   */
  angle: number;
  /** Height multiplier: × true scale. */
  exaggeration: number;
  /** A fin's height at sea level (mm above the base), so even the coast ends stand up. */
  lift: number;
  /** The hills' shape: below 1 lifts the low ground (more of the island stands up), above 1 sharpens the peaks. */
  curve: number;
  /** Smoothing along each fin (mm): 0 keeps every bump. */
  smooth: number;
  /** Heights at or below this (m) are sea. */
  sea: number;
  /** Which land: every island, only the biggest, or all of it (land running off the area's edge too). */
  land: IslandLand;
  /** Islands smaller than this across (mm on the board) are left out; 0 keeps every one big enough to cut. */
  smallest: number;
  /** Islands left out by hand (their keys, islandList.ts); missing = none. */
  leaveOut?: string[];
  /** The base's shape: the island's own outline grown by `margin`, a rectangle, or round. */
  base: SliceBase;
  /** How far the base reaches past the coast (mm). */
  margin: number;
  /**
   * A rectangular base turned this many degrees anticlockwise (missing = 0, square to the board). It stays just big
   * enough to hold the coast and the margin, and the name turns with it.
   */
  baseAngle?: number;
  /** Each tab's length along the fin (mm). */
  tab: number;
  /** Extra room in each slot (mm), on top of the kerf allowance Export adds. */
  fit: number;
  /** Score the coastline onto the base, between the fins. */
  coastOnBase: boolean;
  /** A second set of fins square to the first, joined where they cross by halving joints (an egg-crate grid). */
  crossed: boolean;
  /** Engrave each fin's number on it and beside its slots, so they go back in the right order. */
  numbers: boolean;
  /**
   * A build guide instead of numbers on the base (missing = no): the fins keep their numbers, but the base is left
   * clean, and a picture of the base with each fin's number where it stands is saved to build from.
   */
  guide?: boolean;
  /**
   * An alignment line (missing = no): one line scored across the base crossing every fin once, and a matching tick
   * scored at each fin's foot — line the tick up with the line and the fin is in its place, the right way round.
   */
  alignLine?: boolean;
  /**
   * Keyed tabs (missing = no): each fin's tabs get their own sizes and places so it goes into its own slots only, the
   * right way round — then no numbers are needed. A fin that can't be keyed (room for one tab only) is numbered anyway.
   */
  keyed?: boolean;
  /**
   * A rectangular base also gets a line of details under the name — where it is, its highest point and how much the
   * heights are stretched — and a north arrow (missing = no).
   */
  details?: boolean;
  /**
   * A rectangular base carries Coast & Contour's box logo (bottom right) and the island's insert-card block (bottom left),
   * as on the packaging, with the north arrow in a top corner (missing = no; needs the island's `BrandArt`).
   */
  brand?: boolean;
  /** Words engraved along the bottom of a rectangular or round base. */
  name: string;
}

export const SLICE_DEFAULTS: SliceSpec = {
  size: 250,
  thickness: 3,
  fins: 30,
  angle: 0,
  exaggeration: 4,
  lift: 4,
  curve: 1,
  smooth: 1.5,
  sea: 0.5,
  land: "islands",
  smallest: 0,
  base: "coast",
  margin: 8,
  tab: 8,
  fit: 0.1,
  coastOnBase: true,
  crossed: false,
  numbers: true,
  name: "",
};

/** The shortest fin an island the fin lines missed may have (mm): room for a 3 mm tab and the ends beside it. */
export const ISLAND_FIN = 9;

/** Room left uncut at each end of a fin, beside its outer tabs (mm). */
export const TAB_END = 3;
/** About one tab every so many mm along a fin. */
export const TAB_EVERY = 45;
/** Fins shorter than this (mm) are left out: too small to stand in a slot. */
export const SHORTEST_FIN = 10;
/** Board left between neighbouring slots (mm), so the base doesn't break between them. */
export const LEAST_WEB = 1.5;
/** Most fins across with even gaps (a fin and a gap each, the fins' thickness). */
export const MOST_EVEN_FINS = 400;
/** Steps (mm) the ground is read at along a fin. */
const STEP = 0.5;
/** Land grid cells across the area. */
const GRID_CELLS = 900;

export interface Fin {
  /** 1, 2, 3… across the island; a line crossing water in several places gives several fins with the same number. */
  number: number;
  /** "12", or "12a", "12b"… along the line. */
  label: string;
  /** Where it stands on the board (mm): from `from` to `to`, centred on that line. */
  from: Pt;
  to: Pt;
  length: number;
  /** The fin cut flat: x along it, y up from the base's surface; the tabs reach down through the base (−its thickness). */
  outline: Pt[];
  /** The top edge's height (mm above the base) every so often along it — for the preview. */
  profile: Pt[];
  /** The middles of its tabs, mm along it. */
  tabs: number[];
  /** Each tab's size along the fin (mm), in the same order. */
  tabWidths: number[];
  /** Keyed tabs that fit only its own slots, the right way round (so it needs no number). */
  keyed: boolean;
  /** With an alignment line: where it crosses the fin, mm along it (its tick goes there). */
  mark?: number;
  /** Which set (crossed fins): 0 the first, notched from the top where they cross; 1 the second, notched from below. */
  set: 0 | 1;
  /** Where other fins cross it (mm along it). */
  crossings: number[];
  /** Its tallest point above the base (mm). */
  tallest: number;
}

export interface SliceIsland extends IslandInfo {
  /** On the board, or why not. */
  kept: boolean;
  why?: "chosen" | "small";
  fins: number;
}

export interface Slices {
  /** The land's box on the board (mm, from 0, 0). */
  width: number;
  height: number;
  /** The kept coast, as loops (mm). */
  coast: Segment[][];
  /** Where the coast came from: OpenStreetMap's coastline, or traced round the heights. */
  coastFrom: "map" | "heights";
  /**
   * Every separate island the usual rules kept, biggest first: whether it's on the board (left out by hand — `chosen` —,
   * or too small — `small`) and how many fins stand on it.
   */
  islands: SliceIsland[];
  coastRings: Pt[][];
  /** The base: its outer loops (a coast-shaped base may be several), or a rectangle, or a circle. */
  base: { kind: "coast"; loops: Pt[][] } | { kind: "rect"; x: number; y: number; w: number; h: number; angle: number } | { kind: "round"; cx: number; cy: number; r: number };
  /** Slots through the base, one per tab (closed rectangles, mm). */
  slots: Pt[][];
  fins: Fin[];
  /** Where each fin's number goes on the base (beside its first slot), and the way it reads. */
  /** The alignment line on the base (open lines, scored), when asked for. */
  alignLines: Pt[][];
  /** Numbers on the base: each centred on its fin's line (where the fin then hides it), reading along it. */
  labels: { at: Pt; text: string; angle: number; size: number }[];
  /** The name along the base's bottom, or null; a round base bends it (curve: TextItem.curve). */
  name: { at: Pt; size: number; curve?: number; angle?: number } | null;
  /** The details line under the name (a rectangular base with `details`), centred on `at`. */
  info: { at: Pt; size: number; text: string; angle?: number } | null;
  /** The north arrow (a rectangular base with `details` or `brand`): its middle and length; it points up the board (north). */
  compass: { at: Pt; r: number } | null;
  /** Coast & Contour's logo and the insert card's island block, on the board (engraved; even–odd loops), or null. */
  brand: { name: Pt[][]; info: Pt[][]; logo: Pt[][]; outline: Pt[][] } | null;
  /** Highest ground (m), mm of board per m across, and mm of fin per m up. */
  highest: number;
  scale: number;
  upScale: number;
  /** The tallest fin above the base (mm), and the spacing between fins (mm). */
  tallest: number;
  spacing: number;
  warnings: string[];
}

/** A base turn in degrees, kept between −180 and 180 (missing or not a number = 0). */
export function baseTurn(a: number | undefined): number {
  if (!Number.isFinite(a)) return 0;
  const t = ((((a as number) % 360) + 540) % 360) - 180;
  return Math.abs(t) < 1e-9 || t === -180 ? (t === -180 ? 180 : 0) : t;
}

/** The least turn (−45…45°) that puts a rectangle's edges along fins running at `angle`, so the name still reads. */
export function squareTo(angle: number): number {
  const t = ((((baseTurn(angle) % 90) + 135) % 90) - 45);
  return Math.abs(t) < 1e-9 ? 0 : Math.round(t * 1000) / 1000;
}

/** A rectangular base's corners on the board, turned about its middle. */
export function rectCorners(b: { x: number; y: number; w: number; h: number; angle: number }): Pt[] {
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  const B = (b.angle * Math.PI) / 180;
  const [c, s] = [Math.cos(B), Math.sin(B)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Pt => {
    const [u, v] = [(i * b.w) / 2, (j * b.h) / 2];
    return [cx + u * c - v * s, cy + u * s + v * c];
  });
}

export function sliceProblems(s: SliceSpec): string[] {
  const out: string[] = [];
  if (!(s.thickness >= 0.5 && s.thickness <= 20)) out.push("Give the fins' thickness, between 0.5 and 20 mm.");
  if (s.baseThickness !== undefined && !(s.baseThickness >= 0.5 && s.baseThickness <= 30)) out.push("Give the base's thickness, between 0.5 and 30 mm.");
  if (!(s.size >= 50)) out.push("Make the island at least 50 mm across.");
  if (!s.evenGaps && !(s.fins >= 3 && s.fins <= 200)) out.push("Use between 3 and 200 fins.");
  if (s.evenGaps && s.size / (2 * s.thickness) > MOST_EVEN_FINS) out.push(`With a gap as wide as the fins, that's more than ${MOST_EVEN_FINS} fins across: use thicker material or make the island smaller.`);
  if (!s.evenGaps && s.size / Math.max(1, s.fins) < s.thickness + LEAST_WEB) out.push(`That's too many fins for this size: they'd be closer than the plywood is thick. Use at most ${Math.floor(s.size / (s.thickness + LEAST_WEB))}, or make it bigger.`);
  if (!(s.exaggeration > 0)) out.push("The height multiplier must be more than 0.");
  if (!(s.tab >= 3)) out.push("Make the tabs at least 3 mm long.");
  if (s.lift < 1) out.push("Give the fins at least 1 mm of height at the coast.");
  return out;
}

/** An open polyline with points closer than `tol` to the line between their neighbours dropped (Douglas–Peucker). */
export function simplifyLine(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [dx, dy] = [pts[b][0] - ax, pts[b][1] - ay];
    const L = Math.hypot(dx, dy) || 1e-12;
    let [far, at] = [-1, -1];
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A running mean over `reach` mm either side (twice, so it's smooth), ends kept. */
function smoothed(v: number[], step: number, reach: number): number[] {
  const r = Math.round(reach / step);
  if (r < 1 || v.length < 3) return v;
  let cur = v;
  for (let pass = 0; pass < 2; pass++) {
    const out = cur.slice();
    for (let i = 1; i < cur.length - 1; i++) {
      const [a, b] = [Math.max(0, i - r), Math.min(cur.length - 1, i + r)];
      let sum = 0;
      for (let j = a; j <= b; j++) sum += cur[j];
      out[i] = sum / (b - a + 1);
    }
    cur = out;
  }
  return cur;
}

/** The slices from heights covering `area`. Throws (a plain message) when there's no land. */
/**
 * `coast`: OpenStreetMap's coastline round the area (OS grid m, as fetched — coastline.ts), which, when it fits the
 * heights, decides where the land is and gives the coast its real shape (coastShape.ts); missing = the heights alone.
 * `names`: islands named on the map (OS grid m), for the list of islands. `art`: the island's Coast & Contour logo and
 * card (public/brand/<id>.json), for `brand`.
 */
export function makeSlices(grid: HeightGrid, area: ReliefArea, s: SliceSpec, coast?: [number, number][][] | null, names?: NamedPoint[], art?: BrandArt | null): Slices {
  const warnings: string[] = [];
  const cellM = Math.max(area.width, area.height) / GRID_CELLS;
  const nx = Math.max(2, Math.ceil(area.width / cellM));
  const ny = Math.max(2, Math.ceil(area.height / cellM));
  const N = nx * ny;
  const hs = new Float32Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = heightAt(grid, area.sw.e + (i + 0.5) * cellM, area.sw.n + (j + 0.5) * cellM);
  const heightOf = (c: number) => hs[c];
  const isLand = new Uint8Array(N);
  for (let c = 0; c < N; c++) isLand[c] = hs[c] > s.sea ? 1 : 0;
  const fromCoast = landFromCoast(coast, area.sw, cellM, nx, ny, heightOf);
  if (fromCoast) isLand.set(fromCoast.mask);
  else if (coast?.length) warnings.push(COAST_NOT_USED);
  keepLand(isLand, nx, ny, s.land, warnings, area.only ? onlyCells(area.only, area.sw, cellM) : undefined, heightOf);
  // Small lochs closed in by the land are filled (fins run across them); big ones at sea level stay water.
  const box = () => {
    let [i0, i1, j0, j1] = [nx, -1, ny, -1];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        if (isLand[j * nx + i]) [i0, i1, j0, j1] = [Math.min(i0, i), Math.max(i1, i), Math.min(j0, j), Math.max(j1, j)];
    return [i0, i1, j0, j1];
  };
  let [i0, i1, j0, j1] = box();
  if (i1 < 0) throw new Error("There's no land in this area — it's all sea.");
  let k = s.size / (Math.max(i1 - i0 + 1, j1 - j0 + 1) * cellM);
  const seaPoints = new Set<number>();
  for (const p of area.only?.sea ?? []) {
    const [i, j] = [Math.floor((p.e - area.sw.e) / cellM), Math.floor((p.n - area.sw.n) / cellM)];
    if (i >= 0 && j >= 0 && i < nx && j < ny) seaPoints.add(j * nx + i);
  }
  // With the map's coastline, sea it closes in is real sea (a lagoon): only pinholes are filled.
  fillEnclosed(isLand, nx, ny, heightOf, (cells, lowest) => (fromCoast ? cells.length * (cellM * k) ** 2 < 4 : !cells.some((c) => seaPoints.has(c)) && (lowest > s.sea || cells.length * (cellM * k) ** 2 < 20)));
  // The islands, listed; those left out by hand go first.
  const listed = listIslands(isLand, nx, ny, heightOf, area.sw, cellM, names);
  const chosenOut = new Set(leaveOutIslands(isLand, listed.ids, listed.islands, s.leaveOut) ? s.leaveOut : []);
  // Small islands left out when asked (by their size on the board).
  const least = Math.max(6, s.smallest * s.smallest);
  const masses = stretches(nx, ny, (c) => isLand[c] === 1);
  const cells = new Array<number>(masses.count).fill(0);
  for (let c = 0; c < N; c++) if (masses.id[c] >= 0) cells[masses.id[c]]++;
  const small = cells.map((n) => n * (cellM * k) ** 2 < least);
  const dropped = small.filter((x, i) => x && cells[i] > 0).length;
  if (dropped && masses.count > 1) {
    for (let c = 0; c < N; c++) if (masses.id[c] >= 0 && small[masses.id[c]]) isLand[c] = 0;
    if (s.smallest > 0) warnings.push(`${dropped} small ${dropped === 1 ? "island is" : "islands are"} left out (smaller than ${s.smallest} mm across).`);
  }
  [i0, i1, j0, j1] = box();
  if (i1 < 0) throw new Error("Every island here is smaller than the smallest you asked for — let smaller ones in.");
  k = s.size / (Math.max(i1 - i0 + 1, j1 - j0 + 1) * cellM);
  const cellMm = cellM * k;
  // The land's own grid, with room for the base's margin round it; row 0 = north.
  const pad = Math.ceil(s.margin / cellMm) + 2;
  const [a0, b0] = [i0 - pad, j0 - pad];
  const w = i1 - i0 + 1 + 2 * pad;
  const h = j1 - j0 + 1 + 2 * pad;
  const bits = new Uint8Array(w * h);
  let highest = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [i, j] = [a0 + x, b0 + h - 1 - y];
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const c = j * nx + i;
      bits[y * w + x] = isLand[c];
      if (isLand[c]) highest = Math.max(highest, hs[c]);
    }
  const e0 = area.sw.e + a0 * cellM;
  const n0 = area.sw.n + b0 * cellM;
  // The coast: the map's own lines for the land kept, else traced round the cells.
  const mapRings = fromCoast
    ? keptRings(
        fromCoast.rings,
        (e, n) => {
          const [i, j] = [Math.floor((e - area.sw.e) / cellM), Math.floor((n - area.sw.n) / cellM)];
          return i >= 0 && j >= 0 && i < nx && j < ny && isLand[j * nx + i] === 1;
        },
        cellM,
        (e, n) => [(e - e0) * k, (n - n0) * k],
        COAST_TOLERANCE,
        6,
      )
    : [];
  const trace = mapRings.length ? { loops: mapRings.map(ringSegments) } : traceMask(bits, w, h, cellMm, 6);
  if (!trace.loops.length) throw new Error("The land here is too small at this size — make it bigger.");
  const coastRings = mapRings.length ? mapRings : trace.loops.map((l) => pathPoints(l, true, 0.02));
  const index = new RingIndex(coastRings, 4);
  const upScale = k * s.exaggeration;
  // Height above the sea (m), shaped by the curve: the highest ground stays where it is.
  const top = Math.max(1e-9, highest - s.sea);
  const curve = s.curve > 0 ? s.curve : 1;
  const ground = (p: Pt) => {
    const m = Math.max(0, heightAt(grid, e0 + p[0] / k, n0 + p[1] / k) - s.sea);
    return curve === 1 ? m : top * Math.min(1, m / top) ** curve;
  };

  // The land's box on the board (the coast's own points).
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of coastRings) for (const [x, y] of r) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];

  // The fins: lines `spacing` apart across the island, square to the way they run — and, crossed, a second set square
  // to the first, the same distance apart.
  const T = s.thickness;
  /** How deep the tabs go: through the base. */
  const B = baseThicknessOf(s);
  const notchW = T + s.fit;
  type Run = { set: 0 | 1; row: number; part: number; parts: number; a: Pt; b: Pt; dir: Pt; L: number; start: number; end: number; island?: boolean };
  let spacing = 0;
  let tooShort = 0;
  const lines = (set: 0 | 1): Run[] => {
    const A = ((s.angle + (set ? 90 : 0)) * Math.PI) / 180;
    const [ca, sa] = [Math.cos(A), Math.sin(A)];
    let [umin, umax, vmin, vmax] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const r of coastRings)
      for (const p of r) {
        // Along the fins (u) and across them (v).
        const u = p[0] * ca + p[1] * sa;
        const v = -p[0] * sa + p[1] * ca;
        [umin, umax, vmin, vmax] = [Math.min(umin, u), Math.max(umax, u), Math.min(vmin, v), Math.max(vmax, v)];
      }
    // Even gaps: a fin every 2 × its thickness (the gap between them as wide as a fin), as many as fit, the row centred.
    const pitch = 2 * T;
    const count = s.evenGaps
      ? Math.max(1, Math.floor((vmax - vmin) / pitch))
      : set ? Math.max(1, Math.round((vmax - vmin) / spacing)) : Math.max(1, Math.round(s.fins));
    const gap = s.evenGaps ? pitch : (vmax - vmin) / count;
    let first = s.evenGaps ? (vmin + vmax) / 2 - ((count - 1) / 2) * pitch : vmin + 0.5 * gap;
    let rows = count;
    const moved = s.evenGaps ? (set ? s.shift2 : s.shift) ?? 0 : 0;
    if (moved) {
      // Moved sideways: the same pitch from the new place, with every fin that now fits.
      first += moved;
      while (first - pitch > vmin) first -= pitch;
      while (first < vmin && first + pitch < vmax) first += pitch;
      rows = Math.max(1, Math.floor((vmax - first) / pitch) + 1);
    }
    if (!set) spacing = gap;
    const at = (u: number, v: number): Pt => [u * ca - v * sa, u * sa + v * ca];
    const out: Run[] = [];
    for (let i = 0; i < rows; i++) {
      const v = first + i * gap;
      const runs = clipToRings([at(umin - 5, v), at(umax + 5, v)], index, 0).filter((r) => r.length >= 2);
      const parts = runs.map((r) => [r[0], r[r.length - 1]] as [Pt, Pt]).filter(([p, q]) => {
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]) >= SHORTEST_FIN;
        if (!long) tooShort++;
        return long;
      });
      parts.forEach(([p, q], n) => {
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        out.push({ set, row: i + 1, part: n, parts: parts.length, a: p, b: q, dir: [(q[0] - p[0]) / L, (q[1] - p[1]) / L], L, start: 0, end: L });
      });
    }
    return out;
  };
  const runs = lines(0);
  if (s.crossed) runs.push(...lines(1));
  // An island the lines missed (smaller than the gap between them, or too narrow for a full-length fin) gets one fin of
  // its own: along its longest line the way the fins run — or, when that's too short to hold a tab, square to it.
  const outers = coastRings.filter((r, i) => coastRings.filter((q, j) => j !== i && pointInPolygon(r[0], q)).length % 2 === 0);
  let lonely = 0;
  for (const ring of outers) {
    if (runs.some((r) => pointInPolygon([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], ring))) continue;
    const own = new RingIndex([ring], 4);
    let best = null as { set: 0 | 1; a: Pt; b: Pt; L: number } | null;
    for (const set of [0, 1] as const) {
      const A = ((s.angle + (set ? 90 : 0)) * Math.PI) / 180;
      const [ca, sa] = [Math.cos(A), Math.sin(A)];
      const us = ring.map((p) => p[0] * ca + p[1] * sa);
      const vs = ring.map((p) => -p[0] * sa + p[1] * ca);
      const [umin, umax, vmin, vmax] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
      const at = (u: number, v: number): Pt => [u * ca - v * sa, u * sa + v * ca];
      const tries = Math.max(8, Math.min(200, Math.ceil((vmax - vmin) / 0.25)));
      for (let t = 0; t < tries; t++) {
        const v = vmin + ((t + 0.5) / tries) * (vmax - vmin);
        for (const r of clipToRings([at(umin - 5, v), at(umax + 5, v)], own, 0)) {
          if (r.length < 2) continue;
          const [p, q] = [r[0], r[r.length - 1]];
          const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (!best || L > best.L) best = { set, a: p, b: q, L };
        }
      }
      if (best && best.L >= ISLAND_FIN) break;
    }
    if (!best || best.L < ISLAND_FIN) {
      lonely++;
      continue;
    }
    const row = Math.max(0, ...runs.filter((r) => r.set === best!.set).map((r) => r.row)) + 1;
    runs.push({ set: best.set, row, part: 0, parts: 1, a: best.a, b: best.b, dir: [(best.b[0] - best.a[0]) / best.L, (best.b[1] - best.a[1]) / best.L], L: best.L, start: 0, end: best.L, island: true });
  }
  if (lonely) warnings.push(`${lonely} ${lonely === 1 ? "island is" : "islands are"} too small to stand even a short fin (${ISLAND_FIN} mm): only ${lonely === 1 ? "its" : "their"} coastline is scored on the base. Make the board bigger, or leave ${lonely === 1 ? "it" : "them"} out (untick ${lonely === 1 ? "it" : "them"} in the list, or raise "Leave out islands smaller than").`);
  if (spacing < T + LEAST_WEB)
    warnings.push(
      s.evenGaps
        ? `With a gap as wide as the fins, only ${(spacing - notchW).toFixed(1)} mm of base is left between the slots, so it will be weak there: use thicker fins, or a thicker base.`
        : `The fins are only ${spacing.toFixed(1)} mm apart — little more than the plywood — so the base will be weak between the slots. Use fewer fins.`,
    );

  // Where fins of the two sets cross (mm along each). A crossing close to a fin's end would leave a sliver past the
  // joint: that fin stops short of the other instead, clear by the slot room.
  type Cross = { r: Run; q: Run; t: number; u: number };
  let crosses: Cross[] = [];
  if (s.crossed) {
    const near = T / 2 + 1.5;
    const all: Cross[] = [];
    for (const r of runs)
      if (r.set === 0)
        for (const q of runs) {
          if (q.set !== 1) continue;
          const den = r.dir[0] * q.dir[1] - r.dir[1] * q.dir[0];
          if (Math.abs(den) < 1e-9) continue;
          const [dx, dy] = [q.a[0] - r.a[0], q.a[1] - r.a[1]];
          const t = (dx * q.dir[1] - dy * q.dir[0]) / den;
          const u = (dx * r.dir[1] - dy * r.dir[0]) / den;
          if (t > -near && t < r.L + near && u > -near && u < q.L + near) all.push({ r, q, t, u });
        }
    const clear = T / 2 + s.fit + 0.3;
    for (const c of all) {
      for (const [run, x] of [
        [c.r, c.t],
        [c.q, c.u],
      ] as [Run, number][]) {
        if (x < near) run.start = Math.max(run.start, x + clear);
        else if (x > run.L - near) run.end = Math.min(run.end, x - clear);
      }
    }
    crosses = all.filter((c) => c.t > c.r.start + near && c.t < c.r.end - near && c.u > c.q.start + near && c.u < c.q.end - near);
  }

  // Each fin's ground, smoothed: its top edge everywhere along it.
  type Built = { run: Run; L: number; a: Pt; step: number; hgt: number[] };
  const built = new Map<Run, Built>();
  for (const r of runs) {
    const L = r.end - r.start;
    if (L < (r.island ? ISLAND_FIN : SHORTEST_FIN)) {
      tooShort++;
      continue;
    }
    const a: Pt = [r.a[0] + r.dir[0] * r.start, r.a[1] + r.dir[1] * r.start];
    const n = Math.max(2, Math.ceil(L / STEP));
    const step = L / n;
    const raw: number[] = [];
    for (let q = 0; q <= n; q++) raw.push(ground([a[0] + r.dir[0] * q * step, a[1] + r.dir[1] * q * step]));
    built.set(r, { run: r, L, a, step, hgt: smoothed(raw, step, s.smooth) });
  }
  const topAt = (f: Built, x: number) => {
    const q = Math.max(0, Math.min(f.hgt.length - 1, x / f.step));
    const i = Math.min(f.hgt.length - 2, Math.floor(q));
    return s.lift + (f.hgt[i] + (f.hgt[i + 1] - f.hgt[i]) * (q - i)) * upScale;
  };
  // Halving joints: the first set notched from the top, the second from the bottom, each half way up where they cross.
  const notches = new Map<Run, { x: number; m: number }[]>();
  for (const c of crosses) {
    const [fr, fq] = [built.get(c.r), built.get(c.q)];
    if (!fr || !fq) continue;
    const [x, y] = [c.t - c.r.start, c.u - c.q.start];
    const m = Math.min(topAt(fr, x), topAt(fq, y)) / 2;
    notches.set(c.r, [...(notches.get(c.r) ?? []), { x, m }]);
    notches.set(c.q, [...(notches.get(c.q) ?? []), { x: y, m }]);
  }

  // Each fin's tabs: about one every TAB_EVERY mm, spread evenly, clear of the ends — and of the second set's bottom
  // notches; keyed, each fin's sizes and places are then varied until it fits only its own slots.
  const keyFins: KeyFin[] = [];
  for (const f of built.values()) {
    const { run, L, a } = f;
    const cuts = notches.get(run) ?? [];
    const tab = Math.min(s.tab, L - 2 * TAB_END);
    const many = Math.max(1, Math.round(L / TAB_EVERY));
    const room = L - 2 * TAB_END - tab;
    const wanted = Array.from({ length: many }, (_, j) => TAB_END + tab / 2 + (many === 1 ? room / 2 : (room * j) / (many - 1)));
    const below = run.set === 1 ? cuts : [];
    const free = (c: number, w: number) => c - w / 2 >= TAB_END - 1e-9 && c + w / 2 <= L - TAB_END + 1e-9 && below.every((n) => Math.abs(c - n.x) >= w / 2 + notchW / 2 + 1);
    const tabs: number[] = [];
    for (const c0 of wanted) {
      let best: number | null = null;
      for (let d = 0; d <= L; d += 0.5) {
        for (const c of [c0 - d, c0 + d])
          if (free(c, tab) && tabs.every((t) => Math.abs(t - c) >= tab + 2)) {
            best = c;
            break;
          }
        if (best !== null) break;
      }
      if (best !== null) tabs.push(best);
    }
    tabs.sort((p, q) => p - q);
    keyFins.push({ line: `${run.set}:${run.row}`, start: a[0] * run.dir[0] + a[1] * run.dir[1], length: L, tab, wanted: tabs, free });
  }
  const keyed = s.keyed ? keyTabs(keyFins, s.fit) : keyFins.map((k) => ({ tabs: k.wanted.map((c) => ({ c, w: k.tab })), unique: false }));

  const fins: Fin[] = [];
  const slots: Pt[][] = [];
  const labels: Slices["labels"] = [];
  let finAt = -1;
  for (const f of built.values()) {
    finAt++;
    const { run, L, a, step, hgt } = f;
    const dir = run.dir;
    const prefix = s.crossed ? (run.set ? "B" : "A") : "";
    const label = `${prefix}${run.row}${run.parts > 1 ? String.fromCharCode(97 + run.part) : ""}`;
    const cuts = (notches.get(run) ?? []).sort((p, q) => p.x - q.x);
    const dense = hgt.map((m, q): Pt => [q * step, s.lift + m * upScale]);
    const profile = simplifyLine(dense, 0.05);
    // The top edge, with the first set's notches cut down into it (each stretch between them simplified on its own).
    const topEdge: Pt[] = [];
    let from = 0;
    const stretch = (x0: number, x1: number) => {
      const pts = dense.filter((p) => p[0] > x0 && p[0] < x1);
      return simplifyLine([[x0, topAt(f, x0)], ...pts, [x1, topAt(f, x1)]], 0.05);
    };
    for (const c of run.set === 0 ? cuts : []) {
      topEdge.push(...stretch(from, c.x - notchW / 2));
      topEdge.push([c.x - notchW / 2, c.m], [c.x + notchW / 2, c.m]);
      from = c.x + notchW / 2;
    }
    topEdge.push(...stretch(from, L));
    const own = keyed[finAt];
    const tabs = own.tabs.map((t) => t.c);
    const widths = own.tabs.map((t) => t.w);
    const below = run.set === 1 ? cuts : [];
    // The bottom edge: tabs down through the base, the second set's notches up.
    const bottom: Pt[] = [[0, 0]];
    const marks = [...own.tabs.map((t) => ({ x: t.c, tab: true, m: 0, w: t.w })), ...below.map((n) => ({ x: n.x, tab: false, m: n.m, w: 0 }))].sort((p, q) => p.x - q.x);
    for (const k of marks)
      if (k.tab) bottom.push([k.x - k.w / 2, 0], [k.x - k.w / 2, -B], [k.x + k.w / 2, -B], [k.x + k.w / 2, 0]);
      else bottom.push([k.x - notchW / 2, 0], [k.x - notchW / 2, k.m], [k.x + notchW / 2, k.m], [k.x + notchW / 2, 0]);
    bottom.push([L, 0]);
    const outline = [...bottom, ...topEdge.slice().reverse()];
    const tallest = Math.max(...profile.map((p) => p[1]));
    const to: Pt = [a[0] + dir[0] * L, a[1] + dir[1] * L];
    fins.push({ number: run.row, label, set: run.set, from: a, to, length: L, outline, profile, tabs, tabWidths: widths, keyed: own.unique, crossings: cuts.map((c) => c.x), tallest });
    // The slots through the base: each tab's footprint with `fit` round it.
    const hw = (T + s.fit) / 2;
    const across: Pt = [-dir[1], dir[0]];
    for (const [k, c] of tabs.entries()) {
      const hl = (widths[k] + s.fit) / 2;
      const m: Pt = [a[0] + dir[0] * c, a[1] + dir[1] * c];
      slots.push([
        [m[0] - dir[0] * hl - across[0] * hw, m[1] - dir[1] * hl - across[1] * hw],
        [m[0] + dir[0] * hl - across[0] * hw, m[1] + dir[1] * hl - across[1] * hw],
        [m[0] + dir[0] * hl + across[0] * hw, m[1] + dir[1] * hl + across[1] * hw],
        [m[0] - dir[0] * hl + across[0] * hw, m[1] - dir[1] * hl + across[1] * hw],
      ]);
    }
    // Its number on the base, on the fin's own line well inside the island, small enough that the fin standing there
    // covers it: in the gap between its slots (and clear of crossings) nearest its middle — keyed, only when it couldn't
    // be told apart by its tabs.
    if (!s.keyed || !own.unique) {
      const size = Math.max(1.5, Math.min(2.5, T - 0.4));
      const wide = label.length * size * 0.72 + 1;
      const blocks = [
        ...tabs.map((c, k) => [c - widths[k] / 2 - 0.6, c + widths[k] / 2 + 0.6] as const),
        ...cuts.map((n) => [n.x - notchW / 2 - 0.6, n.x + notchW / 2 + 0.6] as const),
      ].sort((p, q) => p[0] - q[0]);
      const gaps: [number, number][] = [];
      let from = 1;
      for (const [lo, hi] of blocks) {
        if (lo > from) gaps.push([from, lo]);
        from = Math.max(from, hi);
      }
      if (L - 1 > from) gaps.push([from, L - 1]);
      let at = L / 2;
      let best = Infinity;
      for (const [lo, hi] of gaps) {
        if (hi - lo < wide) continue;
        const c = Math.min(Math.max(L / 2, lo + wide / 2), hi - wide / 2);
        if (Math.abs(c - L / 2) < best) [best, at] = [Math.abs(c - L / 2), c];
      }
      // A sliver with no gap long enough: just beside its fin instead, on whichever side is inside the island.
      let side = 0;
      if (best === Infinity) {
        const off = T / 2 + size / 2 + 0.6;
        const across: Pt = [-dir[1], dir[0]];
        const mid: Pt = [a[0] + dir[0] * at, a[1] + dir[1] * at];
        const inside = (k: number) => coastRings.some((r) => pointInPolygon([mid[0] + across[0] * off * k, mid[1] + across[1] * off * k], r));
        side = inside(1) ? off : inside(-1) ? -off : 0;
      }
      labels.push({ at: [a[0] + dir[0] * at - dir[1] * side, a[1] + dir[1] * at + dir[0] * side], text: label, angle: (Math.atan2(dir[1], dir[0]) * 180) / Math.PI, size });
    }
  }
  fins.sort((p, q) => (p.set ?? 0) - (q.set ?? 0) || p.number - q.number || p.label.localeCompare(q.label));
  // The alignment line: through a point on each row's longest fin, from about a quarter to two-fifths of the way
  // along it for the first set (three-fifths to three-quarters for the second) — never the middle, so the tick also
  // says which way round — kept clear of the fin's slots, the stretches between rows clipped to the coast. A row's
  // other, shorter fins get a short dash of their own across their footprint, at the same share along.
  const alignLines: Pt[][] = [];
  if (s.alignLine)
    for (const set of [0, 1]) {
      const own = fins.filter((f) => (f.set ?? 0) === set);
      const rows = [...new Set(own.map((f) => f.number))].sort((p, q) => p - q);
      const points: Pt[] = [];
      rows.forEach((row, i) => {
        const share = (set ? 0.6 : 0.25) + 0.15 * (rows.length > 1 ? i / (rows.length - 1) : 0.5);
        const parts = own.filter((f) => f.number === row);
        const main = parts.reduce((p, q) => (q.length > p.length ? q : p));
        for (const f of parts) {
          const clear = (x: number) => x > 1 && x < f.length - 1 && f.tabs.every((c, k) => Math.abs(c - x) >= f.tabWidths[k] / 2 + 1.5) && f.crossings.every((c) => Math.abs(c - x) >= T / 2 + 1.5);
          let x = share * f.length;
          for (let d = 0; d <= f.length; d += 0.25) {
            const t = [x - d, x + d].find(clear);
            if (t !== undefined) {
              x = t;
              break;
            }
          }
          f.mark = x;
          const dir: Pt = [(f.to[0] - f.from[0]) / f.length, (f.to[1] - f.from[1]) / f.length];
          const p: Pt = [f.from[0] + dir[0] * x, f.from[1] + dir[1] * x];
          if (f === main) points.push(p);
          else {
            const h = T / 2 + DASH_REACH;
            alignLines.push([
              [p[0] + dir[1] * h, p[1] - dir[0] * h],
              [p[0] - dir[1] * h, p[1] + dir[0] * h],
            ]);
          }
        }
      });
      for (let i = 1; i < points.length; i++) for (const run of clipToRings([points[i - 1], points[i]], index, 0)) if (run.length >= 2) alignLines.push(run);
    }
  const untabbed = fins.filter((f) => !f.tabs.length).length;
  if (untabbed) warnings.push(`${untabbed} ${untabbed === 1 ? "fin has" : "fins have"} no room for a tab between the crossings: ${untabbed === 1 ? "it's" : "they're"} held by the fins ${untabbed === 1 ? "it crosses" : "they cross"} (a dab of glue keeps ${untabbed === 1 ? "it" : "them"} down).`);
  if (!fins.length) throw new Error("No fin is long enough to stand: make the island bigger or use fewer fins.");
  if (tooShort) warnings.push(`${tooShort} tiny ${tooShort === 1 ? "sliver" : "slivers"} along the coast ${tooShort === 1 ? "is" : "are"} left out — shorter than ${SHORTEST_FIN} mm, too small to stand in a slot.`);
  const tallest = Math.max(...fins.map((f) => f.tallest));
  const unkeyed = s.keyed ? fins.filter((f) => !f.keyed).length : 0;
  if (unkeyed) warnings.push(`${unkeyed} ${unkeyed === 1 ? "fin is" : "fins are"} too small for two tabs of their own, so ${unkeyed === 1 ? "it keeps its number" : "they keep their numbers"}, on the fin and beside ${unkeyed === 1 ? "its" : "their"} slots.`);
  if ((s.numbers || unkeyed) && s.lift < 3.6) warnings.push("The fins' numbers need at least 3.6 mm of height at the coast: raise the height at sea level, or turn the numbers off.");

  // The base.
  let base: Slices["base"];
  let name: Slices["name"] = null;
  const m = s.margin;
  const words = s.name.trim();
  let info: Slices["info"] = null;
  let compass: Slices["compass"] = null;
  const details = s.base === "rect" && !!s.details;
  let brand: Slices["brand"] = null;
  const branded = s.base === "rect" && s.brand && art ? art : null;
  if (s.base === "rect") {
    const band = details ? Math.max(m, words ? 22 : 15) : words ? Math.max(m, 14) : 0;
    // Measured in the turned board's own directions (u along its bottom edge, v up it), then turned back.
    const turn = baseTurn(s.baseAngle);
    const B = (turn * Math.PI) / 180;
    const [c, sn] = [Math.cos(B), Math.sin(B)];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    if (turn === 0) [u0, u1, v0, v1] = [x0, x1, y0, y1];
    else
      for (const r of coastRings)
        for (const [x, y] of r) {
          const u = x * c + y * sn;
          const v = -x * sn + y * c;
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          v0 = Math.min(v0, v);
          v1 = Math.max(v1, v);
        }
    const back = (u: number, v: number): Pt => [u * c - v * sn, u * sn + v * c];
    if (branded) {
      // Coast & Contour's own: the box's logo in the top left corner, as tall as the north arrow in the top right; under
      // the island, centred, its name in the logos' capitals with a dash either side, the card's details line below it; the
      // card's outline of the island in the bottom left corner.
      const pad = Math.max(4, Math.min(m, 8));
      const r = COMPASS_R;
      const nameArt = withDashes(placedArt(branded.name, NAME_SCALE));
      const infoArt = placedArt(branded.info, INFO_SCALE);
      const logo = placedArt(branded.logo, (LOGO_HIGH * r) / placedArt(branded.logo, 1).h);
      const shape = placedArt(branded.outline, OUTLINE_SCALE);
      const words = infoArt.h + INFO_GAP + nameArt.h;
      const strip = pad + Math.max(words, shape.h) + pad;
      // Wide enough for the words centred with the outline clear of them, and for the logo and the arrow along the top.
      const need = Math.max(Math.max(nameArt.w, infoArt.w) + 2 * (ART_GAP + shape.w), logo.w + ART_GAP + 2 * r) + 2 * pad - 2 * m;
      if (u1 - u0 < need) [u0, u1] = [(u0 + u1) / 2 - need / 2, (u0 + u1) / 2 + need / 2];
      const coastPts: Pt[] = coastRings.flat().map(([x, y]) => [x * c + y * sn, -x * sn + y * c]);
      // The top is raised until the coast keeps 2 mm clear under both corners' artwork.
      const left = u0 - m + pad;
      const right = u1 + m - pad;
      const under = (ua: number, ub: number) => coastPts.reduce((hi, [u, v]) => (u >= ua - 2 && u <= ub + 2 ? Math.max(hi, v) : hi), -Infinity);
      const art = Math.max(LOGO_HIGH * r, 2 * r + 2);
      const top = Math.max(v1 + m, under(left, left + logo.w) + 2 + art + pad, under(right - 1.2 * r, right) + 2 + art + pad);
      const w = u1 - u0 + 2 * m;
      const bottom = v0 - m - strip;
      const h = top - bottom;
      const mid = (u0 + u1) / 2;
      const [cx, cy] = back(mid, (bottom + top) / 2);
      base = { kind: "rect", x: cx - w / 2, y: cy - h / 2, w, h, angle: turn };
      compass = { at: back(right - r * 0.6, top - pad - r - 2), r };
      const put = (a: PlacedArt, du: number, dv: number) => a.loops.map((l) => l.map(([x, y]) => back(du + x, dv + y)));
      const infoAt = bottom + strip / 2 - words / 2;
      brand = {
        logo: put(logo, left, top - pad - logo.h),
        info: put(infoArt, mid - infoArt.w / 2, infoAt),
        name: put(nameArt, mid - nameArt.w / 2, infoAt + infoArt.h + INFO_GAP),
        outline: put(shape, left, bottom + strip / 2 - shape.h / 2),
      };
    } else {
    const w = u1 - u0 + 2 * m;
    const h = v1 - v0 + 2 * m + band;
    const [cx, cy] = back((u0 + u1) / 2, (v0 - m - band + v1 + m) / 2);
    base = { kind: "rect", x: cx - w / 2, y: cy - h / 2, w, h, angle: turn };
    if (details) {
      // The band: the north arrow at its right-hand end, the name above the details line in the room left of it.
      const bottom = v0 - m - band;
      const r = Math.min(band * 0.32, 9);
      compass = { at: back(u1 + m - band * 0.15 - r * 0.6, bottom + band / 2 - r * 0.15), r };
      const room = w - 2 * (band * 0.15 + r * 1.3) - 4;
      const mid = (u0 + u1) / 2 - (r * 0.6 + band * 0.15) / 2;
      const text = detailsText(s, area, cellM, isLand, nx, ny, hs, names, i0, i1, j0, j1);
      const infoSize = Math.max(1.8, Math.min(3.5, band * 0.16, room / (text.length * 0.56)));
      info = { at: back(mid, bottom + band * 0.2), size: infoSize, text, ...(turn ? { angle: turn } : {}) };
      if (words) {
        const size = Math.max(2.5, Math.min(band * 0.32, 9, room / (words.length * 0.66)));
        name = { at: back(mid, bottom + band * 0.2 + infoSize + Math.max(2, band * 0.14)), size, ...(turn ? { angle: turn } : {}) };
      }
    } else if (words) {
      const size = Math.min(band * 0.45, 10);
      name = { at: back((u0 + u1) / 2, v0 - m - band / 2 - size / 2), size, ...(turn ? { angle: turn } : {}) };
    }
    }
  } else if (s.base === "round") {
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    let far = 0;
    for (const r of coastRings) for (const [x, y] of r) far = Math.max(far, Math.hypot(x - cx, y - cy));
    const band = words ? Math.max(m, 14) : 0;
    const r = far + m + band;
    base = { kind: "round", cx, cy, r };
    if (words) {
      const size = Math.min(band * 0.45, 10);
      const baseline = r - band * 0.3;
      name = { at: [cx, cy - baseline], size, curve: -baseline };
    }
  } else {
    // The land grown by the margin, holes filled: one loop per separate bit of base.
    const d2 = distanceTransform(bits, w, h);
    const reach = (m / cellMm) ** 2;
    const grown = new Uint8Array(w * h);
    for (let c = 0; c < w * h; c++) grown[c] = d2[c] <= reach ? 1 : 0;
    const open = stretches(w, h, (c) => !grown[c]);
    const outside = new Set<number>();
    for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (open.id[y * w + x] >= 0) outside.add(open.id[y * w + x]);
    for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (open.id[y * w + x] >= 0) outside.add(open.id[y * w + x]);
    for (let c = 0; c < w * h; c++) if (!grown[c] && !outside.has(open.id[c])) grown[c] = 1;
    const loops = traceMask(grown, w, h, cellMm, 6).loops.map((l) => pathPoints(l, true, 0.05));
    base = { kind: "coast", loops };
    if (loops.length > 1) warnings.push(`The base comes in ${loops.length} pieces, as the islands are far apart — make the margin bigger, or choose a rectangular or round base.`);
    if (words) warnings.push("The name goes on a rectangular or round base: an island-shaped base has no room for it.");
  }
  // The islands listed: on the board or not (and why), and how many fins stand on each.
  const islands: SliceIsland[] = listed.islands.map((x) => ({ ...x, kept: false, fins: 0 }));
  for (let c = 0; c < N; c++) if (isLand[c] && listed.ids[c] >= 0) islands[listed.ids[c]].kept = true;
  for (const x of islands) if (!x.kept) x.why = chosenOut.has(x.key) ? "chosen" : "small";
  for (const f of fins) {
    const [px, py] = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
    const [i, j] = [Math.floor((e0 + px / k - area.sw.e) / cellM), Math.floor((n0 + py / k - area.sw.n) / cellM)];
    let found = -1;
    for (let r = 0; r <= 3 && found < 0; r++)
      for (let dj = -r; dj <= r && found < 0; dj++)
        for (let di = -r; di <= r && found < 0; di++) {
          const [a, b] = [i + di, j + dj];
          if (a >= 0 && b >= 0 && a < nx && b < ny && isLand[b * nx + a] && listed.ids[b * nx + a] >= 0) found = listed.ids[b * nx + a];
        }
    if (found >= 0) islands[found].fins++;
  }
  islands.sort((p, q) => q.km2 - p.km2);
  return {
    width: x1 - x0,
    height: y1 - y0,
    coast: trace.loops,
    coastFrom: mapRings.length ? "map" : "heights",
    coastRings,
    alignLines,
    base,
    slots,
    fins,
    labels,
    name,
    info,
    compass,
    brand,
    islands,
    highest,
    scale: k,
    upScale,
    tallest,
    spacing,
    warnings,
  };
}

/**
 * Coast & Contour's artwork for one island (public/brand/<island id>.json, made from the packaging's files): the BX4 box
 * logo at its 110 mm (just COAST & CONTOUR between its two rules — the island's name under them is left out); the isle's
 * full name in the logos' bold capitals (the BX3 logo's bottom line, at the box's size); and the details line from the
 * "peak" insert card (where it is · highest point, in the same capitals, at the card's size) and its island outline —
 * even–odd loops in mm, y up.
 */
export interface BrandArt {
  logo: { w: number; h: number; loops: Pt[][] };
  name: { w: number; h: number; loops: Pt[][] };
  info: { w: number; h: number; loops: Pt[][] };
  /** The island's outline from the same card, a line drawn as a thin filled ring (about 25 mm across). */
  outline: { w: number; h: number; loops: Pt[][] };
}

/** The name goes on the base at its size on the box (6.5 mm capitals), the details at this many times the card's. */
export const NAME_SCALE = 1;
export const INFO_SCALE = 1.7;
/** How far an alignment dash reaches out each side of its fin (mm). */
const DASH_REACH = 2.5;
/** The base's thickness: its own, else the fins'. */
export function baseThicknessOf(s: SliceSpec): number {
  return s.baseThickness ?? s.thickness;
}

/** The dashes either side of the name, as on the BX4 logo, in shares of the name's height: length, thickness, gap. */
export const DASH = { long: 1.3, thick: 0.11, gap: 0.65 };
/** The island's outline goes on the base at the card's size. */
export const OUTLINE_SCALE = 1;
/** Fetched as brand/<id>.json?v=BRAND_VERSION, so a browser never uses an older copy it kept. */
export const BRAND_VERSION = 4;
/** Room between the name and the lines below it, and between the logo and the north arrow (mm); the arrow's length (the
 * logo is as tall as twice it). */
const INFO_GAP = 4;
const ART_GAP = 10;
export const COMPASS_R = 7;
/** The logo's height as a share of the arrow's length: the arrow's kite is about 1.6 × it from tail to tip. */
export const LOGO_HIGH = 1.6;

type PlacedArt = { w: number; h: number; loops: Pt[][] };
/** The name with a dash either side, level with the middle of its capitals (as "— ARRAN —" on the BX4 logo). */
function withDashes(a: PlacedArt): PlacedArt {
  const [long, thick, gap] = [DASH.long * a.h, DASH.thick * a.h, DASH.gap * a.h];
  const [y0, y1] = [a.h / 2 - thick / 2, a.h / 2 + thick / 2];
  const dash = (x0: number): Pt[] => [[x0, y0], [x0 + long, y0], [x0 + long, y1], [x0, y1]];
  const shift = long + gap;
  return { w: a.w + 2 * shift, h: a.h, loops: [dash(0), ...a.loops.map((l) => l.map(([x, y]): Pt => [x + shift, y])), dash(shift + a.w + gap)] };
}
/** Artwork moved so its lower-left corner is at 0, 0 and scaled, its overlapping strokes joined (artFill.ts: else the
 * laser's even–odd fill leaves notches where a letter's strokes cross). */
function placedArt(a: BrandArt["logo"], k: number): PlacedArt {
  const loops = filledLoops(a.loops);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of loops) for (const [x, y] of l) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  return { w: (x1 - x0) * k, h: (y1 - y0) * k, loops: loops.map((l) => l.map(([x, y]): Pt => [(x - x0) * k, (y - y0) * k])) };
}

/** Whether a file's contents look like BrandArt. */
export function isBrandArt(v: unknown): v is BrandArt {
  const part = (p: unknown) => !!p && typeof p === "object" && Array.isArray((p as BrandArt["logo"]).loops) && (p as BrandArt["logo"]).loops.every((l) => Array.isArray(l) && l.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)));
  return !!v && typeof v === "object" && part((v as BrandArt).logo) && part((v as BrandArt).name) && part((v as BrandArt).info) && part((v as BrandArt).outline);
}

/** Degrees and minutes, as on a map: 55°35' N 5°12' W. */
export function latLonText(lat: number, lon: number): string {
  const part = (x: number, pos: string, neg: string) => {
    const a = Math.abs(x);
    let d = Math.floor(a);
    let mm = Math.round((a - d) * 60);
    if (mm === 60) [d, mm] = [d + 1, 0];
    return `${d}°${String(mm).padStart(2, "0")}' ${x >= 0 ? pos : neg}`;
  };
  return `${part(lat, "N", "S")}  ${part(lon, "E", "W")}`;
}

/** The base's details line: where the land's middle is, its highest point (named when the map names a hill top there) and the height multiplier. */
function detailsText(s: SliceSpec, area: ReliefArea, cellM: number, isLand: Uint8Array, nx: number, ny: number, hs: Float32Array, names: NamedPoint[] | undefined, i0: number, i1: number, j0: number, j1: number): string {
  const mid = gridToLatLon({ e: area.sw.e + ((i0 + i1 + 1) / 2) * cellM, n: area.sw.n + ((j0 + j1 + 1) / 2) * cellM });
  let top = -1;
  for (let c = 0; c < nx * ny; c++) if (isLand[c] && (top < 0 || hs[c] > hs[top])) top = c;
  const [et, nt] = [area.sw.e + ((top % nx) + 0.5) * cellM, area.sw.n + (Math.floor(top / nx) + 0.5) * cellM];
  // A named hill top within PEAK_REACH of the highest ground (the highest of them, if several).
  let peak: NamedPoint | null = null;
  for (const p of names ?? [])
    if (p.place === "peak" && Math.hypot(p.e - et, p.n - nt) <= PEAK_REACH && (!peak || (p.ele ?? 0) > (peak.ele ?? 0))) peak = p;
  const height = Math.round(peak?.ele ?? hs[top]);
  const x = Math.round(s.exaggeration * 10) / 10;
  return `${latLonText(mid.lat, mid.lon)} · Highest point${peak ? `: ${peak.name},` : ""} ${height} m · Heights ×${x}`;
}

/** How far (m) from the highest ground a named hill top may be and still be taken as it. */
const PEAK_REACH = 800;

/** The exaggeration that makes the highest ground stand `tallest` mm above the fins' sea level. */
export function exaggerationFor(tallest: number, highest: number, scale: number): number {
  return highest > 0 && scale > 0 ? tallest / (highest * scale) : 1;
}

/**
 * A view of it from above at a slant, for the preview: the base and every fin as filled outlines in drawing order
 * (furthest first). `turn` spins the island (degrees), `tilt` is how far the eye is above the board (degrees; 90 =
 * straight down). Screen y grows downwards.
 */
export function sliceView(sl: Slices, turn: number, tilt: number, thickness: number): { base: Pt[][]; coast: Pt[][]; fins: { face: Pt[]; top: Pt[]; label: string; set: 0 | 1 }[] } {
  const [cx, cy] = [sl.width / 2, sl.height / 2];
  const t = (turn * Math.PI) / 180;
  const [ct, st] = [Math.cos(t), Math.sin(t)];
  const e = (tilt * Math.PI) / 180;
  const [se, ce] = [Math.sin(e), Math.cos(e)];
  const flat = (p: Pt): Pt => {
    const [x, y] = [p[0] - cx, p[1] - cy];
    return [x * ct - y * st, x * st + y * ct];
  };
  const screen = (p: Pt, z: number): Pt => {
    const [X, Y] = flat(p);
    return [X, -(Y * se) - z * ce];
  };
  let baseLoops: Pt[][];
  const b = sl.base;
  if (b.kind === "coast") baseLoops = b.loops;
  else if (b.kind === "rect") baseLoops = [rectCorners(b)];
  else baseLoops = [Array.from({ length: 72 }, (_, i): Pt => [b.cx + b.r * Math.cos((i / 72) * 2 * Math.PI), b.cy + b.r * Math.sin((i / 72) * 2 * Math.PI)])];
  const fins = sl.fins
    .flatMap((f) => {
      // Split at its joints, so each stretch between crossings is drawn in its own place in the order.
      const cuts = [0, ...f.crossings.slice().sort((p, q) => p - q), f.length];
      const topAt = (x: number) => {
        const k = f.profile.findIndex((p) => p[0] >= x);
        if (k <= 0) return f.profile[Math.max(0, k)][1];
        const [p0, p1] = [f.profile[k - 1], f.profile[k]];
        return p1[0] === p0[0] ? p1[1] : p0[1] + ((p1[1] - p0[1]) * (x - p0[0])) / (p1[0] - p0[0]);
      };
      return cuts.slice(1).map((x1, i) => {
        const x0 = cuts[i];
        const inner = f.profile.filter((p) => p[0] > x0 && p[0] < x1);
        return { ...f, from: f.from, profile: [[x0, topAt(x0)] as Pt, ...inner, [x1, topAt(x1)] as Pt], span: [x0, x1] as [number, number] };
      });
    })
    .map((f) => {
      const dir: Pt = [(f.to[0] - f.from[0]) / f.length, (f.to[1] - f.from[1]) / f.length];
      // The fin's face nearer the eye.
      const across: Pt = [-dir[1], dir[0]];
      // flat() of a direction: its turn only (the middle subtracted and added back).
      const seen = flat([across[0] + cx, across[1] + cy]);
      const facing = seen[1] > 0 ? -1 : 1;
      const off: Pt = [(across[0] * facing * thickness) / 2, (across[1] * facing * thickness) / 2];
      const along = (x: number): Pt => [f.from[0] + dir[0] * x + off[0], f.from[1] + dir[1] * x + off[1]];
      const top = f.profile.map(([x, z]) => screen(along(x), z));
      const face = [screen(along(f.span[0]), 0), ...top, screen(along(f.span[1]), 0)];
      const mid = (f.span[0] + f.span[1]) / 2;
      const depth = flat([f.from[0] + dir[0] * mid, f.from[1] + dir[1] * mid])[1];
      return { face, top, label: f.label, set: f.set, depth };
    })
    .sort((p, q) => q.depth - p.depth)
    .map(({ face, top, label, set }) => ({ face, top, label, set }));
  return { base: baseLoops.map((l) => l.map((p) => screen(p, 0))), coast: sl.coastRings.map((r) => r.map((p) => screen(p, 0))), fins };
}
