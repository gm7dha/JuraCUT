/**
 * Warp and bend (as LightBurn's Warp and Deform): the selection's outlines bent over an arch, narrowed towards the top
 * (perspective), slanted, or waved — each a smooth map of the plane over the selection's box. Outlines are walked as
 * close straight pieces (curves flattened, long lines cut short so they bend too) and every point is moved, so the
 * result is a free shape of straight lines.
 */
import { pathPoints, type Pt, type Segment } from "../geometry/segments";
import type { Outline } from "./types";

export type WarpMode = "bend" | "taper" | "skew" | "wave";
export const WARP_MODES: WarpMode[] = ["bend", "taper", "skew", "wave"];

export interface WarpSettings {
  mode: WarpMode;
  /** Bend: how far round the arch goes, degrees (+ = an arch, − = a smile). */
  bend: number;
  /** Taper: the top's width as a % of the bottom's. */
  taper: number;
  /** Skew: degrees the uprights lean (+ = to the right). */
  skew: number;
  /** Wave: how high the waves are (mm) and how many across. */
  waveHeight: number;
  waves: number;
}

export type Box = [number, number, number, number];

/** Where a point of the box goes. */
export function warpPoint(p: Pt, box: Box, w: WarpSettings): Pt {
  const [x0, y0, x1, y1] = box;
  const W = Math.max(x1 - x0, 1e-9);
  const H = Math.max(y1 - y0, 1e-9);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const [x, y] = p;
  switch (w.mode) {
    case "bend": {
      const theta = (w.bend * Math.PI) / 180;
      if (Math.abs(theta) < 1e-6) return p;
      // The bottom edge keeps its length round an arc of `theta`; everything above it is carried out radially.
      const R = W / theta;
      const a = (x - cx) / R;
      const r = R + (y - y0);
      return [cx + r * Math.sin(a), y0 - R + r * Math.cos(a)];
    }
    case "taper": {
      const v = (y - y0) / H;
      return [cx + (x - cx) * (1 + (w.taper / 100 - 1) * v), y];
    }
    case "skew":
      return [x + (y - cy) * Math.tan((w.skew * Math.PI) / 180), y];
    case "wave":
      return [x, y + w.waveHeight * Math.sin(2 * Math.PI * w.waves * ((x - x0) / W))];
  }
}

/** The outlines warped over `box`. Pieces are no longer than `step` before moving (so straight lines bend). */
export function warpedOutlines(outlines: Outline[], box: Box, w: WarpSettings, step: number): Outline[] {
  return outlines.map((o) => {
    const pts = pathPoints(o.segments, o.closed, Math.min(0.05, step / 4));
    const dense: Pt[] = [];
    const n = pts.length;
    const last = o.closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let j = 0; j < k; j++) dense.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
    }
    if (!o.closed && n) dense.push(pts[n - 1]);
    const moved = dense.map((p) => warpPoint(p, box, w));
    const segments: Segment[] = [];
    const count = o.closed ? moved.length : moved.length - 1;
    for (let i = 0; i < count; i++) segments.push({ kind: "line", from: moved[i], to: moved[(i + 1) % moved.length] });
    return { closed: o.closed, segments };
  });
}
