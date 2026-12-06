/**
 * The map's details for Contour etch (pure): what OpenStreetMap has in an area — roads by type, tracks, paths (and
 * which climb hills), railways, rivers, streams and canals, lochs, reservoirs and ponds, woods, buildings, and the
 * names of hills (with heights), towns, villages, farms, water and woods — read from OpenStreetMap's XML (an Overpass
 * answer, or a file saved with openstreetmap.org's Export button) and moved onto the OS grid (metres east/north).
 * The reading follows JuraCAD's osm.ts; the kinds are finer, as each can be etched or left off on its own.
 */
import { gridToLatLon, latLonToGrid, type GridPoint, type LatLon } from "./osGrid";

export type XY = [number, number];

/** Roads by class, biggest first (links go with their road). */
export const ROAD_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "residential", "service"] as const;
export type RoadClass = (typeof ROAD_CLASSES)[number];
export type EtchLineKind = RoadClass | "track" | "path" | "rail" | "river" | "canal" | "stream";
export type WaterKind = "loch" | "reservoir" | "pond" | "river";
export type EtchAreaKind = "water" | "wood" | "building";
export type PlaceKind = "city" | "town" | "village" | "hamlet" | "farm" | "locality";
export type EtchPointKind = "peak" | "place" | "hut";

export interface EtchMapLine {
  /** The map's own id for the way ("w123"), so one picked off by hand stays off. */
  id: string;
  kind: EtchLineKind;
  name?: string;
  /** A road's number (A841…). */
  ref?: string;
  /** On a walking route, or graded as a mountain path. */
  hike?: true;
  pts: XY[];
}

export interface EtchMapArea {
  id: string;
  kind: EtchAreaKind;
  water?: WaterKind;
  name?: string;
  /** The outline first, then any holes. */
  rings: XY[][];
}

export interface EtchMapPoint {
  kind: EtchPointKind;
  place?: PlaceKind;
  name: string;
  /** A hill's height (m), when the map gives one. */
  ele?: number;
  /** Well known: has a Wikipedia/Wikidata entry, or (hills) is a Munro, Corbett, Graham, Donald or Marilyn. */
  notable?: boolean;
  /** How many live there, when the map says. */
  population?: number;
  at: XY;
}

const HILL_LISTS = ["munro", "corbett", "graham", "donald", "marilyn", "hump", "wainwright", "hewitt", "nuttall"];

/** Whether a hill or place is well known (`EtchMapPoint.notable`). */
function isNotable(tags: Record<string, string>): boolean {
  if (tags.wikipedia || tags.wikidata) return true;
  return HILL_LISTS.some((k) => tags[k] === "yes");
}

function populationOf(tags: Record<string, string>): number | undefined {
  const n = Number.parseInt((tags.population ?? "").replace(/[,\s]/g, ""), 10);
  return Number.isFinite(n) && n > 0 && n < 1e8 ? n : undefined;
}

/** Everything on the OS grid (metres). */
export interface EtchMap {
  lines: EtchMapLine[];
  areas: EtchMapArea[];
  points: EtchMapPoint[];
  /** Nodes read (to tell an empty answer from a file with nothing useful). */
  nodes: number;
}

export const NO_MAP: EtchMap = { lines: [], areas: [], points: [], nodes: 0 };

/** A plain-English problem with the map. */
export class EtchMapError extends Error {}

/** At most this much text is read. */
export const MOST_MAP_BYTES = 80_000_000;
/** The map is fetched in square tiles this wide (m), so each answer stays small enough for the map service. */
export const MAP_TILE = 20_000;
/** Areas needing more tiles than this are too big to fetch every detail for (Scotland is; Lewis and Harris isn't). */
export const MOST_TILES = 42;
/** Fetched tiles are kept in the browser this long. */
export const MAP_KEEP_DAYS = 30;

type Tags = Record<string, string>;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.includes("&")
    ? s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
        e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e] ?? m,
      )
    : s;

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out[m[1]] = decode(m[2] ?? m[3] ?? "");
  return out;
}

