/**
 * Contour etch (pure): an island drawn as a map to etch into wood or anodised aluminium — its coast, contour lines (every so many metres,
 * the hundreds thicker and labelled), and as much of the map as wanted: roads by type, tracks, paths (all, or only those
 * up hills), railways, rivers, streams and canals, lochs, reservoirs and ponds (hatched if wanted), woods (outlined and/or
 * with little trees), buildings, and the names of hills (with heights), towns, villages, farms, water and woods. Every
 * part can be left on or off, and any single road, path or river can be picked off by hand (`dropped`).
 *
 * The land, its coast and the scale come from relief.ts (the same island, area and island choices as Island relief
 * and Island in slices); the heights from the height tiles; the rest from OpenStreetMap (etchMap.ts).
 */
import { FONTS, textOutline, type FontId } from "../geometry/text";
import { pathPoints, type Pt } from "../geometry/segments";
import { heightAt, type HeightGrid } from "./elevation";
import type { EtchMap, EtchMapLine, EtchMapPoint, RoadClass } from "./etchMap";
import type { NamedPoint } from "./islandList";
import { makeRelief, RELIEF_DEFAULTS, type Relief, type ReliefArea, type ReliefIsland } from "./relief";
import { distanceTransform, type IslandLand } from "./islandLand";
import { munrosOnGrid } from "./munros";
import { booleanRings } from "../geometry/boolean";

export interface EtchSpec {
  /**
   * What it's etched into: anodised aluminium (the laser takes the colour off in fine silver lines, so contours can be
   * much closer — the usual) or wood (lines burn wider). Says how close contours may come and how the preview looks.
   */
  surface: Surface;
  /** The anodised aluminium's colour, for the preview only ("#rrggbb"; missing = the first of ANODISED). */
  anodised?: string;
  /** The island's longer side (mm). */
  size: number;
  /** Ground no higher than this (m) is sea. */
  sea: number;
  land: IslandLand;
  leaveOut?: string[];
  /** The coast's outline, and how many lines thick (1–4: parallel lines etched side by side). */
  coast: boolean;
  coastWeight: number;
  /** A contour line every so many metres (0: none); every `index` m a thicker one (`indexWeight` lines), labelled if asked. */
  interval: number;
  index: number;
  indexWeight: number;
  contourLabels: boolean;
  /** How much the contours are smoothed (0–3). */
  smooth: number;
  roadMotorway: boolean;
  roadTrunk: boolean;
  roadPrimary: boolean;
  roadSecondary: boolean;
  roadTertiary: boolean;
  roadMinor: boolean;
  roadResidential: boolean;
  roadService: boolean;
  tracks: boolean;
  /** Footpaths: none, only those up hills (on a walking route, graded, or climbing `hillClimb` m), or all. */
  paths: "none" | "hills" | "all";
  hillClimb: number;
  rail: boolean;
  rivers: boolean;
  canals: boolean;
  streams: boolean;
  lochs: boolean;
  reservoirs: boolean;
  ponds: boolean;
  /** Water filled with lines this far apart (mm; 0: outline only). */
  waterHatch: number;
  woods: boolean;
  /** Little trees dotted inside woods. */
  trees: boolean;
  buildings: boolean;
  peakNames: boolean;
  peakHeights: boolean;
  summitMarks: boolean;
  /**
   * How finely the contours are traced: the usual (missing; a lattice of 700 across the longer side, ≥ 0.2 mm), fine
   * (1400, ≥ 0.15 mm) or finest (2400, ≥ 0.1 mm) — never finer than half the heights' own spacing on the board.
   */
  detail?: "usual" | "fine" | "finest";
  /**
   * Islands smaller than this on the board are left off (mm²; missing = relief's LEAST_ISLET, 6). Anodised aluminium shows
   * far smaller ones.
   */
  smallestIsland?: number;
  /** Which hills are named and marked: the map's (missing) or every Munro (munros.ts), whatever the map has. */
  hills?: "map" | "munros";
  /** The summit triangles: outlined (scored; missing) or filled in (engraved). */
  markStyle?: "outline" | "filled";
  /** The summit triangles' width (mm; missing = MARK_SIZE). */
  markSize?: number;
  /**
   * A clear ring round each summit triangle: every other line (contours, coast, map lines) stops this far from it (mm;
   * missing/0 = none), so the triangles stand out.
   */
  markHalo?: number;
  /** Filled triangles that overlap are kept apart by a strip of bare surface this wide (mm; missing = MARK_GAP; 0 = they run together). */
  markGap?: number;
  towns: boolean;
  villages: boolean;
  hamlets: boolean;
  /** Only the main hills (the highest, and the well known ones) and the main towns and villages (`mainPoints`). */
  mainOnly: boolean;
  waterNames: boolean;
  woodNames: boolean;
  huts: boolean;
  /** Capital height of the usual names (mm); towns are bigger, farms smaller. */
  labelSize: number;
  labelFont: FontId;
  /** Words filled in (engraved) or only outlined (scored, quicker). */
  labelStyle: "engrave" | "score";
  /** Lines stop short of the words, so the words stay clear. */
  knockout: boolean;
  /** A frame round it this wide (mm; 0: none), the name along its bottom and a scale bar along its top. */
  frame: number;
  name: string;
  scaleBar: boolean;
  /** Ways (roads, paths, rivers…) picked off by hand: their map ids. */
  dropped?: string[];
  /** Names hidden by hand (EtchLabel ids). */
  hiddenNames?: string[];
  /** Names moved by hand: "id|dx|dy", mm from where the name would usually go (`EtchLabel.home`). See `movedName`. */
  movedNames?: string[];
}

/** The spec's settings that may be missing, kept with presets as they are. */
export const ETCH_OPTIONAL = ["leaveOut", "dropped", "hiddenNames", "movedNames", "hills", "markStyle", "markSize", "markGap", "markHalo", "detail", "anodised", "smallestIsland"] as const;

export const ETCH_DEFAULTS: EtchSpec = {
  surface: "aluminium",
  size: 250,
  sea: 0.5,
  land: "islands",
  coast: true,
  coastWeight: 3,
  interval: 20,
  index: 100,
  indexWeight: 2,
  contourLabels: true,
  smooth: 2,
  roadMotorway: true,
  roadTrunk: true,
  roadPrimary: true,
  roadSecondary: true,
  roadTertiary: true,
  roadMinor: true,
  roadResidential: false,
  roadService: false,
  tracks: true,
  paths: "hills",
  hillClimb: 100,
  rail: true,
  rivers: true,
  canals: true,
  streams: false,
  lochs: true,
  reservoirs: true,
  ponds: false,
  waterHatch: 0,
  woods: true,
  trees: false,
  buildings: false,
  peakNames: true,
  peakHeights: true,
  summitMarks: true,
  towns: true,
  villages: true,
  hamlets: true,
  mainOnly: false,
  waterNames: true,
  woodNames: true,
  huts: false,
  labelSize: 2.2,
  labelFont: "inter-regular",
  labelStyle: "engrave",
  knockout: true,
  frame: 12,
  name: "",
  scaleBar: true,
};

export const ROAD_KEYS: [RoadClass, keyof EtchSpec, string][] = [
  ["motorway", "roadMotorway", "Motorways"],
  ["trunk", "roadTrunk", "Trunk roads"],
  ["primary", "roadPrimary", "A roads"],
  ["secondary", "roadSecondary", "B roads"],
  ["tertiary", "roadTertiary", "Smaller through roads"],
  ["minor", "roadMinor", "Minor roads"],
  ["residential", "roadResidential", "Streets in towns"],
  ["service", "roadService", "Driveways and lanes"],
];
/** How many lines thick each road is etched. */
const ROAD_WEIGHT: Record<RoadClass, number> = { motorway: 3, trunk: 3, primary: 2, secondary: 2, tertiary: 1, minor: 1, residential: 1, service: 1 };

export type EtchLayer = "coast" | "contour" | "index" | "road" | "track" | "path" | "rail" | "river" | "stream" | "water" | "hatch" | "wood" | "tree" | "building" | "mark" | "frame";

