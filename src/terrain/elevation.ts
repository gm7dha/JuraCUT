/**
 * Ground heights for an area of the OS grid (pure apart from the tile loader handed in): the free "Terrain Tiles" on
 * Amazon's open data (Mapzen's terrarium format — heights coded into a picture's colours, ~20–30 m apart in Britain,
 * from OS Terrain 50 / SRTM), read into a regular grid of heights in metres, square to the OS grid so it lines up with
 * an OS map.
 */
import { gridToLatLon, type GridPoint } from "./osGrid";

/** Where the tiles come from; {z}/{x}/{y} filled in. Served with CORS, so a web page may read them. */
export const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
/** The zoom level read: about 20 m a pixel in Scotland — as fine as the data itself is. */
export const TILE_ZOOM = 12;
/** The most tiles fetched for one area (each is 256 × 256 pixels, ~70 kB). */
export const MAX_TILES = 64;

/** One tile's pixels, RGBA as a canvas gives them. */
export interface TilePixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export type TileLoader = (z: number, x: number, y: number) => Promise<TilePixels>;

/** A height (m) from a terrarium pixel's colour. */
export const terrariumHeight = (r: number, g: number, b: number): number => r * 256 + g + b / 256 - 32768;

/** Latitude/longitude → world pixel position at a zoom (Web Mercator, 256-pixel tiles). */
export function worldPixel(lat: number, lon: number, z: number): [number, number] {
  const size = 256 * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

/** Heights on a regular grid square to the OS grid: node (i, j) is at e0 + i·spacing, n0 + j·spacing. */
export interface HeightGrid {
  e0: number;
  n0: number;
  spacing: number;
  nx: number;
  ny: number;
  /** Row by row from the south: h[j * nx + i]. */
  h: Float32Array;
}

/** The height at a grid position, smoothly between nodes (clamped to the grid's edge). */
export function heightAt(g: HeightGrid, e: number, n: number): number {
  const fx = Math.min(Math.max((e - g.e0) / g.spacing, 0), g.nx - 1);
  const fy = Math.min(Math.max((n - g.n0) / g.spacing, 0), g.ny - 1);
  const i = Math.min(Math.floor(fx), g.nx - 2);
  const j = Math.min(Math.floor(fy), g.ny - 2);
  const [tx, ty] = [fx - Math.max(i, 0), fy - Math.max(j, 0)];
  if (g.nx < 2 || g.ny < 2) return g.h[0] ?? 0;
  const at = (a: number, b: number) => g.h[b * g.nx + a];
  return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty;
}

/** Lowest and highest height in the grid. */
export function heightRange(g: HeightGrid): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of g.h) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** The tiles an area needs: [x, y] at TILE_ZOOM. */
export function tilesFor(sw: GridPoint, width: number, height: number, z = TILE_ZOOM): [number, number][] {
  const corners = [
    [sw.e, sw.n],
    [sw.e + width, sw.n],
    [sw.e, sw.n + height],
    [sw.e + width, sw.n + height],
  ].map(([e, n]) => {
    const ll = gridToLatLon({ e, n });
    return worldPixel(ll.lat, ll.lon, z);
  });
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  // One pixel of room all round, for the smooth sampling at the very edge.
  const [x0, x1] = [Math.floor((Math.min(...xs) - 1) / 256), Math.floor((Math.max(...xs) + 1) / 256)];
  const [y0, y1] = [Math.floor((Math.min(...ys) - 1) / 256), Math.floor((Math.max(...ys) + 1) / 256)];
  const out: [number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]);
  return out;
}

/** The most detailed zoom (≤ TILE_ZOOM) at which an area needs at most MAX_TILES tiles — for big areas (islands). */
export function zoomFor(sw: GridPoint, width: number, height: number): number {
  for (let z = TILE_ZOOM; z > 3; z--) if (tilesFor(sw, width, height, z).length <= MAX_TILES) return z;
  return 3;
}

/**
 * What's wrong with an area (plain English), before anything is fetched. `most` is the widest allowed (m); `z` the
 * zoom its heights are read at.
 */
