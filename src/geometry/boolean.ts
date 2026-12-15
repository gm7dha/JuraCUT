/**
 * Joining, cutting and overlapping shapes (pure): Boolean operations on areas. Each side is a set of closed loops filled
 * even–odd (a loop inside another is a hole, inside that an island), as the laser sees them. Curves are walked as
 * straight pieces (within `tol`), so the result is made of straight lines.
 *
 * How: every edge of both sides is split where it crosses (or runs along) another; each piece is kept when the area is
 * wanted on one side of it and not the other, turned so the wanted area is on its left, and the kept pieces are chained
 * into loops. Edges the two sides share count once.
 */
import { pathPoints, type Pt, type Segment } from "./segments";

export type BooleanOp = "union" | "difference" | "intersection" | "xor";

/** Points closer than this (mm) are the same point. */
const SNAP = 1e-6;
const key = (p: Pt) => `${Math.round(p[0] / SNAP)},${Math.round(p[1] / SNAP)}`;

export function signedArea(poly: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Loops of segments as point rings (closing point not repeated, tiny rings dropped). */
export function loopsToRings(loops: Segment[][], tol = 0.01): Pt[][] {
  const rings: Pt[][] = [];
  for (const l of loops) {
    const pts = pathPoints(l, true, tol);
    const ring: Pt[] = [];
    for (const p of pts) {
      const last = ring[ring.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-7) ring.push(p);
    }
    while (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) <= 1e-7) ring.pop();
    if (ring.length >= 3 && Math.abs(signedArea(ring)) > 1e-9) rings.push(ring);
  }
  return rings;
}

/** Rings as loops of straight lines. */
export function ringsToLoops(rings: Pt[][]): Segment[][] {
  return rings.map((r) => r.map((p, i): Segment => ({ kind: "line", from: p, to: r[(i + 1) % r.length] })));
}

interface Ring {
  pts: Pt[];
  box: [number, number, number, number];
  /** Long rings only: each edge (by its first point's index) listed in every row of height `rowH` its y-range spans. */
  rows?: Int32Array[];
  rowH?: number;
}
/** Rings longer than this get rows, so asking whether a point is inside walks only the edges level with it. */
const ROWS_FROM = 48;
const ringOf = (pts: Pt[]): Ring => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const ring: Ring = { pts, box: [x0, y0, x1, y1] };
  if (pts.length > ROWS_FROM && y1 > y0) {
    const count = Math.min(4096, Math.ceil(Math.sqrt(pts.length) * 2));
    const rowH = (y1 - y0) / count;
    const lists: number[][] = Array.from({ length: count }, () => []);
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const lo = Math.min(pts[i][1], pts[j][1]);
      const hi = Math.max(pts[i][1], pts[j][1]);
      const r0 = Math.max(0, Math.min(count - 1, Math.floor((lo - y0) / rowH)));
      const r1 = Math.max(0, Math.min(count - 1, Math.floor((hi - y0) / rowH)));
      for (let r = r0; r <= r1; r++) lists[r].push(i);
    }
    ring.rows = lists.map((l) => Int32Array.from(l));
    ring.rowH = rowH;
  }
  return ring;
};

