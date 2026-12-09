/**
 * The design at a glance, for the side panel when nothing is picked: how many shapes are cut, scored and engraved,
 * how much line the laser runs (cut and score) or area it fills (engrave), how much room it all takes, and anything
 * off the bed or hidden. Material outlines aren't counted. Pure.
 */
import { offBed } from "../laser/sheet";
import { itemArea, itemLength } from "./measure";
import { itemBox } from "./shapes";
import type { JuraCUTDocument, Op } from "./types";

export interface OpSummary {
  shapes: number;
  /** Line length (mm) for cut and score; area filled (mm²) for engraving. */
  amount: number;
}

export interface Overview {
  byOp: Record<Op, OpSummary>;
  /** Width and height of everything together (mm), or null when there's nothing. */
  size: [number, number] | null;
  offBed: number;
  hidden: number;
  sheets: number;
}

export function designOverview(doc: JuraCUTDocument): Overview {
  const byOp: Record<Op, OpSummary> = { cut: { shapes: 0, amount: 0 }, score: { shapes: 0, amount: 0 }, engrave: { shapes: 0, amount: 0 } };
  let box: [number, number, number, number] | null = null;
  let hidden = 0;
  let sheets = 0;
  for (const it of doc.items) {
    if (it.sheet) {
      sheets++;
      continue;
    }
    if (it.hidden) {
      hidden++;
      continue;
    }
    const s = byOp[it.op];
    s.shapes++;
    s.amount += it.op === "engrave" ? Math.abs(itemArea(it)) : itemLength(it);
    const b = itemBox(it);
    if (b) box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  return {
    byOp,
    size: box ? [box[2] - box[0], box[3] - box[1]] : null,
    offBed: offBed(doc).filter((it) => !it.hidden && !it.sheet).length,
    hidden,
    sheets,
  };
}
