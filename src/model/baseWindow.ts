/**
 * A base board's window shaped to the puzzle (pure): JuraCAD's Island puzzle sends its outline from above when it isn't a
 * rectangle of sea (the coast, or a border of sea's edge), and the frame's window is cut to it, `clearance` bigger all
 * round. Done on a fine grid (as JuraCAD makes its pieces), so a very wiggly coast grows cleanly:
 *  - each sample's signed distance to the outline, EXACT near the outline (to its sides, through a bucket grid; the grid's
 *    own distance transform only further off), so the cut sits the room off the puzzle, not the room plus the grid's step;
 *  - the window = within the clearance of the puzzle (a negative clearance cuts into it, for a press fit);
 *  - strips of frame poking into an inlet narrower than `TONGUE` are cut away with the window (they'd snap off), and a
 *    wider bit of frame such a strip held (a bay's bulb beyond a narrow mouth) goes with it rather than coming out loose;
 *    an inlet wider than that keeps its tongue of frame: the window follows the coast in and out;
 *  - separate windows nearer each other than `BRIDGE` are joined (a strip of board between them narrower than that is cut away);
 *  - a half-round finger notch at the window's leftmost and rightmost points, nearest the frame's sides;
 *  - traced (marching squares) and simplified to `WINDOW_TOL`.
 */
import type { Pt } from "../geometry/segments";
import { distanceTransform } from "../terrain/islandLand";

/** The narrowest strip of board left between windows (mm): narrower ones are cut away, the windows joined. */
export const BRIDGE = 2;
/**
 * The narrowest tongue of frame kept poking into an inlet of the coast (mm): narrower ones are cut away with the window,
 * wider ones stay, so the window follows the coast in and out of its bays. 2 mm, as BRIDGE: thinner strips of 3 mm board
 * snap (Jura's Loch Tarbert, ~1.7 mm across on the owner's puzzle, is left open).
 */
export const TONGUE = 2;
/** How far (mm) the cut line may stray from the grown outline: a tenth of a 0.2 mm beam. */
export const WINDOW_TOL = 0.02;
/** The most grid cells used (the finest cell is 0.05 mm). */
const MOST_CELLS = 2_500_000;

export interface ShapedWindow {
  /** The window's loops (mm, the outline's own coordinates): outsides anticlockwise; holes (bits of frame left loose inside a window) clockwise. */
  loops: Pt[][];
  /** How many separate windows. */
  windows: number;
  /** Bits of frame left loose inside a window (glued back onto the backing). */
  loose: number;
  /** Where the finger notches went (their middles), when asked for. */
  notches: Pt[];
}