/** Inside an even–odd set of rings? */
function inside(p: Pt, rings: Ring[]): boolean {
  let c = false;
  for (const r of rings) {
    if (p[0] < r.box[0] || p[0] > r.box[2] || p[1] < r.box[1] || p[1] > r.box[3]) continue;
    const poly = r.pts;
    const n = poly.length;
    if (r.rows && r.rowH) {
      // Only the edges in the point's row can straddle its height: the same crossings, counted the same way.
      const row = r.rows[Math.max(0, Math.min(r.rows.length - 1, Math.floor((p[1] - r.box[1]) / r.rowH)))];
      for (let k = 0; k < row.length; k++) {
        const i = row[k];
        const j = i === 0 ? n - 1 : i - 1;
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
      }
      continue;
    }
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}

const wanted = (op: BooleanOp, a: boolean, b: boolean) => (op === "union" ? a || b : op === "difference" ? a && !b : op === "intersection" ? a && b : a !== b);

interface Edge {
  a: Pt;
  b: Pt;
}

/** Every edge split where another crosses it or ends on it. */
function splitEdges(edges: Edge[]): Edge[] {
  const n = edges.length;
  // Where each edge is cut: the share along it and the very point, shared by both edges at a crossing (worked out
  // once, so both pieces end at exactly the same place and chain up).
  const cuts: Cut[][] = edges.map(() => []);
  // Buckets of a grid, so only nearby edges are compared.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of edges) {
    x0 = Math.min(x0, e.a[0], e.b[0]);
    y0 = Math.min(y0, e.a[1], e.b[1]);
    x1 = Math.max(x1, e.a[0], e.b[0]);
    y1 = Math.max(y1, e.a[1], e.b[1]);
  }
  // Cells about as big as an average edge (but never more than ~8√n a side), so a cell holds a few edges, not hundreds.
  let meanW = 0, meanH = 0;
  for (const e of edges) {
    meanW += Math.abs(e.b[0] - e.a[0]);
    meanH += Math.abs(e.b[1] - e.a[1]);
  }
  const side = Math.max(1, Math.ceil(8 * Math.sqrt(n)));
  const cw = Math.max((x1 - x0) / side, meanW / Math.max(1, n), 1e-6);
  const ch = Math.max((y1 - y0) / side, meanH / Math.max(1, n), 1e-6);
  const cols = Math.floor((x1 - x0) / cw) + 1;
  const cells = new Map<number, number[]>();
  const spans: [number, number, number, number][] = edges.map((e) => [
    Math.floor((Math.min(e.a[0], e.b[0]) - x0) / cw),
    Math.floor((Math.max(e.a[0], e.b[0]) - x0) / cw),
    Math.floor((Math.min(e.a[1], e.b[1]) - y0) / ch),
    Math.floor((Math.max(e.a[1], e.b[1]) - y0) / ch),
  ]);
  spans.forEach(([i0, i1, j0, j1], k) => {
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = j * cols + i;
      const list = cells.get(c);
      if (list) list.push(k);
      else cells.set(c, [k]);
    }
  });
  // Each pair is compared in one cell only — the first cell both lie in — so no list of pairs done is needed
  // (that list ran out of room when hundreds of edges shared cells).
  for (const [c, list] of cells) {
    const ci = c % cols;
    const cj = (c - ci) / cols;
    for (let u = 0; u < list.length; u++)
      for (let v = u + 1; v < list.length; v++) {
        const p = Math.min(list[u], list[v]);
        const q = Math.max(list[u], list[v]);
        const sp = spans[p];
        const sq = spans[q];
        if (Math.max(sp[0], sq[0]) !== ci || Math.max(sp[2], sq[2]) !== cj) continue;
        crossing(edges[p], edges[q], cuts[p], cuts[q]);
      }
  }
  const out: Edge[] = [];
  edges.forEach((e, k) => {
    const cs = cuts[k].filter((c) => c.t > 1e-9 && c.t < 1 - 1e-9).sort((a, b) => a.t - b.t);
    let from = e.a;
    for (const c of cs) {
      if (c.p[0] === from[0] && c.p[1] === from[1]) continue;
      out.push({ a: from, b: c.p });
      from = c.p;
    }
    out.push({ a: from, b: e.b });
  });
  return out;
}

interface Cut {
  t: number;
  p: Pt;
}

/** Where two edges meet, as shares along each (added to `ta`, `tb`). Edges lying along each other cut at each other's ends. */
function crossing(e: Edge, f: Edge, ta: Cut[], tb: Cut[]) {
  const r: Pt = [e.b[0] - e.a[0], e.b[1] - e.a[1]];
  const s: Pt = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
  const d: Pt = [f.a[0] - e.a[0], f.a[1] - e.a[1]];
  const rxs = r[0] * s[1] - r[1] * s[0];
  const lr = Math.hypot(r[0], r[1]);
  const ls = Math.hypot(s[0], s[1]);
  if (!lr || !ls) return;
  if (Math.abs(rxs) <= 1e-12 * lr * ls) {
    // Parallel: along each other only if on the same line.
    if (Math.abs(d[0] * r[1] - d[1] * r[0]) > 1e-9 * lr) return;
    const along = (p: Pt, o: Pt, v: Pt, l2: number) => ((p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1]) / l2;
    ta.push({ t: along(f.a, e.a, r, lr * lr), p: f.a }, { t: along(f.b, e.a, r, lr * lr), p: f.b });
    tb.push({ t: along(e.a, f.a, s, ls * ls), p: e.a }, { t: along(e.b, f.a, s, ls * ls), p: e.b });
    return;
  }
  const t = (d[0] * s[1] - d[1] * s[0]) / rxs;
  const u = (d[0] * r[1] - d[1] * r[0]) / rxs;
  const eps = 1e-9;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return;
  // At (or next to) an end of either edge, that end is the point.
  const p: Pt = t <= eps ? e.a : t >= 1 - eps ? e.b : u <= eps ? f.a : u >= 1 - eps ? f.b : [e.a[0] + r[0] * t, e.a[1] + r[1] * t];
  ta.push({ t, p });
  tb.push({ t: u, p });
}

