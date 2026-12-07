/**
 * Changing the selection as a whole by typed numbers (v0.62, as LightBurn's numeric edits): its overall size (in
 * proportion or not), a scale in percent, a typed turn, a flip either way, making pieces the same width or height as the
 * first one picked, and the everyday selection helpers (the opposite of the selection, the shapes left open). Pure.
 */
import { boxOf, keyPiece, piecesOf, withGroups } from "./arrange";
import { resizedItems } from "./resize";
import { itemOutlines, transformedItem } from "./shapes";
import type { Affine } from "../geometry/segments";
import type { Item } from "./types";

type Box = [number, number, number, number];

/** The smallest size the selection can be typed down to (mm). */
export const LEAST_SIZE = 0.1;

/**
 * The selection resized to `w` × `h` mm about its bottom-left corner (where its Position boxes measure from). With
 * `keep`, the side that changed sets one scale for both. Null when there's nothing to size or nothing would change.
 */
export function sizedSelection(items: readonly Item[], ids: readonly string[], w: number, h: number, keep: boolean, changed: "w" | "h"): Item[] | null {
  const box = boxOf(items, ids);
  if (!box) return null;
  const [W, H] = [box[2] - box[0], box[3] - box[1]];
  let sx = W > 1e-9 ? Math.max(LEAST_SIZE, w) / W : 1;
  let sy = H > 1e-9 ? Math.max(LEAST_SIZE, h) / H : 1;
  if (keep) {
    const k = changed === "w" ? sx : sy;
    sx = sy = k;
  } else if (W <= 1e-9) sx = 1;
  else if (H <= 1e-9) sy = 1;
  if (Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9) return null;
  return resizedItems(items, ids, sx, sy, [box[0], box[1]]);
}

/** The selection scaled by `percent` about its middle. */
export function scaledSelection(items: readonly Item[], ids: readonly string[], percent: number): Item[] | null {
  const box = boxOf(items, ids);
  if (!box || !(percent > 0) || Math.abs(percent - 100) < 1e-9) return null;
  const k = percent / 100;
  return resizedItems(items, ids, k, k, [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
}

/** A flip about a level line at `y` (top to bottom). */
export const mirrorY = (y: number): Affine => [1, 0, 0, -1, 0, 2 * y];

/** Each piece (a group is one) flipped top to bottom about its own middle. */
export function flippedUpDown(items: readonly Item[], ids: readonly string[]): Item[] {
  const flipped = new Map<string, Item>();
  for (const p of piecesOf(items, ids)) {
    const m = mirrorY((p.box[1] + p.box[3]) / 2);
    for (const id of p.ids) flipped.set(id, transformedItem(items.find((x) => x.id === id)!, m));
  }
  return items.map((it) => flipped.get(it.id) ?? it);
}

/**
 * Every piece made as wide (or as tall) as the first one picked, keeping its shape (scaled evenly about its own middle).
 * Null when there's only one piece or nothing changes.
 */
export function sameSize(items: readonly Item[], ids: readonly string[], dim: "w" | "h"): Item[] | null {
  const key = keyPiece(items, ids);
  const pieces = piecesOf(items, ids);
  if (!key || pieces.length < 2) return null;
  const size = (b: Box) => (dim === "w" ? b[2] - b[0] : b[3] - b[1]);
  const want = size(key.box);
  if (!(want > 1e-9)) return null;
  let out: Item[] = [...items];
  let changed = false;
  for (const p of pieces) {
    if (p.ids.some((id) => key.ids.includes(id))) continue;
    const have = size(p.box);
    if (!(have > 1e-9) || Math.abs(have - want) < 1e-6) continue;
    const k = want / have;
    out = resizedItems(out, p.ids, k, k, [(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2]);
    changed = true;
  }
  return changed ? out : null;
}

const pickable = (it: Item) => !it.hidden && !it.locked && !it.sheet;

/** Everything that can be picked and isn't selected (whole groups). */
export function invertedSelection(items: readonly Item[], ids: readonly string[]): string[] {
  const now = new Set(withGroups(items, ids));
  return withGroups(items, items.filter((it) => pickable(it) && !now.has(it.id)).map((it) => it.id)).filter((id) => !now.has(id));
}

/** Shapes with a line that doesn't close up (a cut there won't free a piece; often a drawing that needs tidying). */
export function openShapes(items: readonly Item[]): string[] {
  return items.filter((it) => pickable(it) && it.kind !== "picture" && it.kind !== "text" && it.kind !== "qr" && itemOutlines(it).some((o) => !o.closed)).map((it) => it.id);
}

/**
 * Duplicate again (as LightBurn and Illustrator do): when the shapes picked now are the copies the last Duplicate made,
 * and the shapes they were copied from are still there, the step from those to these — so the next copy goes the same
 * distance on. Null otherwise (the usual small step is used).
 */
export function repeatStep(items: readonly Item[], selection: readonly string[], last: { from: string[]; to: string[] } | null): [number, number] | null {
  if (!last || last.to.length !== selection.length || !last.to.every((id) => selection.includes(id))) return null;
  const from = boxOf(items, last.from);
  const to = boxOf(items, last.to);
  if (!from || !to || last.from.some((id) => !items.some((it) => it.id === id))) return null;
  const step: [number, number] = [to[0] - from[0], to[1] - from[1]];
  return Math.hypot(step[0], step[1]) > 1e-9 ? step : null;
}