export interface EtchLine {
  pts: Pt[];
  closed: boolean;
  layer: EtchLayer;
  /** Lines thick (side by side). */
  weight: number;
  /** Dashed: on, off (mm). */
  dash?: [number, number];
  /** The map way it came from (roads, paths, rivers…), so it can be picked off by hand; and its name. */
  id?: string;
  name?: string;
}

export type LabelLayer = "peak" | "place" | "water" | "wood" | "hut" | "contour" | "frame";

export interface EtchLabel {
  text: string;
  /** Where the words' anchor is (the baseline's middle), its angle (degrees) and capital height. */
  at: Pt;
  angle: number;
  size: number;
  font: FontId;
  layer: LabelLayer;
  /** Which name it is, to hide it by hand (`EtchSpec.hiddenNames`): the same name in the same place keeps it. */
  id?: string;
  /** Where it would usually go (its first choice); a name moved by hand is kept as an offset from here. */
  home?: Pt;
  /** Moved by hand: put exactly there, before the others. */
  moved?: boolean;
}

/** The moved names as id → offset (mm). */
export function movedOffsets(list: readonly string[] | undefined): Map<string, Pt> {
  const out = new Map<string, Pt>();
  for (const e of list ?? []) {
    const i = e.lastIndexOf("|");
    const j = e.lastIndexOf("|", i - 1);
    if (j <= 0) continue;
    const [dx, dy] = [Number(e.slice(j + 1, i)), Number(e.slice(i + 1))];
    if (Number.isFinite(dx) && Number.isFinite(dy)) out.set(e.slice(0, j), [dx, dy]);
  }
  return out;
}

/** The list with one name's offset set (null: back where it usually goes). */
export function movedName(list: readonly string[] | undefined, id: string, offset: Pt | null): string[] | undefined {
  const m = movedOffsets(list);
  if (offset && Math.hypot(offset[0], offset[1]) > 0.01) m.set(id, offset);
  else m.delete(id);
  const out = [...m].map(([k, [dx, dy]]) => `${k}|${dx.toFixed(2)}|${dy.toFixed(2)}`);
  return out.length ? out : undefined;
}

export interface Etch {
  width: number;
  height: number;
  lines: EtchLine[];
  labels: EtchLabel[];
  islands: ReliefIsland[];
  /** Where each island is (to click it on or off), the board's (0, 0) on the OS grid, and the islands left out by hand. */
  islandGrid: Relief["islandGrid"];
  origin: Relief["origin"];
  leftOut: Pt[][];
  highest: number;
  /** Mm per metre. */
  scale: number;
  coastFrom: "map" | "heights";
  frame: Relief["frame"];
  /** How many map ways of each kind are etched (for the window), and how many were picked off. */
  counts: Partial<Record<EtchLayer | LabelLayer, number>>;
  /** Map ways (and lochs, woods…) picked off by hand that would otherwise be etched. */
  pickedOff: number;
  /** Their lines (not etched), so the window can show them faintly and put them back. */
  pickedOffLines: EtchLine[];
  /** Names hidden by hand: shown greyed in the preview (to click back), never etched. */
  hiddenLabels: EtchLabel[];
  /** Names that had no room without touching others. */
  namesLeftOut: number;
  /** Filled summit triangles (engraved, even–odd rings; overlapping ones kept apart, the higher hill on top). */
  markFill: Pt[][];
  warnings: string[];
}

/** The land, coast and contours (slow: worked out once per island, size and contour settings). */
export interface EtchGround {
  relief: Relief;
  /** The land as a raster (1 = kept land), `step` mm a cell, w × h, row 0 at y = 0. */
  land: Uint8Array;
  w: number;
  h: number;
  step: number;
  contours: { level: number; pts: Pt[]; closed: boolean }[];
}

/** The summit triangles' usual width (mm) and the usual gap between filled ones that overlap. */
export const MARK_SIZE = 1.3;
export const MARK_GAP = 0.3;

/** Contours closer than this (mm) can't be told apart when etched into wood. */
export const TIGHTEST = 0.35;

export type Surface = "wood" | "aluminium";

/**
 * Each surface: its name, how wide a scored line comes out (mm, about — for the preview), how far apart the lines of a
 * thick line go so they etch as one broad line (mm, about a line's width), the closest contours can come and still be told
 * apart (mm), the colour the lines come out (preview), and the bare surface's colour (wood's; aluminium's is its anodising).
 */
export const SURFACES: Record<Surface, { name: string; line: number; gap: number; tightest: number; mark: string; bare: string }> = {
  aluminium: { name: "Anodised aluminium", line: 0.08, gap: 0.07, tightest: 0.15, mark: "#eef0f2", bare: "#202326" },
  wood: { name: "Wood", line: 0.14, gap: 0.12, tightest: TIGHTEST, mark: "#5b3a1e", bare: "#ecd6b0" },
};

/** Anodised aluminium's usual colours (for the preview). */
export const ANODISED: [string, string][] = [
  ["Black", "#202326"],
  ["Blue", "#1d4f96"],
  ["Red", "#a3182a"],
  ["Yellow", "#d9b21c"],
  ["Green", "#22673f"],
  ["Purple", "#5a2f78"],
  ["Gold", "#a8842f"],
  ["Orange", "#cf5a19"],
  ["Pink", "#c2407e"],
  ["Grey", "#5a6067"],
  ["Silver", "#a9afb5"],
];

/** The spec's surface (anything odd = aluminium). */
export function surfaceOf(s: Pick<EtchSpec, "surface">): Surface {
  return s.surface === "wood" ? "wood" : "aluminium";
}

/** The settings that change the land and contours (the rest only change what's drawn on top). */
export function groundKey(s: EtchSpec): string {
  return JSON.stringify([s.size, s.sea, s.land, s.leaveOut ?? [], s.interval, s.smooth, s.frame, s.scaleBar, !!s.name.trim(), s.detail ?? "usual", s.smallestIsland ?? null]);
}

export function etchProblems(s: EtchSpec): string[] {
  const out: string[] = [];
  if (!(s.size >= 40 && s.size <= 2000)) out.push("Make the island between 40 and 2000 mm across.");
  if (s.interval && !(s.interval >= 2)) out.push("Make the contours at least 2 m apart.");
  if (!(s.labelSize >= 0.8 && s.labelSize <= 20)) out.push("Make the names between 0.8 and 20 mm tall.");
  return out;
}

/** The land and its contours. */
export function etchGround(grid: HeightGrid, area: ReliefArea, s: EtchSpec, coast?: [number, number][][] | null, names?: NamedPoint[]): EtchGround {
  const relief = makeRelief(
    grid,
    area,
    { ...RELIEF_DEFAULTS, finish: "mark", size: s.size, sea: s.sea, land: s.land, leaveOut: s.leaveOut, contours: 0, puzzle: "none", frame: s.frame, name: s.name, scaleBar: s.scaleBar, ...(s.smallestIsland !== undefined ? { leastIslet: s.smallestIsland } : {}) },
    coast,
    names,
  );
  const W = relief.width;
  const H = relief.height;
  const step = latticeStep(W, H, relief.scale * grid.spacing, s.detail);
  const w = Math.ceil(W / step) + 1;
  const h = Math.ceil(H / step) + 1;
  const rings = relief.coast.map((l) => pathPoints(l, true, 0.05));
  const land = ringsMask(rings, w, h, step);
  // Heights at each lattice point; sea and land left out are below everything, so contours close inside the coast.
  const field = new Float32Array(w * h);
  const k = relief.scale;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) field[j * w + i] = land[j * w + i] ? heightAt(grid, relief.origin.e + (i * step) / k, relief.origin.n + (j * step) / k) : -1e6;
  const contours: EtchGround["contours"] = [];
  const blocks = s.interval > 0 ? cellBlocks(field, w, h) : undefined;
  if (s.interval > 0) {
    const most = Math.min(400, Math.floor(relief.highest / s.interval));
    for (let l = 1; l <= most; l++) {
      const level = l * s.interval;
      if (level <= s.sea) continue;
      for (const run of marchingSquares(field, w, h, step, level, blocks)) {
        const closed = run.length > 3 && Math.hypot(run[0][0] - run[run.length - 1][0], run[0][1] - run[run.length - 1][1]) < 1e-6;
        let pts = simplify(closed ? run.slice(0, -1) : run, 0.03, closed);
        for (let n = 0; n < s.smooth; n++) pts = chaikin(pts, closed);
        if (lengthOf(pts, closed) >= Math.max(0.8, step * 3)) contours.push({ level, pts, closed });
      }
    }
  }
  return { relief, land, w, h, step, contours };
}

