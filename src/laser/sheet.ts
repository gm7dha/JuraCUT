/**
 * From a design to the sheet the laser files are written from: every shape's
 * outlines on their layers. Closed "cut" loops are sorted into outer cuts and
 * inner cuts (holes, cut first) by nesting, scores and engraving keep their
 * layer, and open cut lines are cut as inner lines (before any outline).
 */
import { nestingDepths, offsetLoop } from "../geometry/offset";
import { offsetArea } from "../geometry/offsetArea";
import { signedArea } from "../geometry/boolean";
import { movePaths, pathsBox, sortLoops, type LaserPath, type LaserSheet, type Pt, type Segment } from "../geometry/segments";
import { withTabs } from "./tabs";
import { withoutShared } from "./shared";
import { itemBox, itemOutlines } from "../model/shapes";
import { DEFAULT_TAB_WIDTH, type Item, type JuraCUTDocument, type Op, type PictureItem } from "../model/types";

export interface SheetOptions {
  /** Only these shapes (default: every shape that isn't hidden). */
  items?: readonly Item[];
  /** The beam's width (mm): cut lines are moved out by half of it (holes in), so pieces come out the size drawn. */
  kerf?: number;
  /** Flip left to right, for engraving on the back of a piece. */
  mirror?: boolean;
  /** Keep the shapes where they are on the bed (the sheet is the whole bed); else the sheet is just the box round them. */
  wholeBed?: boolean;
  /** Cut lines lying on top of each other (butted pieces' shared edges) only once. */
  once?: boolean;
  /** Keep the shapes where they sit on this sheet of material (its box on the bed): the file is the whole sheet. */
  sheetBox?: [number, number, number, number];
}

/** The laser paths of some shapes, on the bed, cuts sorted (and moved by half the kerf when one is given). */
export function laserPaths(items: readonly Item[], kerf = 0): LaserPath[] {
  const byOp: Record<Op, { closed: LaserPath[]; open: LaserPath[] }> = {
    cut: { closed: [], open: [] },
    score: { closed: [], open: [] },
    engrave: { closed: [], open: [] },
  };
  // Which cut loops have holding tabs (by their segments, which sorting keeps).
  const tabbed = new Map<Segment[], { count: number; width: number }>();
  for (const it of items) {
    // Pictures are engraved as images (see sheetPictures), not as outlines.
    if (it.hidden || it.sheet || it.kind === "picture") continue;
    for (const o of itemOutlines(it)) {
      if (!o.segments.length) continue;
      const layer = it.op === "cut" ? "inner" : it.op;
      (o.closed ? byOp[it.op].closed : byOp[it.op].open).push({ layer, segments: o.segments, closed: o.closed });
      if (it.op === "cut" && o.closed && it.tabs) tabbed.set(o.segments, { count: it.tabs, width: it.tabWidth ?? DEFAULT_TAB_WIDTH });
    }
  }
  const out: LaserPath[] = [];
  // Engraving: every closed loop in one even–odd fill (the sheet writer merges them); open lines engrave as scores would.
  out.push(...byOp.engrave.closed, ...byOp.engrave.open.map((p) => ({ ...p, layer: "score" as const })));
  out.push(...byOp.score.closed, ...byOp.score.open);
  // Cuts: open runs first (lines never free a piece), then holes before the outlines round them.
  out.push(...byOp.cut.open);
  const sorted = sortLoops(byOp.cut.closed.map((p) => p.segments));
  const tabs = sorted.map((p) => tabbed.get(p.segments));
  const moved = kerf > 0 ? kerfEach(sorted, kerf) : sorted;
  moved.forEach((p, i) => {
    if (!p) return;
    const t = tabs[i];
    const runs = t && p.closed ? withTabs(p.segments, t.count, t.width + kerf) : null;
    // A loop with tabs is cut as the runs between them, still in its place in the order.
    if (runs) out.push(...runs.map((segments): LaserPath => ({ layer: p.layer, segments, closed: false })));
    else out.push(p);
  });
  return out;
}

/**
 * Cut loops moved by half the kerf: outsides (and islands) outwards, holes inwards. Open runs (cut lines)
 * stay where they are. A hole smaller than the kerf disappears — the beam would take all of it anyway.
 */
export function withKerf(paths: LaserPath[], kerf: number): LaserPath[] {
  return kerfEach(paths, kerf).filter((p): p is LaserPath => !!p);
}

/**
 * The kerf move for a loop too detailed for the exact offset (a coastline with bays narrower than the kerf): the
 * outline of the area it covers once moved, as straight lines. Null when nothing's left (a hole smaller than the kerf).
 */
