/**
 * Changing the selection as a whole by typed numbers (v0.62, as LightBurn's numeric edits): its overall size (in
 * proportion or not), a scale in percent, a typed turn, a flip either way, making pieces the same width or height as the
 * first one picked, and the everyday selection helpers (the opposite of the selection, the shapes left open). Pure.
 */
import { boxOf, keyPiece, piecesOf, withGroups } from "./arrange";
import { resizedItems } from "./resize";
import { itemArea } from "./measure";
import { itemBox, itemOutlines, transformedItem } from "./shapes";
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

/** What makes shapes look alike: kind, laser op, size (either way round, to 0.05 mm), area (to 1%) and, for words, the words. */
function likeness(it: Item) {
  const b = itemBox(it);
  const w = b ? b[2] - b[0] : 0;
  const h = b ? b[3] - b[1] : 0;
  return {
    kind: it.kind,
    op: it.op,
    sides: [Math.min(w, h), Math.max(w, h)],
    area: it.kind === "picture" || it.kind === "line" ? 0 : Math.abs(itemArea(it)),
    words: it.kind === "text" || it.kind === "qr" ? it.text : "",
    loops: it.kind === "shape" ? it.outlines.length : 0,
  };
}

/**
 * Every shape that looks like one of the picked ones (the same kind, laser op, size either way round and area): all the
 * 5 mm holes, say, from one of them. Groups aren't widened — the matches are picked on their own. Locked and hidden
 * shapes are left out.
 */
export function similarItems(items: readonly Item[], ids: readonly string[]): string[] {
  const wanted = items.filter((it) => ids.includes(it.id)).map(likeness);
  if (!wanted.length) return [];
  const same = (a: ReturnType<typeof likeness>, b: ReturnType<typeof likeness>) =>
    a.kind === b.kind &&
    a.op === b.op &&
    a.words === b.words &&
    a.loops === b.loops &&
    Math.abs(a.sides[0] - b.sides[0]) <= 0.05 &&
    Math.abs(a.sides[1] - b.sides[1]) <= 0.05 &&
    Math.abs(a.area - b.area) <= 0.01 * Math.max(a.area, b.area) + 1e-6;
  return items.filter((it) => (pickable(it) || ids.includes(it.id)) && wanted.some((w) => same(w, likeness(it)))).map((it) => it.id);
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

/**
 * Each piece resized on its own, about its own middle: `value` mm wide (dim "w") or tall ("h"); with `keep` the other
 * side changes to match. Pieces already that size, or with no size that way (a level line asked for a height), are left.
 */
export function eachSized(items: readonly Item[], ids: readonly string[], dim: "w" | "h", value: number, keep: boolean): Item[] | null {
  if (!(value > 0)) return null;
  let out: Item[] = [...items];
  let changed = false;
  for (const p of piecesOf(items, ids)) {
    const W = p.box[2] - p.box[0];
    const H = p.box[3] - p.box[1];
    const have = dim === "w" ? W : H;
    if (!(have > 1e-9) || Math.abs(have - value) < 1e-6) continue;
    const k = value / have;
    const [sx, sy] = dim === "w" ? [k, keep ? k : 1] : [keep ? k : 1, k];
    out = resizedItems(out, p.ids, sx, sy, [(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2]);
    changed = true;
  }
  return changed ? out : null;
}

/** The width (or height) every piece shares, to 0.01 mm; null when they differ. */
export function sharedSize(items: readonly Item[], ids: readonly string[], dim: "w" | "h"): number | null {
  const sizes = piecesOf(items, ids).map((p) => (dim === "w" ? p.box[2] - p.box[0] : p.box[3] - p.box[1]));
  if (!sizes.length) return null;
  return sizes.every((v) => Math.abs(v - sizes[0]) < 0.01) ? sizes[0] : null;
}

/** Every picked rectangle given corners of radius `r` (held to half its shorter side); null when none changes. */
export function cornerRadii(items: readonly Item[], ids: readonly string[], r: number): Item[] | null {
  const picked = new Set(ids);
  let changed = false;
  const out = items.map((it) => {
    if (!picked.has(it.id) || it.kind !== "rect" || it.locked) return it;
    const radius = Math.max(0, Math.min(r, it.w / 2, it.h / 2));
    if (Math.abs(radius - it.radius) < 1e-9) return it;
    changed = true;
    return { ...it, radius };
  });
  return changed ? out : null;
}

/** The corner radius the picked rectangles share: undefined when none is a rectangle, null when they differ. */
export function sharedRadius(items: readonly Item[], ids: readonly string[]): number | null | undefined {
  const picked = new Set(ids);
  const radii = items.flatMap((it) => (picked.has(it.id) && it.kind === "rect" ? [it.radius] : []));
  if (!radii.length) return undefined;
  return radii.every((v) => Math.abs(v - radii[0]) < 0.01) ? radii[0] : null;
}
