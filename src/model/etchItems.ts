/**
 * Contour etch put on the bed as ordinary shapes (pure): one scored shape per kind of line (coast, contours, the thick
 * contours, roads, paths…), thick lines as parallel lines `LINE_GAP` apart, dashed lines as their dashes; names as
 * words (engraved, or scored to be quicker); the frame, its name and scale bar. All one group, placed `corner` mm in
 * from the bed's front-left corner.
 */
import type { Pt, Segment } from "../geometry/segments";
import { SURFACES, surfaceOf, type Etch, type EtchLayer, type EtchLine, type EtchSpec } from "../terrain/contourEtch";
import { makeRect, makeShape, makeText, movedItem, rotatedItemAbout } from "./shapes";
import { boxOfItems } from "./repeat";
import type { Item, Outline } from "./types";

/** How far apart the lines of a thick line are on wood (mm): about a laser line's width, so they etch as one broad line (each surface's own: SURFACES' `gap`). */
export const LINE_GAP = SURFACES.wood.gap;

const LAYER_NAMES: Record<EtchLayer, string> = {
  coast: "coast",
  contour: "contours",
  index: "thick contours",
  road: "roads",
  track: "tracks",
  path: "paths",
  rail: "railways",
  river: "rivers",
  stream: "streams",
  water: "lochs and reservoirs",
  hatch: "water shading",
  wood: "woods",
  tree: "trees",
  building: "buildings",
  mark: "summits",
  frame: "frame",
};
const ORDER: EtchLayer[] = ["frame", "coast", "index", "contour", "water", "hatch", "river", "stream", "wood", "tree", "road", "rail", "track", "path", "building", "mark"];

const lineSeg = (from: Pt, to: Pt): Segment => ({ kind: "line", from, to });

function outlineOf(pts: Pt[], closed: boolean): Outline {
  const segments: Segment[] = [];
  for (let i = 1; i < pts.length; i++) segments.push(lineSeg(pts[i - 1], pts[i]));
  if (closed && pts.length > 2) segments.push(lineSeg(pts[pts.length - 1], pts[0]));
  return { segments, closed };
}

/** A line moved sideways by `d` (mm), corners mitred (not past twice `d`). */
export function offsetLine(pts: Pt[], closed: boolean, d: number): Pt[] {
  const n = pts.length;
  if (n < 2 || d === 0) return pts;
  const normal = (a: Pt, b: Pt): Pt => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  };
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
    const next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    const n1 = prev ? normal(prev, pts[i]) : null;
    const n2 = next ? normal(pts[i], next) : null;
    let m: Pt = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : (n1 ?? n2)!;
    const L = Math.hypot(m[0], m[1]);
    if (L < 1e-9) m = n1 ?? n2!;
    else m = [m[0] / L, m[1] / L];
    const along = n1 ?? n2!;
    const cos = Math.max(0.5, m[0] * along[0] + m[1] * along[1]);
    out.push([pts[i][0] + (m[0] * d) / cos, pts[i][1] + (m[1] * d) / cos]);
  }
  return out;
}

/** A line cut into dashes (on, off mm). */
export function dashes(pts: Pt[], closed: boolean, on: number, off: number): Pt[][] {
  const all = closed ? [...pts, pts[0]] : pts;
  const out: Pt[][] = [];
  let cur: Pt[] = [all[0]];
  let drawing = true;
  let left = on;
  for (let i = 1; i < all.length; i++) {
    let a = all[i - 1];
    const b = all[i];
    let L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (L > left) {
      const t = left / L;
      const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (drawing) {
        cur.push(p);
        if (cur.length > 1) out.push(cur);
      } else cur = [p];
      drawing = !drawing;
      L -= left;
      a = p;
      left = drawing ? on : off;
    }
    left -= L;
    if (drawing) cur.push(b);
  }
  if (drawing && cur.length > 1) out.push(cur);
  return out;
}

/** One line as outlines to score: its dashes, each `weight` lines side by side. */
export function lineOutlines(l: EtchLine, gap = LINE_GAP): Outline[] {
  const pieces: { pts: Pt[]; closed: boolean }[] = l.dash ? dashes(l.pts, l.closed, l.dash[0], l.dash[1]).map((pts) => ({ pts, closed: false })) : [{ pts: l.pts, closed: l.closed }];
  const out: Outline[] = [];
  const w = Math.max(1, Math.round(l.weight));
  for (const p of pieces)
    for (let k = 0; k < w; k++) {
      const d = (k - (w - 1) / 2) * gap;
      out.push(outlineOf(offsetLine(p.pts, p.closed, d), p.closed));
    }
  // Railways: a tick across every 3 mm, as on a map.
  if (l.layer === "rail") for (const t of dashes(l.pts, l.closed, 0.01, 3)) out.push(...ticks(t));
  return out;
}

