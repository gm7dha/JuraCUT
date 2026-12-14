/**
 * More Modify-bar tools (pure): a mirrored copy beside the selection, a border round it, hanging holes, and how many
 * copies fill the bed.
 */
import { unionOfSets } from "../geometry/boolean";
import { keyPiece, piecesOf } from "./arrange";
import { resizedItems } from "./resize";
import { copiesOf } from "./clipboard";
import { insetRings, itemRings, ringsShape } from "./combine";
import { boxOfItems } from "./repeat";
import { boxCentre, itemBox, makeCircle, makeEllipse, makeRect, mirroredItem, movedItem, rotatedItem } from "./shapes";
import type { Item, ShapeItem } from "./types";

export type Side = "right" | "left" | "above" | "below";
export const SIDES: Side[] = ["right", "left", "above", "below"];

/**
 * Mirror images of `picked` beside them on `side`, `gap` mm away (0 = touching, as the other half of a symmetrical
 * design). Each keeps its kind where it can (words stay words, read backwards); new ids and groups.
 */
export function mirroredCopies(existing: readonly Item[], picked: readonly Item[], side: Side, gap: number): Item[] {
  const box = boxOfItems(picked);
  if (!box) return [];
  const across = side === "left" || side === "right";
  const axis = side === "right" ? box[2] + gap / 2 : side === "left" ? box[0] - gap / 2 : side === "above" ? box[3] + gap / 2 : box[1] - gap / 2;
  const flipped = picked.map((it) => {
    const b = itemBox(it);
    if (!b) return it;
    const [cx, cy] = boxCentre(b);
    // Flipped about its own middle (left-right, or upside down = left-right then half a turn), then moved across the line.
    const m = across ? mirroredItem(it) : rotatedItem(mirroredItem(it), 180);
    const nb = itemBox(m) ?? b;
    const [mx, my] = boxCentre(nb);
    return across ? movedItem(m, 2 * axis - cx - mx, cy - my) : movedItem(m, cx - mx, 2 * axis - cy - my);
  });
  return copiesOf(existing, flipped, 0, 0);
}

export type BorderShape = "rect" | "rounded" | "circle" | "oval";
export const BORDER_SHAPES: BorderShape[] = ["rect", "rounded", "circle", "oval"];

/** A cut border `margin` mm clear of the selection all round (a rounded rectangle's corners `radius`). */
export function borderAround(picked: readonly Item[], shape: BorderShape, margin: number, radius: number, id: string): Item | null {
  const box = boxOfItems(picked);
  if (!box) return null;
  const [x0, y0, x1, y1] = box;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [hw, hh] = [(x1 - x0) / 2, (y1 - y0) / 2];
  switch (shape) {
    case "rect":
    case "rounded": {
      const r = makeRect(id, x0 - margin, y0 - margin, x1 - x0 + 2 * margin, y1 - y0 + 2 * margin);
      const most = Math.min(r.w, r.h) / 2;
      return { ...r, name: "Border", radius: shape === "rounded" ? Math.min(most, Math.max(0, radius)) : 0 };
    }
    case "circle":
      return { ...makeCircle(id, cx, cy, Math.hypot(hw, hh) + margin), name: "Border" };
    case "oval":
      // The oval through the box's corners with its shape (half sizes × √2), then the margin.
      return { ...makeEllipse(id, cx, cy, hw * Math.SQRT2 + margin, hh * Math.SQRT2 + margin), name: "Border" };
  }
}

export type HolePlace = "top" | "corners" | "left" | "sides";
export const HOLE_PLACES: HolePlace[] = ["top", "corners", "left", "sides"];

/** Hanging holes `diameter` across, their edges `from` mm in from the selection's edge. */
export function hangingHoles(picked: readonly Item[], place: HolePlace, diameter: number, from: number, ids: string[]): Item[] {
  const box = boxOfItems(picked);
  if (!box || !(diameter > 0)) return [];
  const [x0, y0, x1, y1] = box;
  const r = diameter / 2;
  const d = from + r;
  const spots: [number, number][] =
    place === "top"
      ? [[(x0 + x1) / 2, y1 - d]]
      : place === "corners"
        ? [[x0 + d, y1 - d], [x1 - d, y1 - d]]
        : place === "left"
          ? [[x0 + d, (y0 + y1) / 2]]
          : [[x0 + d, (y0 + y1) / 2], [x1 - d, (y0 + y1) / 2]];
  return spots.map((p, i) => ({ ...makeCircle(ids[i], p[0], p[1], r), name: "Hanging hole" }));
}