const ROAD_OF: Record<string, RoadClass> = {
  motorway: "motorway",
  motorway_link: "motorway",
  trunk: "trunk",
  trunk_link: "trunk",
  primary: "primary",
  primary_link: "primary",
  secondary: "secondary",
  secondary_link: "secondary",
  tertiary: "tertiary",
  tertiary_link: "tertiary",
  unclassified: "minor",
  road: "minor",
  residential: "residential",
  living_street: "residential",
  service: "service",
};
const PATHS = new Set(["path", "footway", "bridleway", "steps", "cycleway"]);
/** Pavements and crossings drawn as footways: not paths you'd want on a map. */
const PAVEMENTS = new Set(["sidewalk", "crossing", "access_aisle", "traffic_island"]);
const RAILS = new Set(["rail", "narrow_gauge", "light_rail", "preserved", "tram"]);
const STREAMS = new Set(["stream", "brook", "burn", "ditch", "drain"]);
const FLOWING = new Set(["river", "stream", "canal", "ditch", "drain", "wastewater", "rapids", "lock", "moat", "fish_pass", "stream_pool"]);
const PLACES = new Set<string>(["city", "town", "village", "hamlet", "farm", "isolated_dwelling", "locality"]);

function lineKind(t: Tags): EtchLineKind | null {
  const h = t.highway;
  if (h && t.area !== "yes") {
    if (ROAD_OF[h]) return ROAD_OF[h];
    if (h === "track") return "track";
    if (PATHS.has(h)) return PAVEMENTS.has(t.footway ?? "") ? null : "path";
    return null;
  }
  if (t.railway && RAILS.has(t.railway)) return "rail";
  const w = t.waterway;
  if (w === "river") return "river";
  if (w === "canal") return "canal";
  if (w && STREAMS.has(w)) return "stream";
  return null;
}

function areaKind(t: Tags): { kind: EtchAreaKind; water?: WaterKind } | null {
  if (t.natural === "water" || t.landuse === "reservoir" || t.landuse === "basin" || t.waterway === "riverbank" || (t.water && t.natural !== "wetland")) {
    if (t.waterway === "riverbank" || FLOWING.has(t.water ?? "")) return { kind: "water", water: "river" };
    if (t.landuse === "reservoir" || t.water === "reservoir" || t.landuse === "basin" || t.water === "basin") return { kind: "water", water: "reservoir" };
    if (t.water === "pond" || t.water === "lagoon") return { kind: "water", water: "pond" };
    return { kind: "water", water: "loch" };
  }
  if (t.natural === "wood" || t.landuse === "forest") return { kind: "wood" };
  if (t.building && t.building !== "no") return { kind: "building" };
  return null;
}