/** How the contour lattice is spaced for each detail (lattice points across the longer side, and the least step, mm). */
export const DETAIL_STEPS = { usual: [700, 0.2], fine: [1400, 0.15], finest: [2400, 0.1] } as const;

/** The contour lattice's step (mm) for a board W × H and heights `cell` mm apart on it. */
export function latticeStep(W: number, H: number, cell: number, detail: EtchSpec["detail"]): number {
  if (!detail || detail === "usual") return Math.min(1, Math.max(0.2, Math.max(W, H) / 700));
  const [across, least] = DETAIL_STEPS[detail];
  return Math.min(1, Math.max(least, cell / 2, Math.max(W, H) / across));
}

/** Everything to etch. `map` is OpenStreetMap's (null while it's fetched, or none). */
export function makeEtch(ground: EtchGround, s: EtchSpec, map: EtchMap | null, grid: HeightGrid, keyHills: readonly KeyHillPoint[] = []): Etch {
  const { relief } = ground;
  const k = relief.scale;
  const toBoard = (p: [number, number]): Pt => [(p[0] - relief.origin.e) * k, (p[1] - relief.origin.n) * k];
  const onLand = (p: Pt) => landAt(ground, p);
  const warnings = relief.warnings.map((w) => w.replace("too small to cut out at this size", "too small to draw at this size"));
  const lines: EtchLine[] = [];
  const labels: Placing[] = [];
  const counts: Etch["counts"] = {};
  const count = (key: EtchLayer | LabelLayer, n = 1) => (counts[key] = (counts[key] ?? 0) + n);
  const dropped = new Set(s.dropped ?? []);
  let pickedOff = 0;
  const ghosts: EtchLine[] = [];

  if (s.coast) for (const l of relief.coast) lines.push({ pts: pathPoints(l, true, 0.05), closed: true, layer: "coast", weight: Math.max(1, Math.round(s.coastWeight)) });

  // Contours, the index ones thicker.
  let tight = 0;
  for (const c of ground.contours) {
    const isIndex = s.index > 0 && Math.abs(c.level / s.index - Math.round(c.level / s.index)) < 1e-6;
    lines.push({ pts: c.pts, closed: c.closed, layer: isIndex ? "index" : "contour", weight: isIndex ? Math.max(1, Math.round(s.indexWeight)) : 1, name: `${c.level} m` });
    count(isIndex ? "index" : "contour");
  }
  if (s.interval > 0 && relief.highest > 0) {
    // How steep the steepest ground is on the board: contours there are interval / slope apart.
    tight = steepestGap(ground, grid, s.interval);
    if (tight < SURFACES[surfaceOf(s)].tightest)
      warnings.push(`On the steepest slopes the contours come ${tight.toFixed(2)} mm apart — too close to etch cleanly into ${surfaceOf(s) === "wood" ? "wood" : "anodised aluminium"}. Make the island bigger, or the contours further apart.`);
  }

  if (map) {
    const roadOn = new Map(ROAD_KEYS.map(([cls, key]) => [cls, s[key] as boolean]));
    const hillTop = relief.highest;
    for (const l of map.lines) {
      const style = lineStyle(l, s, roadOn, grid, hillTop);
      if (!style) continue;
      const runs = clipToLand(l.pts.map(toBoard), ground);
      if (dropped.has(l.id)) {
        if (runs.length) pickedOff++;
        for (const pts of runs) ghosts.push({ pts, closed: false, ...style, id: l.id, ...(l.name || l.ref ? { name: [l.ref, l.name].filter(Boolean).join(" ") } : {}) });
        continue;
      }
      for (const pts of runs) lines.push({ pts, closed: false, ...style, id: l.id, ...(l.name || l.ref ? { name: [l.ref, l.name].filter(Boolean).join(" ") } : {}) });
      if (runs.length) count(style.layer);
    }
    for (const a of map.areas) {
      const want = a.kind === "wood" ? s.woods || s.trees || s.woodNames : a.kind === "building" ? s.buildings : waterWanted(a.water, s);
      if (!want) continue;
      const rings = a.rings.map((r) => r.map(toBoard));
      if (!rings[0].some(onLand) && !onLand(centroid(rings[0]))) continue;
      if (dropped.has(a.id)) {
        pickedOff++;
        for (const r of rings) ghosts.push({ pts: r, closed: true, layer: a.kind === "wood" ? "wood" : a.kind === "building" ? "building" : "water", weight: 1, id: a.id, ...(a.name ? { name: a.name } : {}) });
        continue;
      }
      if (a.kind === "water" && waterWanted(a.water, s)) {
        for (const r of rings) lines.push({ pts: r, closed: true, layer: "water", weight: 1, id: a.id, ...(a.name ? { name: a.name } : {}) });
        if (s.waterHatch > 0) for (const h of hatch(rings, s.waterHatch, 0)) lines.push({ pts: h, closed: false, layer: "hatch", weight: 1, id: a.id });
        count("water");
      } else if (a.kind === "wood") {
        if (s.woods) for (const r of rings) for (const run of clipToLand(r.concat([r[0]]), ground)) lines.push({ pts: run, closed: false, layer: "wood", weight: 1, dash: [0.6, 0.6], id: a.id, ...(a.name ? { name: a.name } : {}) });
        if (s.trees) for (const t of treesIn(rings, ground)) lines.push({ pts: t, closed: true, layer: "tree", weight: 1, id: a.id });
        count("wood");
      } else if (a.kind === "building") {
        if (area(rings[0]) * 1 >= 0.15) for (const r of rings) lines.push({ pts: r, closed: true, layer: "building", weight: 1, id: a.id });
        count("building");
      }
    }
    labels.push(...mapLabels(map, s, toBoard, onLand, grid, relief, keyHills));
  }
  // The Munros: every one on the land marked, named where there's room.
  const munroMarks: { at: Pt; ele: number }[] = [];
  if (s.hills === "munros") {
    const keys = keyHills.filter((k) => onLand(toBoard(k.at)));
    for (const m of munrosOnGrid()) {
      const at = toBoard(m.at);
      if (!onLand(at)) continue;
      munroMarks.push({ at, ele: m.ele });
      if (!s.peakNames && !s.peakHeights) continue;
      const key = keys.some((k) => Math.hypot(k.at[0] - m.at[0], k.at[1] - m.at[1]) < KEY_HILL_REACH);
      labels.push(hillLabel(s, m.name, m.ele, at, `p:munro:${m.name}:${Math.round(m.at[0] / 100)}:${Math.round(m.at[1] / 100)}`, key, false));
    }
  }
  // Contour heights along the thick lines.
  if (s.contourLabels && s.index > 0) labels.push(...contourLabels(lines.filter((l) => l.layer === "index"), s));
  // Hidden names keep their place (so nothing else moves when one is clicked off), but aren't etched.
  const hidden = new Set(s.hiddenNames ?? []);
  // Names moved by hand go exactly where they were put; the rest find room round them.
  const moved = movedOffsets(s.movedNames);
  for (const l of labels) {
    l.home = l.at;
    const off = l.id ? moved.get(l.id) : undefined;
    if (off) {
      l.at = [l.at[0] + off[0], l.at[1] + off[1]];
      l.moved = true;
      delete l.tries;
    }
  }
  const markSize = s.markSize && s.markSize > 0 ? s.markSize : MARK_SIZE;
  const allPlaced = placeLabels(labels, s, ground, s.summitMarks ? munroMarks.map((m) => m.at) : [], markSize);
  const placed = allPlaced.filter((l) => !(l.id && hidden.has(l.id)));
  const hiddenLabels = allPlaced.filter((l) => l.id && hidden.has(l.id)).map(({ mark: _mark, box: _box, tries: _tries, rank: _rank, ...l }) => l);
  const namesWanted = labels.filter((l) => l.layer !== "contour").length;
  const namesLeftOut = namesWanted - allPlaced.filter((l) => l.layer !== "contour").length;
  for (const l of placed) count(l.layer);
  // Summit triangles: the named map hills', and every Munro's.
  const marks: { at: Pt; ele: number }[] = [];
  if (s.summitMarks) {
    for (const l of placed) if (l.layer === "peak" && l.mark) marks.push({ at: l.mark, ele: 0 });
    marks.push(...munroMarks);
  }
  let markFill: Pt[][] = [];
  if (s.markStyle === "filled") markFill = filledMarks(marks, markSize, s.markGap ?? MARK_GAP);
  else for (const m of marks) lines.push({ pts: summitMark(m.at, markSize), closed: true, layer: "mark", weight: 1 });
  if (marks.length) count("mark", marks.length);
  const halo = s.markHalo && s.markHalo > 0 ? Math.min(MOST_MARK_HALO, s.markHalo) : 0;
  const triangles = halo ? marks.map((m) => summitMark(m.at, markSize)) : [];
  const out = s.knockout || triangles.length ? knockOut(lines, s.knockout ? placed : [], triangles, halo) : lines;
  return {
    width: relief.width,
    height: relief.height,
    lines: out,
    labels: placed.map(({ mark: _mark, box: _box, tries: _tries, rank: _rank, ...l }) => l),
    islands: relief.islands,
    islandGrid: relief.islandGrid,
    origin: relief.origin,
    leftOut: relief.leftOut,
    highest: relief.highest,
    scale: k,
    coastFrom: relief.coastFrom,
    frame: relief.frame,
    counts,
    pickedOff: pickedOff + hiddenLabels.length,
    pickedOffLines: ghosts,
    hiddenLabels,
    namesLeftOut,
    markFill,
    warnings,
  };
}

