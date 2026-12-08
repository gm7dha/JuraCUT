/**
 * Before you cut: the things that most often spoil a laser job, looked for in the shapes being exported — lines that
 * don't quite join (or are drawn twice), details too small for the beam, tiny pieces that may drop through the
 * honeycomb bed, cut-out words whose letter middles will fall out, and hidden shapes left out of the file. Each check
 * names the shapes it's about and, where the app has a tool for it, how to put it right. Pure.
 */
import { pathPoints, type Pt } from "../geometry/segments";
import { nestingDepths } from "../geometry/offset";
import { itemOutlines } from "./shapes";
import { DEFAULT_TIDY_GAP, tidyOutlines } from "./tidy";
import type { Item } from "./types";

/** What a check suggests: tidy the lines up, add stencil bridges, or just show the shapes. */
export type CheckFix = "tidy" | "stencil" | "show";

export interface Check {
  id: "gaps" | "tiny" | "small" | "middles" | "hidden";
  /** "warn": likely to spoil the cut; "note": worth knowing. */
  level: "warn" | "note";
  text: string;
  /** The shapes it's about. */
  ids: string[];
  fix: CheckFix;
}

/** Pieces smaller than this (mm, their longest side) may drop through the bed or tip up into the laser head. */
export const SMALL_PIECE = 5;
/** Details narrower than this (mm), or twice the beam's width if more, won't cut cleanly. */
export const LEAST_DETAIL = 0.5;
/** Shapes with more pieces than this are left to Tidy up itself (checking them here would hold the window up). */
const MOST_PIECES = 20000;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The checks for the shapes being exported (`kerf`: the beam's width, mm). */
export function preflight(items: readonly Item[], kerf: number): Check[] {
  const out: Check[] = [];
  const hidden = items.filter((it) => it.hidden && !it.sheet);
  const shown = items.filter((it) => !it.hidden && !it.sheet && it.kind !== "picture");
  const least = Math.max(LEAST_DETAIL, 2 * kerf);

  // Lines that nearly meet, or are drawn twice (shapes brought in from other programs, traced or edited by hand).
  const gaps: string[] = [];
  let joins = 0;
  let doubles = 0;
  for (const it of shown) {
    if (it.kind !== "shape" || it.op !== "cut") continue;
    if (it.outlines.reduce((n, o) => n + o.segments.length, 0) > MOST_PIECES) continue;
    const { report } = tidyOutlines(it.outlines, DEFAULT_TIDY_GAP);
    if (report.joins || report.doubles) {
      gaps.push(it.id);
      joins += report.joins;
      doubles += report.doubles;
    }
  }
  if (gaps.length) {
    const what = [joins ? `${plural(joins, "gap", "gaps")} where cut lines don't quite meet` : "", doubles ? `${plural(doubles, "line", "lines")} drawn twice` : ""].filter(Boolean).join(" and ");
    const why = [joins ? "a piece with a gap won't drop free" : "", doubles ? "a doubled line is cut twice and scorches" : ""].filter(Boolean).join("; ");
    out.push({ id: "gaps", level: "warn", text: `${plural(gaps.length, "shape has", "shapes have")} ${what} — ${why}.`, ids: gaps, fix: "tidy" });
  }

  // Sizes of the closed cut loops: pieces (even depth) and holes (odd).
  const tooSmall: string[] = [];
  const tiny: string[] = [];
  let tinyCount = 0;
  const middles: string[] = [];
  for (const it of shown) {
    if (it.op !== "cut") continue;
    const loops = itemOutlines(it).filter((o) => o.closed);
    if (!loops.length || loops.reduce((n, o) => n + o.segments.length, 0) > MOST_PIECES) continue;
    const depth = nestingDepths(loops.map((o) => o.segments));
    let small = false;
    let tinyHere = 0;
    let middle = false;
    loops.forEach((o, i) => {
      const pts = pathPoints(o.segments, true, 0.05) as Pt[];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      const short = Math.min(x1 - x0, y1 - y0);
      const long = Math.max(x1 - x0, y1 - y0);
      if (short < least) small = true;
      else if (depth[i] % 2 === 0 && long < SMALL_PIECE) tinyHere++;
      // A piece inside a hole: the middle of an O, which drops out of a cut-out letter.
      if (it.kind === "text" && depth[i] % 2 === 0 && depth[i] > 0) middle = true;
    });
    if (small) tooSmall.push(it.id);
    if (tinyHere) {
      tiny.push(it.id);
      tinyCount += tinyHere;
    }
    if (middle || (it.kind === "text" && depth.some((d) => d % 2 === 1))) middles.push(it.id);
  }
  if (tooSmall.length)
    out.push({ id: "small", level: "warn", text: `${plural(tooSmall.length, "shape has", "shapes have")} a detail narrower than ${least} mm, too fine for the beam to cut cleanly.`, ids: tooSmall, fix: "show" });
  if (tinyCount)
    out.push({ id: "tiny", level: "note", text: `${plural(tinyCount, "piece is", "pieces are")} under ${SMALL_PIECE} mm across and may drop through the honeycomb bed — holding tabs keep them in the sheet.`, ids: tiny, fix: "show" });
  if (middles.length)
    out.push({ id: "middles", level: "note", text: `Cut-out words: the middles of letters like O and A will drop out. Fine for loose letters; for a stencil, add bridges.`, ids: middles, fix: "stencil" });
  if (hidden.length)
    out.push({ id: "hidden", level: "note", text: `${plural(hidden.length, "hidden shape isn't", "hidden shapes aren't")} in the file (the eye in the shapes list shows ${hidden.length === 1 ? "it" : "them"}).`, ids: hidden.map((it) => it.id), fix: "show" });
  return out;
}