export function areaProblem(sw: GridPoint | null, width: number, height: number, most = 40000, z = TILE_ZOOM): string | null {
  if (!sw) return "That isn't a grid reference I can read — try one like NN 166 712.";
  if (!(width >= 200 && height >= 200)) return "The area must be at least 200 m across.";
  if (width > most || height > most) return `The area can be at most ${Math.round(most / 1000)} km across.`;
  if (sw.e < 0 || sw.n < 0 || sw.e + width > 700000 || sw.n + height > 1300000) return "That area runs off the OS grid.";
  const n = tilesFor(sw, width, height, z).length;
  if (n > MAX_TILES) return `That area needs ${n} map tiles of height data — make it smaller (at most ${MAX_TILES}).`;
  return null;
}

/**
 * Read the heights of an area (`sw` = its south-west corner, `width` east × `height` north, metres) into a grid
 * `spacing` metres apart (default: about the data's own spacing). Tiles come from `load`.
 */
export async function readHeights(load: TileLoader, sw: GridPoint, width: number, height: number, spacing?: number, z = TILE_ZOOM, opts?: FullReadOptions): Promise<HeightGrid> {
  const step = spacing ?? Math.max(10, Math.min(width, height) / 400);
  const nx = Math.max(2, Math.ceil(width / step) + 1);
  const ny = Math.max(2, Math.ceil(height / step) + 1);
  // Each tile's heights: its own colours (as before), or — reading in full detail, hundreds of tiles — kept small as
  // decimetres (Int16, half the memory) as soon as it arrives, so the pictures themselves aren't all held at once.
  const tiles = new Map<string, TilePixels | Int16Array>();
  const list = tilesFor(sw, width + step, height + step, z);
  const take = async ([x, y]: [number, number]) => {
    const t = await load(z, x, y);
    if (!opts) {
      tiles.set(`${x}/${y}`, t);
      return;
    }
    const dm = new Int16Array(256 * 256);
    for (let iy = 0; iy < 256; iy++)
      for (let ix = 0; ix < 256; ix++) {
        const k = (Math.min(iy, t.height - 1) * t.width + Math.min(ix, t.width - 1)) * 4;
        dm[iy * 256 + ix] = Math.max(-32767, Math.min(32767, Math.round(terrariumHeight(t.data[k], t.data[k + 1], t.data[k + 2]) * 10)));
      }
    tiles.set(`${x}/${y}`, dm);
    opts.progress?.(tiles.size, list.length);
  };
  if (!opts) await Promise.all(list.map(take));
  else {
    // A few at a time: the height server and the browser both cope better than with hundreds at once.
    let next = 0;
    const worker = async () => {
      while (next < list.length) await take(list[next++]);
    };
    await Promise.all(Array.from({ length: Math.max(1, opts.atOnce ?? 8) }, worker));
  }
  const pixel = (px: number, py: number): number => {
    const tx = Math.floor(px / 256);
    const ty = Math.floor(py / 256);
    const t = tiles.get(`${tx}/${ty}`);
    if (!t) return 0;
    if (t instanceof Int16Array) {
      const ix = Math.min(Math.max(Math.floor(px - tx * 256), 0), 255);
      const iy = Math.min(Math.max(Math.floor(py - ty * 256), 0), 255);
      return t[iy * 256 + ix] / 10;
    }
    const ix = Math.min(Math.max(Math.floor(px - tx * 256), 0), t.width - 1);
    const iy = Math.min(Math.max(Math.floor(py - ty * 256), 0), t.height - 1);
    const k = (iy * t.width + ix) * 4;
    return terrariumHeight(t.data[k], t.data[k + 1], t.data[k + 2]);
  };
  // Square cells, `step` apart, covering the whole area (the last row/column may reach a little past it).
  const sx = step;
  const sy = step;
  const h = new Float32Array(nx * ny);
  // Where each grid point falls on the tiles: worked out exactly at every point, or — in full detail, millions of
  // points — exactly every STRIDE points and in between by straight lines (the map projection is so smooth over a few
  // hundred metres that this is the same to well under a millimetre on the ground).
  const stride = opts ? FULL_STRIDE : 1;
  const exact = (i: number, j: number): [number, number] => {
    const ll = gridToLatLon({ e: sw.e + i * sx, n: sw.n + j * sy });
    return worldPixel(ll.lat, ll.lon, z);
  };
  const cols = Math.ceil((nx - 1) / stride) + 1;
  let lower: [number, number][] | null = null;
  let upper: [number, number][] | null = null;
  let lowerRow = -1;
  for (let j = 0; j < ny; j++) {
    let wxy: (i: number) => [number, number];
    if (stride === 1) wxy = (i) => exact(i, j);
    else {
      const r0 = Math.floor(j / stride) * stride;
      const r1 = Math.min(r0 + stride, (Math.ceil((ny - 1) / stride)) * stride);
      if (lowerRow !== r0) {
        lower = Array.from({ length: cols }, (_, c) => exact(c * stride, r0));
        upper = r1 > r0 ? Array.from({ length: cols }, (_, c) => exact(c * stride, r1)) : lower;
        lowerRow = r0;
      }
      const ty = r1 > r0 ? (j - r0) / (r1 - r0) : 0;
      wxy = (i) => {
        const c = Math.floor(i / stride);
        const c1 = Math.min(c + 1, cols - 1);
        const tx = c1 > c ? (i - c * stride) / stride : 0;
        const [a, b, d, e] = [lower![c], lower![c1], upper![c], upper![c1]];
        return [
          (a[0] * (1 - tx) + b[0] * tx) * (1 - ty) + (d[0] * (1 - tx) + e[0] * tx) * ty,
          (a[1] * (1 - tx) + b[1] * tx) * (1 - ty) + (d[1] * (1 - tx) + e[1] * tx) * ty,
        ];
      };
    }
    for (let i = 0; i < nx; i++) {
      // Pixel centres are at +0.5: sample smoothly between the four nearest.
      const [wx, wy] = wxy(i);
      const [fx, fy] = [wx - 0.5, wy - 0.5];
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
      const [ax, ay] = [fx - x0, fy - y0];
      const v = (pixel(x0, y0) * (1 - ax) + pixel(x0 + 1, y0) * ax) * (1 - ay) + (pixel(x0, y0 + 1) * (1 - ax) + pixel(x0 + 1, y0 + 1) * ax) * ay;
      // The sea is coded as depths: a puzzle's base is the shore.
      h[j * nx + i] = Math.max(v, 0);
    }
  }
  return { e0: sw.e, n0: sw.n, spacing: step, nx, ny, h };
}