function waterWanted(w: string | undefined, s: EtchSpec): boolean {
  if (w === "reservoir") return s.reservoirs;
  if (w === "pond") return s.ponds;
  if (w === "river") return s.rivers;
  return s.lochs;
}

/** How a map line is drawn, or null when it's left off. */
function lineStyle(l: EtchMapLine, s: EtchSpec, roadOn: Map<RoadClass, boolean>, grid: HeightGrid, highest: number): Omit<EtchLine, "pts" | "closed" | "id"> | null {
  switch (l.kind) {
    case "track":
      return s.tracks ? { layer: "track", weight: 1, dash: [2.2, 0.9] } : null;
    case "path":
      if (s.paths === "none") return null;
      if (s.paths === "hills" && !isHillPath(l, grid, s.hillClimb, highest)) return null;
      return { layer: "path", weight: 1, dash: [0.9, 0.7] };
    case "rail":
      return s.rail ? { layer: "rail", weight: 2 } : null;
    case "river":
      return s.rivers ? { layer: "river", weight: 2 } : null;
    case "canal":
      return s.canals ? { layer: "river", weight: 2 } : null;
    case "stream":
      return s.streams ? { layer: "stream", weight: 1 } : null;
    default:
      return roadOn.get(l.kind) ? { layer: "road", weight: ROAD_WEIGHT[l.kind] } : null;
  }
}

/** A path up a hill: on a walking route or graded as a mountain path, climbing `climb` m, or reaching the top 40% of the island. */
export function isHillPath(l: EtchMapLine, grid: HeightGrid, climb: number, highest: number): boolean {
  if (l.hike) return true;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of l.pts) {
    const z = heightAt(grid, p[0], p[1]);
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  return hi - lo >= climb || (highest > 0 && hi >= highest * 0.4 && hi > 150);
}

// ——— Names ———

interface Placing extends EtchLabel {
  /** Which come first when there isn't room for all. */
  rank: number;
  /** Other places to try (anchor positions), in order. */
  tries?: Pt[];
  /** A summit's triangle goes here. */
  mark?: Pt;
  /** An island's key hill: always put down (at its first choice if nowhere is free). */
  must?: boolean;
  /** Lines stop short of it. */
  box?: [number, number, number, number];
}

/** A key hill (keyHills.ts) on the OS grid. */
export interface KeyHillPoint {
  name: string;
  ele: number;
  at: [number, number];
}

/** How near (m) a map's hill must be to a key hill to be it. */
export const KEY_HILL_REACH = 800;

/**
 * The points with the island's key hills marked: each key hill is the map's hill nearest it within KEY_HILL_REACH (its
 * name and place as the map has them), or added as it's listed when the map hasn't got it — so the island's highest
 * and best-known hills can never go missing. The highest hill on the land is always a key one too.
 */
