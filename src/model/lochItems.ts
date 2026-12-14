/**
 * A loch's depths put on the bed as ordinary shapes (pure; src/terrain/lochChart.ts traces them): the shore (cut out,
 * or scored when the loch is etched on a plate), each deeper depth's outline scored as a contour line, and the name
 * engraved under it if one is given. All one group, placed `corner` mm in from the bed's front-left corner, measured
 * from the outlines themselves (not the box drawn round the loch on the chart).
 */
import type { Pt } from "../geometry/segments";
import type { DepthBand } from "../terrain/lochChart";
import { itemBox, makeShape, makeText, movedItem } from "./shapes";
import type { Item, Outline } from "./types";

export interface LochItemOptions {
  /** The shore line: cut out (a loch-shaped piece) or scored (etched on a plate). */
  shore: "cut" | "score";
  /** Words engraved under the loch (left out when empty). */
  name: string;
  /** Height of the name's capitals, mm. */
  nameSize?: number;
}

/** The box round every band's rings (mm). */
export function bandsBox(bands: DepthBand[]): [number, number, number, number] | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of bands)
    for (const r of b.rings)
      for (const [x, y] of r as Pt[]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

export function lochItems(bands: DepthBand[], opts: LochItemOptions, label: string, freshId: () => string, corner: [number, number] = [10, 10]): Item[] {
  if (!bands.length || !bandsBox(bands)) return [];
  const group = freshId();
  const name = label.trim() || "Loch";
  const items: Item[] = [];
  const outlines = (b: DepthBand): Outline[] => b.loops.map((segments) => ({ segments, closed: true }));
  const shoreItem: Item = { ...makeShape(freshId(), `${name} — shore`, outlines(bands[0])), op: opts.shore };
  // Measured on the curves themselves, which bulge a little past the traced points.
  const box = itemBox(shoreItem);
  if (!box) return [];
  items.push(shoreItem);
  const deeper = bands.slice(1).flatMap(outlines);
  if (deeper.length) items.push({ ...makeShape(freshId(), `${name} — depth contours`, deeper), op: "score" });
  const [x0, y0, x1] = box;
  let bottom = y0;
  const words = opts.name.trim();
  if (words) {
    const size = opts.nameSize ?? Math.max(3, Math.min(8, (x1 - x0) / 25));
    bottom = y0 - size * 2.2;
    items.push({ ...makeText(freshId(), (x0 + x1) / 2, bottom, words, size), name: `${name} — name`, align: "centre" });
  }
  return items.map((it) => ({ ...movedItem(it, corner[0] - x0, corner[1] - bottom), group }));
}
