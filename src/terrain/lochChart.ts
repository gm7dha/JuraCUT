/**
 * Loch depths from a survey chart (pure; the owner's wish: depth models and etches of Scottish lochs from the
 * Murray & Pullar Bathymetrical Survey, 1897–1909 — National Library of Scotland, CC-BY). The survey's charts show
 * each depth band of a loch in its own shade of blue, deeper = darker, on cream paper (land left plain, or in brown
 * shades on the first series), with black ink for the shore, the contour lines, sounding numbers and names.
 *
 *  1. `findTints`: the blue shades in the chosen box — pixels whose colour leans blue (CIELAB b* below `BLUE_B`) are
 *     grouped by k-means in Lab (seeded, so the same picture always gives the same shades), shades nearer than
 *     `SAME_SHADE` merged and ones covering under `LEAST_SHARE` of the blue left out (they're the blends at the
 *     edges of ink), palest first.
 *  2. `classifyChart`: every pixel is a shade (blue and within `tolerance` of one), ink (dark — contour lines, numbers,
 *     the shore line, words) or paper/land. Ink and blue that matches no shade are then given the nearest known
 *     pixel's class (`fillUnknown`, a breadth-first spread), so sounding numbers and contour lines printed on the
 *     water vanish into the shades round them.
 *  3. `traceDepths`: each depth (the shallowest depth each shade stands for, as on the chart's key) gives a mask of
 *     all the water at least that deep; specks and pinholes under `specks` pixels are cleaned out, each deeper mask
 *     kept inside the one before (so the bands nest), only the biggest stretch of water kept unless asked, and each
 *     mask traced (trace.ts), straightened and smoothed — in mm, y up, the box's bottom-left at (0, 0).
 */
import type { Pt, Segment } from "../geometry/segments";
import { loopArea, simplifyLoop, smoothLoop, traceBitmap } from "../geometry/trace";

export type Lab = [number, number, number];
export type Rgb = [number, number, number];
/** Pixels [x0, y0, x1, y1] (x1/y1 not included), from the picture's top-left. */
export type Box = [number, number, number, number];