/**
 * A Boolean operation on two even–odd sets of rings. Returns the result's rings: outsides anticlockwise, holes
 * clockwise.
 */
export function booleanRings(a: Pt[][], b: Pt[][], op: BooleanOp): Pt[][] {
  return combineSets([a, b], (ins) => wanted(op, ins(0), ins(1)));
}

/** Many even–odd sets of rings (letters, say) joined into one area: inside any of them is inside. */
export function unionOfSets(sets: Pt[][][]): Pt[][] {
  // Each set tidied to what it covers (even–odd: outsides anticlockwise, holes clockwise), then every point some set
  // covers kept: their windings add up to at least one there. Done by winding rather than by asking each piece which
  // sets lie a hair either side of it, which went wrong where two sets had edges almost on top of each other (the
  // whole inside of a ring could flip to filled) — and was slow with hundreds of sets.
  const tidy = sets.filter((set) => set.length).map((set) => positiveFill(set, oddWinding)).filter((set) => set.length);
  return unionTidy(tidy);
}

/** Sets already tidied (as positiveFill gives them) joined: many at once in halves — split across, by their middles —
 * so the edges inside are dropped early and each fill stays small (hundreds of strips round a dense living hinge). */
function unionTidy(sets: Pt[][][]): Pt[][] {
  if (!sets.length) return [];
  if (sets.length === 1) return sets[0];
  if (sets.length > IN_HALVES_FROM) {
    const order = sets.map((set, i) => ({ set, i, m: middleOf(set) })).sort((a, b) => a.m[0] - b.m[0] || a.m[1] - b.m[1] || a.i - b.i);
    const half = Math.ceil(order.length / 2);
    const a = unionTidy(order.slice(0, half).map((o) => o.set));
    const b = unionTidy(order.slice(half).map((o) => o.set));
    return positiveFill([...a, ...b]);
  }
  return positiveFill(sets.flat());
}

const IN_HALVES_FROM = 16;

function middleOf(set: Pt[][]): Pt {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of set)
    for (const p of r) {
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]);
      y1 = Math.max(y1, p[1]);
    }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

const oddWinding = (w: number) => Math.abs(w) % 2 === 1;

/**
 * The general Boolean: every edge of every set split where it meets another, each piece kept when `want` (asked
 * whether a point is inside set i) differs on its two sides, turned with the wanted side on its left, chained.
 */