function detailedOffset(segments: Segment[], by: number): Segment[] | null {
  const rings = offsetArea(segments, by, 0.005);
  let best: Pt[] | null = null;
  for (const r of rings) if (signedArea(r) > 0 && (!best || signedArea(r) > signedArea(best))) best = r;
  if (!best) return null;
  const ring = best;
  return ring.map((a, i): Segment => ({ kind: "line", from: a, to: ring[(i + 1) % ring.length] }));
}

/** As `withKerf`, one for one (null where a hole disappears). */
function kerfEach(paths: LaserPath[], kerf: number): (LaserPath | null)[] {
  const closed = paths.filter((p) => p.closed);
  const depths = nestingDepths(closed.map((p) => p.segments));
  const out: (LaserPath | null)[] = [];
  let k = 0;
  for (const p of paths) {
    if (!p.closed) {
      out.push(p);
      continue;
    }
    const depth = depths[k++];
    const by = depth % 2 === 0 ? kerf / 2 : -kerf / 2;
    const moved = offsetLoop(p.segments, by) ?? detailedOffset(p.segments, by);
    out.push(moved ? { ...p, segments: moved } : null);
  }
  return out;
}

/** A photo on the sheet: the picture, where it goes on the sheet (mm, y up), and whether the whole sheet is mirrored. */
export interface SheetPicture {
  item: PictureItem;
  box: [number, number, number, number];
  /** The sheet is mirrored: draw the picture flipped once more. */
  mirrored: boolean;
}

export interface Sheet extends LaserSheet {
  pictures: SheetPicture[];
}

/** The sheet to write: paths (and photos) moved so the sheet's bottom-left corner is (0, 0). */
export function makeSheet(doc: JuraCUTDocument, opts: SheetOptions = {}): Sheet {
  const items = opts.items ?? doc.items;
  const drawn = laserPaths(items, opts.kerf ?? 0);
  const paths = opts.once ? withoutShared(drawn) : drawn;
  const pics = items.filter((it): it is PictureItem => it.kind === "picture" && !it.hidden);
  const picBoxes = pics.map((p) => itemBox(p)!);
  const all = [pathsBox(paths), ...picBoxes].filter((b): b is [number, number, number, number] => !!b);
  const union: [number, number, number, number] = all.length
    ? [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))]
    : [0, 0, 0, 0];
  const box = opts.sheetBox ?? (opts.wholeBed ? [0, 0, doc.bed[0], doc.bed[1]] : union);
  const W = box[2] - box[0];
  const H = box[3] - box[1];
  const m: [number, number, number, number, number, number] = opts.mirror ? [-1, 0, 0, 1, box[2], -box[1]] : [1, 0, 0, 1, -box[0], -box[1]];
  const moved = movePaths(paths, m);
  const pictures = pics.map((item, i): SheetPicture => {
    const b = picBoxes[i];
    const x0 = m[0] * b[0] + m[4];
    const x1 = m[0] * b[2] + m[4];
    return { item, box: [Math.min(x0, x1), b[1] + m[5], Math.max(x0, x1), b[3] + m[5]], mirrored: !!opts.mirror };
  });
  return { paths: moved, size: [W, H], pieces: [{ name: doc.name, box: [0, 0, W, H] }], pictures };
}

/** Shapes that lie (even partly) off the bed, so the user can be warned. */
export function offBed(doc: JuraCUTDocument): Item[] {
  const [W, H] = doc.bed;
  return doc.items.filter((it) => {
    if (it.hidden || it.sheet) return false;
    const box = pathsBox(itemOutlines(it).map((o) => ({ layer: "outer" as const, ...o })));
    return !!box && (box[0] < -1e-6 || box[1] < -1e-6 || box[2] > W + 1e-6 || box[3] > H + 1e-6);
  });
}

/** One of the laser's processes, with the layers it takes (as the files group them). */
export interface ProcessSheet {
  /** "engraving", "scoring" or "cutting": in the order to do them. */
  process: "engraving" | "scoring" | "cutting";
  sheet: Sheet;
}

/**
 * The sheet split into one sheet per process (v0.64, for Bambu Suite, which asks what an imported file is for and then
 * treats it all the same): engraving (with the photos), scoring, cutting. Each keeps the whole sheet's size and every
 * path where it was, so the files line up when brought in one over another. Processes with nothing in them are left out.
 */
export function sheetsByProcess(sheet: Sheet): ProcessSheet[] {
  const parts: [ProcessSheet["process"], (layer: string) => boolean, boolean][] = [
    ["engraving", (l) => l === "engrave", true],
    ["scoring", (l) => l === "score", false],
    ["cutting", (l) => l === "inner" || l === "outer", false],
  ];
  return parts
    .map(([process, takes, photos]): ProcessSheet => ({ process, sheet: { ...sheet, paths: sheet.paths.filter((p) => takes(p.layer)), pictures: photos ? sheet.pictures : [] } }))
    .filter((p) => p.sheet.paths.length || p.sheet.pictures.length);
}