export interface ChartPixels {
  rgba: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Tint {
  lab: Lab;
  rgb: Rgb;
  /** Share of the box's blue pixels nearest this shade (0…1). */
  share: number;
}

/** A pixel leans blue when its b* is below this. */
export const BLUE_B = -5;
/** …and it has at least this much colour (chroma). */
export const LEAST_CHROMA = 6;
/** Darker than this (L*) is ink, whatever its colour — unless it matches a shade. */
export const INK_L = 38;
/** Shades nearer than this (ΔE) are one shade. */
export const SAME_SHADE = 7;
/** Shades covering less than this share of the blue are left out (blends at the edges of ink). */
export const LEAST_SHARE = 0.01;
/** How far (ΔE) a pixel may be from a shade and still be it, by default. */
export const USUAL_TOLERANCE = 14;
/** The most shades looked for. */
export const MOST_TINTS = 12;
/** A pixel is in a flat patch of colour when none of its 3 × 3 neighbours is further than this (ΔE) from their average:
 * only those are used to find the shades, so the blends where shades meet ink don't become shades of their own. */
export const FLAT = 16;
/** Pixels sampled for finding shades. */
const SAMPLES = 30_000;

const LAND = -1;
const UNKNOWN = -2;

function linOf(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
/** sRGB to linear for whole values (most pixels), worked out once. */
const LIN = Float64Array.from({ length: 256 }, (_, c) => linOf(c));
const lin = (c: number) => (Number.isInteger(c) && c >= 0 && c <= 255 ? LIN[c] : linOf(c));
function f(t: number): number {
  return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
}

/** sRGB (0–255) to CIELAB (D65). */
export function toLab(r: number, g: number, b: number): Lab {
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Paper or land: warm (cream paper, the brown land shades) or nearly white. Greys — ink blurred into a shade at a
 * contour line — are neither, and are filled in from round about. */
export const isLand = (l: Lab) => l[0] >= INK_L && (l[2] > WARM_B || l[0] >= PAPER_L);
/** Warmer than this (b*) is paper or land. */
export const WARM_B = 4;
/** Lighter than this (L*) is paper, whatever its colour. */
export const PAPER_L = 82;
export const deltaE =(a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const isBluish = (l: Lab) => l[2] < BLUE_B && Math.hypot(l[1], l[2]) >= LEAST_CHROMA;

export function clampBox(box: Box | null | undefined, px: ChartPixels): Box {
  if (!box) return [0, 0, px.width, px.height];
  const x0 = Math.max(0, Math.min(px.width - 1, Math.floor(Math.min(box[0], box[2]))));
  const y0 = Math.max(0, Math.min(px.height - 1, Math.floor(Math.min(box[1], box[3]))));
  const x1 = Math.max(x0 + 1, Math.min(px.width, Math.ceil(Math.max(box[0], box[2]))));
  const y1 = Math.max(y0 + 1, Math.min(px.height, Math.ceil(Math.max(box[1], box[3]))));
  return [x0, y0, x1, y1];
}

/**
 * The box's pixels as Lab, after a 3 × 3 average (paper grain and print screen calmed). Row by row from the box's
 * top-left; see-through pixels count as white.
 */
export interface LabPicture {
  w: number;
  h: number;
  lab: Float32Array;
  flat: Uint8Array;
  /** Added to every b* (≤ 0): a yellowed scan's paper brought back to `PAPER_B` (see `paperShift`). */
  shift: number;
}

/** The cream of a well-kept chart's paper (b*): yellower paper is brought back to it, so its pale blue still reads blue. */
export const PAPER_B = 12;

/**
 * How much to take off every b* so the paper reads as `PAPER_B`: the paper is the box's edge (the box is drawn round
 * the loch with paper left round it) — the middle of the light pixels there. Only ever yellowness taken away, never
 * added (a white scan's blues are blue already); 0 when the edge isn't mostly light paper.
 */
export function paperShift(lab: Float32Array, w: number, h: number): number {
  const bs: number[] = [];
  let ring = 0;
  const ring3 = Math.min(3, Math.floor(Math.min(w, h) / 4));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x >= ring3 && y >= ring3 && x < w - ring3 && y < h - ring3) continue;
      ring++;
      const o = 3 * (y * w + x);
      if (lab[o] >= 70) bs.push(lab[o + 2]);
    }
  if (!ring3 || bs.length < ring * 0.5) return 0;
  bs.sort((a, b) => a - b);
  const median = bs[Math.floor(bs.length / 2)];
  return Math.min(0, PAPER_B - median);
}

/** The last few pictures worked out, so finding shades and then sorting pixels reads the chart once. */
const labKept = new WeakMap<object, Map<string, LabPicture>>();

export function labOf(px: ChartPixels, box: Box): LabPicture {
  const key = box.join(",");
  const kept = labKept.get(px.rgba)?.get(key);
  if (kept) return kept;
  const made = workOutLab(px, box);
  const m = labKept.get(px.rgba) ?? new Map<string, LabPicture>();
  m.set(key, made);
  if (m.size > 4) m.delete(m.keys().next().value as string);
  labKept.set(px.rgba, m);
  return made;
}

function workOutLab(px: ChartPixels, box: Box): LabPicture {
  const [x0, y0, x1, y1] = box;
  const w = x1 - x0;
  const h = y1 - y0;
  const { rgba, width: W, height: H } = px;
  // Each pixel's own Lab, with a one-pixel border round the box (clamped at the picture's edge).
  const bw = w + 2;
  const bh = h + 2;
  const raw = new Float32Array(bw * bh * 3);
  for (let y = 0; y < bh; y++) {
    const yy = Math.max(0, Math.min(H - 1, y0 + y - 1));
    for (let x = 0; x < bw; x++) {
      const xx = Math.max(0, Math.min(W - 1, x0 + x - 1));
      const i = 4 * (yy * W + xx);
      const a = rgba[i + 3] / 255;
      const l = toLab(rgba[i] * a + 255 * (1 - a), rgba[i + 1] * a + 255 * (1 - a), rgba[i + 2] * a + 255 * (1 - a));
      const o = 3 * (y * bw + x);
      raw[o] = l[0];
      raw[o + 1] = l[1];
      raw[o + 2] = l[2];
    }
  }
  const lab = new Float32Array(w * h * 3);
  const flat = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let L = 0;
      let A = 0;
      let B = 0;
      for (let dy = 0; dy < 3; dy++)
        for (let dx = 0; dx < 3; dx++) {
          const o = 3 * ((y + dy) * bw + x + dx);
          L += raw[o];
          A += raw[o + 1];
          B += raw[o + 2];
        }
      L /= 9;
      A /= 9;
      B /= 9;
      let spread = 0;
      for (let dy = 0; dy < 3; dy++)
        for (let dx = 0; dx < 3; dx++) {
          const o = 3 * ((y + dy) * bw + x + dx);
          const dl = raw[o] - L;
          const da = raw[o + 1] - A;
          const db = raw[o + 2] - B;
          spread = Math.max(spread, dl * dl + da * da + db * db);
        }
      const o = 3 * (y * w + x);
      lab[o] = L;
      lab[o + 1] = A;
      lab[o + 2] = B;
      flat[y * w + x] = spread < FLAT * FLAT ? 1 : 0;
    }
  }
  const shift = paperShift(lab, w, h);
  if (shift) for (let i = 2; i < lab.length; i += 3) lab[i] += shift;
  return { w, h, lab, flat, shift };
}