/** The signed area (mm², + anticlockwise). */
export function ringArea(r: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [p, q] = [r[i], r[(i + 1) % r.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** The rings' box [x0, y0, x1, y1] (null when there are none). */
export function ringsBox(rings: readonly Pt[][]): [number, number, number, number] | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return x1 >= x0 ? [x0, y0, x1, y1] : null;
}

/**
 * Every loop where `f` (w × h samples, sample (i, j) at (X(i), Y(j)); outside the grid counts as outside) crosses 0, the
 * inside on its left (JuraCAD's terrain/footprint.ts `traceField`, the same squares and saddle rule).
 */
export function traceField(f: Float64Array, w: number, h: number, X: (i: number) => number, Y: (j: number) => number): Pt[][] {
  const val = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? -1 : f[j * w + i]);
  const W1 = w + 2;
  const sideKey = (a: Pt, b: Pt) => (a[0] === b[0] ? ((Math.min(a[1], b[1]) + 1) * W1 + a[0] + 1) * 2 + 1 : ((a[1] + 1) * W1 + Math.min(a[0], b[0]) + 1) * 2);
  const at = new Map<number, Pt>();
  const next = new Map<number, number>();
  for (let j = -1; j < h; j++)
    for (let i = -1; i < w; i++) {
      const cs: Pt[] = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ];
      const fv = cs.map(([a, b]) => val(a, b));
      const ins = fv.map((x) => x > 0);
      if (!ins.some(Boolean) || ins.every(Boolean)) continue;
      type P = { key: number; cross: boolean };
      const crossing = (n: number): P => {
        const m = (n + 1) % 4;
        const [a, b] = [cs[n], cs[m]];
        const key = sideKey(a, b);
        if (!at.has(key)) {
          const s = fv[n] / (fv[n] - fv[m]);
          at.set(key, [X(a[0]) + (X(b[0]) - X(a[0])) * s, Y(a[1]) + (Y(b[1]) - Y(a[1])) * s]);
        }
        return { key, cross: true };
      };
      const corner: P = { key: -1, cross: false };
      const polys: P[][] = [];
      const saddle = ins[0] === ins[2] && ins[1] === ins[3] && ins[0] !== ins[1];
      if (saddle && (fv[0] + fv[1] + fv[2] + fv[3]) / 4 <= 0) {
        for (const n of ins[0] ? [0, 2] : [1, 3]) polys.push([corner, crossing(n), crossing((n + 3) % 4)]);
      } else {
        const p: P[] = [];
        for (let n = 0; n < 4; n++) {
          if (ins[n]) p.push(corner);
          if (ins[n] !== ins[(n + 1) % 4]) p.push(crossing(n));
        }
        polys.push(p);
      }
      for (const p of polys)
        for (let n = 0; n < p.length; n++) {
          const m = (n + 1) % p.length;
          if (p[n].cross && p[m].cross) next.set(p[n].key, p[m].key);
        }
    }
  const loops: Pt[][] = [];
  const done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const loop: Pt[] = [];
    let k: number | undefined = start;
    while (k !== undefined && !done.has(k)) {
      done.add(k);
      loop.push(at.get(k)!);
      k = next.get(k);
    }
    if (k === start && loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** A closed ring with points nearer than `tol` to the line between their kept neighbours dropped (Douglas–Peucker). */
export function simplifyLoop(r: Pt[], tol: number): Pt[] {
  if (r.length < 4) return r;
  let far = 0;
  let fd = -1;
  for (let i = 1; i < r.length; i++) {
    const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2;
    if (d > fd) [fd, far] = [d, i];
  }
  const keep = new Uint8Array(r.length);
  keep[0] = keep[far] = 1;
  const pt = (i: number) => r[i % r.length];
  const stack: [number, number][] = [
    [0, far],
    [far, r.length],
  ];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const [A, B] = [pt(a), pt(b)];
    const [dx, dy] = [B[0] - A[0], B[1] - A[1]];
    const L2 = dx * dx + dy * dy;
    let best = -1;
    let bd = t2;
    for (let i = a + 1; i < b; i++) {
      const P = r[i];
      let d: number;
      if (L2 === 0) d = (P[0] - A[0]) ** 2 + (P[1] - A[1]) ** 2;
      else {
        const c = (P[0] - A[0]) * dy - (P[1] - A[1]) * dx;
        d = (c * c) / L2;
      }
      if (d > bd) [bd, best] = [d, i];
    }
    if (best < 0) continue;
    keep[best] = 1;
    stack.push([a, best], [best, b]);
  }
  return r.filter((_, i) => keep[i]);
}

/**
 * The window for a puzzle with outline `rings` (each ring filled on its own, so an islet inside a lagoon is still land),
 * `clearance` bigger all round (negative: smaller, for a press fit), tongues of frame narrower than `tongue` cut away,
 * windows closer than `bridge` joined, with finger notches of radius `notch` (0: none).
 */
export function shapedWindow(rings: readonly Pt[][], clearance: number, notch: number, bridge = BRIDGE, tongue = TONGUE): ShapedWindow | null {
  const box = ringsBox(rings);
  if (!box) return null;
  const [rt, rb] = [Math.max(0, tongue / 2), Math.max(0, bridge / 2)];
  const reach = Math.max(0, clearance) + Math.max(rt, rb) + notch + 1;
  const [bx0, by0] = [box[0] - reach, box[1] - reach];
  const [bw, bh] = [box[2] - box[0] + 2 * reach, box[3] - box[1] + 2 * reach];
  const cell = Math.max(0.05, Math.sqrt((bw * bh) / MOST_CELLS));
  const [w, h] = [Math.ceil(bw / cell) + 1, Math.ceil(bh / cell) + 1];
  const N = w * h;
  const X = (i: number) => bx0 + i * cell;
  const Y = (j: number) => by0 + j * cell;
  // The puzzle on the grid: samples inside any ring (scanlines, each ring on its own).
  const land = new Uint8Array(N);
  for (const ring of rings) {
    const rows = new Map<number, number[]>();
    for (let k = 0; k < ring.length; k++) {
      const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
      if (a[1] === b[1]) continue;
      const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
      const j0 = Math.ceil((lo[1] - by0) / cell);
      const j1 = Math.ceil((hi[1] - by0) / cell) - 1;
      for (let j = Math.max(0, j0); j <= Math.min(h - 1, j1); j++) {
        const y = Y(j);
        const x = lo[0] + ((y - lo[1]) / (hi[1] - lo[1])) * (hi[0] - lo[0]);
        const list = rows.get(j);
        if (list) list.push(x);
        else rows.set(j, [x]);
      }
    }
    for (const [j, xs] of rows) {
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - bx0) / cell));
        const i1 = Math.min(w - 1, Math.floor((xs[k + 1] - bx0) / cell));
        for (let i = i0; i <= i1; i++) land[j * w + i] = 1;
      }
    }
  }
  // Each sample's signed distance to the puzzle's edge (mm, − inside): roughly from the grid's distance transforms
  // (between the nearest samples either side, so within about a cell)…
  const sea = new Uint8Array(N);
  for (let c = 0; c < N; c++) sea[c] = land[c] ? 0 : 1;
  const toLand = distanceTransform(land, w, h);
  const toSea = distanceTransform(sea, w, h);
  const s = new Float64Array(N);
  for (let c = 0; c < N; c++) s[c] = land[c] ? -(Math.sqrt(toSea[c]) - 0.5) * cell : (Math.sqrt(toLand[c]) - 0.5) * cell;
  // …and exactly (to the outline's own sides) wherever the window's edge, or a tongue or bridge cut away, can come.
  const band = Math.max(Math.abs(clearance), clearance + Math.max(rt, rb)) + 3 * cell;
  const segs: number[] = [];
  for (const ring of rings)
    for (let k = 0; k < ring.length; k++) {
      const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
      segs.push(a[0], a[1], b[0], b[1]);
    }
  const B = 1;
  const [gw, gh] = [Math.ceil(bw / B) + 1, Math.ceil(bh / B) + 1];
  const buckets = new Map<number, number[]>();
  for (let k = 0; k < segs.length; k += 4) {
    const [i0, i1] = [Math.floor((Math.min(segs[k], segs[k + 2]) - bx0) / B), Math.floor((Math.max(segs[k], segs[k + 2]) - bx0) / B)];
    const [j0, j1] = [Math.floor((Math.min(segs[k + 1], segs[k + 3]) - by0) / B), Math.floor((Math.max(segs[k + 1], segs[k + 3]) - by0) / B)];
    for (let j = Math.max(0, j0); j <= Math.min(gh - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(gw - 1, i1); i++) {
        const list = buckets.get(j * gw + i);
        if (list) list.push(k);
        else buckets.set(j * gw + i, [k]);
      }
  }
  const look = Math.ceil((band + cell) / B);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = j * w + i;
      if (Math.abs(s[c]) > band) continue;
      const [x, y] = [X(i), Y(j)];
      const [gi, gj] = [Math.floor((x - bx0) / B), Math.floor((y - by0) / B)];
      let best = Infinity;
      for (let qj = Math.max(0, gj - look); qj <= Math.min(gh - 1, gj + look); qj++)
        for (let qi = Math.max(0, gi - look); qi <= Math.min(gw - 1, gi + look); qi++) {
          const list = buckets.get(qj * gw + qi);
          if (!list) continue;
          for (const k of list) {
            const [ax, ay, dx, dy] = [segs[k], segs[k + 1], segs[k + 2] - segs[k], segs[k + 3] - segs[k + 1]];
            const L = dx * dx + dy * dy;
            const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
            const d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
            if (d < best) best = d;
          }
        }
      if (best < Infinity) s[c] = land[c] ? -Math.sqrt(best) : Math.sqrt(best);
    }
  // The window: within the clearance of the puzzle (> 0 inside).
  const f = new Float64Array(N);
  for (let c = 0; c < N; c++) f[c] = clearance - s[c];
  // The window "closed" by r: grown by r, then shrunk back by r (> 0 inside), from the grid's distances — at most a cell
  // short of the true closing, so it never pushes the window's edge out where the closing changes nothing.
  const closed = (r: number): Float64Array => {
    const outside = new Uint8Array(N);
    for (let c = 0; c < N; c++) outside[c] = s[c] > clearance + r ? 1 : 0;
    const d = distanceTransform(outside, w, h);
    const out = new Float64Array(N);
    for (let c = 0; c < N; c++) out[c] = Math.sqrt(d[c]) * cell - r - cell;
    return out;
  };
  // The frame joined to the board's outside (f ≤ 0, reached from the grid's edge, side by side).
  const outerFrame = (): Uint8Array => {
    const seen = new Uint8Array(N);
    const stack: number[] = [];
    for (let i = 0; i < w; i++) for (const j of [0, h - 1]) stack.push(j * w + i);
    for (let j = 0; j < h; j++) for (const i of [0, w - 1]) stack.push(j * w + i);
    while (stack.length) {
      const c = stack.pop()!;
      if (seen[c] || f[c] > 0) continue;
      seen[c] = 1;
      const [i, j] = [c % w, (c - (c % w)) / w];
      if (i > 0) stack.push(c - 1);
      if (i < w - 1) stack.push(c + 1);
      if (j > 0) stack.push(c - w);
      if (j < h - 1) stack.push(c + w);
    }
    return seen;
  };
  // Tongues of frame narrower than `tongue` are cut away — and whatever of the frame only they held (a bay's bulb beyond
  // its narrow mouth) with them, so it doesn't come out loose. Bits that were loose already (in a lagoon) stay.
  if (rt > 0) {
    const before = outerFrame();
    const ct = closed(rt);
    for (let c = 0; c < N; c++) if (ct[c] > f[c]) f[c] = ct[c];
    const after = outerFrame();
    for (let c = 0; c < N; c++) if (before[c] && !after[c] && f[c] <= 0) f[c] = cell;
  }
  // Windows nearer each other than `bridge`: the strip of board between them is cut away — only where the closing joins two
  // windows, never just to fill an inlet of one.
  if (rb > rt) {
    const cb = closed(rb);
    const label = (inside: (c: number) => boolean): Int32Array => {
      const lab = new Int32Array(N).fill(-1);
      let n = 0;
      const stack: number[] = [];
      for (let c0 = 0; c0 < N; c0++) {
        if (lab[c0] >= 0 || !inside(c0)) continue;
        lab[c0] = n;
        stack.push(c0);
        while (stack.length) {
          const c = stack.pop()!;
          const [i, j] = [c % w, (c - (c % w)) / w];
          for (const [ni, nj] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
            if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
            const q = nj * w + ni;
            if (lab[q] < 0 && inside(q)) {
              lab[q] = n;
              stack.push(q);
            }
          }
        }
        n++;
      }
      return lab;
    };
    const win = label((c) => f[c] > 0);
    const extra = label((c) => f[c] <= 0 && cb[c] > 0);
    const joins = new Map<number, Set<number>>();
    for (let c = 0; c < N; c++) {
      if (extra[c] < 0) continue;
      const [i, j] = [c % w, (c - (c % w)) / w];
      for (const [ni, nj] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
        if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
        const l = win[nj * w + ni];
        if (l < 0) continue;
        const set = joins.get(extra[c]);
        if (set) set.add(l);
        else joins.set(extra[c], new Set([l]));
      }
    }
    for (let c = 0; c < N; c++) if (extra[c] >= 0 && (joins.get(extra[c])?.size ?? 0) >= 2 && cb[c] > f[c]) f[c] = cb[c];
  }
  // Finger notches where the window comes nearest the frame's sides: its leftmost and rightmost samples (the middle of
  // that column's run of window).
  const notches: Pt[] = [];
  if (notch > 0) {
    const edgeAt = (from: number, step: number): Pt | null => {
      for (let i = from; i >= 0 && i < w; i += step) {
        const js: number[] = [];
        for (let j = 0; j < h; j++) if (f[j * w + i] > 0) js.push(j);
        if (!js.length) continue;
        // The run nearest the middle of the column's window cells (a single tip is just that).
        const j = js[Math.floor(js.length / 2)];
        // The window's edge itself, between this sample and the one outside it.
        const [a, b] = [f[j * w + i], i - step >= 0 && i - step < w ? f[j * w + i - step] : -1];
        const s = a / (a - b);
        return [X(i) - step * s * cell, Y(j)];
      }
      return null;
    };
    for (const p of [edgeAt(0, 1), edgeAt(w - 1, -1)]) if (p) notches.push(p);
    for (const [cx, cy] of notches)
      for (let j = Math.max(0, Math.floor((cy - by0 - notch) / cell) - 1); j <= Math.min(h - 1, Math.ceil((cy - by0 + notch) / cell) + 1); j++)
        for (let i = Math.max(0, Math.floor((cx - bx0 - notch) / cell) - 1); i <= Math.min(w - 1, Math.ceil((cx - bx0 + notch) / cell) + 1); i++) {
          const v = notch - Math.hypot(X(i) - cx, Y(j) - cy);
          if (v > f[j * w + i]) f[j * w + i] = v;
        }
  }
  const loops: Pt[][] = [];
  let windows = 0;
  let loose = 0;
  for (const l of traceField(f, w, h, X, Y)) {
    const a = ringArea(l);
    if (Math.abs(a) < 0.5) continue;
    const s = simplifyLoop(l, WINDOW_TOL).map(([x, y]): Pt => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    if (s.length < 3) continue;
    loops.push(s);
    if (a > 0) windows++;
    else loose++;
  }
  return windows ? { loops, windows, loose, notches } : null;
}
