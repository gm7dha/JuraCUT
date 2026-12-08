/** Measuring (pure): how long a shape's lines are (what the laser travels) and how much area it covers. */
import { signedArea } from "../geometry/boolean";
import { pathPoints, type LaserPath, type Pt } from "../geometry/segments";
import { nestingDepths } from "../geometry/offset";
import { itemBox, itemOutlines } from "./shapes";
import type { Item } from "./types";

/** Length of a path (mm), curves followed closely. */
export function pathLength(segments: LaserPath["segments"], closed: boolean): number {
  const pts = pathPoints(segments, closed, 0.005);
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  // A closed path's points don't repeat the first at the end.
  if (closed && pts.length > 1) l += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return l;
}

/** Total length of every line of a shape (mm). */
export function itemLength(item: Item): number {
  return itemOutlines(item).reduce((sum, o) => sum + pathLength(o.segments, o.closed), 0);
}

/** The area a shape covers (mm²): outsides less holes (even–odd). Lines cover none. */
export function itemArea(item: Item): number {
  const loops = itemOutlines(item)
    .filter((o) => o.closed)
    .map((o) => o.segments);
  const depths = nestingDepths(loops);
  return loops.reduce((sum, l, i) => {
    const a = Math.abs(signedArea(pathPoints(l, true, 0.005) as Pt[]));
    return sum + (depths[i] % 2 ? -a : a);
  }, 0);
}

/**
 * The area of the pieces the cut lines free (mm²): every closed cut outline of these shapes taken together, even–odd, so
 * a hole cut in a piece doesn't count and a piece cut inside another's hole does. Material outlines are left out.
 */
export function piecesArea(items: readonly Item[]): number {
  const loops = items
    .filter((it) => it.op === "cut" && !it.sheet && !it.hidden && it.kind !== "picture")
    .flatMap((it) => itemOutlines(it))
    .filter((o) => o.closed)
    .map((o) => o.segments);
  if (!loops.length) return 0;
  const depths = nestingDepths(loops);
  return loops.reduce((sum, l, i) => {
    const a = Math.abs(signedArea(pathPoints(l, true, 0.02) as Pt[]));
    return sum + (depths[i] % 2 ? -a : a);
  }, 0);
}

/** How much of a sheet (or offcut) the pieces on it use, as a whole percentage; null when the sheet has no area. */
export function materialUse(items: readonly Item[], sheet: Item): number | null {
  const whole = Math.abs(itemArea({ ...sheet, sheet: undefined }));
  if (whole <= 0) return null;
  const b = itemBox(sheet);
  if (!b) return null;
  // Only the pieces lying on it.
  const on = items.filter((it) => {
    if (it === sheet || it.sheet) return false;
    const c = itemBox(it);
    return !!c && c[0] >= b[0] - 0.01 && c[1] >= b[1] - 0.01 && c[2] <= b[2] + 0.01 && c[3] <= b[3] + 0.01;
  });
  return Math.round((100 * piecesArea(on)) / whole);
}

/** "123.4 mm", "1.23 m" */
export function lengthText(mm: number): string {
  return mm >= 1000 ? `${(mm / 1000).toFixed(2)} m` : `${Math.round(mm * 10) / 10} mm`;
}

/** "45 mm²", "12.3 cm²" */
export function areaText(mm2: number): string {
  return mm2 >= 100 ? `${Math.round(mm2 / 10) / 10} cm²` : `${Math.round(mm2 * 10) / 10} mm²`;
}