function labToRgb([L, a, bb]: Lab): Rgb {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - bb / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const x = inv(fx) * 0.95047;
  const y = inv(fy);
  const z = inv(fz) * 1.08883;
  const R = 3.2406 * x - 1.5372 * y - 0.4986 * z;
  const G = -0.9689 * x + 1.8758 * y + 0.0415 * z;
  const B = 0.0557 * x - 0.204 * y + 1.057 * z;
  const g = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
  return [g(R), g(G), g(B)];
}

/** A small seeded random number source (mulberry32), so shades come out the same every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function kMeans(points: Lab[], k: number, rand: () => number): { centres: Lab[]; counts: number[] } {
  // k-means++ seeding.
  const centres: Lab[] = [points[Math.floor(rand() * points.length)]];
  const near = points.map((p) => deltaE(p, centres[0]) ** 2);
  while (centres.length < k) {
    const total = near.reduce((s, d) => s + d, 0);
    if (total <= 0) break;
    let r = rand() * total;
    let pick = 0;
    for (; pick < points.length - 1; pick++) {
      r -= near[pick];
      if (r <= 0) break;
    }
    const c = points[pick];
    centres.push(c);
    for (let i = 0; i < points.length; i++) near[i] = Math.min(near[i], deltaE(points[i], c) ** 2);
  }
  const who = new Int32Array(points.length);
  let counts: number[] = [];
  for (let round = 0; round < 30; round++) {
    let moved = 0;
    for (let i = 0; i < points.length; i++) {
      let best = 0;
      let bestD = Infinity;
      const p = points[i];
      for (let c = 0; c < centres.length; c++) {
        const q = centres[c];
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (who[i] !== best) moved++;
      who[i] = best;
    }
    const sums = centres.map((): Lab => [0, 0, 0]);
    counts = centres.map(() => 0);
    for (let i = 0; i < points.length; i++) {
      const s = sums[who[i]];
      s[0] += points[i][0];
      s[1] += points[i][1];
      s[2] += points[i][2];
      counts[who[i]]++;
    }
    for (let c = 0; c < centres.length; c++) if (counts[c]) centres[c] = [sums[c][0] / counts[c], sums[c][1] / counts[c], sums[c][2] / counts[c]];
    if (round > 0 && moved === 0) break;
  }
  return { centres, counts };
}

/** The chart's blue shades in the box, palest first (see the file's note). */
export function findTints(px: ChartPixels, box?: Box | null, seed = 1): Tint[] {
  const b = clampBox(box, px);
  const { w, h, lab, flat, shift } = labOf(px, b);
  const blue: Lab[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!flat[i]) continue;
    const l: Lab = [lab[3 * i], lab[3 * i + 1], lab[3 * i + 2]];
    if (isBluish(l) && l[0] >= INK_L - 10) blue.push(l);
  }
  if (blue.length < 20) return [];
  const rand = seeded(seed);
  // An even sample of the blue pixels (every n-th), so big charts stay quick.
  const step = Math.max(1, Math.floor(blue.length / SAMPLES));
  const sample = blue.filter((_, i) => i % step === 0);
  let { centres, counts } = kMeans(sample, Math.min(MOST_TINTS, sample.length), rand);
  // Merge shades nearer than SAME_SHADE (weighted by how many pixels each has), nearest pair first.
  let merged = true;
  while (merged) {
    merged = false;
    let bi = -1;
    let bj = -1;
    let bd = SAME_SHADE;
    for (let i = 0; i < centres.length; i++)
      for (let j = i + 1; j < centres.length; j++) {
        const d = deltaE(centres[i], centres[j]);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    if (bi >= 0) {
      const n = counts[bi] + counts[bj];
      const c: Lab = [0, 1, 2].map((k) => (centres[bi][k] * counts[bi] + centres[bj][k] * counts[bj]) / (n || 1)) as Lab;
      centres = centres.filter((_, k) => k !== bj).map((x, k) => (k === bi ? c : x));
      counts = counts.filter((_, k) => k !== bj).map((x, k) => (k === bi ? n : x));
      merged = true;
    }
  }
  const total = counts.reduce((s, n) => s + n, 0) || 1;
  return centres
    // Shown in the chart's own colours (the paper's yellow put back).
    .map((c, i) => ({ lab: c.map((v) => Math.round(v * 10) / 10) as Lab, rgb: labToRgb([c[0], c[1], c[2] - shift]), share: counts[i] / total }))
    .filter((t) => t.share >= LEAST_SHARE)
    .sort((a, b2) => b2.lab[0] - a.lab[0]);
}

