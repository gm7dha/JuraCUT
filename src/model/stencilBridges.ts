/**
 * Stencil bridges for any words or shapes on the bed: strips added across the letters' strokes so the middles of an O,
 * A or B (the bits of sheet inside them) stay joined to the sheet when the letters are cut out. The same planner and
 * cutting as the Library's stencil (library/bridges.ts, library/stencilCut.ts). The shape keeps what it was made from
 * and where its bridges are (`ShapeItem.stencil`), so a bridge can be dragged somewhere else and the letters cut again.
 * Pure.
 */
import { chainEdges, pathPoints, pathsBox, type Pt } from "../geometry/segments";
import { depths, planBridges, stencilAt } from "../library/bridges";
import { stencilCuts } from "../library/stencilCut";
import { baseOf, itemOutlines } from "./shapes";
import type { Item, Outline, ShapeItem, StencilBridge, StencilRecord } from "./types";

export interface Stencilled {
  /** The shape with its bridges, or null when it has no middles to hold. */
  item: ShapeItem | null;
  /** Middles found, bridges made, and middles that couldn't be held. */
  middles: number;
  bridges: number;
  unheld: number;
}

const contoursOf = (outlines: Outline[]): Pt[][] =>
  outlines
    .filter((o) => o.closed)
    .map((o) => pathPoints(o.segments, true, 0.02) as Pt[])
    .filter((c) => c.length >= 3);

const boxOf = (outlines: Outline[]) => pathsBox(outlines.map((o) => ({ layer: "outer" as const, segments: o.segments, closed: o.closed })));

/** A fingerprint of a stencil's outlines: how many there are, their size, and where they sit from what they came from. */
export function stencilSig(outlines: Outline[], from: Outline[]): string {
  const a = boxOf(outlines);
  const b = boxOf(from);
  if (!a || !b) return "";
  const r = (v: number) => Math.round(v * 100) / 100;
  const pieces = outlines.reduce((n, o) => n + o.segments.length, 0);
  return [outlines.length, pieces, r(a[2] - a[0]), r(a[3] - a[1]), r(a[0] - b[0]), r(a[1] - b[1])].join(",");
}

/** The outlines of a stencil: `from` cut by its bridges. */
export function stencilOutlines(from: Outline[], bridges: StencilBridge[]): Outline[] {
  const cuts = stencilCuts(
    contoursOf(from),
    bridges.map((b) => ({ ...b, island: 0, to: "sheet" as const })),
  );
  const { loops, open } = chainEdges(cuts, 1e-6);
  return [...loops.map((segments) => ({ segments, closed: true })), ...open.map((segments) => ({ segments, closed: false }))];
}

/** The shape's stencil record, if it still matches the shape (it was only moved since). */
export function liveStencil(item: Item): StencilRecord | null {
  if (item.kind !== "shape" || !item.stencil) return null;
  return stencilSig(item.outlines, item.stencil.from) === item.stencil.sig ? item.stencil : null;
}

/** One shape made a stencil: bridges `width` mm wide, two to a middle (on opposite sides) when `two`. */
export function stencilled(item: Item, width: number, two: boolean): Stencilled {
  const none = { item: null, middles: 0, bridges: 0, unheld: 0 };
  if (item.kind === "picture" || item.kind === "line") return none;
  // Already a stencil: start again from what it was made from.
  const from = liveStencil(item)?.from ?? itemOutlines(item).filter((o) => o.closed);
  if (!from.length) return none;
  const plan = planBridges(contoursOf(from), { width, perIsland: two ? 2 : 1 });
  if (!plan.islands.length) return none;
  const bridges: StencilBridge[] = plan.bridges.map((b) => ({ box: b.box, dir: b.dir }));
  const outlines = stencilOutlines(from, bridges);
  const shape: ShapeItem = {
    ...baseOf(item),
    kind: "shape",
    name: item.name.endsWith("(stencil)") ? item.name : `${item.name} (stencil)`,
    outlines,
    stencil: { from, bridges, sig: stencilSig(outlines, from) },
  };
  return { item: shape, middles: plan.islands.length, bridges: plan.bridges.length, unheld: plan.unheld.length };
}

/** The bridge of a stencil under the point p (within `reach` mm), or −1. */
export function bridgeAt(item: Item, p: Pt, reach: number): number {
  const st = liveStencil(item);
  if (!st) return -1;
  let best = -1;
  let near = Infinity;
  st.bridges.forEach((b, k) => {
    const [x0, y0, x1, y1] = b.box;
    const dx = Math.max(x0 - p[0], 0, p[0] - x1);
    const dy = Math.max(y0 - p[1], 0, p[1] - y1);
    const d = Math.hypot(dx, dy);
    if (d <= reach && d < near) {
      near = d;
      best = k;
    }
  });
  return best;
}

/** The stencil with bridge k moved by (dx, dy) and its letters cut again; the same item when it isn't a stencil. */
export function bridgeMoved(item: Item, k: number, dx: number, dy: number): Item {
  const st = liveStencil(item);
  if (!st || item.kind !== "shape" || !st.bridges[k]) return item;
  const bridges = st.bridges.map((b, i) => (i === k ? { ...b, box: [b.box[0] + dx, b.box[1] + dy, b.box[2] + dx, b.box[3] + dy] as StencilBridge["box"] } : b));
  const outlines = stencilOutlines(st.from, bridges);
  return { ...item, outlines, stencil: { from: st.from, bridges, sig: stencilSig(outlines, st.from) } };
}

/** The stencil with bridge k taken away (its middle may then fall out); the same item when it isn't a stencil. */
export function bridgeRemoved(item: Item, k: number): Item {
  const st = liveStencil(item);
  if (!st || item.kind !== "shape" || !st.bridges[k]) return item;
  const bridges = st.bridges.filter((_, i) => i !== k);
  const outlines = stencilOutlines(st.from, bridges);
  return { ...item, outlines, stencil: { from: st.from, bridges, sig: stencilSig(outlines, st.from) } };
}

/**
 * How many of the stencil's middles are no longer held by any bridge (they'd fall out when cut): a middle is held when
 * a bridge reaches from it to the sheet, or to another middle that's held.
 */
export function looseMiddles(item: Item): number {
  const st = liveStencil(item);
  if (!st) return 0;
  const contours = contoursOf(st.from);
  const depth = depths(contours);
  const islands = contours.map((_, i) => i).filter((i) => depth[i] % 2 === 1);
  if (!islands.length) return 0;
  // Each bridge's two ends: what lies just past them (sheet, an island, or a letter's stroke).
  const links: Array<[number, number | "sheet"]> = [];
  for (const b of st.bridges) {
    const [x0, y0, x1, y1] = b.box;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const ends: Pt[] = b.dir === "up" || b.dir === "down" ? [[mx, y0 - 0.05], [mx, y1 + 0.05]] : [[x0 - 0.05, my], [x1 + 0.05, my]];
    const at = ends.map((p) => stencilAt(contours, depth, p));
    const [a, c] = at;
    if (a === null || c === null) continue;
    if (typeof a === "number") links.push([a, c]);
    if (typeof c === "number") links.push([c, a]);
  }
  const held = new Set<number>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [i, to] of links)
      if (!held.has(i) && (to === "sheet" || held.has(to))) {
        held.add(i);
        grew = true;
      }
  }
  return islands.filter((i) => !held.has(i)).length;
}