function combineSets(sets: Pt[][][], want: (inside: (i: number) => boolean, n: number, near: readonly number[]) => boolean): Pt[][] {
  const S = sets.map((rings) => {
    const rs = rings.map(ringOf);
    let box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rs) box = [Math.min(box[0], r.box[0]), Math.min(box[1], r.box[1]), Math.max(box[2], r.box[2]), Math.max(box[3], r.box[3])];
    return { rs, box };
  });
  const edges: Edge[] = [];
  for (const set of sets) for (const r of set) for (let i = 0; i < r.length; i++) edges.push({ a: r[i], b: r[(i + 1) % r.length] });
  // Pieces, each once (snapped ends).
  const pieces = new Map<string, Edge>();
  for (const e of splitEdges(edges)) {
    const ka = key(e.a);
    const kb = key(e.b);
    if (ka === kb) continue;
    const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (!pieces.has(k)) pieces.set(k, e);
  }
  // Which sets' boxes a point may lie in, by a grid of their boxes: with hundreds of sets (a dashed line's strips),
  // asking every set about every piece was most of the time. Sets whose box misses the point are outside it anyway.
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity, meanSide = 0;
  for (const s of S) {
    if (!(s.box[0] <= s.box[2])) continue;
    gx0 = Math.min(gx0, s.box[0]);
    gy0 = Math.min(gy0, s.box[1]);
    gx1 = Math.max(gx1, s.box[2]);
    gy1 = Math.max(gy1, s.box[3]);
    meanSide += Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]);
  }
  // Cells about the size of the sets' boxes at first, smaller where that keeps the lists short (long thin strips side
  // by side shared big cells), as long as the sets don't take too many cells between them.
  const gSide = Math.max(1, Math.ceil(2 * Math.sqrt(S.length)));
  const covered = (c: number) => {
    let n = 0;
    for (const s of S) if (s.box[0] <= s.box[2]) n += (Math.floor((s.box[2] - s.box[0]) / c) + 2) * (Math.floor((s.box[3] - s.box[1]) / c) + 2);
    return n;
  };
  const budget = 40 * S.length + 20000;
  let gc = Math.max((gx1 - gx0) / gSide, (gy1 - gy0) / gSide, 1e-6);
  while (gc < meanSide / Math.max(1, S.length) && covered(gc) > budget) gc *= 2;
  const gCols = Number.isFinite(gx0) ? Math.floor((gx1 - gx0) / gc) + 1 : 1;
  const setCells = new Map<number, number[]>();
  S.forEach((s, i) => {
    if (!(s.box[0] <= s.box[2])) return;
    const i0 = Math.floor((s.box[0] - gx0) / gc), i1 = Math.floor((s.box[2] - gx0) / gc);
    const j0 = Math.floor((s.box[1] - gy0) / gc), j1 = Math.floor((s.box[3] - gy0) / gc);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      const c = b * gCols + a;
      const list = setCells.get(c);
      if (list) list.push(i);
      else setCells.set(c, [i]);
    }
  });
  const NONE: number[] = [];
  const nearSets = (p: Pt): readonly number[] => {
    if (!Number.isFinite(gx0) || p[0] < gx0 || p[0] > gx1 || p[1] < gy0 || p[1] > gy1) return NONE;
    return setCells.get(Math.floor((p[1] - gy0) / gc) * gCols + Math.floor((p[0] - gx0) / gc)) ?? NONE;
  };
  const insideAt = (p: Pt) => (i: number) => {
    const s = S[i];
    if (p[0] < s.box[0] || p[0] > s.box[2] || p[1] < s.box[1] || p[1] > s.box[3]) return false;
    return inside(p, s.rs);
  };
  // Keep a piece when the wanted area is on one side of it only; turn it so that side is its left.
  const kept: Edge[] = [];
  for (const e of pieces.values()) {
    const dx = e.b[0] - e.a[0];
    const dy = e.b[1] - e.a[1];
    const l = Math.hypot(dx, dy);
    const m: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    const h = Math.min(1e-4, l / 4);
    const left: Pt = [m[0] - (dy / l) * h, m[1] + (dx / l) * h];
    const right: Pt = [m[0] + (dy / l) * h, m[1] - (dx / l) * h];
    const wl = want(insideAt(left), S.length, nearSets(left));
    const wr = want(insideAt(right), S.length, nearSets(right));
    if (wl === wr) continue;
    kept.push(wl ? e : { a: e.b, b: e.a });
  }
  return chainRings(kept);
}

/** Directed edges chained into rings; where several leave a point, the one turning most to the left is taken (so shapes touching at a corner stay apart). */
function chainRings(edges: Edge[]): Pt[][] {
  const out = new Map<string, number[]>();
  edges.forEach((e, i) => {
    const k = key(e.a);
    const list = out.get(k);
    if (list) list.push(i);
    else out.set(k, [i]);
  });
  const used = new Uint8Array(edges.length);
  const rings: Pt[][] = [];
  for (let s = 0; s < edges.length; s++) {
    if (used[s]) continue;
    const ring: Pt[] = [];
    let i = s;
    let guard = 0;
    while (!used[i] && guard++ <= edges.length) {
      used[i] = 1;
      const e = edges[i];
      ring.push(e.a);
      const next = (out.get(key(e.b)) ?? []).filter((j) => !used[j] || j === s);
      if (!next.length) break;
      const din = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]);
      let best = -1;
      let bestTurn = -Infinity;
      for (const j of next) {
        const f = edges[j];
        let turn = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]) - din;
        while (turn <= -Math.PI) turn += 2 * Math.PI;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        if (turn > bestTurn) {
          bestTurn = turn;
          best = j;
        }
      }
      if (best < 0 || best === s) break;
      i = best;
    }
    const tidy = straightened(ring);
    if (tidy.length >= 3 && Math.abs(signedArea(tidy)) > 1e-8) rings.push(tidy);
  }
  return rings;
}

