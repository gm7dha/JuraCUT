/**
 * Turn (and scale) by two points, as LightBurn's "Rotate / scale by two points": a pivot that stays put, a point on the
 * shapes, and where that point should go. The shapes turn about the pivot so the point lies along the new direction;
 * with `scale` they also grow or shrink evenly so it lands exactly there.
 */
import type { Affine, Pt } from "../geometry/segments";
import { scaledItem } from "./resize";
import { itemBox, rotatedItemAbout } from "./shapes";
import type { Item } from "./types";

export interface TwoPointResult {
  m: Affine;
  /** Degrees anticlockwise. */
  angle: number;
  /** 1 = same size. */
  factor: number;
}

/** null when the reference point is on the pivot (nothing to measure the turn by). */
export function twoPointMove(pivot: Pt, from: Pt, to: Pt, scale: boolean): TwoPointResult | null {
  const a: Pt = [from[0] - pivot[0], from[1] - pivot[1]];
  const b: Pt = [to[0] - pivot[0], to[1] - pivot[1]];
  const la = Math.hypot(a[0], a[1]);
  const lb = Math.hypot(b[0], b[1]);
  if (la < 1e-6 || lb < 1e-6) return null;
  const turn = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
  const k = scale ? lb / la : 1;
  const c = Math.cos(turn) * k;
  const s = Math.sin(turn) * k;
  const [px, py] = pivot;
  let angle = (turn * 180) / Math.PI;
  while (angle > 180) angle -= 360;
  while (angle <= -180) angle += 360;
  return { m: [c, s, -s, c, px - c * px + s * py, py - s * px - c * py], angle, factor: k };
}

/**
 * The items with those picked moved by two points: scaled evenly about the pivot (circles stay circles, words stay
 * words), then turned about it. Locked ones stay put. null when the points don't give a turn.
 */
export function twoPointItems(items: Item[], ids: readonly string[], pivot: Pt, from: Pt, to: Pt, scale: boolean): { items: Item[]; result: TwoPointResult } | null {
  const r = twoPointMove(pivot, from, to, scale);
  if (!r) return null;
  const moved = (it: Item) => {
    const sized = Math.abs(r.factor - 1) > 1e-9 && itemBox(it) ? scaledItem(it, r.factor, r.factor, pivot) : it;
    return Math.abs(r.angle) > 1e-9 ? rotatedItemAbout(sized, r.angle, pivot) : sized;
  };
  return { items: items.map((it) => (ids.includes(it.id) && !it.locked ? moved(it) : it)), result: r };
}
