/**
 * Stencil bridges for any words or shapes on the bed: strips added across the letters' strokes so the middles of an O,
 * A or B (the bits of sheet inside them) stay joined to the sheet when the letters are cut out. The same planner and
 * cutting as the Library's stencil (library/bridges.ts, library/stencilCut.ts). Pure.
 */
import { chainEdges, pathPoints, type Pt } from "../geometry/segments";
import { planBridges } from "../library/bridges";
import { stencilCuts } from "../library/stencilCut";
import { baseOf, itemOutlines } from "./shapes";
import type { Item, ShapeItem } from "./types";

export interface Stencilled {
  /** The shape with its bridges, or null when it has no middles to hold. */
  item: ShapeItem | null;
  /** Middles found, bridges made, and middles that couldn't be held. */
  middles: number;
  bridges: number;
  unheld: number;
}

/** One shape made a stencil: bridges `width` mm wide, two to a middle (on opposite sides) when `two`. */
export function stencilled(item: Item, width: number, two: boolean): Stencilled {
  const none = { item: null, middles: 0, bridges: 0, unheld: 0 };
  if (item.kind === "picture" || item.kind === "line") return none;
  const closed = itemOutlines(item).filter((o) => o.closed);
  if (!closed.length) return none;
  const contours = closed.map((o) => pathPoints(o.segments, true, 0.02) as Pt[]).filter((c) => c.length >= 3);
  const plan = planBridges(contours, { width, perIsland: two ? 2 : 1 });
  if (!plan.islands.length) return none;
  const { loops, open } = chainEdges(stencilCuts(contours, plan.bridges), 1e-6);
  const shape: ShapeItem = {
    ...baseOf(item),
    kind: "shape",
    name: item.name.endsWith("(stencil)") ? item.name : `${item.name} (stencil)`,
    outlines: [...loops.map((segments) => ({ segments, closed: true })), ...open.map((segments) => ({ segments, closed: false }))],
  };
  return { item: shape, middles: plan.islands.length, bridges: plan.bridges.length, unheld: plan.unheld.length };
}
