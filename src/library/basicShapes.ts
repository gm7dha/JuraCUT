/**
 * Basic shapes (v0.64, as LightBurn's and Glowforge's shape libraries): a heart, an arrow, a speech bubble, a banner, a
 * shield, a cloud and a gift tag, each one closed outline at the size typed (the tag with its hole). JuraCUT's own (no
 * JuraCAD twin: they're everyday drawing shapes, not designs to build). Pure.
 */
import type { Pt, Segment } from "../geometry/segments";
import { smoothLoop } from "../geometry/trace";
import { makeCircle, makeShape } from "../model/shapes";
import { scaledOutlines } from "../model/resize";
import { pathPoints } from "../geometry/segments";
import type { Item, Outline } from "../model/types";
import { outlineOf } from "./displayStand";
import { n, placed, r6, take, type DesignInput, type LibraryDesign, type Values } from "./kit";

export const BASIC_GROUP = "Basic shapes";

const size = (w: number, h: number): DesignInput[] => [
  { key: "width", label: "Width", kind: "number", unit: "mm", default: w, min: 5, max: 580 },
  { key: "height", label: "Height", kind: "number", unit: "mm", default: h, min: 5, max: 290 },
];
const sized = (v: Values): [number, number] => [n(v, "width"), n(v, "height")];
const tooSmall = (v: Values) => (n(v, "width") < 5 || n(v, "height") < 5 ? ["Make it at least 5 mm each way."] : []);

/** Points from a unit box (0…1 each way) to w × h. */
const scaled = (pts: Pt[], w: number, h: number): Pt[] => pts.map(([x, y]) => [r6(x * w), r6(y * h)]);
const line = (a: Pt, b: Pt): Segment => ({ kind: "line", from: a, to: b });

/** A heart: the classic curve x = 16 sin³t, y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t, drawn smooth with a sharp tip and dip. */
export function heartOutline(w: number, h: number): Outline {
  const raw: Pt[] = Array.from({ length: 48 }, (_, i) => {
    const t = (i / 48) * 2 * Math.PI;
    return [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)];
  });
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // The curve runs clockwise from the dip: reversed, so the outline goes anticlockwise like the others.
  const pts = raw.map(([x, y]): Pt => [r6(((x - x0) / (x1 - x0)) * w), r6(((y - y0) / (y1 - y0)) * h)]).reverse();
  return { segments: smoothLoop(pts, 50), closed: true };
}

/** An arrow pointing right: a shaft `shaft` of the height thick, the head `head` of the width long. */
export function arrowOutline(w: number, h: number, head = 0.4, shaft = 0.45): Outline {
  const hx = 1 - head;
  const s0 = (1 - shaft) / 2;
  return outlineOf(scaled([[0, s0], [hx, s0], [hx, 0], [1, 0.5], [hx, 1], [hx, 1 - s0], [0, 1 - s0]], w, h));
}

/** A speech bubble: a rounded box with a tail at the bottom left. */
export function bubbleOutline(w: number, h: number): Outline {
  const tail = Math.min(h * 0.3, 20);
  const box = h - tail;
  const r = Math.min(box, w) * 0.2;
  const pts: Pt[] = [[0, tail], [0.18 * w, tail], [0.1 * w, 0], [0.38 * w, tail], [w, tail], [w, h], [0, h]].map(([x, y]) => [r6(x), r6(y)]);
  return outlineOf(pts, new Map(), [r, 0, 0, 0, r, r, r]);
}

/** A banner (a ribbon with a V cut into each end). */
export function bannerOutline(w: number, h: number): Outline {
  const v = Math.min(h * 0.45, w * 0.15);
  return outlineOf([[0, 0], [w, 0], [r6(w - v), r6(h / 2)], [w, h], [0, h], [r6(v), r6(h / 2)]]);
}

/** A shield: straight sides, curving in to a point at the bottom, the top corners slightly rounded. */
export function shieldOutline(w: number, h: number): Outline {
  const side = h * 0.45;
  const r = Math.min(w, h) * 0.06;
  const k = 0.5523;
  const segs: Segment[] = [
    // Down the right side, curve to the point, curve up the left.
    line([w, h - r], [w, side]),
    { kind: "bezier", from: [w, side], c1: [w, r6(side * (1 - k))], c2: [r6(w * 0.5 + w * 0.5 * (1 - k)), r6(side * 0.12)], to: [r6(w / 2), 0] },
    { kind: "bezier", from: [r6(w / 2), 0], c1: [r6(w * 0.5 * k), r6(side * 0.12)], c2: [0, r6(side * (1 - k))], to: [0, r6(side)] },
    line([0, r6(side)], [0, r6(h - r)]),
    { kind: "arc", from: [0, r6(h - r)], mid: [r6(r * (1 - Math.SQRT1_2)), r6(h - r * (1 - Math.SQRT1_2))], to: [r6(r), h] },
    line([r6(r), h], [r6(w - r), h]),
    { kind: "arc", from: [r6(w - r), h], mid: [r6(w - r * (1 - Math.SQRT1_2)), r6(h - r * (1 - Math.SQRT1_2))], to: [w, r6(h - r)] },
  ];
  // Anticlockwise: reversed.
  return { segments: segs.reverse().map((s) => reverse(s)), closed: true };
}
function reverse(s: Segment): Segment {
  if (s.kind === "line") return { kind: "line", from: s.to, to: s.from };
  if (s.kind === "arc") return { kind: "arc", from: s.to, mid: s.mid, to: s.from };
  if (s.kind === "bezier") return { kind: "bezier", from: s.to, c1: s.c2, c2: s.c1, to: s.from };
  return s;
}