function ticks(dot: Pt[]): Outline[] {
  if (dot.length < 2) return [];
  const [a, b] = [dot[0], dot[dot.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [(-(b[1] - a[1]) / L) * 0.6, ((b[0] - a[0]) / L) * 0.6];
  return [outlineOf([[a[0] - nx, a[1] - ny], [a[0] + nx, a[1] + ny]], false)];
}

export function etchItems(etch: Etch, spec: EtchSpec, name: string, freshId: () => string, corner: [number, number] = [10, 10]): Item[] {
  const group = freshId();
  const label = name.trim() || "Island";
  const items: Item[] = [];
  const byLayer = new Map<EtchLayer, Outline[]>();
  for (const l of etch.lines) {
    const list = byLayer.get(l.layer) ?? [];
    list.push(...lineOutlines(l, SURFACES[surfaceOf(spec)].gap));
    byLayer.set(l.layer, list);
  }
  for (const layer of ORDER) {
    const outlines = byLayer.get(layer);
    if (outlines?.length) items.push({ ...makeShape(freshId(), `${label} — ${LAYER_NAMES[layer]}`, outlines), op: "score" });
  }
  // Filled summit triangles: one engraved shape.
  if (etch.markFill?.length) items.push({ ...makeShape(freshId(), `${label} — summits (filled)`, etch.markFill.map((r) => outlineOf(r, true))), op: "engrave" });
  for (const t of etch.labels)
    items.push({ ...makeText(freshId(), t.at[0], t.at[1], t.text, t.size), name: t.layer === "contour" ? `${label} — height ${t.text} m` : `${label} — ${t.text}`, align: "centre", font: t.font, angle: t.angle, op: spec.labelStyle === "score" ? "score" : "engrave" });
  if (etch.frame) {
    const f = etch.frame;
    items.push({ ...makeRect(freshId(), f.x, f.y, f.w, f.h), name: `${label} — frame`, radius: Math.min(4, f.w / 20), op: "score" });
    if (f.scale) {
      const { at, length, label: words, size } = f.scale;
      const [x1, y] = at;
      const x0 = x1 - length;
      const t = size * 0.5;
      const bar: Outline = { closed: false, segments: [lineSeg([x0, y + t], [x0, y]), lineSeg([x0, y], [x1, y]), lineSeg([x1, y], [x1, y + t])] };
      items.push({ ...makeShape(freshId(), `${label} — scale bar`, [bar]), op: "score" });
      items.push({ ...makeText(freshId(), x0 - 2, y, words, size), name: `${label} — scale`, align: "right" });
    }
    if (f.nameAt && spec.name.trim()) items.push({ ...makeText(freshId(), f.nameAt[0], f.nameAt[1], spec.name.trim(), f.nameSize), name: `${label} — name`, align: "centre", font: "inter-bold" });
  }
  const [x0, y0] = etch.frame ? [etch.frame.x, etch.frame.y] : [0, 0];
  return items.map((it) => ({ ...movedItem(it, corner[0] - x0, corner[1] - y0), group }));
}

/**
 * The etch laid on the bed: as it is when it fits (with `corner` to spare each way), else turned a quarter turn
 * (north to the left) when that fits — an A3 plate upright is taller than the R1's bed is deep — its corner `corner` in.
 */
export function etchOnBed(items: Item[], bed: [number, number], corner: [number, number] = [10, 10]): { items: Item[]; turned: boolean } {
  const b = boxOfItems(items);
  if (!b) return { items, turned: false };
  const [w, h] = [b[2] - b[0], b[3] - b[1]];
  const fits = (x: number, y: number) => x + corner[0] <= bed[0] && y + corner[1] <= bed[1];
  if (fits(w, h) || !fits(h, w)) return { items, turned: false };
  const mid: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const turned = items.map((it) => rotatedItemAbout(it, 90, mid));
  const t = boxOfItems(turned)!;
  return { items: turned.map((it) => movedItem(it, corner[0] - t[0], corner[1] - t[1])), turned: true };
}