/** Ways joined end to end into closed rings; leftovers that don't close are dropped. */
function joinRings(ways: string[][]): string[][] {
  const rings: string[][] = [];
  const left = ways.filter((w) => w.length >= 2).map((w) => [...w]);
  while (left.length) {
    let ring = left.pop()!;
    let grew = true;
    while (ring[0] !== ring[ring.length - 1] && grew) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const w = left[i];
        const end = ring[ring.length - 1];
        if (w[0] === end) ring = [...ring, ...w.slice(1)];
        else if (w[w.length - 1] === end) ring = [...ring, ...[...w].reverse().slice(1)];
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

function inside(p: XY, ring: XY[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Read OpenStreetMap XML. Throws an EtchMapError (plain English) when it isn't any. */
export function readEtchMap(text: string): EtchMap {
  if (text.length > MOST_MAP_BYTES) throw new EtchMapError("That map is too big — choose a smaller area (a few kilometres across).");
  if (!/<osm[\s>]/.test(text)) throw new EtchMapError("That doesn't look like an OpenStreetMap file. On openstreetmap.org, press Export and save the .osm file it gives you.");
  const nodes = new Map<string, XY>();
  const ways = new Map<string, { refs: string[]; tags: Tags }>();
  const relations: { members: { type: string; ref: string; role: string }[]; tags: Tags; id: string }[] = [];
  const tagged: { at: XY; tags: Tags }[] = [];
  let open:
    | { kind: "node"; at: XY | null; tags: Tags }
    | { kind: "way"; id: string; refs: string[]; tags: Tags }
    | { kind: "relation"; id: string; members: { type: string; ref: string; role: string }[]; tags: Tags }
    | null = null;
  const toGrid = (p: LatLon): XY => {
    const g = latLonToGrid(p);
    return [g.e, g.n];
  };
  const re = /<(\/?)(node|way|relation|nd|tag|member)\b([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [, closing, name, attrText, selfClosing] = m;
    if (closing) {
      if (open && open.kind === name) {
        if (open.kind === "node" && open.at && Object.keys(open.tags).length) tagged.push({ at: open.at, tags: open.tags });
        if (open.kind === "way") ways.set(open.id, { refs: open.refs, tags: open.tags });
        if (open.kind === "relation") relations.push({ id: open.id, members: open.members, tags: open.tags });
        open = null;
      }
      continue;
    }
    const a = attributes(attrText);
    if (name === "node") {
      const [lat, lon] = [Number(a.lat), Number(a.lon)];
      const at = Number.isFinite(lat) && Number.isFinite(lon) && a.id ? toGrid({ lat, lon }) : null;
      if (at) nodes.set(a.id, at);
      if (!selfClosing) open = { kind: "node", at, tags: {} };
    } else if (name === "way") {
      if (!selfClosing && a.id) open = { kind: "way", id: a.id, refs: [], tags: {} };
    } else if (name === "relation") {
      if (!selfClosing) open = { kind: "relation", id: a.id ?? "", members: [], tags: {} };
    } else if (name === "nd") {
      if (open?.kind === "way" && a.ref) open.refs.push(a.ref);
    } else if (name === "member") {
      if (open?.kind === "relation" && a.ref) open.members.push({ type: a.type ?? "", ref: a.ref, role: a.role ?? "" });
    } else if (name === "tag") {
      if (open && a.k) open.tags[a.k] = a.v ?? "";
    }
  }
  const map: EtchMap = { lines: [], areas: [], points: [], nodes: nodes.size };
  const pointsOf = (refs: string[]) => refs.map((r) => nodes.get(r)).filter((p): p is XY => !!p);
  const onRoute = new Set<string>();
  for (const { members, tags } of relations)
    if (tags.type === "route" && ["hiking", "foot", "walking"].includes(tags.route ?? "")) for (const x of members) if (x.type === "way") onRoute.add(x.ref);
  for (const [id, { refs, tags }] of ways) {
    const kind = lineKind(tags);
    if (kind) {
      const pts = pointsOf(refs);
      if (pts.length >= 2) {
        const line: EtchMapLine = { id: `w${id}`, kind, pts };
        if (tags.name) line.name = tags.name;
        if (tags.ref) line.ref = tags.ref;
        if (onRoute.has(id) || (tags.sac_scale && tags.sac_scale !== "no")) line.hike = true;
        map.lines.push(line);
      }
      continue;
    }
    const area = areaKind(tags);
    if (area && refs.length >= 4 && refs[0] === refs[refs.length - 1]) {
      const ring = pointsOf(refs);
      if (ring.length === refs.length) map.areas.push({ id: `w${id}`, ...area, ...(tags.name ? { name: tags.name } : {}), rings: [ring] });
    }
  }
  for (const { id, members, tags } of relations) {
    if (tags.type !== "multipolygon") continue;
    const area = areaKind(tags);
    if (!area) continue;
    const ringsOf = (role: (r: string) => boolean) =>
      joinRings(members.filter((x) => x.type === "way" && role(x.role)).map((x) => ways.get(x.ref)?.refs ?? []))
        .map(pointsOf)
        .filter((r) => r.length >= 4);
    const outers = ringsOf((r) => r !== "inner");
    const inners = ringsOf((r) => r === "inner");
    outers.forEach((outer, k) => {
      const holes = inners.filter((h) => inside(h[0], outer));
      map.areas.push({ id: `r${id}${k ? `.${k}` : ""}`, ...area, ...(tags.name ? { name: tags.name } : {}), rings: [outer, ...holes] });
    });
  }
  // Towns, villages and hills drawn as an outline rather than a dot: named in the middle (unless a dot of the same name is near).
  const middleOf = (r: XY[]): XY => {
    let [x, y] = [0, 0];
    for (const p of r) {
      x += p[0];
      y += p[1];
    }
    return [x / r.length, y / r.length];
  };
  const asAreas: { at: XY; tags: Tags }[] = [];
  const named = (t: Tags) => !!t.name && (PLACES.has(t.place ?? "") || t.natural === "peak" || t.natural === "hill");
  for (const [, { refs, tags }] of ways) {
    if (!named(tags) || lineKind(tags) || areaKind(tags)) continue;
    const pts = pointsOf(refs);
    if (pts.length >= 3) asAreas.push({ at: middleOf(pts), tags });
  }
  for (const { members, tags } of relations) {
    if (!named(tags)) continue;
    const pts = members.filter((x) => x.type === "way" && x.role !== "inner").flatMap((x) => pointsOf(ways.get(x.ref)?.refs ?? []));
    const centre = members.find((x) => x.type === "node" && (x.role === "label" || x.role === "admin_centre"));
    const at = centre ? nodes.get(centre.ref) : pts.length >= 3 ? middleOf(pts) : undefined;
    if (at) asAreas.push({ at, tags });
  }
  for (const a of asAreas)
    if (!tagged.some((t) => t.tags.name === a.tags.name && Math.hypot(t.at[0] - a.at[0], t.at[1] - a.at[1]) < 3000)) tagged.push(a);
  for (const { at, tags } of tagged) {
    if (!tags.name) continue;
    if (tags.natural === "peak" || tags.natural === "hill" || tags.natural === "volcano") {
      const ele = Number.parseFloat((tags.ele ?? "").replace(",", "."));
      map.points.push({ kind: "peak", name: tags.name, at, ...(Number.isFinite(ele) && ele > 0 && ele < 9000 ? { ele: Math.round(ele) } : {}), ...(isNotable(tags) ? { notable: true } : {}) });
    } else if (PLACES.has(tags.place ?? "")) {
      const p = tags.place === "isolated_dwelling" ? "farm" : (tags.place as PlaceKind);
      const population = populationOf(tags);
      map.points.push({ kind: "place", place: p, name: tags.name, at, ...(isNotable(tags) ? { notable: true } : {}), ...(population ? { population } : {}) });
    } else if (tags.tourism === "alpine_hut" || tags.tourism === "wilderness_hut") {
      map.points.push({ kind: "hut", name: tags.name, at });
    }
  }
  return map;
}

/** The box (degrees) round an area of the OS grid. */
export function latLonBox(sw: GridPoint, width: number, height: number): string {
  const corners = [gridToLatLon(sw), gridToLatLon({ e: sw.e + width, n: sw.n }), gridToLatLon({ e: sw.e, n: sw.n + height }), gridToLatLon({ e: sw.e + width, n: sw.n + height })];
  const r = (x: number) => x.toFixed(4);
  return [Math.min(...corners.map((c) => c.lat)), Math.min(...corners.map((c) => c.lon)), Math.max(...corners.map((c) => c.lat)), Math.max(...corners.map((c) => c.lon))].map(r).join(",");
}

/**
 * The Overpass question for everything Contour etch can use in an area (null when it's too big): roads, tracks and
 * paths, railways, rivers and streams, water, woods, names — and buildings only when asked for (towns have thousands).
 */
export function etchQuery(sw: GridPoint, width: number, height: number, buildings = false): string {
  const box = latLonBox(sw, width, height);
  const parts = [
    `way["highway"](${box});`,
    `way["railway"~"^(rail|narrow_gauge|light_rail|preserved|tram)$"](${box});`,
    `way["waterway"~"^(river|canal|stream|brook|burn|ditch|drain|riverbank)$"](${box});`,
    `way["natural"~"^(water|wood)$"](${box});`,
    `relation["type"="multipolygon"]["natural"~"^(water|wood)$"](${box});`,
    `way["landuse"~"^(reservoir|basin|forest)$"](${box});`,
    `relation["type"="multipolygon"]["landuse"~"^(reservoir|forest)$"](${box});`,
    `node["natural"~"^(peak|hill|volcano)$"]["name"](${box});`,
    `node["place"~"^(city|town|village|hamlet|farm|isolated_dwelling|locality)$"]["name"](${box});`,
    `way["place"~"^(city|town|village|hamlet|farm|isolated_dwelling|locality)$"]["name"](${box});`,
    `relation["place"~"^(city|town|village|hamlet)$"]["name"](${box});`,
    `node["tourism"~"^(alpine_hut|wilderness_hut)$"]["name"](${box});`,
  ];
  if (buildings) parts.push(`way["building"](${box});`);
  return `[out:xml][timeout:150][maxsize:78643200];relation["route"~"^(hiking|foot|walking)$"](${box})->.hr;(${parts.join("")});(._;>;);(._;.hr;);out qt;`;
}

/** What's in a map, in a few words ("214 roads and paths, 38 lochs and rivers, 52 names"). */
export function mapSummary(m: EtchMap): string {
  const roads = m.lines.filter((l) => l.kind !== "river" && l.kind !== "stream" && l.kind !== "canal").length;
  const water = m.lines.length - roads + m.areas.filter((a) => a.kind === "water").length;
  const woods = m.areas.filter((a) => a.kind === "wood").length;
  const bits = [`${roads} roads, tracks and paths`, `${water} rivers, streams and lochs`, `${woods} woods`, `${m.points.length} names`];
  return bits.join(", ");
}

export interface MapTile {
  sw: GridPoint;
  width: number;
  height: number;
  /** Where it is, for keeping it in the browser: the same place always gives the same key. */
  key: string;
}

/**
 * The tiles covering an area, on a fixed 20 km grid (so overlapping areas share tiles and what's kept is used again),
 * or null when it would take more than MOST_TILES.
 */
export function mapTiles(sw: GridPoint, width: number, height: number): MapTile[] | null {
  const i0 = Math.floor(sw.e / MAP_TILE);
  const i1 = Math.ceil((sw.e + width) / MAP_TILE);
  const j0 = Math.floor(sw.n / MAP_TILE);
  const j1 = Math.ceil((sw.n + height) / MAP_TILE);
  if ((i1 - i0) * (j1 - j0) > MOST_TILES) return null;
  const out: MapTile[] = [];
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) out.push({ sw: { e: i * MAP_TILE, n: j * MAP_TILE }, width: MAP_TILE, height: MAP_TILE, key: `${i},${j}` });
  return out;
}

/** Tiles' maps put together: a way or shape fetched with two tiles is kept once (by its map id), names once per place. */
export function mergeMaps(maps: EtchMap[]): EtchMap {
  const lines = new Map<string, EtchMapLine>();
  const areas = new Map<string, EtchMapArea>();
  const points = new Map<string, EtchMapPoint>();
  let nodes = 0;
  for (const m of maps) {
    nodes += m.nodes;
    for (const l of m.lines) if (!lines.has(l.id)) lines.set(l.id, l);
    for (const a of m.areas) if (!areas.has(a.id)) areas.set(a.id, a);
    for (const p of m.points) {
      const k = `${p.kind}|${p.name}|${Math.round(p.at[0] / 50)}|${Math.round(p.at[1] / 50)}`;
      if (!points.has(k)) points.set(k, p);
    }
  }
  return { lines: [...lines.values()], areas: [...areas.values()], points: [...points.values()], nodes };
}

/** A tile's map as text to keep (metres to the nearest half), with when it was fetched. */
export function packMap(m: EtchMap, now: number): string {
  const r = (pts: XY[]) => pts.map(([e, n]) => [Math.round(e * 2) / 2, Math.round(n * 2) / 2]);
  return JSON.stringify({
    v: 1,
    at: now,
    nodes: m.nodes,
    lines: m.lines.map((l) => ({ ...l, pts: r(l.pts) })),
    areas: m.areas.map((a) => ({ ...a, rings: a.rings.map(r) })),
    points: m.points.map((p) => ({ ...p, at: [Math.round(p.at[0]), Math.round(p.at[1])] })),
  });
}

const isXY = (v: unknown): v is XY => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && Number.isFinite(x));
const isPts = (v: unknown): v is XY[] => Array.isArray(v) && v.every(isXY);
const isStr = (v: unknown) => v === undefined || typeof v === "string";

/** A kept tile read back, or null when it's missing, broken or older than MAP_KEEP_DAYS. Every value is checked. */
export function unpackMap(text: unknown, now: number): EtchMap | null {
  if (typeof text !== "string") return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || raw.v !== 1 || typeof raw.at !== "number" || now - raw.at > MAP_KEEP_DAYS * 86400000 || now < raw.at - 86400000) return null;
  if (!Array.isArray(raw.lines) || !Array.isArray(raw.areas) || !Array.isArray(raw.points)) return null;
  const lineKinds = new Set<string>([...ROAD_CLASSES, "track", "path", "rail", "river", "canal", "stream"]);
  const lines: EtchMapLine[] = [];
  for (const l of raw.lines as Record<string, unknown>[]) {
    if (!l || typeof l.id !== "string" || !lineKinds.has(l.kind as string) || !isPts(l.pts) || l.pts.length < 2 || !isStr(l.name) || !isStr(l.ref)) return null;
    lines.push({ id: l.id, kind: l.kind as EtchLineKind, pts: l.pts, ...(l.name ? { name: l.name as string } : {}), ...(l.ref ? { ref: l.ref as string } : {}), ...(l.hike === true ? { hike: true as const } : {}) });
  }
  const areas: EtchMapArea[] = [];
  for (const a of raw.areas as Record<string, unknown>[]) {
    if (!a || typeof a.id !== "string" || !["water", "wood", "building"].includes(a.kind as string) || !Array.isArray(a.rings) || !a.rings.every(isPts) || !isStr(a.name)) return null;
    if (a.water !== undefined && !["loch", "reservoir", "pond", "river"].includes(a.water as string)) return null;
    areas.push({ id: a.id, kind: a.kind as EtchAreaKind, rings: a.rings as XY[][], ...(a.water ? { water: a.water as WaterKind } : {}), ...(a.name ? { name: a.name as string } : {}) });
  }
  const points: EtchMapPoint[] = [];
  for (const p of raw.points as Record<string, unknown>[]) {
    if (!p || !["peak", "place", "hut"].includes(p.kind as string) || typeof p.name !== "string" || !isXY(p.at)) return null;
    if (p.place !== undefined && !["city", "town", "village", "hamlet", "farm", "locality"].includes(p.place as string)) return null;
    if (p.ele !== undefined && !(typeof p.ele === "number" && Number.isFinite(p.ele))) return null;
    if (p.population !== undefined && !(typeof p.population === "number" && Number.isFinite(p.population))) return null;
    points.push({
      kind: p.kind as EtchPointKind,
      name: p.name,
      at: p.at,
      ...(p.place ? { place: p.place as PlaceKind } : {}),
      ...(p.ele !== undefined ? { ele: p.ele as number } : {}),
      ...(p.notable === true ? { notable: true } : {}),
      ...(p.population !== undefined ? { population: p.population as number } : {}),
    });
  }
  return { lines, areas, points, nodes: typeof raw.nodes === "number" ? raw.nodes : 0 };
}
