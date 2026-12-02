/**
 * The coastline ways out of an OpenStreetMap answer (pure): a small reader of the .osm XML Overpass sends, taking only
 * nodes and ways tagged natural=coastline (JuraCAD reads whole map files with its osm.ts; this is that reader's
 * coastline part). Each way as the map draws it: land on its left.
 */
import type { LatLon } from "./osGrid";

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
