/**
 * The coastline ways out of an OpenStreetMap answer (pure): a small reader of the .osm XML Overpass sends, taking only
 * nodes and ways tagged natural=coastline (JuraCAD reads whole map files with its osm.ts; this is that reader's
 * coastline part). Each way as the map draws it: land on its left.
 */
import { gridToLatLon, type GridPoint, type LatLon } from "./osGrid";

export interface CoastData {
  /** Coastline ways, when the answer has any. */
  coastline?: LatLon[][];
}

const attributes = (text: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const re = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out[m[1]] = m[3] ?? m[4] ?? "";
  return out;
};

export function readCoastline(text: string): CoastData {
  const nodes = new Map<string, LatLon>();
  const ways: { refs: string[]; coast: boolean }[] = [];
  let open: { refs: string[]; coast: boolean } | null = null;
  const re = /<(\/?)(node|way|nd|tag)\b([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [, closing, name, attrText, selfClosing] = m;
    if (closing) {
      if (name === "way" && open) {
        ways.push(open);
        open = null;
      }
      continue;
    }
    if (name === "node") {
      const a = attributes(attrText);
      const lat = Number(a.lat);
      const lon = Number(a.lon);
      if (a.id && Number.isFinite(lat) && Number.isFinite(lon)) nodes.set(a.id, { lat, lon });
    } else if (name === "way") {
      if (!selfClosing) open = { refs: [], coast: false };
    } else if (name === "nd") {
      if (open) {
        const ref = attributes(attrText).ref;
        if (ref) open.refs.push(ref);
      }
    } else if (name === "tag" && open) {
      const a = attributes(attrText);
      if (a.k === "natural" && a.v === "coastline") open.coast = true;
    }
  }
  const coastline: LatLon[][] = [];
  for (const w of ways) {
    if (!w.coast) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter((p): p is LatLon => !!p);
    if (pts.length >= 2 && pts.length === w.refs.length) coastline.push(pts);
  }
  return coastline.length ? { coastline } : {};
}

/** A named island or islet from the map: its name and a point on (or in the middle of) it. */
export interface IslandName {
  name: string;
  at: LatLon;
  /** "island" or "islet" (islands win when two names fall on one piece of land), or "peak". */
  place: string;
  /** A peak's height (m), when the map gives it. */
  ele?: number;
}

/** The query for the names of islands, islets and hill tops round an area (small and quick: points and centres only). */
export function islandNamesQuery(sw: GridPoint, width: number, height: number): string {
  const corners = [gridToLatLon(sw), gridToLatLon({ e: sw.e + width, n: sw.n }), gridToLatLon({ e: sw.e, n: sw.n + height }), gridToLatLon({ e: sw.e + width, n: sw.n + height })];
  const r = (x: number) => x.toFixed(4);
  const box = [Math.min(...corners.map((c) => c.lat)), Math.min(...corners.map((c) => c.lon)), Math.max(...corners.map((c) => c.lat)), Math.max(...corners.map((c) => c.lon))].map(r).join(",");
  const what = `["place"~"^(island|islet)$"]["name"](${box});`;
  return `[out:xml][timeout:60];(node${what}way${what}relation${what}node["natural"="peak"]["name"](${box}););out center tags;`;
}

/** The named islands in an answer to `islandNamesQuery`: nodes by their place, ways and relations by their centre. */
export function readIslandNames(text: string): IslandName[] {
  const out: IslandName[] = [];
  const re = /<(node|way|relation)\b([^>]*?)(\/?)>([\s\S]*?)(?:<\/\1>|(?=<(?:node|way|relation)\b)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [, kind, attrText, self, body] = m;
    if (self) continue;
    const tags: Record<string, string> = {};
    for (const t of body.matchAll(/<tag\b([^>]*?)\/?>/g)) {
      const a = attributes(t[1]);
      if (a.k) tags[a.k] = a.v ?? "";
    }
    const peak = tags.natural === "peak";
    if (!tags.name || (!peak && !/^(island|islet)$/.test(tags.place ?? ""))) continue;
    const a = kind === "node" ? attributes(attrText) : attributes(/<center\b([^>]*?)\/?>/.exec(body)?.[1] ?? "");
    const [lat, lon] = [Number(a.lat), Number(a.lon)];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const ele = Number.parseFloat((tags.ele ?? "").replace(",", "."));
    out.push({ name: tags.name, at: { lat, lon }, place: peak ? "peak" : tags.place, ...(peak && Number.isFinite(ele) ? { ele } : {}) });
  }
  return out;
}