/** A cloud: `bumps` round bulges along an oval, a flatter one along the bottom. */
export function cloudOutline(w: number, h: number, bumps = 9): Outline {
  const [cx, cy, rx, ry] = [w / 2, h / 2, w / 2 * 0.82, h / 2 * 0.72];
  const pts: Pt[] = Array.from({ length: bumps }, (_, i) => {
    const a = -Math.PI / 2 + (i / bumps) * 2 * Math.PI + Math.PI / bumps;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
  const segs: Segment[] = pts.map((p, i) => {
    const q = pts[(i + 1) % bumps];
    const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    // Outwards from the middle; the bottom bump bulges least.
    const out = Math.hypot(mx - cx, my - cy) || 1;
    const chord = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const bulge = chord * (my < cy - ry * 0.8 ? 0.18 : 0.42);
    return { kind: "arc", from: [r6(p[0]), r6(p[1])], mid: [r6(mx + ((mx - cx) / out) * bulge), r6(my + ((my - cy) / out) * bulge)], to: [r6(q[0]), r6(q[1])] };
  });
  // Fit it back into w × h.
  const all = segs.flatMap((s) => (s.kind === "arc" ? [s.from, s.mid] : []));
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  // Arcs reach a little past their middle points; measured roughly, then scaled so the cloud fills the box.
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const f = (p: Pt): Pt => [r6(((p[0] - x0) / (x1 - x0)) * w), r6(((p[1] - y0) / (y1 - y0)) * h)];
  return { segments: segs.map((s) => (s.kind === "arc" ? { kind: "arc", from: f(s.from), mid: f(s.mid), to: f(s.to) } : s)), closed: true };
}

/** A gift tag pointing right, with a hole near its point. */
export function tagOutline(w: number, h: number): { outline: Outline; hole: [number, number, number] } {
  const point = Math.min(w * 0.3, h * 0.5);
  const r = Math.min(w, h) * 0.08;
  const outline = outlineOf(
    [[0, 0], [r6(w - point), 0], [w, r6(h / 2)], [r6(w - point), h], [0, h]],
    new Map(),
    [r, r * 0.6, r * 0.6, r * 0.6, r],
  );
  const hr = Math.max(1.5, Math.min(h * 0.1, 4));
  return { outline, hole: [r6(w - point - hr * 0.2), r6(h / 2), r6(hr)] };
}

/** An outline stretched (very slightly, after rounding its corners) to exactly w × h. */
export function fitTo(o: Outline, w: number, h: number): Outline {
  const pts = pathPoints(o.segments, o.closed, 0.005);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (Math.abs(x1 - x0 - w) < 1e-6 && Math.abs(y1 - y0 - h) < 1e-6) return o;
  return scaledOutlines([o], w / (x1 - x0), h / (y1 - y0), [x0, y0])[0];
}

const shapeDesign = (
  id: string,
  name: string,
  icon: string,
  description: string,
  dims: [number, number],
  outline: (w: number, h: number) => Outline,
): LibraryDesign => ({
  id,
  name,
  group: BASIC_GROUP,
  icon,
  description,
  inputs: () => size(...dims),
  problems: tooSmall,
  make: (v, ids) => {
    const [w, h] = sized(v);
    return { items: placed([makeShape(take(ids), name, [fitTo(outline(w, h), w, h)])]), notes: [] };
  },
});

export const BASIC_SHAPES: LibraryDesign[] = [
  shapeDesign("heart", "Heart", '<path d="M24 40 C10 30 6 22 8 16 C10 9 19 8 24 15 C29 8 38 9 40 16 C42 22 38 30 24 40Z"/>', "A heart, as wide and tall as you like.", [60, 55], heartOutline),
  shapeDesign("arrow", "Arrow", '<path d="M6 19h22v-8l14 13-14 13v-8H6z"/>', "An arrow pointing right (turn it to point any way).", [80, 40], (w, h) => arrowOutline(w, h)),
  shapeDesign("speech-bubble", "Speech bubble", '<path d="M8 10h32a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H18l-8 7 2-7H8a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z"/>', "A rounded speech bubble with a tail at the bottom left (flip it for the other side).", [80, 55], bubbleOutline),
  shapeDesign("banner", "Banner", '<path d="M4 16h40l-6 8 6 8H4l6-8z"/>', "A ribbon banner with a V cut into each end: lettering goes on it.", [120, 30], bannerOutline),
  shapeDesign("shield", "Shield", '<path d="M10 8h28v14c0 9-7 15-14 18-7-3-14-9-14-18z"/>', "A shield or badge shape.", [60, 70], shieldOutline),
  shapeDesign("cloud", "Cloud", '<path d="M14 34a7 7 0 0 1 0-14 9 9 0 0 1 17-3 7 7 0 0 1 9 9 5 5 0 0 1-2 8z"/>', "A puffy cloud.", [80, 50], (w, h) => cloudOutline(w, h)),
  {
    id: "gift-tag",
    name: "Gift tag",
    group: BASIC_GROUP,
    icon: '<path d="M6 14h26l10 10-10 10H6z"/><circle cx="31" cy="24" r="2.5"/>',
    description: "A gift or luggage tag pointing right, with a hole for the string.",
    inputs: () => size(70, 35),
    problems: tooSmall,
    make: (v, ids) => {
      const [w, h] = sized(v);
      const t = tagOutline(w, h);
      const group = take(ids);
      const items: Item[] = [
        { ...makeShape(take(ids), "Gift tag", [fitTo(t.outline, w, h)]), group },
        { ...makeCircle(take(ids), t.hole[0], t.hole[1], t.hole[2]), name: "Gift tag — hole", group },
      ];
      return { items: placed(items), notes: [] };
    },
  },
];