export function withKeyHills(
  points: readonly EtchMapPoint[],
  keyHills: readonly KeyHillPoint[],
  heightOf: (p: EtchMapPoint) => number,
): { points: EtchMapPoint[]; keys: Set<EtchMapPoint> } {
  const out = [...points];
  const keys = new Set<EtchMapPoint>();
  for (const k of keyHills) {
    let best: EtchMapPoint | null = null;
    let bestD = KEY_HILL_REACH;
    for (const p of out) {
      if (p.kind !== "peak") continue;
      const d = Math.hypot(p.at[0] - k.at[0], p.at[1] - k.at[1]);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
    if (best) keys.add(best);
    else {
      const added: EtchMapPoint = { kind: "peak", name: k.name, ele: k.ele, at: k.at, notable: true };
      out.push(added);
      keys.add(added);
    }
  }
  let top: EtchMapPoint | null = null;
  for (const p of out) if (p.kind === "peak" && (!top || heightOf(p) > heightOf(top))) top = p;
  if (top) keys.add(top);
  return { points: out, keys };
}

/** How many of the highest hills, and of the biggest villages, "the main ones only" keeps. */
export const MAIN_HILLS = 6;
export const MAIN_VILLAGES = 8;
/** At most this many well-known hills besides (the highest of them). */
export const MOST_NOTABLE_HILLS = 12;
/** A village this big is always a main one. */
export const BIG_VILLAGE = 500;

/**
 * The main hills and places of those given (all on the land being drawn): every town and city; the MAIN_HILLS highest
 * hills plus the well-known ones (Munros, Corbetts, Grahams, Marilyns…, or with a Wikipedia entry — the highest
 * MOST_NOTABLE_HILLS of those); villages of BIG_VILLAGE people or more, then the biggest, then the well known, up to
 * MAIN_VILLAGES. Hamlets, farms and huts aren't main ones.
 */
export function mainPoints(points: readonly EtchMapPoint[], heightOf: (p: EtchMapPoint) => number, keys: ReadonlySet<EtchMapPoint> = new Set()): Set<EtchMapPoint> {
  const keep = new Set<EtchMapPoint>(keys);
  const hills = points.filter((p) => p.kind === "peak").sort((a, b) => heightOf(b) - heightOf(a));
  for (const h of hills.slice(0, MAIN_HILLS)) keep.add(h);
  for (const h of hills.filter((p) => p.notable).slice(0, MOST_NOTABLE_HILLS)) keep.add(h);
  for (const p of points) if (p.kind === "place" && (p.place === "city" || p.place === "town")) keep.add(p);
  const villages = points
    .filter((p) => p.kind === "place" && p.place === "village")
    .sort((a, b) => (b.population ?? 0) - (a.population ?? 0) || Number(!!b.notable) - Number(!!a.notable));
  villages.forEach((v, i) => {
    if ((v.population ?? 0) >= BIG_VILLAGE || i < MAIN_VILLAGES) keep.add(v);
  });
  return keep;
}

function mapLabels(map: EtchMap, s: EtchSpec, toBoard: (p: [number, number]) => Pt, onLand: (p: Pt) => boolean, grid: HeightGrid, relief: Relief, keyHills: readonly KeyHillPoint[]): Placing[] {
  const out: Placing[] = [];
  const z = s.labelSize;
  const heightOf = (p: EtchMapPoint) => p.ele ?? heightAt(grid, p.at[0], p.at[1]);
  const { points, keys } = withKeyHills(
    map.points.filter((p) => onLand(toBoard(p.at))),
    keyHills.filter((k) => onLand(toBoard(k.at))),
    heightOf,
  );
  const main = s.mainOnly ? mainPoints(points, heightOf, keys) : null;
  for (const p of points) {
    if (main && !main.has(p)) continue;
    const id = `p:${p.kind}:${p.name}:${Math.round(p.at[0] / 100)}:${Math.round(p.at[1] / 100)}`;
    const at = toBoard(p.at);
    if (!onLand(at)) continue;
    if (p.kind === "peak") {
      if (s.hills === "munros") continue;
      if (!s.peakNames && !s.peakHeights && !s.summitMarks) continue;
      const ele = p.ele ?? Math.round(heightAt(grid, p.at[0], p.at[1]));
      out.push(hillLabel(s, p.name, ele, at, id, keys.has(p), true));
    } else if (p.kind === "place") {
      const big = p.place === "city" || p.place === "town";
      const small = p.place === "hamlet" || p.place === "farm" || p.place === "locality";
      if (big ? !s.towns : small ? !s.hamlets : !s.villages) continue;
      const size = big ? z * 1.35 : small ? z * 0.8 : z;
      out.push({ text: p.name, at: [at[0], at[1] - size / 2], angle: 0, size, font: big ? boldOf(s.labelFont) : s.labelFont, layer: "place", id, rank: big ? 200 : small ? 20 : 120 });
    } else if (p.kind === "hut" && s.huts) {
      const size = z * 0.75;
      out.push({ text: p.name, at: [at[0], at[1] - size / 2], angle: 0, size, font: s.labelFont, layer: "hut", id, rank: 10 });
    }
  }
  for (const a of map.areas) {
    if (!a.name) continue;
    const water = a.kind === "water" && s.waterNames && waterWanted(a.water, s);
    const wood = a.kind === "wood" && s.woodNames;
    if (!water && !wood) continue;
    const ring = a.rings[0].map(toBoard);
    const c = centroid(ring);
    if (!onLand(c) && a.kind === "wood") continue;
    const size = z * (water ? 0.85 : 0.8);
    // Only when the name fits across the water or wood.
    const [x0, , x1] = boxOf(ring);
    const font: FontId = water ? "lora-regular" : s.labelFont;
    if (width(a.name, size, font) > (x1 - x0) * 1.3) continue;
    out.push({ text: a.name, at: [c[0], c[1] - size / 2], angle: 0, size, font, layer: water ? "water" : "wood", id: `a:${a.id}`, rank: water ? 60 + Math.min(40, area(ring) / 50) : 30 });
  }
  void relief;
  return out;
}

/** A hill's name and/or height beside its summit (to its right, else left, above, below; a key hill also the corners). */
function hillLabel(s: EtchSpec, name: string, ele: number, at: Pt, id: string, key: boolean, withMark: boolean): Placing {
  const text = [s.peakNames ? name : "", s.peakHeights && ele > 0 ? `${ele}` : ""].filter(Boolean).join(" ");
  const size = s.labelSize * 0.9;
  const gap = Math.max(1.2, (s.markSize ?? MARK_SIZE) * 0.6 + 0.4) + size * 0.2;
  const half = (width(text, size, s.labelFont) || 0) / 2;
  const d = gap * 0.75;
  return {
    text,
    at: [at[0] + gap + half, at[1] - size / 2],
    tries: [
      [at[0] - gap - half, at[1] - size / 2],
      [at[0], at[1] + gap],
      [at[0], at[1] - gap - size],
      // A key hill also tries the corners round its summit.
      ...(key
        ? ([
            [at[0] + d + half, at[1] + d],
            [at[0] - d - half, at[1] + d],
            [at[0] + d + half, at[1] - d - size],
            [at[0] - d - half, at[1] - d - size],
          ] as Pt[])
        : []),
    ],
    ...(key ? { must: true } : {}),
    angle: 0,
    size,
    font: s.labelFont,
    layer: "peak",
    id,
    // Key hills go down first of all (before towns), so they always have room.
    rank: (key ? 1000 : 100) + ele / 10,
    ...(withMark ? { mark: at } : {}),
  };
}

/**
 * Filled summit triangles as engraved rings: lower hills first, each higher one on top of them with a strip of bare
 * wood `gap` wide round it, so triangles that overlap still read as separate ones (gap 0: they run together).
 */
/** Bits of a lower triangle smaller than this share of a whole one are left off. */
export const SLIVER = 0.25;
/** …and so are strips thinner than this share of a whole triangle (measured as twice the area over the outline's length: a whole triangle's is its inradius). */
export const THINNEST_BIT = 0.6;

function ringArea(r: Pt[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function filledMarks(marks: readonly { at: Pt; ele: number }[], size: number, gap: number): Pt[][] {
  const order = [...marks].sort((a, b) => a.ele - b.ele || a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  const tris = order.map((m) => summitMark(m.at, size));
  const grown = order.map((m) => summitMark(m.at, size + 2 * Math.sqrt(3) * gap));
  const reach = size + 2 * Math.sqrt(3) * gap;
  const out: Pt[][] = [];
  for (let i = 0; i < tris.length; i++) {
    let shape: Pt[][] = [tris[i]];
    const [x, y] = order[i].at;
    const over = [];
    for (let j = i + 1; j < tris.length; j++) if (Math.abs(order[j].at[0] - x) < reach && Math.abs(order[j].at[1] - y) < reach) over.push(gap > 0 ? grown[j] : tris[j]);
    if (gap > 0) for (const o of over) if (shape.length) shape = booleanRings(shape, [o], "difference");
    // Slivers left of a lower one (under SLIVER of a triangle) would only etch as specks: left off.
    if (over.length && gap > 0) {
      const whole = (Math.sqrt(3) / 4) * size * size;
      // …and so would thin strips (twice the area over the outline's length is about the strip's width).
      shape = shape.filter((r) => {
        const A = Math.abs(ringArea(r));
        const P = r.reduce((t, p, k) => t + Math.hypot(r[(k + 1) % r.length][0] - p[0], r[(k + 1) % r.length][1] - p[1]), 0);
        return A >= SLIVER * whole && (2 * A) / P >= (THINNEST_BIT * size) / (2 * Math.sqrt(3));
      });
    }
    out.push(...shape);
  }
  if (gap > 0) return out;
  // Run together: one outline round them.
  let all: Pt[][] = [];
  for (const t of tris) all = all.length ? booleanRings(all, [t], "union") : [t];
  return all;
}

function contourLabels(index: EtchLine[], s: EtchSpec): Placing[] {
  const out: Placing[] = [];
  const size = Math.max(0.9, s.labelSize * 0.7);
  const every = Math.max(40, s.labelSize * 30);
  for (const l of index) {
    const len = lengthOf(l.pts, l.closed);
    const text = (l.name ?? "").replace(" m", "");
    const need = width(text, size, s.labelFont) + 2;
    if (len < need * 4) continue;
    const n = Math.max(1, Math.floor(len / every));
    for (let k = 0; k < n; k++) {
      const at = pointAlong(l.pts, l.closed, ((k + 0.5) / n) * len);
      if (!at) continue;
      // Turned along the line, but never upside down.
      let angle = (Math.atan2(at.dir[1], at.dir[0]) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      const r = (angle * Math.PI) / 180;
      // Centred on the line: the baseline half a capital below it.
      const anchor: Pt = [at.p[0] + Math.sin(r) * size * 0.5, at.p[1] - Math.cos(r) * size * 0.5];
      out.push({ text, at: anchor, angle, size, font: s.labelFont, layer: "contour", id: `h:${text}:${Math.round(at.p[0])}:${Math.round(at.p[1])}`, rank: 5 });
    }
  }
  return out;
}

/** Labels kept where they don't overlap one another (the most important first), each with its box. */
function placeLabels(labels: Placing[], s: EtchSpec, ground: EtchGround, marks: readonly Pt[] = [], markSize = MARK_SIZE): Placing[] {
  const sorted = [...labels].sort((a, b) => Number(!!b.moved) - Number(!!a.moved) || b.rank - a.rank);
  const kept: Placing[] = [];
  // Triangles drawn whatever (the Munros') are in the way from the start.
  const r = markSize * 0.55;
  const boxes: [number, number, number, number][] = marks.map((m) => [m[0] - r, m[1] - r, m[0] + r, m[1] + r]);
  const pad = Math.max(0.3, s.labelSize * 0.15);
  const free = (b: [number, number, number, number]) =>
    b[0] > -0.5 && b[1] > -0.5 && b[2] < ground.relief.width + 0.5 && b[3] < ground.relief.height + 0.5 && !boxes.some((o) => b[0] < o[2] + pad && b[2] > o[0] - pad && b[1] < o[3] + pad && b[3] > o[1] - pad);
  for (const l of sorted) {
    const spots = [l.at, ...(l.tries ?? [])];
    let done = false;
    for (const at of spots) {
      const b = labelBox({ ...l, at });
      if (!b) break;
      const mark = l.mark ? ([l.mark[0] - Math.max(0.9, r), l.mark[1] - Math.max(0.9, r), l.mark[0] + Math.max(0.9, r), l.mark[1] + Math.max(0.9, r)] as [number, number, number, number]) : null;
      if (!l.moved && (!free(b) || (mark && !free(mark)))) continue;
      boxes.push(b);
      if (mark) boxes.push(mark);
      kept.push({ ...l, at, box: b });
      done = true;
      break;
    }
    // A key hill is never left off: if nowhere is free (a name moved by hand on top of it), it goes at its first choice.
    if (!done && l.must) {
      const b = labelBox(l);
      if (b) {
        boxes.push(b);
        kept.push({ ...l, box: b });
      }
    }
  }
  return kept;
}

/** The box round a label's letters (turned with it), or null when it has none. */
export function labelBox(l: Pick<EtchLabel, "text" | "at" | "angle" | "size" | "font">): [number, number, number, number] | null {
  const box = textOutline(FONTS[l.font], l.text, l.size, "centre").box;
  if (!box) return null;
  const r = (l.angle * Math.PI) / 180;
  const [c, sn] = [Math.cos(r), Math.sin(r)];
  const pts = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
  ].map(([x, y]) => [l.at[0] + x * c - y * sn, l.at[1] + x * sn + y * c]);
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

const widths = new Map<string, number>();
function width(text: string, size: number, font: FontId): number {
  const key = `${font}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    const b = textOutline(FONTS[font], text, 1, "left").box;
    w = b ? b[2] - b[0] : 0;
    if (widths.size > 5000) widths.clear();
    widths.set(key, w);
  }
  return w * size;
}

function boldOf(f: FontId): FontId {
  if (f === "inter-regular") return "inter-bold";
  if (f === "poppins-regular") return "poppins-bold";
  return f;
}

/** A triangle on a summit, `size` wide (anticlockwise). */
export function summitMark(p: Pt, size = MARK_SIZE): Pt[] {
  const r = size / Math.sqrt(3);
  return [
    [p[0], p[1] + r],
    [p[0] - r * 0.87, p[1] - r * 0.5],
    [p[0] + r * 0.87, p[1] - r * 0.5],
  ];
}

/** How far lines stay from a label's letters (mm). */
export function haloOf(size: number): number {
  return Math.max(0.35, size * 0.22);
}

/** Where lines stop round a label: within `haloOf` of its letters, and across the gaps between them —
 *  so the gap follows the words' shape, never a box. A small mask in the label's own (turned) frame. */
export interface LabelHalo {
  at: Pt;
  cos: number;
  sin: number;
  x0: number;
  y0: number;
  res: number;
  nx: number;
  ny: number;
  mask: Uint8Array;
  /** Its reach on the board, for a quick test first. */
  box: [number, number, number, number];
}

const HALO_RES = 0.05;

export function labelHalo(l: Pick<EtchLabel, "text" | "at" | "angle" | "size" | "font">): LabelHalo | null {
  const t = textOutline(FONTS[l.font], l.text, l.size, "centre");
  if (!t.box) return null;
  const g = haloOf(l.size);
  const res = Math.max(HALO_RES, l.size / 60);
  const [bx0, by0, bx1, by1] = t.box;
  const x0 = bx0 - g - res;
  const y0 = by0 - g - res;
  const nx = Math.ceil((bx1 - bx0 + 2 * g) / res) + 3;
  const ny = Math.ceil((by1 - by0 + 2 * g) / res) + 3;
  const ink = new Uint8Array(nx * ny);
  const polys = t.loops.map((lp) => pathPoints(lp, true, res / 4));
  // The letters filled (even–odd), by rows.
  for (let j = 0; j < ny; j++) {
    const y = y0 + (j + 0.5) * res;
    const xs: number[] = [];
    for (const r of polys)
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.round((xs[k] - x0) / res - 0.5));
      const i1 = Math.min(nx - 1, Math.round((xs[k + 1] - x0) / res - 0.5));
      for (let i = i0; i <= i1; i++) ink[j * nx + i] = 1;
    }
  }
  // Their outlines too, so thin strokes aren't missed.
  for (const r of polys)
    for (const p of r) {
      const i = Math.floor((p[0] - x0) / res);
      const j = Math.floor((p[1] - y0) / res);
      if (i >= 0 && j >= 0 && i < nx && j < ny) ink[j * nx + i] = 1;
    }
  // The gaps between letters and words: from each row's first ink to its last, across the middle of the
  // capitals only (so no stub of line is left between them, while the ends stay round).
  const mid0 = by0 + (by1 - by0) * 0.25;
  const mid1 = by0 + (by1 - by0) * 0.75;
  for (let j = 0; j < ny; j++) {
    const y = y0 + (j + 0.5) * res;
    if (y < mid0 || y > mid1) continue;
    let a = -1;
    let b = -1;
    for (let i = 0; i < nx; i++)
      if (ink[j * nx + i]) {
        if (a < 0) a = i;
        b = i;
      }
    for (let i = a; i >= 0 && i <= b; i++) ink[j * nx + i] = 1;
  }
  const d2 = distanceTransform(ink, nx, ny);
  const reach = (g / res) ** 2;
  const mask = new Uint8Array(nx * ny);
  for (let i = 0; i < nx * ny; i++) if (d2[i] <= reach) mask[i] = 1;
  const r = (l.angle * Math.PI) / 180;
  const [c, sn] = [Math.cos(r), Math.sin(r)];
  const corners = [
    [x0, y0],
    [x0 + nx * res, y0],
    [x0 + nx * res, y0 + ny * res],
    [x0, y0 + ny * res],
  ].map(([x, y]) => [l.at[0] + x * c - y * sn, l.at[1] + x * sn + y * c]);
  const box: [number, number, number, number] = [
    Math.min(...corners.map((p) => p[0])),
    Math.min(...corners.map((p) => p[1])),
    Math.max(...corners.map((p) => p[0])),
    Math.max(...corners.map((p) => p[1])),
  ];
  return { at: l.at, cos: c, sin: sn, x0, y0, res, nx, ny, mask, box };
}

/** Whether a board point lies in a label's halo. */
export function inHalo(h: LabelHalo, p: Pt): boolean {
  if (p[0] < h.box[0] || p[0] > h.box[2] || p[1] < h.box[1] || p[1] > h.box[3]) return false;
  const dx = p[0] - h.at[0];
  const dy = p[1] - h.at[1];
  const x = dx * h.cos + dy * h.sin;
  const y = -dx * h.sin + dy * h.cos;
  const i = Math.floor((x - h.x0) / h.res);
  const j = Math.floor((y - h.y0) / h.res);
  return i >= 0 && j >= 0 && i < h.nx && j < h.ny && h.mask[j * h.nx + i] === 1;
}

/** The most clear space round a summit triangle, and what choosing the Munros starts with (mm). */
export const MOST_MARK_HALO = 3;
export const USUAL_MARK_HALO = 0.5;

/** How far a point is from a triangle (0 inside it). */
function fromTriangle(t: Pt[], p: Pt): number {
  let inside = true;
  let d = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = t[i];
    const b = t[(i + 1) % 3];
    if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) inside = false;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    d = Math.min(d, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return inside ? 0 : d;
}

/** Somewhere lines stop: its reach on the board, and whether a point is in it. */
interface ClearZone {
  box: [number, number, number, number];
  inside: (p: Pt) => boolean;
}

/** A triangle's clear ring: points nearer it than `halo`. */
function triangleZone(t: Pt[], halo: number): ClearZone {
  const [x0, y0, x1, y1] = boxOf(t);
  return { box: [x0 - halo, y0 - halo, x1 + halo, y1 + halo], inside: (p) => fromTriangle(t, p) < halo };
}

/**
 * Lines broken where they'd run under a label, following the letters' shape, and within `halo` of a summit triangle
 * (summit marks and the frame are left whole).
 */
function knockOut(lines: EtchLine[], labels: Placing[], triangles: Pt[][] = [], halo = 0): EtchLine[] {
  const halos: ClearZone[] = [
    ...labels
      .map(labelHalo)
      .filter((h): h is LabelHalo => h !== null)
      .map((h) => ({ box: h.box, inside: (p: Pt) => inHalo(h, p) })),
    ...triangles.map((t) => triangleZone(t, halo)),
  ];
  if (!halos.length) return lines;
  const out: EtchLine[] = [];
  for (const l of lines) {
    // Every line stops round a name, the coast too (a village by the shore stays readable); only summit marks and
    // the frame are left whole.
    if (l.layer === "mark" || l.layer === "frame") {
      out.push(l);
      continue;
    }
    const [x0, y0, x1, y1] = boxOf(l.pts);
    const near = halos.filter((h) => h.box[0] < x1 && h.box[2] > x0 && h.box[1] < y1 && h.box[3] > y0);
    if (!near.length) {
      out.push(l);
      continue;
    }
    const pts = densify(l.closed ? [...l.pts, l.pts[0]] : l.pts, 0.1);
    let run: Pt[] = [];
    const runs: Pt[][] = [];
    for (const p of pts) {
      if (near.some((h) => h.inside(p))) {
        if (run.length > 1) runs.push(run);
        run = [];
      } else run.push(p);
    }
    if (run.length > 1) runs.push(run);
    if (runs.length === 1 && runs[0].length === pts.length) {
      out.push(l);
      continue;
    }
    for (const r of runs) out.push({ ...l, pts: simplify(r, 0.02, false), closed: false });
  }
  return out;
}

// ——— Geometry ———

/** Rings (mm) filled even–odd onto a lattice of points `step` apart from (0, 0). */
export function ringsMask(rings: Pt[][], w: number, h: number, step: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const y = j * step;
    const xs: number[] = [];
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil(xs[k] / step));
      const i1 = Math.min(w - 1, Math.floor(xs[k + 1] / step));
      for (let i = i0; i <= i1; i++) out[j * w + i] = 1;
    }
  }
  return out;
}

function landAt(g: EtchGround, p: Pt): boolean {
  const i = Math.round(p[0] / g.step);
  const j = Math.round(p[1] / g.step);
  return i >= 0 && j >= 0 && i < g.w && j < g.h && g.land[j * g.w + i] === 1;
}

/** The parts of a line over the kept land (tested every 0.25 mm). */
export function clipToLand(line: Pt[], g: EtchGround): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  const end = () => {
    if (run.length > 1) runs.push(simplify(run, 0.02, false));
    run = [];
  };
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
    for (let t = i === 0 ? 0 : 1; t <= n; t++) {
      const p: Pt = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
      if (landAt(g, p)) run.push(p);
      else end();
    }
  }
  end();
  return runs;
}

/**
 * Lines where `v` crosses `level` on a lattice (w × h points `step` apart), joined into runs (a closed run ends
 * where it began). Saddles are decided by the middle of the square.
 */
/** The lowest and highest value over each square of BLOCK × BLOCK cells (a cell's four corners), so a level can skip blocks it doesn't cross. */
export interface CellBlocks {
  bw: number;
  bh: number;
  lo: Float32Array;
  hi: Float32Array;
}
const BLOCK = 16;

export function cellBlocks(v: Float32Array, w: number, h: number): CellBlocks {
  const bw = Math.ceil((w - 1) / BLOCK);
  const bh = Math.ceil((h - 1) / BLOCK);
  const lo = new Float32Array(bw * bh).fill(Infinity);
  const hi = new Float32Array(bw * bh).fill(-Infinity);
  for (let j = 0; j < h; j++) {
    // A point is a corner of cells in rows j - 1 and j, columns i - 1 and i.
    const rows = [Math.floor((j - 1) / BLOCK), Math.floor(Math.min(j, h - 2) / BLOCK)];
    for (let i = 0; i < w; i++) {
      const x = v[j * w + i];
      const cols = [Math.floor((i - 1) / BLOCK), Math.floor(Math.min(i, w - 2) / BLOCK)];
      for (const r of rows)
        if (r >= 0)
          for (const c of cols)
            if (c >= 0) {
              const b = r * bw + c;
              if (x < lo[b]) lo[b] = x;
              if (x > hi[b]) hi[b] = x;
            }
    }
  }
  return { bw, bh, lo, hi };
}

export function marchingSquares(v: Float32Array, w: number, h: number, step: number, level: number, blocks?: CellBlocks): Pt[][] {
  const N = w * h;
  // Edge ids: the edge from point c to c + 1 is c; from c to c + w is N + c.
  const point = (id: number): Pt => {
    if (id < N) {
      const [i, j] = [id % w, Math.floor(id / w)];
      const t = (level - v[id]) / (v[id + 1] - v[id]);
      return [(i + t) * step, j * step];
    }
    const c = id - N;
    const [i, j] = [c % w, Math.floor(c / w)];
    const t = (level - v[c]) / (v[c + w] - v[c]);
    return [i * step, (j + t) * step];
  };
  const segA: number[] = [];
  const segB: number[] = [];
  const add = (p: number, q: number) => {
    segA.push(p);
    segB.push(q);
  };
  const cell = (i: number, j: number) => {
      const c = j * w + i;
      const a = v[c];
      const b = v[c + 1];
      const cc = v[c + w + 1];
      const d = v[c + w];
      const code = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (cc >= level ? 4 : 0) | (d >= level ? 8 : 0);
      if (code === 0 || code === 15) return;
      const B = c;
      const T = c + w;
      const L = N + c;
      const R = N + c + 1;
      switch (code) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(R, T); break;
        case 6: case 9: add(B, T); break;
        case 7: case 8: add(L, T); break;
        case 5:
          if ((a + b + cc + d) / 4 >= level) { add(B, R); add(T, L); } else { add(L, B); add(R, T); }
          break;
        case 10:
          if ((a + b + cc + d) / 4 >= level) { add(L, B); add(R, T); } else { add(B, R); add(T, L); }
          break;
      }
  };
  if (!blocks) {
    for (let j = 0; j + 1 < h; j++) for (let i = 0; i + 1 < w; i++) cell(i, j);
  } else
    // Block by block, skipping blocks the level doesn't cross (the pieces are joined by the edges they share, so the
    // order they're found in doesn't matter).
    for (let r = 0; r < blocks.bh; r++)
      for (let q = 0; q < blocks.bw; q++) {
        const b = r * blocks.bw + q;
        // A cell has a piece when some corner is ≥ level and some isn't.
        if (!(blocks.hi[b] >= level && blocks.lo[b] < level)) continue;
        const j1 = Math.min(h - 1, (r + 1) * BLOCK);
        const i1 = Math.min(w - 1, (q + 1) * BLOCK);
        for (let j = r * BLOCK; j < j1; j++) for (let i = q * BLOCK; i < i1; i++) cell(i, j);
      }
  // Join the pieces through the edges they share (an edge has at most two). The edges are numbered in a hash of their
  // own, so the lookup is a pair of typed arrays rather than a Map of millions of entries.
  const n = segA.length;
  let size = 1;
  while (size < n * 4) size *= 2;
  const keys = new Int32Array(size).fill(-1);
  const first = new Int32Array(size).fill(-1);
  const second = new Int32Array(size).fill(-1);
  const slot = (e: number): number => {
    let k = (Math.imul(e, 0x9e3779b1) >>> 0) & (size - 1);
    while (keys[k] !== -1 && keys[k] !== e) k = (k + 1) & (size - 1);
    return k;
  };
  // Edges in the order first met, as the Map kept them (so open runs start where they did).
  const order: number[] = [];
  for (let q = 0; q < n; q++)
    for (const e of [segA[q], segB[q]]) {
      const k = slot(e);
      if (keys[k] === -1) {
        keys[k] = e;
        first[k] = q;
        order.push(e);
      } else second[k] = q;
    }
  const used = new Uint8Array(n);
  const runs: Pt[][] = [];
  const walk = (q: number, from: number): number[] => {
    const ids = [from];
    let e = from;
    let cur = q;
    while (cur >= 0 && !used[cur]) {
      used[cur] = 1;
      const next = segA[cur] === e ? segB[cur] : segA[cur];
      ids.push(next);
      e = next;
      const k = slot(e);
      cur = first[k] >= 0 && !used[first[k]] ? first[k] : second[k] >= 0 && !used[second[k]] ? second[k] : -1;
    }
    return ids;
  };
  // Open runs first (from an end that only one piece touches), then loops.
  for (const e of order) {
    const k = slot(e);
    if (second[k] < 0 && !used[first[k]]) runs.push(walk(first[k], e).map(point));
  }
  for (let q = 0; q < n; q++) if (!used[q]) runs.push(walk(q, segA[q]).map(point));
  return runs;
}

export function simplify(pts: Pt[], tol: number, closed: boolean): Pt[] {
  if (pts.length < 3) return pts;
  if (closed) {
    // Split at the point furthest from the first, so the loop keeps its shape.
    let far = 0;
    let best = -1;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
      if (d > best) [best, far] = [d, i];
    }
    const a = simplify(pts.slice(0, far + 1), tol, false);
    const b = simplify([...pts.slice(far), pts[0]], tol, false);
    return [...a.slice(0, -1), ...b.slice(0, -1)];
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [a, b] = [pts[i], pts[j]];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    let far = -1;
    let best = tol;
    for (let k = i + 1; k < j; k++) {
      const d = L < 1e-12 ? Math.hypot(pts[k][0] - a[0], pts[k][1] - a[1]) : Math.abs(dx * (pts[k][1] - a[1]) - dy * (pts[k][0] - a[0])) / L;
      if (d > best) [best, far] = [d, k];
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([i, far], [far, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Corners cut a quarter in from each end (Chaikin): rounder each time, never past the original line. */
export function chaikin(pts: Pt[], closed: boolean): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = closed ? [] : [pts[0]];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

export function lengthOf(pts: Pt[], closed: boolean): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (closed && pts.length > 1) L += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return L;
}

function pointAlong(pts: Pt[], closed: boolean, d: number): { p: Pt; dir: Pt } | null {
  const all = closed ? [...pts, pts[0]] : pts;
  let left = d;
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1], all[i]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= L && L > 0) {
      const t = left / L;
      // The direction over a few mm either side, so a wiggle doesn't tip the words.
      const before = pointBack(all, i - 1, a, 2);
      const after = pointOn(all, i, b, 2);
      const dir: Pt = [after[0] - before[0], after[1] - before[1]];
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir };
    }
    left -= L;
  }
  return null;
}
function pointOn(all: Pt[], i: number, from: Pt, d: number): Pt {
  let p = from;
  for (let k = i + 1; k < all.length && d > 0; k++) {
    d -= Math.hypot(all[k][0] - p[0], all[k][1] - p[1]);
    p = all[k];
  }
  return p;
}
function pointBack(all: Pt[], i: number, from: Pt, d: number): Pt {
  let p = from;
  for (let k = i - 1; k >= 0 && d > 0; k--) {
    d -= Math.hypot(all[k][0] - p[0], all[k][1] - p[1]);
    p = all[k];
  }
  return p;
}

function densify(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let t = 1; t <= n; t++) out.push([a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n]);
  }
  return out;
}

function boxOf(pts: Pt[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  return [x0, y0, x1, y1];
}

function area(r: Pt[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [p, q] = [r[i], r[(i + 1) % r.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

function centroid(r: Pt[]): Pt {
  let [cx, cy, a] = [0, 0, 0];
  for (let i = 0; i < r.length; i++) {
    const [p, q] = [r[i], r[(i + 1) % r.length]];
    const f = p[0] * q[1] - q[0] * p[1];
    a += f;
    cx += (p[0] + q[0]) * f;
    cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const b = boxOf(r);
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Straight lines `spacing` apart filling rings (even–odd), at `angleDeg`. */
function hatch(rings: Pt[][], spacing: number, angleDeg: number): Pt[][] {
  const r = (angleDeg * Math.PI) / 180;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  const turned = rings.map((ring) => ring.map(([x, y]) => [x * c + y * s, -x * s + y * c] as Pt));
  const [, y0, , y1] = boxOf(turned.flat());
  const out: Pt[][] = [];
  for (let y = Math.ceil(y0 / spacing) * spacing; y <= y1; y += spacing) {
    const xs: number[] = [];
    for (const ring of turned)
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const pts: Pt[] = [
        [xs[k], y],
        [xs[k + 1], y],
      ];
      if (xs[k + 1] - xs[k] > 0.2) out.push(pts.map(([x, yy]) => [x * c - yy * s, x * s + yy * c] as Pt));
    }
  }
  return out;
}

/** Little trees (circles) on a staggered grid inside woods, on the land. */
function treesIn(rings: Pt[][], g: EtchGround): Pt[][] {
  const gap = 3;
  const r = 0.45;
  const [x0, y0, x1, y1] = boxOf(rings[0]);
  const out: Pt[][] = [];
  const inside = (p: Pt) => {
    let n = 0;
    for (const ring of rings) {
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i], ring[j]];
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
      }
      if (c) n++;
    }
    return n % 2 === 1;
  };
  for (let y = Math.ceil(y0 / gap) * gap, row = 0; y <= y1; y += gap, row++)
    for (let x = Math.ceil(x0 / gap) * gap + (row % 2 ? gap / 2 : 0); x <= x1; x += gap) {
      const p: Pt = [x, y];
      if (!inside(p) || !landAt(g, p)) continue;
      const circle: Pt[] = [];
      for (let k = 0; k < 10; k++) circle.push([x + r * Math.cos((k / 10) * 2 * Math.PI), y + r * Math.sin((k / 10) * 2 * Math.PI)]);
      out.push(circle);
      if (out.length > 20000) return out;
    }
  return out;
}

/** The narrowest gap between contours on the board (mm): the interval over the steepest slope there, as etched. */
function steepestGap(g: EtchGround, grid: HeightGrid, interval: number): number {
  const k = g.relief.scale;
  // The slope from the heights the tiles give, a few grid spacings apart (so noise isn't counted as cliffs).
  let steep = 0;
  const d = grid.spacing * 2;
  for (let j = 2; j < g.h - 2; j += 3)
    for (let i = 2; i < g.w - 2; i += 3) {
      if (!g.land[j * g.w + i]) continue;
      const e = g.relief.origin.e + (i * g.step) / k;
      const n = g.relief.origin.n + (j * g.step) / k;
      const gx = (heightAt(grid, e + d, n) - heightAt(grid, e - d, n)) / (2 * d);
      const gy = (heightAt(grid, e, n + d) - heightAt(grid, e, n - d)) / (2 * d);
      steep = Math.max(steep, Math.hypot(gx, gy));
    }
  return steep > 0 ? (interval / steep) * k : Infinity;
}
