/**
 * Island in slices (pure): a real island as a row of standing plywood fins, each one slice of the land along a line —
 * its top edge the ground along that line, its ends the coast — slotted into a base board. Seen from above, the fins'
 * ends trace the island's own coastline. Heights come from the same tiles as the Island relief.
 *
 * Board coordinates are mm, x right (east), y up (north). A fin is cut flat: x along it, y up from the board's surface,
 * its tabs reaching down through the base's slots.
 */
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import { heightAt, type HeightGrid } from "./elevation";
import { distanceTransform, fillEnclosed, keepLand, onlyCells, stretches, type IslandLand } from "./islandLand";
import { clipToRings, RingIndex, traceMask, type ReliefArea } from "./relief";

export type SliceBase = "coast" | "rect" | "round";

export interface SliceSpec {
  /** The island's longer side on the board (mm). */
  size: number;
  /** The plywood's thickness (mm): fins and base alike. */
  thickness: number;
  /** How many lines of fins across the island. */
  fins: number;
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
  /** The base's shape: the island's own outline grown by `margin`, a rectangle, or round. */
  base: SliceBase;
  /** How far the base reaches past the coast (mm). */
  margin: number;
  /** Each tab's length along the fin (mm). */
  tab: number;
  /** Extra room in each slot (mm), on top of the kerf allowance Export adds. */
  fit: number;
  /** Score the coastline onto the base, between the fins. */
  coastOnBase: boolean;
  /** Engrave each fin's number on it and beside its slots, so they go back in the right order. */
  numbers: boolean;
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
  numbers: true,
  name: "",
};

/** Room left uncut at each end of a fin, beside its outer tabs (mm). */
export const TAB_END = 3;
/** About one tab every so many mm along a fin. */
export const TAB_EVERY = 45;
/** Fins shorter than this (mm) are left out: too small to stand in a slot. */
export const SHORTEST_FIN = 10;
/** Board left between neighbouring slots (mm), so the base doesn't break between them. */
export const LEAST_WEB = 1.5;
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
  /** The fin cut flat: x along it, y up from the base's surface; the tabs reach down to −thickness. */
  outline: Pt[];
  /** The top edge's height (mm above the base) every so often along it — for the preview. */
  profile: Pt[];
  /** The middles of its tabs, mm along it. */
  tabs: number[];
  /** Its tallest point above the base (mm). */
  tallest: number;
}

export interface Slices {
  /** The land's box on the board (mm, from 0, 0). */
  width: number;
  height: number;
  /** The kept coast, as loops (mm). */
  coast: Segment[][];
  coastRings: Pt[][];
  /** The base: its outer loops (a coast-shaped base may be several), or a rectangle, or a circle. */
  base: { kind: "coast"; loops: Pt[][] } | { kind: "rect"; x: number; y: number; w: number; h: number } | { kind: "round"; cx: number; cy: number; r: number };
  /** Slots through the base, one per tab (closed rectangles, mm). */
  slots: Pt[][];
  fins: Fin[];
  /** Where each fin's number goes on the base (beside its first slot), and the way it reads. */
  labels: { at: Pt; text: string; angle: number }[];
  /** The name along the base's bottom, or null; a round base bends it (curve: TextItem.curve). */
  name: { at: Pt; size: number; curve?: number } | null;
  /** Highest ground (m), mm of board per m across, and mm of fin per m up. */
  highest: number;
  scale: number;
  upScale: number;
  /** The tallest fin above the base (mm), and the spacing between fins (mm). */
  tallest: number;
  spacing: number;
  warnings: string[];
}