/** Points lying on a straight line between their neighbours taken out. */
function straightened(ring: Pt[]): Pt[] {
  let pts = ring;
  for (let pass = 0; pass < 2; pass++) {
    const kept: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = kept.length ? kept[kept.length - 1] : pts[(i - 1 + pts.length) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (Math.abs(cross) > 1e-9 * Math.max(1, len)) kept.push(b);
    }
    pts = kept;
  }
  return pts;
}

/** Of a set of rings, only the outsides (those inside no other): holes filled. */
export function outsidesOnly(rings: Pt[][]): Pt[][] {
  const R = rings.map(ringOf);
  return rings.filter((r, i) => {
    const probe: Pt = [(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2];
    return !R.some((q, j) => j !== i && inside(probe, [q]));
  });
}

/**
 * Winding numbers of a set of rings, with the edges in bands across y so each question looks at few of them. Asked at a
 * point lying on some edges (a piece's middle), those edges aren't counted: `w` is the winding just to the point's +x
 * side, `along` how much it changes crossing to the −x side (up edges +1, down −1).
 */
function windingIndex(rings: Pt[][]): (p: Pt) => { w: number; along: number } {
  const edges: [number, number, number, number][] = [];
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      if (a[1] === b[1]) continue;
      edges.push([a[0], a[1], b[0], b[1]]);
      y0 = Math.min(y0, a[1], b[1]);
      y1 = Math.max(y1, a[1], b[1]);
    }
  const bands = Math.max(1, Math.min(4096, Math.ceil(Math.sqrt(edges.length) * 2)));
  const h = Math.max((y1 - y0) / bands, 1e-9);
  const lists: number[][] = Array.from({ length: bands }, () => []);
  edges.forEach((e, i) => {
    const lo = Math.max(0, Math.floor((Math.min(e[1], e[3]) - y0) / h));
    const hi = Math.min(bands - 1, Math.floor((Math.max(e[1], e[3]) - y0) / h));
    for (let k = lo; k <= hi; k++) lists[k].push(i);
  });
  // Rows crowded with edges running right across them (a living hinge's cuts, each a thin strip) are split into
  // columns as well: an edge crossing the whole row lying two or more columns right of the point crosses the ray to
  // the right whatever the point's height, so those are counted at once (`right`), and only the edges near the
  // point's column (`near`) and those ending inside the row (`ends`) are checked one by one — the same test as before.
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const e of edges) {
    x0 = Math.min(x0, e[0], e[2]);
    x1 = Math.max(x1, e[0], e[2]);
  }
  const cols = Math.max(1, Math.min(256, bands));
  const cw = (x1 - x0) / cols;
  type Split = { right: Int32Array; near: number[][]; ends: number[] };
  const splits: (Split | null)[] = new Array(bands).fill(null);
  const scale = 1 + Math.max(Math.abs(x0), Math.abs(x1));
  const useSplit = cols > 4 && cw > 1e-6 * scale;
  const split = (k: number): Split | null => {
    const list = lists[k];
    if (!useSplit || list.length < 64) return null;
    const lo = y0 + k * h;
    const hi = lo + h;
    const m = h * 1e-6 + 1e-9;
    const count = new Int32Array(cols + 2);
    const near: number[][] = Array.from({ length: cols }, () => []);
    const ends: number[] = [];
    for (const i of list) {
      const [ax, ay, bx, by] = edges[i];
      if (!(Math.min(ay, by) < lo - m && Math.max(ay, by) > hi + m)) {
        ends.push(i);
        continue;
      }
      // Where it is across the row (a little beyond it, for rounding).
      const xa = ax + ((lo - m - ay) * (bx - ax)) / (by - ay);
      const xb = ax + ((hi + m - ay) * (bx - ax)) / (by - ay);
      const c0 = Math.max(0, Math.min(cols - 1, Math.floor((Math.min(xa, xb) - x0) / cw)));
      const c1 = Math.max(0, Math.min(cols - 1, Math.floor((Math.max(xa, xb) - x0) / cw)));
      count[c0] += by > ay ? 1 : -1;
      for (let c = c0; c <= c1; c++) near[c].push(i);
    }
    // right[c] = the edges whose leftmost column is c or further right, added up.
    const right = new Int32Array(cols + 2);
    for (let c = cols - 1; c >= 0; c--) right[c] = right[c + 1] + count[c];
    return { right, near, ends };
  };
  const stamp = new Int32Array(edges.length);
  let tick = 0;
  return (p) => {
    if (!(p[1] >= y0 && p[1] <= y1)) return { w: 0, along: 0 };
    const k = Math.min(bands - 1, Math.floor((p[1] - y0) / h));
    const list = lists[k];
    let w = 0;
    let along = 0;
    const test = (i: number) => {
      const [ax, ay, bx, by] = edges[i];
      if (ay <= p[1] !== by <= p[1]) {
        const x = ax + ((p[1] - ay) * (bx - ax)) / (by - ay);
        const up = by > ay ? 1 : -1;
        if (Math.abs(x - p[0]) <= 1e-9 * (1 + Math.abs(p[0]))) along += up;
        else if (x > p[0]) w += up;
      }
    };
    if (list.length >= 64 && useSplit && splits[k] === null) splits[k] = split(k);
    const sp = splits[k];
    const c = Math.floor((p[0] - x0) / cw);
    if (!sp || c < 1 || c > cols - 3) {
      for (const i of list) test(i);
      return { w, along };
    }
    w += sp.right[c + 2];
    for (const i of sp.ends) test(i);
    tick++;
    for (let d = c - 1; d <= c + 1; d++)
      for (const i of sp.near[d]) {
        if (stamp[i] === tick) continue;
        stamp[i] = tick;
        test(i);
      }
    return { w, along };
  };
}