/** A shade picked on the chart by hand (its RGB), in the same terms as `findTints`' for that box (`shift`: `labOf(…).shift`). */
export function tintFromRgb(rgb: Rgb, shift = 0): Tint {
  const l = toLab(...rgb);
  return { lab: [l[0], l[1], l[2] + shift], rgb, share: 0 };
}

export interface Classified {
  w: number;
  h: number;
  /** Per pixel: the shade's index, or −1 for land. */
  cls: Int16Array;
  /** Pixels that were ink or unmatched blue before filling. */
  filled: number;
}

/** Each pixel of the box as a shade or land, ink and unmatched blue filled from their nearest neighbours. */
export function classifyChart(px: ChartPixels, box: Box | null | undefined, tints: Lab[], tolerance = USUAL_TOLERANCE): Classified {
  const b = clampBox(box, px);
  const { w, h, lab } = labOf(px, b);
  const cls = new Int16Array(w * h);
  let unknown = 0;
  for (let i = 0; i < w * h; i++) {
    const l: Lab = [lab[3 * i], lab[3 * i + 1], lab[3 * i + 2]];
    let best = -1;
    let bestD = tolerance;
    for (let k = 0; k < tints.length; k++) {
      const d = deltaE(l, tints[k]);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) cls[i] = best;
    else if (isLand(l)) cls[i] = LAND;
    else {
      cls[i] = UNKNOWN;
      unknown++;
    }
  }
  fillUnknown(cls, w, h);
  return { w, h, cls, filled: unknown };
}

/** Every UNKNOWN cell takes the class of the nearest known cell (breadth-first, 8 neighbours). */
export function fillUnknown(cls: Int16Array, w: number, h: number) {
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < w * h; i++) if (cls[i] !== UNKNOWN) queue[tail++] = i;
  if (tail === 0) {
    cls.fill(LAND);
    return;
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if ((dx || dy) && xx >= 0 && xx < w) {
          const j = yy * w + xx;
          if (cls[j] === UNKNOWN) {
            cls[j] = cls[i];
            queue[tail++] = j;
          }
        }
      }
    }
  }
}

