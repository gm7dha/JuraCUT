/**
 * The build guide for Island in slices (pure): a picture of the base, north up, with its slots and each numbered fin's
 * line and number where it stands — so the numbers needn't be engraved on the base. An SVG in millimetres (the app turns
 * it into a PNG); the base's shapes are slicePieces' own, so the guide matches what's cut.
 */
import { pathPoints, type Pt } from "../geometry/segments";
import type { Slices, SliceSpec } from "../terrain/slices";
import { itemBox, itemOutlines } from "./shapes";
import { baseItems } from "./sliceItems";
import type { Item } from "./types";

/** Margin round the base (mm), and room for the title above it. */
const MARGIN = 12;
const TITLE = 16;
/** The numbers on the guide are at least this big (mm), so they read when printed small. */
export const GUIDE_NUMBER = 5;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f = (v: number) => (Math.round(v * 100) / 100).toString();

export interface Guide {
  svg: string;
  /** Its size (mm). */
  width: number;
  height: number;
  /** How many fins it places. */
  numbers: number;
}

/** The guide, or null when no fin is numbered (keyed fins and alignment lines need none). */
export function buildGuide(sl: Slices, s: SliceSpec, name: string): Guide | null {
  // With own tabs only the fins that couldn't be keyed are numbered (labels holds just those); an alignment line needs none.
  if (!sl.labels.length || !(s.numbers || s.keyed) || s.alignLine) return null;
  const label = name.trim() || "Island";
  let k = 0;
  const items = baseItems(sl, { ...s, guide: true }, label, () => `g${k++}`);
  const boxes = items.map(itemBox).filter((b): b is [number, number, number, number] => !!b);
  const [x0, y0, x1, y1] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const width = x1 - x0 + 2 * MARGIN;
  const height = y1 - y0 + 2 * MARGIN + TITLE;
  // Page coordinates: x across, y down; the base's y is up.
  const X = (x: number) => x - x0 + MARGIN;
  const Y = (y: number) => y1 - y + MARGIN + TITLE;
  const path = (it: Item) =>
    itemOutlines(it)
      .map((o) => {
        const pts = pathPoints(o.segments, o.closed, 0.05);
        return pts.length ? "M" + pts.map((p) => `${f(X(p[0]))},${f(Y(p[1]))}`).join("L") + (o.closed ? "Z" : "") : "";
      })
      .join("");
  const out: string[] = [];
  for (const it of items) {
    const d = path(it);
    if (!d) continue;
    if (it.name.endsWith("— base")) out.push(`<path d="${d}" fill="#f4efe6" stroke="#222" stroke-width="0.5"/>`);
    else if (it.name.endsWith("— slots")) out.push(`<path d="${d}" fill="#9aa3ad" stroke="none" fill-rule="evenodd"/>`);
    else if (it.op === "score") out.push(`<path d="${d}" fill="none" stroke="#3a6fd8" stroke-width="0.3"/>`);
    else out.push(`<path d="${d}" fill="#b9b2a6" stroke="none" fill-rule="evenodd"/>`);
  }
  // Each numbered fin: its line along the base, and its number on it in a white box.
  const numbered = new Set(sl.labels.map((l) => l.text));
  for (const fin of sl.fins) {
    if (!numbered.has(fin.label)) continue;
    out.push(`<line x1="${f(X(fin.from[0]))}" y1="${f(Y(fin.from[1]))}" x2="${f(X(fin.to[0]))}" y2="${f(Y(fin.to[1]))}" stroke="#c0392b" stroke-width="0.5" stroke-linecap="round"/>`);
  }
  for (const l of sl.labels) {
    const size = Math.max(GUIDE_NUMBER, l.size);
    // Read along the fin, but never upside down.
    let angle = -l.angle;
    while (angle > 90) angle -= 180;
    while (angle <= -90) angle += 180;
    const [x, y]: Pt = [X(l.at[0]), Y(l.at[1])];
    const w = l.text.length * size * 0.62 + size * 0.5;
    out.push(
      `<g transform="rotate(${f(angle)} ${f(x)} ${f(y)})"><rect x="${f(x - w / 2)}" y="${f(y - size * 0.62)}" width="${f(w)}" height="${f(size * 1.24)}" rx="${f(size * 0.2)}" fill="#fff" stroke="#c0392b" stroke-width="0.3"/>` +
        `<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" font-family="Inter, Arial, Helvetica, sans-serif" font-weight="700" fill="#111" text-anchor="middle" dominant-baseline="central">${esc(l.text)}</text></g>`,
    );
  }
  const title = `${label} — where each numbered fin goes (north is up)`;
  const head = `<text x="${MARGIN}" y="${f(MARGIN + TITLE / 2)}" font-size="6" font-family="Inter, Arial, Helvetica, sans-serif" font-weight="700" fill="#111" dominant-baseline="central">${esc(title)}</text>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}mm" height="${f(height)}mm" viewBox="0 0 ${f(width)} ${f(height)}">` +
    `<rect x="0" y="0" width="${f(width)}" height="${f(height)}" fill="#fff"/>${head}${out.join("")}</svg>`;
  return { svg, width, height, numbers: sl.labels.length };
}
