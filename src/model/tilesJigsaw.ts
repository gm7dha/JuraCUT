/**
 * Two more Modify tools (pure):
 *  - split into tiles: a design bigger than the bed cut into bed-sized tiles, each laid out a little apart (shapes cut
 *    exactly at the tile edges, lines clipped), so a big sign can be cut a tile at a time and fitted back together;
 *  - jigsaw cuts inside any closed shape (a heart, a circle, a traced outline): the Library jigsaw's lines over the
 *    shape's box, kept where they're inside it and carried a hair past its edge so every piece comes free.
 */
import { booleanRings, loopsToRings, ringsToLoops } from "../geometry/boolean";
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import { patternLines, RingIndex, clipToRings, type PuzzlePattern } from "../terrain/relief";
import { itemBox, itemOutlines, baseOf } from "./shapes";
import type { Item, Outline } from "./types";
import { boxOfItems } from "./repeat";

export interface TileResult {
  /** The tiles' pieces, a group per tile. */
  items: Item[];
  across: number;
  up: number;
  /** Photos can't be split: left where they are. */
  skipped: number;
}

/** Most tiles in one go. */
export const MOST_TILES = 100;

/** A straight line's part inside [x0, x1] × [y0, y1] (Liang–Barsky), or null. */
function clipLine(a: Pt, b: Pt, box: [number, number, number, number]): [Pt, Pt] | null {
  const [x0, y0, x1, y1] = box;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a[0] - x0],
    [dx, x1 - a[0]],
    [-dy, a[1] - y0],
    [dy, y1 - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  if (t0 >= t1 - 1e-12) return null;
  return [
    [a[0] + dx * t0, a[1] + dy * t0],
    [a[0] + dx * t1, a[1] + dy * t1],
  ];
}

/**
 * The picked items cut into tiles `tileW` × `tileH` from the selection's bottom-left corner, tile (column c, row r)
 * moved `gap` × (c, r) so they lie apart. Ids come from `freshId`.
 */
export function splitIntoTiles(picked: readonly Item[], tileW: number, tileH: number, gap: number, freshId: () => string, groupId: () => string): TileResult | null {
  const box = boxOfItems(picked);
  if (!box || !(tileW > 0) || !(tileH > 0)) return null;
  const [bx0, by0, bx1, by1] = box;
  const across = Math.max(1, Math.ceil((bx1 - bx0) / tileW - 1e-9));
  const up = Math.max(1, Math.ceil((by1 - by0) / tileH - 1e-9));
  if (across * up > MOST_TILES) return null;
  const items: Item[] = [];
  let skipped = 0;
  const parts = picked
    .filter((it) => {
      if (it.kind === "picture") skipped++;
      return it.kind !== "picture";
    })
    .map((it) => {
      const outlines = itemOutlines(it);
      return {
        it,
        rings: loopsToRings(outlines.filter((o) => o.closed).map((o) => o.segments)),
        lines: outlines.filter((o) => !o.closed).map((o) => pathPoints(o.segments, false, 0.02)),
        box: itemBox(it),
      };
    });
  for (let r = 0; r < up; r++)
    for (let c = 0; c < across; c++) {
      const tile: [number, number, number, number] = [bx0 + c * tileW, by0 + r * tileH, bx0 + (c + 1) * tileW, by0 + (r + 1) * tileH];
      const rect: Pt[] = [[tile[0], tile[1]], [tile[2], tile[1]], [tile[2], tile[3]], [tile[0], tile[3]]];
      const [mx, my] = [c * gap, r * gap];
      const move = (p: Pt): Pt => [p[0] + mx, p[1] + my];
      const group = groupId();
      const name = `Tile ${r * across + c + 1} (row ${r + 1}, column ${c + 1})`;
      const before = items.length;
      for (const { it, rings, lines, box: b } of parts) {
        if (!b || b[2] < tile[0] || b[0] > tile[2] || b[3] < tile[1] || b[1] > tile[3]) continue;
        const outlines: Outline[] = [];
        if (rings.length) {
          const inTile = booleanRings(rings, [rect], "intersection");
          for (const segs of ringsToLoops(inTile.map((ring) => ring.map(move)))) outlines.push({ closed: true, segments: segs });
        }
        for (const pts of lines)
          for (let i = 0; i + 1 < pts.length; i++) {
            const part = clipLine(pts[i], pts[i + 1], tile);
            if (part) outlines.push({ closed: false, segments: [{ kind: "line", from: move(part[0]), to: move(part[1]) }] });
          }
        if (outlines.length) items.push({ ...baseOf(it), id: freshId(), kind: "shape", outlines, group, name: `${it.name} — ${name.toLowerCase()}` } as Item);
      }
      // A tile with one piece isn't a group.
      if (items.length - before === 1) delete (items[before] as Partial<Item>).group;
    }
  return { items, across, up, skipped };
}

export interface JigsawSpec {
  pattern: Exclude<PuzzlePattern, "none">;
  /** Pieces along the shape's longer side. */
  pieces: number;
  seed: number;
}

/** Jigsaw cut lines inside the closed outlines (even–odd), as open lines; null when there's no closed outline. */
export function jigsawInside(outlines: readonly Outline[], spec: JigsawSpec): { lines: Outline[]; problems: string[] } | null {
  const rings = outlines.filter((o) => o.closed).map((o) => pathPoints(o.segments, true, 0.02));
  if (!rings.length) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const W = x1 - x0;
  const H = y1 - y0;
  const made = patternLines(spec.pattern, W, H, Math.max(2, Math.round(spec.pieces)), spec.seed);
  const index = new RingIndex(rings, Math.max(1, Math.max(W, H) / 60));
  const lines: Outline[] = [];
  for (const line of made.lines) {
    const moved = line.map((p): Pt => [p[0] + x0, p[1] + y0]);
    for (const run of clipToRings(moved, index, 0.3, 1)) {
      const segments: Segment[] = run.slice(1).map((p, i) => ({ kind: "line", from: run[i], to: p }));
      lines.push({ closed: false, segments });
    }
  }
  return { lines, problems: made.problems };
}
