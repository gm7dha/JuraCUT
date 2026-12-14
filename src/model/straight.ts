/**
 * Ctrl (⌘ on a Mac) held while moving or drawing keeps things straight:
 * a move goes only straight across or straight up, a line goes in 15° steps,
 * and a rectangle or oval comes out square or round.
 */

export type Pt = [number, number];

/** A move kept to whichever way it goes further: straight across or straight up. */
export function straightMove(d: Pt): Pt {
  return Math.abs(d[0]) >= Math.abs(d[1]) ? [d[0], 0] : [0, d[1]];
}

/** Which way a straight move goes. */
export function straightAxis(d: Pt): "x" | "y" {
  return Math.abs(d[0]) >= Math.abs(d[1]) ? "x" : "y";
}

export const LINE_STEP = 15;

/** The end of a line from `start`, its length kept and its angle in whole steps of `step` degrees. */
export function steppedEnd(start: Pt, end: Pt, step = LINE_STEP): Pt {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return [start[0], start[1]];
  const a = (Math.round((Math.atan2(dy, dx) * 180) / Math.PI / step) * step * Math.PI) / 180;
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [r(start[0] + len * Math.cos(a)), r(start[1] + len * Math.sin(a))];
}

/** The far corner of a box dragged from `start`, made square (the longer side wins). */
export function squareEnd(start: Pt, end: Pt): Pt {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const s = Math.max(Math.abs(dx), Math.abs(dy));
  return [start[0] + (dx < 0 ? -s : s), start[1] + (dy < 0 ? -s : s)];
}

/** Where a drawing drag ends with Ctrl held, for each drawing tool. */
export function straightDraw(tool: string, start: Pt, end: Pt): Pt {
  if (tool === "line") return steppedEnd(start, end);
  if (tool === "rect" || tool === "ellipse") return squareEnd(start, end);
  return end;
}