/** Connected stretches (4 neighbours) of cells where `on` is 1: an id per cell (−1 off) and each stretch's size. */
export function components(on: Uint8Array, w: number, h: number): { id: Int32Array; sizes: number[] } {
  const id = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || id[s] >= 0) continue;
    const c = sizes.length;
    let n = 0;
    id[s] = c;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of nb) {
        if (j >= 0 && j < w * h && on[j] && id[j] < 0) {
          id[j] = c;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  return { id, sizes };
}

/** Patches of the mask smaller than `least` cells taken away, and holes in it smaller than that filled. */
export function cleaned(mask: Uint8Array, w: number, h: number, least: number): Uint8Array {
  const out = mask.slice();
  if (least <= 1) return out;
  const on = components(out, w, h);
  for (let i = 0; i < w * h; i++) if (out[i] && on.sizes[on.id[i]] < least) out[i] = 0;
  const holes = out.map((v) => (v ? 0 : 1)) as Uint8Array;
  const off = components(holes, w, h);
  // A gap touching the box's edge is outside, never a pinhole.
  const edge = new Set<number>();
  for (let x = 0; x < w; x++) {
    if (holes[x]) edge.add(off.id[x]);
    if (holes[(h - 1) * w + x]) edge.add(off.id[(h - 1) * w + x]);
  }
  for (let y = 0; y < h; y++) {
    if (holes[y * w]) edge.add(off.id[y * w]);
    if (holes[y * w + w - 1]) edge.add(off.id[y * w + w - 1]);
  }
  for (let i = 0; i < w * h; i++) if (holes[i] && !edge.has(off.id[i]) && off.sizes[off.id[i]] < least) out[i] = 1;
  return out;
}

export interface DepthOptions {
  /** The depth each shade stands for (the shallow end of its band, as on the chart's key), one per shade. */
  depths: number[];
  /** Millimetres across the box's longer side. */
  size: number;
  /** Patches and pinholes under this many pixels are cleaned out. */
  specks?: number;
  /** Only the biggest stretch of water (the loch) — not other lochs or lochans in the box. Default yes. */
  biggestOnly?: boolean;
  /** How far (pixels) a straightened line may stray from the staircase. */
  tolerance?: number;
  /** Curves instead of straight lines. Default yes. */
  smooth?: boolean;
}

export interface DepthBand {
  /** The shallowest depth in this band (all water at least this deep is inside its outlines). */
  depth: number;
  /** Closed outlines in mm (y up): the outside and any islands (holes), as curves. */
  loops: Segment[][];
  /** The same outlines as straightened polygons (mm, y up), outsides anticlockwise and holes clockwise. */
  rings: Pt[][];
  /** Area of water at least this deep, mm². */
  area: number;
}

export interface Depths {
  bands: DepthBand[];
  /** Size of the box in mm. */
  width: number;
  height: number;
  warnings: string[];
}

/** Depth bands traced from a classified chart (see the file's note). */
export function traceDepths(c: Classified, opts: DepthOptions): Depths {
  const { w, h, cls } = c;
  const warnings: string[] = [];
  const mmPerPx = opts.size / Math.max(w, h);
  const least = Math.max(1, Math.round(opts.specks ?? Math.max(16, (w * h) / 40000)));
  const tol = opts.tolerance ?? 0.8;
  const levels = [...new Set(opts.depths.filter((d) => Number.isFinite(d)))].sort((a, b) => a - b);
  if (!levels.length) return { bands: [], width: w * mmPerPx, height: h * mmPerPx, warnings: ["Give each shade a depth."] };
  const depthOf = (k: number) => (k >= 0 && k < opts.depths.length && Number.isFinite(opts.depths[k]) ? opts.depths[k] : NaN);
  let water: Uint8Array = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) water[i] = cls[i] >= 0 && !Number.isNaN(depthOf(cls[i])) ? 1 : 0;
  water = cleaned(water, w, h, least);
  if (opts.biggestOnly !== false) {
    const comp = components(water, w, h);
    if (comp.sizes.length > 1) {
      const big = comp.sizes.indexOf(Math.max(...comp.sizes));
      for (let i = 0; i < w * h; i++) if (water[i] && comp.id[i] !== big) water[i] = 0;
    }
  }
  let touchesEdge = false;
  for (let x = 0; x < w && !touchesEdge; x++) touchesEdge = !!(water[x] || water[(h - 1) * w + x]);
  for (let y = 0; y < h && !touchesEdge; y++) touchesEdge = !!(water[y * w] || water[y * w + w - 1]);
  if (touchesEdge) warnings.push("The water reaches the edge of the box: draw the box a little bigger, round the whole loch.");

  const bands: DepthBand[] = [];
  let prev: Uint8Array = water;
  for (const depth of levels) {
    let mask: Uint8Array = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = prev[i] && cls[i] >= 0 && depthOf(cls[i]) >= depth ? 1 : 0;
    if (depth === levels[0]) mask = water.slice();
    mask = cleaned(mask, w, h, least);
    for (let i = 0; i < w * h; i++) mask[i] &= prev[i];
    let count = 0;
    for (let i = 0; i < w * h; i++) count += mask[i];
    if (!count) {
      warnings.push(`No water was found at ${depth} or deeper once small patches were cleaned out.`);
      break;
    }
    const raw = traceBitmap({ width: w, height: h, bits: mask });
    const loops: Segment[][] = [];
    const rings: Pt[][] = [];
    for (const loop of raw) {
      if (Math.abs(loopArea(loop)) < least) continue;
      const simple = simplifyLoop(loop, tol);
      if (simple.length < 3) continue;
      // To mm, y up, walked backwards: the tracer keeps the water on its right (y down), which flipped is clockwise round
      // outsides — so reversed, outsides go anticlockwise and holes clockwise.
      const mm = simple.map(([x, y]): Pt => [x * mmPerPx, (h - y) * mmPerPx]).reverse();
      rings.push(mm);
      loops.push(opts.smooth === false ? mm.map((p, i): Segment => ({ kind: "line", from: p, to: mm[(i + 1) % mm.length] })) : smoothLoop(mm));
    }
    const area = rings.reduce((s, r) => s + loopArea(r), 0);
    bands.push({ depth, loops, rings, area });
    prev = mask;
  }
  return { bands, width: w * mmPerPx, height: h * mmPerPx, warnings };
}

/** Usual starting depths for n shades (feet, as most of the survey's keys go): 0, 25, 50, 100, 150, 200, then by 100. */
export function usualDepths(n: number): number[] {
  const steps = [0, 25, 50, 100, 150, 200];
  return Array.from({ length: n }, (_, i) => (i < steps.length ? steps[i] : 200 + 100 * (i - steps.length + 1)));
}
