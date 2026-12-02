/**
 * The separate islands in an area (pure): each piece of land after the usual rules, with a key that stays the same as
 * the settings change (its highest point, to the nearest 100 m), its size, and its name when the map names it — so
 * the island windows can list them and leave out the ones that aren't wanted.
 */
import { stretches } from "./islandLand";

/** A named island or islet's point on the OS grid (m). */
export interface NamedPoint {
  name: string;
  e: number;
  n: number;
  /** "island", "islet" or "peak". */
  place: string;
  /** A peak's height (m), when known. */
  ele?: number;
}

export interface IslandInfo {
  key: string;
  name: string | null;
  /** Its area (km²) and highest point (OS grid m, and its height). */
  km2: number;
  e: number;
  n: number;
  high: number;
  /** The biggest piece of land in the area. */
  main: boolean;
}

/** A name's point this far (m) off an island's land still names it (points are often put just off a small one's shore). */
const NAME_REACH = 400;

export const islandKey = (e: number, n: number) => `${Math.round(e / 100)},${Math.round(n / 100)}`;

/** Every separate piece of land (`ids`: each cell's piece, −1 for sea), biggest first in `islands` order of ids. */
export function listIslands(isLand: Uint8Array, nx: number, ny: number, heightOf: (c: number) => number, sw: { e: number; n: number }, cellM: number, names: NamedPoint[] = []): { ids: Int32Array; islands: IslandInfo[] } {
  const { id, count } = stretches(nx, ny, (c) => isLand[c] === 1);
  const cells = new Array<number>(count).fill(0);
  const top = new Array<number>(count).fill(-1);
  for (let c = 0; c < nx * ny; c++) {
    const m = id[c];
    if (m < 0) continue;
    cells[m]++;
    if (top[m] < 0 || heightOf(c) > heightOf(top[m])) top[m] = c;
  }
  let biggest = 0;
  for (let m = 1; m < count; m++) if (cells[m] > cells[biggest]) biggest = m;
  const islands: IslandInfo[] = cells.map((n, m) => {
    const c = top[m];
    const [i, j] = [c % nx, Math.floor(c / nx)];
    const e = sw.e + (i + 0.5) * cellM;
    const nn = sw.n + (j + 0.5) * cellM;
    return { key: islandKey(e, nn), name: null, km2: (n * cellM * cellM) / 1e6, e, n: nn, high: Math.round(heightOf(c)), main: m === biggest };
  });
  // Names: the piece of land under the name's point, or the nearest within NAME_REACH; an island's name beats an islet's.
  const r = Math.ceil(NAME_REACH / cellM);
  const kind = new Array<string>(count).fill("");
  for (const p of names) {
    if (p.place === "peak") continue;
    const [i0, j0] = [Math.floor((p.e - sw.e) / cellM), Math.floor((p.n - sw.n) / cellM)];
    let best = -1;
    let bd = Infinity;
    for (let j = Math.max(0, j0 - r); j <= Math.min(ny - 1, j0 + r); j++)
      for (let i = Math.max(0, i0 - r); i <= Math.min(nx - 1, i0 + r); i++) {
        const m = id[j * nx + i];
        if (m < 0) continue;
        const d = (i - i0) ** 2 + (j - j0) ** 2;
        if (d < bd && d <= r * r) [bd, best] = [d, m];
      }
    if (best < 0) continue;
    const isle = islands[best];
    if (!isle.name || (kind[best] !== "island" && p.place === "island")) {
      isle.name = p.name;
      kind[best] = p.place;
    }
  }
  return { ids: id, islands };
}

/** Takes the islands whose keys are in `leave` out of the land (`isLand` changed in place); how many went. */
export function leaveOutIslands(isLand: Uint8Array, ids: Int32Array, islands: IslandInfo[], leave: readonly string[] | undefined): number {
  if (!leave?.length) return 0;
  const set = new Set(leave);
  const gone = islands.map((x) => set.has(x.key));
  if (gone.every(Boolean)) return 0;
  for (let c = 0; c < ids.length; c++) if (ids[c] >= 0 && gone[ids[c]]) isLand[c] = 0;
  return gone.filter(Boolean).length;
}

const WAYS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** What an island is called in the list: its name, else where it lies from the main island ("Islet 3 km south-east"). */
export function islandLabel(x: IslandInfo, main: IslandInfo | undefined): string {
  if (x.name) return x.name;
  if (x.main || !main) return "The main island";
  const [dx, dy] = [x.e - main.e, x.n - main.n];
  const km = Math.hypot(dx, dy) / 1000;
  const way = WAYS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
  return `${x.km2 < 0.1 ? "Islet" : "Island"} ${km < 1 ? "under 1 km" : `${Math.round(km)} km`} ${way}`;
}
