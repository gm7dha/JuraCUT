/**
 * The gaps round a box being moved: how far it is from the nearest shape (or the bed's edge) to its left, right,
 * below and above — drawn as measured lines while dragging, as drawing programs do. Pure.
 */

export type Box = [number, number, number, number];
type Pt = [number, number];

export interface Gap {
  /** Where the measured line starts and ends (mm on the bed). */
  from: Pt;
  to: Pt;
  /** Its length (mm). */
  length: number;
  /** Measured to the bed's edge rather than a shape. */
  toBed: boolean;
}

/** Gaps further than this (mm) aren't shown: they're no help and clutter the bed. */
export const MOST_GAP = 400;

/** The nearest shape (by box) or the bed's edge on each side of `box`, among shapes it lines up with across. */
export function gapsAround(box: Box, others: readonly Box[], bed: [number, number]): Gap[] {
  const [x0, y0, x1, y1] = box;
  const gaps: Gap[] = [];
  const overlap = (a0: number, a1: number, b0: number, b1: number): [number, number] | null => {
    const lo = Math.max(a0, b0);
    const hi = Math.min(a1, b1);
    return hi > lo ? [lo, hi] : null;
  };
  // One side at a time: dir along x (0) or y (1), sign −1 (left/below) or +1 (right/above).
  for (const axis of [0, 1] as const)
    for (const sign of [-1, 1] as const) {
      const edge = sign < 0 ? box[axis] : box[axis + 2];
      const [c0, c1] = axis === 0 ? [y0, y1] : [x0, x1];
      let best: { d: number; at: number; toBed: boolean } | null = null;
      for (const o of others) {
        const across = axis === 0 ? overlap(c0, c1, o[1], o[3]) : overlap(c0, c1, o[0], o[2]);
        if (!across) continue;
        const near = sign < 0 ? o[axis + 2] : o[axis];
        const d = (near - edge) * sign;
        if (d < 0 || d > MOST_GAP) continue;
        if (!best || d < best.d) best = { d, at: (across[0] + across[1]) / 2, toBed: false };
      }
      // Else the bed's edge, when the box is on the bed that way.
      if (!best) {
        const bedEdge = sign < 0 ? 0 : bed[axis];
        const d = (bedEdge - edge) * sign;
        if (d >= 0 && d <= MOST_GAP && c0 >= 0 && c1 <= bed[1 - axis]) best = { d, at: (c0 + c1) / 2, toBed: true };
      }
      if (!best || best.d < 1e-6) continue;
      const a: Pt = axis === 0 ? [edge, best.at] : [best.at, edge];
      const b: Pt = axis === 0 ? [edge + sign * best.d, best.at] : [best.at, edge + sign * best.d];
      gaps.push({ from: a, to: b, length: best.d, toBed: best.toBed });
    }
  return gaps;
}