export function sliceProblems(s: SliceSpec): string[] {
  const out: string[] = [];
  if (!(s.thickness >= 0.5 && s.thickness <= 20)) out.push("Give the plywood's thickness, between 0.5 and 20 mm.");
  if (!(s.size >= 50)) out.push("Make the island at least 50 mm across.");
  if (!(s.fins >= 3 && s.fins <= 200)) out.push("Use between 3 and 200 fins.");
  if (s.size / Math.max(1, s.fins) < s.thickness + LEAST_WEB) out.push(`That's too many fins for this size: they'd be closer than the plywood is thick. Use at most ${Math.floor(s.size / (s.thickness + LEAST_WEB))}, or make it bigger.`);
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
export function makeSlices(grid: HeightGrid, area: ReliefArea, s: SliceSpec): Slices {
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
  fillEnclosed(isLand, nx, ny, heightOf, (cells, lowest) => !cells.some((c) => seaPoints.has(c)) && (lowest > s.sea || cells.length * (cellM * k) ** 2 < 20));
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
  const trace = traceMask(bits, w, h, cellMm, 6);
  if (!trace.loops.length) throw new Error("The land here is too small at this size — make it bigger.");
  const coastRings = trace.loops.map((l) => pathPoints(l, true, 0.02));
  const index = new RingIndex(coastRings, 4);
  const upScale = k * s.exaggeration;
  const e0 = area.sw.e + a0 * cellM;
  const n0 = area.sw.n + b0 * cellM;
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

  // The fins: lines `spacing` apart across the island, square to the way they run.
  const A = (s.angle * Math.PI) / 180;
  const [ca, sa] = [Math.cos(A), Math.sin(A)];
  let [umin, umax, vmin, vmax] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const r of coastRings)
    for (const p of r) {
      // Along the fins (u) and across them (v).
      const u = p[0] * ca + p[1] * sa;
      const v = -p[0] * sa + p[1] * ca;
      [umin, umax, vmin, vmax] = [Math.min(umin, u), Math.max(umax, u), Math.min(vmin, v), Math.max(vmax, v)];
    }
  const count = Math.max(1, Math.round(s.fins));
  const spacing = (vmax - vmin) / count;
  if (spacing < s.thickness + LEAST_WEB) warnings.push(`The fins are only ${spacing.toFixed(1)} mm apart — little more than the plywood — so the base will be weak between the slots. Use fewer fins.`);
  const at = (u: number, v: number): Pt => [u * ca - v * sa, u * sa + v * ca];
  const fins: Fin[] = [];
  const slots: Pt[][] = [];
  const labels: Slices["labels"] = [];
  let tooShort = 0;
  const T = s.thickness;
  for (let i = 0; i < count; i++) {
    const v = vmin + (i + 0.5) * spacing;
    const runs = clipToRings([at(umin - 5, v), at(umax + 5, v)], index, 0).filter((r) => r.length >= 2);
    const parts: Pt[][] = [];
    for (const r of runs) {
      const [a, b] = [r[0], r[r.length - 1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < SHORTEST_FIN) tooShort++;
      else parts.push([a, b]);
    }
    parts.forEach(([a, b], n) => {
      const number = i + 1;
      const label = parts.length > 1 ? `${number}${String.fromCharCode(97 + n)}` : `${number}`;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dir: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      // The ground along it, smoothed, made into the top edge.
      const n0s = Math.max(2, Math.ceil(L / STEP));
      const step = L / n0s;
      const raw: number[] = [];
      for (let q = 0; q <= n0s; q++) raw.push(ground([a[0] + dir[0] * q * step, a[1] + dir[1] * q * step]));
      const hgt = smoothed(raw, step, s.smooth);
      const edge = simplifyLine(
        hgt.map((m, q): Pt => [q * step, s.lift + m * upScale]),
        0.05,
      );
      // Tabs: about one every TAB_EVERY mm, spread evenly, clear of the ends.
      const tab = Math.min(s.tab, L - 2 * TAB_END);
      const many = Math.max(1, Math.round(L / TAB_EVERY));
      const room = L - 2 * TAB_END - tab;
      const tabs = Array.from({ length: many }, (_, j) => TAB_END + tab / 2 + (many === 1 ? room / 2 : (room * j) / (many - 1)));
      const outline: Pt[] = [[0, 0]];
      for (const c of tabs) outline.push([c - tab / 2, 0], [c - tab / 2, -T], [c + tab / 2, -T], [c + tab / 2, 0]);
      outline.push([L, 0]);
      for (let q = edge.length - 1; q >= 0; q--) outline.push(edge[q]);
      const tallest = Math.max(...edge.map((p) => p[1]));
      fins.push({ number, label, from: a, to: b, length: L, outline, profile: edge, tabs, tallest });
      // The slots through the base: each tab's footprint with `fit` round it.
      const [hl, hw] = [(tab + s.fit) / 2, (T + s.fit) / 2];
      const across: Pt = [-dir[1], dir[0]];
      for (const c of tabs) {
        const m: Pt = [a[0] + dir[0] * c, a[1] + dir[1] * c];
        slots.push([
          [m[0] - dir[0] * hl - across[0] * hw, m[1] - dir[1] * hl - across[1] * hw],
          [m[0] + dir[0] * hl - across[0] * hw, m[1] + dir[1] * hl - across[1] * hw],
          [m[0] + dir[0] * hl + across[0] * hw, m[1] + dir[1] * hl + across[1] * hw],
          [m[0] - dir[0] * hl + across[0] * hw, m[1] - dir[1] * hl + across[1] * hw],
        ]);
      }
      // Its number on the base, just before its first slot, reading along the fin.
      const first = tabs[0] - tab / 2 - 1.2;
      labels.push({ at: [a[0] + dir[0] * first, a[1] + dir[1] * first], text: label, angle: (Math.atan2(dir[1], dir[0]) * 180) / Math.PI });
    });
  }
  if (!fins.length) throw new Error("No fin is long enough to stand: make the island bigger or use fewer fins.");
  if (tooShort) warnings.push(`${tooShort} tiny ${tooShort === 1 ? "sliver" : "slivers"} along the coast ${tooShort === 1 ? "is" : "are"} left out — shorter than ${SHORTEST_FIN} mm, too small to stand in a slot.`);
  const tallest = Math.max(...fins.map((f) => f.tallest));
  if (s.numbers && s.lift < 3.6) warnings.push("The fins' numbers need at least 3.6 mm of height at the coast: raise the height at sea level, or turn the numbers off.");

  // The base.
  let base: Slices["base"];
  let name: Slices["name"] = null;
  const m = s.margin;
  const words = s.name.trim();
  if (s.base === "rect") {
    const band = words ? Math.max(m, 14) : 0;
    base = { kind: "rect", x: x0 - m, y: y0 - m - band, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m + band };
    if (words) {
      const size = Math.min(band * 0.45, 10);
      name = { at: [(x0 + x1) / 2, y0 - m - band / 2 - size / 2], size };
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
  return {
    width: x1 - x0,
    height: y1 - y0,
    coast: trace.loops,
    coastRings,
    base,
    slots,
    fins,
    labels,
    name,
    highest,
    scale: k,
    upScale,
    tallest,
    spacing,
    warnings,
  };
}

/** The exaggeration that makes the highest ground stand `tallest` mm above the fins' sea level. */
export function exaggerationFor(tallest: number, highest: number, scale: number): number {
  return highest > 0 && scale > 0 ? tallest / (highest * scale) : 1;
}

/**
 * A view of it from above at a slant, for the preview: the base and every fin as filled outlines in drawing order
 * (furthest first). `turn` spins the island (degrees), `tilt` is how far the eye is above the board (degrees; 90 =
 * straight down). Screen y grows downwards.
 */
export function sliceView(sl: Slices, turn: number, tilt: number, thickness: number): { base: Pt[][]; coast: Pt[][]; fins: { face: Pt[]; top: Pt[]; label: string }[] } {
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
  else if (b.kind === "rect") baseLoops = [[[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]];
  else baseLoops = [Array.from({ length: 72 }, (_, i): Pt => [b.cx + b.r * Math.cos((i / 72) * 2 * Math.PI), b.cy + b.r * Math.sin((i / 72) * 2 * Math.PI)])];
  const fins = sl.fins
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
      const face = [screen(along(0), 0), ...top, screen(along(f.length), 0)];
      const depth = flat([(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2])[1];
      return { face, top, label: f.label, depth };
    })
    .sort((p, q) => q.depth - p.depth)
    .map(({ face, top, label }) => ({ face, top, label }));
  return { base: baseLoops.map((l) => l.map((p) => screen(p, 0))), coast: sl.coastRings.map((r) => r.map((p) => screen(p, 0))), fins };
}