/** How many across and up fill the bed from where the selection is, `gap` apart (at least 1 × 1). */
export function fillCounts(box: [number, number, number, number], bed: [number, number], gapX: number, gapY: number): [number, number] {
  const w = box[2] - box[0];
  const h = box[3] - box[1];
  const across = w + gapX > 0 ? Math.floor((bed[0] - box[0] + gapX) / (w + gapX) + 1e-9) : 1;
  const up = h + gapY > 0 ? Math.floor((bed[1] - box[1] + gapY) / (h + gapY) + 1e-9) : 1;
  return [Math.max(1, across), Math.max(1, up)];
}

/**
 * An inlay: a piece to fit into the hole the picked shapes cut, made `gap` mm smaller all round (0 = exactly the same
 * size; the laser's kerf then gives a snug fit), as one cut shape beside the selection, `apart` mm to its right.
 * `flip` makes it a mirror image (for a veneer glued face down). Null when nothing is left (too thin for the gap) or
 * nothing has an area.
 */
export function inlayPiece(picked: readonly Item[], gap: number, flip: boolean, apart: number, id: string): ShapeItem | null {
  const shapes = picked.filter((it) => it.kind !== "picture");
  const rings = gap > 0 ? insetRings(shapes, gap) : unionOfSets(shapes.map(itemRings).filter((r) => r.length));
  if (!rings.length) return null;
  const box = boxOfItems(shapes);
  if (!box) return null;
  const [x0, , x1] = box;
  const w = x1 - x0;
  // Moved right past the selection; mirrored about its own middle when asked.
  const moved = rings.map((r) =>
    (flip ? [...r].reverse() : r).map(([x, y]): [number, number] => [(flip ? x0 + x1 - x : x) + w + apart, y]),
  );
  const name = shapes.length === 1 ? `Inlay of ${shapes[0].name}` : "Inlay";
  return ringsShape(id, name, "cut", moved);
}

/** How a swapped-in copy is sized: as the new shape is, or fitted inside each old one (keeping its own proportions). */
export type SwapSize = "keep" | "fit";

/**
 * Every picked piece but the first replaced by a copy of the first (the "new" shape), its middle where the old one's
 * was. The first piece is a group or a shape; groups picked are replaced whole. Returns the items and the copies' ids,
 * or null when there's nothing to swap (fewer than two pieces).
 */
export function swappedShapes(items: readonly Item[], ids: readonly string[], size: SwapSize): { items: Item[]; added: string[] } | null {
  const key = keyPiece(items, ids);
  if (!key) return null;
  const model = items.filter((it) => key.ids.includes(it.id));
  const kw = key.box[2] - key.box[0];
  const kh = key.box[3] - key.box[1];
  const kmid: [number, number] = [(key.box[0] + key.box[2]) / 2, (key.box[1] + key.box[3]) / 2];
  let out: Item[] = [...items];
  const added: string[] = [];
  for (const p of piecesOf(items, ids)) {
    if (p.ids.some((id) => key.ids.includes(id))) continue;
    const mid: [number, number] = [(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2];
    let copies = copiesOf(out, model, mid[0] - kmid[0], mid[1] - kmid[1]);
    if (size === "fit" && kw > 1e-9 && kh > 1e-9) {
      const w = p.box[2] - p.box[0];
      const h = p.box[3] - p.box[1];
      const k = Math.min(w > 1e-9 ? w / kw : Infinity, h > 1e-9 ? h / kh : Infinity);
      if (Number.isFinite(k) && k > 0 && Math.abs(k - 1) > 1e-9) copies = resizedItems(copies, copies.map((c) => c.id), k, k, mid);
    }
    // In the old one's place in the list, so what's drawn on top stays on top.
    const at = out.findIndex((it) => p.ids.includes(it.id));
    out = out.filter((it) => !p.ids.includes(it.id));
    out.splice(Math.max(0, Math.min(at, out.length)), 0, ...copies);
    added.push(...copies.map((c) => c.id));
  }
  return added.length ? { items: out, added } : null;
}
