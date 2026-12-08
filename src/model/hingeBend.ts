/**
 * A living hinge sized for a bend: how wide a strip of cuts a sheet `thickness` thick needs to bend round an inside
 * radius by an angle (the length of the curve through the middle of the sheet), the cuts placed in just that strip of
 * a panel, and plain warnings when the bend is tighter than plywood usually takes. The rules are the living-hinge box's
 * (BEND_RATIO, MIN_ROWS in library/laserSet4.ts), so the two agree. Pure.
 */
import { booleanRings, ringsToLoops } from "../geometry/boolean";
import { pathPoints, type Pt } from "../geometry/segments";
import { BEND_RATIO, MIN_ROWS } from "../library/laserSet4";
import { patternFill } from "./pattern";
import type { Outline } from "./types";

export interface BendSpec {
  /** The sheet's thickness (mm). */
  thickness: number;
  /** The bend's inside radius (mm). */
  radius: number;
  /** How far it bends (degrees; 90 for a box's corner). */
  angle: number;
  /** Where the bend's middle is: a share (0…1) of the way across the panel, from its left (or bottom) edge. */
  at: number;
  /** The cuts run up and down (the panel bends left–right), else across. */
  upright: boolean;
  /** Each cut, and the bridge left between cuts (mm). */
  cut: number;
  bridge: number;
  /** Rows of cuts this far apart (mm); 0 = worked out from the thickness. */
  gap: number;
  /** Kept solid along the panel's edges, where the cuts stop (mm). */
  margin: number;
}

/** The strip of sheet a bend takes up: its length through the middle of the sheet (mm). */
export function bendZone(thickness: number, radius: number, angle: number): number {
  return (Math.max(0, radius) + Math.max(0, thickness) / 2) * (Math.max(0, angle) * Math.PI) / 180;
}

/** A good gap between rows: about 0.6 × the sheet's thickness, close enough for MIN_ROWS rows, at least 0.5 mm. */
export function autoRowGap(thickness: number, zone: number): number {
  const g = Math.min(0.6 * thickness, zone / MIN_ROWS);
  return Math.max(0.5, Math.floor(g * 10) / 10);
}

export interface BendResult {
  /** The cuts (open lines), or null when the bend can't be made (see `problem`). */
  cuts: Outline[] | null;
  /** The strip's width, and the rows of cuts and their spacing. */
  zone: number;
  rows: number;
  gap: number;
  /** Why it can't be made. */
  problem?: string;
  /** Worth knowing before cutting. */
  warnings: string[];
}

/** The hinge cuts for a bend across a panel (its closed outlines). */
export function bendHinge(outlines: Outline[], spec: BendSpec): BendResult {
  const t = spec.thickness;
  const zone = bendZone(t, spec.radius, spec.angle);
  const gap = spec.gap > 0 ? spec.gap : autoRowGap(t, zone);
  const rows = Math.floor(zone / gap + 1e-9) + 1;
  const out = (o: Partial<BendResult>): BendResult => ({ cuts: null, zone, rows, gap, warnings: [], ...o });
  if (!(t > 0) || !(spec.angle > 0)) return out({ problem: "Give the sheet's thickness and how far it bends." });
  const rings = outlines
    .filter((o) => o.closed)
    .map((o) => pathPoints(o.segments, true, 0.05) as Pt[])
    .filter((r) => r.length >= 3);
  if (!rings.length) return out({ problem: "Pick a panel with an outline — a rectangle, say — to bend." });
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  // Across the bend: x when the cuts run up and down, else y.
  const [lo, hi] = spec.upright ? [box[0], box[2]] : [box[1], box[3]];
  const across = hi - lo;
  if (zone > across) return out({ problem: `This bend needs ${round1(zone)} mm of the panel, but it's only ${round1(across)} mm across: make the radius or the angle smaller, or the panel bigger.` });
  // Keep the strip on the panel.
  const mid = Math.min(Math.max(lo + spec.at * across, lo + zone / 2), hi - zone / 2);
  // The strip, a little wider so the pattern's own margin doesn't take rows off its sides.
  const half = zone / 2 + spec.margin;
  const strip: Pt[] = spec.upright
    ? [
        [mid - half, box[1] - 1],
        [mid + half, box[1] - 1],
        [mid + half, box[3] + 1],
        [mid - half, box[3] + 1],
      ]
    : [
        [box[0] - 1, mid - half],
        [box[2] + 1, mid - half],
        [box[2] + 1, mid + half],
        [box[0] - 1, mid + half],
      ];
  const part = booleanRings(rings, [strip], "intersection");
  const cuts = patternFill(
    ringsToLoops(part).map((segments) => ({ segments, closed: true })),
    { kind: "hinge", size: 0, gap, margin: spec.margin, cut: spec.cut, bridge: spec.bridge, upright: spec.upright },
  );
  if (cuts === null) return out({ problem: "That would be too many cuts: space the rows further apart or make the cuts longer." });
  const warnings: string[] = [];
  if (spec.radius < BEND_RATIO * t)
    warnings.push(`An inside radius under ${round1(BEND_RATIO * t)} mm (3 × the thickness) is tight: thin plywood may crack. Try a test strip first.`);
  if (rows < MIN_ROWS) warnings.push(`Only ${rows} rows of cuts: a bend usually needs at least ${MIN_ROWS} to curve smoothly rather than in kinks. Bring the rows closer together.`);
  if (spec.cut <= spec.bridge * 2) warnings.push("The cuts are short next to the bridges between them, so it will be stiff: make the cuts longer.");
  return out({ cuts, warnings });
}

const round1 = (v: number) => Math.round(v * 10) / 10;