/** Reading heights in full detail (`readHeights`' last argument): a few tiles at a time, kept small, with progress. */
export interface FullReadOptions {
  /** How many tiles are fetched at once (default 8). */
  atOnce?: number;
  progress?: (done: number, total: number) => void;
}

/** In full detail, grid points worked out exactly this often (and in between by straight lines). */
export const FULL_STRIDE = 16;
/** The finest the height tiles go (≈ 21 m a pixel in Scotland) — finer zooms add nothing in Britain. */
export const FULL_ZOOM = 12;
/** A big area's longer side in full detail is this many grid steps (≈ 30 m for Skye). */
export const FULL_CELLS = 3000;
/** The most tiles read for an area in full detail. */
export const MOST_FULL_TILES = 900;

/** Metres a tile pixel covers at zoom z and latitude lat. */
export function pixelMetres(z: number, lat: number): number {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
}

/**
 * Full detail for an area: the grid spacing (m) — the height data's own (≈ 21 m), or for big areas the area's longer
 * side / FULL_CELLS — and the coarsest zoom whose pixels are no bigger than that spacing (at most FULL_ZOOM, within
 * MOST_FULL_TILES tiles). So every grid point reads a real height pixel, and no more tiles are fetched than are used.
 */
export function fullDetail(sw: GridPoint, width: number, height: number): { spacing: number; zoom: number; tiles: number } {
  const lat = gridToLatLon({ e: sw.e + width / 2, n: sw.n + height / 2 }).lat;
  // Finer than the data itself would only fill memory; a big area's longer side in FULL_CELLS steps.
  const spacing = Math.max(pixelMetres(FULL_ZOOM, lat), Math.max(width, height) / FULL_CELLS);
  let zoom = FULL_ZOOM;
  for (let z = 3; z <= FULL_ZOOM; z++)
    if (pixelMetres(z, lat) <= spacing * 1.05) {
      zoom = z;
      break;
    }
  while (zoom > 3 && tilesFor(sw, width, height, zoom).length > MOST_FULL_TILES) zoom--;
  return { spacing, zoom, tiles: tilesFor(sw, width, height, zoom).length };
}

/** A grid made from a height function — for tests and previews. */
export function gridFrom(sw: GridPoint, width: number, height: number, spacing: number, f: (e: number, n: number) => number): HeightGrid {
  const nx = Math.ceil(width / spacing) + 1;
  const ny = Math.ceil(height / spacing) + 1;
  const h = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = f(sw.e + i * spacing, sw.n + j * spacing);
  return { e0: sw.e, n0: sw.n, spacing, nx, ny, h };
}