/**
 * The area a set of rings winds round anticlockwise at least once (winding number above 0) — the "positive" fill rule,
 * which tidies up an outline that crosses over itself (as offsetArea.ts's moved outlines do). Each piece is judged at its
 * own middle (never a step to the side, which on a detailed outline can land across another line).
 */
export function positiveFill(rings: Pt[][], filled: (winding: number) => boolean = (w) => w > 0): Pt[][] {
  const edges: Edge[] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) edges.push({ a: r[i], b: r[(i + 1) % r.length] });
  const winding = windingIndex(rings);
  const pieces = new Map<string, Edge>();
  for (const e of splitEdges(edges)) {
    const ka = key(e.a);
    const kb = key(e.b);
    if (ka === kb) continue;
    const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (!pieces.has(k)) pieces.set(k, e);
  }
  const kept: Edge[] = [];
  for (const e of pieces.values()) {
    const dy = e.b[1] - e.a[1];
    // Level (or level but for rounding, as a piece cut where a level edge crosses another can be): ask just above and
    // below instead — at its middle the winding can't tell its two sides apart.
    if (Math.abs(dy) <= 1e-9 * Math.abs(e.b[0] - e.a[0])) {
      const m: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      const above = filled(winding([m[0], m[1] + 1e-7]).w);
      const below = filled(winding([m[0], m[1] - 1e-7]).w);
      if (above === below) continue;
      // Wanted side on the left: going +x, left is above.
      const goingRight = e.b[0] > e.a[0];
      kept.push(above === goingRight ? e : { a: e.b, b: e.a });
      continue;
    }
    const { w, along } = winding([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]);
    const plusX = filled(w);
    const minusX = filled(w + along);
    if (plusX === minusX) continue;
    // Going up, the left is the −x side.
    const left = dy > 0 ? minusX : plusX;
    kept.push(left ? e : { a: e.b, b: e.a });
  }
  return chainRings(kept);
}

/**
 * The area a set of rings winds round at all (winding number not 0) — the "nonzero" fill rule fonts and PDFs use, where
 * letters may be drawn as strokes overlapping each other (an E's bars over its upright) and holes run the other way round.
 * The result doesn't overlap itself, so even–odd (as the laser fills) gives the same area.
 */
export function nonzeroFill(rings: Pt[][]): Pt[][] {
  return positiveFill(rings, (w) => w !== 0);
}
