/**
 * An island in slices put on the bed (pure): the base (cut, with a slot for every tab, the coast scored on it, the fins'
 * numbers and the name engraved; a turned rectangle laid square to the bed) and every fin laid flat (cut, its number engraved near its foot), each its own group,
 * in rows from `corner`.
 */
import type { Pt } from "../geometry/segments";
import { inRows } from "../library/kit";
import { baseThicknessOf, type Slices, type SliceSpec } from "../terrain/slices";
import { packPieces } from "../geometry/pack";
import { itemBox, itemOutlines, makeCircle, makeRect, makeShape, makeText, movedItem, rotatedItemAbout } from "./shapes";
import type { Item, Outline } from "./types";

const run = (pts: Pt[]): Outline => ({ closed: false, segments: pts.slice(1).map((p, i) => ({ kind: "line" as const, from: pts[i], to: p })) });
const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] })) });

/** How big the numbers on the fins are (mm), or 0 when there's no room at the coast. */
export const finNumberSize = (lift: number) => (lift >= 3.6 ? Math.min(3, lift - 1.2) : 0);

export function sliceItems(sl: Slices, s: SliceSpec, name: string, freshId: () => string, bedWidth = 600, corner: [number, number] = [10, 10]): Item[] {
  return inRows(slicePieces(sl, s, name, freshId), 4, Math.max(100, bedWidth - 20)).map((it) => movedItem(it, corner[0], corner[1]));
}

/** Every piece (the base first, then each fin), each its own group of shapes, where the maths put them. */
export function slicePieces(sl: Slices, s: SliceSpec, name: string, freshId: () => string): Item[][] {
  const label = name.trim() || "Island";
  const baseGroup = freshId();
  const base = baseItems(sl, s, label, freshId);
  const b = sl.base;
  // A turned base is laid square to the bed (turned back about its middle), so it takes no more room than it needs.
  const straight = b.kind === "rect" && b.angle ? base.map((it) => rotatedItemAbout(it, -b.angle, [b.x + b.w / 2, b.y + b.h / 2])) : base;
  const pieces: Item[][] = [straight.map((it) => ({ ...it, group: baseGroup }))];
  const size = finNumberSize(s.lift);
  for (const f of sl.fins) {
    const group = freshId();
    const fin: Item[] = [makeShape(freshId(), `${label} — fin ${f.label}`, [loop(f.outline)])];
    // Its number where it won't be seen once it stands: on a tab (which goes down through the base) when one is big
    // enough, else at its foot as near its middle as its joints allow (among the other fins).
    if (s.keyed ? !f.keyed : s.numbers) {
      const deep = baseThicknessOf(s);
      const onTab = Math.min(size || 3, deep - 0.8);
      const tabWide = f.label.length * onTab * 0.72;
      const tab = onTab >= 1.2 ? f.tabs.map((c, k) => ({ c, w: f.tabWidths[k] })).filter((t) => t.w >= tabWide + 1).sort((p, q) => q.w - p.w)[0] : undefined;
      if (tab) fin.push({ ...makeText(freshId(), tab.c, -deep + 0.4, f.label, onTab), name: `${label} — fin ${f.label} number`, align: "centre", font: "inter-bold" });
      else if (size) {
        const wide = f.label.length * size * 0.72;
        const keep = (s.thickness + s.fit) / 2 + 0.6;
        const clear = (x: number) => x >= 1.2 && x + wide <= f.length - 1 && !f.crossings.some((c) => c + keep > x && c - keep < x + wide);
        let x: number | null = null;
        for (let d = 0; d <= f.length && x === null; d += 0.5) for (const t of [f.length / 2 - wide / 2 - d, f.length / 2 - wide / 2 + d]) if (x === null && clear(t)) x = t;
        if (x !== null) fin.push({ ...makeText(freshId(), x, 0.6, f.label, size), name: `${label} — fin ${f.label} number`, font: "inter-bold" });
      }
    }
    // Its tick for the alignment line: scored up from its foot where the line crosses it.
    if (f.mark !== undefined) fin.push({ ...makeShape(freshId(), `${label} — fin ${f.label} tick`, [run([[f.mark, 0], [f.mark, Math.min(4, Math.max(2, s.lift - 1))]])]), op: "score" });
    pieces.push(fin.map((it) => ({ ...it, group })));
  }
  return pieces;
}

/** The base's shapes (its outline, slots, lines, words and marks) where the maths put them, north up. */
export function baseItems(sl: Slices, s: SliceSpec, label: string, freshId: () => string): Item[] {
  const base: Item[] = [];
  const b = sl.base;
  if (b.kind === "rect") base.push({ ...makeRect(freshId(), b.x, b.y, b.w, b.h), name: `${label} — base`, radius: 4, angle: b.angle });
  else if (b.kind === "round") base.push({ ...makeCircle(freshId(), b.cx, b.cy, b.r), name: `${label} — base` });
  else base.push(makeShape(freshId(), `${label} — base`, b.loops.map(loop)));
  base.push(makeShape(freshId(), `${label} — slots`, sl.slots.map(loop)));
  if (s.coastOnBase) base.push({ ...makeShape(freshId(), `${label} — coast`, sl.coastRings.map(loop)), op: "score" });
  if (sl.alignLines.length) base.push({ ...makeShape(freshId(), `${label} — alignment line`, sl.alignLines.map(run)), op: "score" });
  // Keyed fins need no number: only the ones that couldn't be keyed are numbered (labels holds just those). With a build
  // guide the base is left clean: the guide shows where each numbered fin stands.
  if ((s.numbers || s.keyed) && !s.guide)
    for (const l of sl.labels) {
      // Centred on the fin's line, reading along it, where the fin standing there covers it.
      const size = l.size;
      const a = (l.angle * Math.PI) / 180;
      const at: Pt = [l.at[0] + Math.sin(a) * (size / 2), l.at[1] - Math.cos(a) * (size / 2)];
      base.push({ ...makeText(freshId(), at[0], at[1], l.text, size), name: `${label} — number ${l.text}`, align: "centre", angle: l.angle, font: "inter-bold" });
    }
  if (sl.name && s.name.trim()) base.push({ ...makeText(freshId(), sl.name.at[0], sl.name.at[1], s.name.trim(), sl.name.size), name: `${label} — name`, align: "centre", font: "inter-bold", ...(sl.name.curve !== undefined ? { curve: sl.name.curve } : {}), ...(sl.name.angle ? { angle: sl.name.angle } : {}) });
  if (sl.info) base.push({ ...makeText(freshId(), sl.info.at[0], sl.info.at[1], sl.info.text, sl.info.size), name: `${label} — details`, align: "centre", ...(sl.info.angle ? { angle: sl.info.angle } : {}) });
  if (sl.brand) {
    base.push({ ...makeShape(freshId(), `${label} — island name`, sl.brand.name.map(loop)), op: "engrave" });
    base.push({ ...makeShape(freshId(), `${label} — island details`, sl.brand.info.map(loop)), op: "engrave" });
    base.push({ ...makeShape(freshId(), `${label} — Coast & Contour logo`, sl.brand.logo.map(loop)), op: "engrave" });
    base.push({ ...makeShape(freshId(), `${label} — island outline`, sl.brand.outline.map(loop)), op: "engrave" });
  }
  if (sl.compass) {
    // A north arrow: a kite pointing up the board (north), engraved, with an N over its tip.
    const { at: [cx, cy], r } = sl.compass;
    const kite: Pt[] = [
      [cx, cy + r],
      [cx - r * 0.38, cy - r * 0.62],
      [cx, cy - r * 0.3],
      [cx + r * 0.38, cy - r * 0.62],
    ];
    base.push({ ...makeShape(freshId(), `${label} — north arrow`, [loop(kite)]), op: "engrave" });
    const size = Math.max(2, r * 0.42);
    base.push({ ...makeText(freshId(), cx, cy + r + 0.8, "N", size), name: `${label} — north`, align: "centre", font: "inter-bold" });
  }
  return base;
}

/** The sizes of the material (mm, width × height as it lies on the bed): the base board's, and the sheets the fins are cut from. */
export interface SliceSheets {
  base: [number, number];
  fins: [number, number];
}

/** Room kept clear round a sheet's edges, and between pieces (mm). */
export const SHEET_EDGE = 5;
export const SHEET_GAP = 3;
/** Space between the sheets as they're laid out on the bed view (mm). */
const SHEET_SPACE = 30;

export interface OnSheets {
  items: Item[];
  /** How many sheets: the base's, then the fins'. */
  sheets: number;
  finSheets: number;
  /** What doesn't fit (a base bigger than its sheet, a fin longer than a sheet). */
  problems: string[];
}

/**
 * The pieces laid out on sheets of material: the base on a sheet of its own (turned a quarter turn if that's what
 * fits), the fins packed tightly onto as many fin sheets as they need. Each sheet is one group with a dashed outline
 * (a `sheet` shape, never cut), so a click picks a whole sheet and Export places it as on the material. The first sheet
 * sits on the bed's corner; the others above it.
 */
export function sliceOnSheets(sl: Slices, s: SliceSpec, name: string, freshId: () => string, sizes: SliceSheets): OnSheets {
  const label = name.trim() || "Island";
  const [base, ...fins] = slicePieces(sl, s, name, freshId);
  const problems: string[] = [];
  const out: Item[] = [];
  let y = 0;
  let count = 0;
  const box = (items: Item[]) => {
    const bs = items.map(itemBox).filter((b): b is [number, number, number, number] => !!b);
    return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))] as [number, number, number, number];
  };
  const sheet = (w: number, h: number, what: string, pieces: Item[][]) => {
    count++;
    const group = freshId();
    out.push({ ...makeRect(freshId(), 0, y, w, h), name: `${label} — sheet ${count}: ${what} (${round(w)} × ${round(h)} mm)`, sheet: true, op: "score", group });
    for (const p of pieces) for (const it of p) out.push({ ...it, group });
    y += h + SHEET_SPACE;
  };
  // The base: as it is, or turned a quarter turn, whichever fits (else as it is, with a problem).
  const [bw, bh] = sizes.base;
  const room = (w: number, h: number) => w <= bw - 2 * SHEET_EDGE + 1e-6 && h <= bh - 2 * SHEET_EDGE + 1e-6;
  let b = box(base);
  let placed = base;
  if (!room(b[2] - b[0], b[3] - b[1])) {
    const c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const turned = base.map((it) => rotatedItemAbout(it, 90, c));
    const t = box(turned);
    if (room(t[2] - t[0], t[3] - t[1])) [placed, b] = [turned, t];
    else problems.push(`The base (${round(b[2] - b[0])} × ${round(b[3] - b[1])} mm) is bigger than the base sheet (${round(bw)} × ${round(bh)} mm): use a bigger sheet or make the island smaller.`);
  }
  sheet(bw, bh, "base", [placed.map((it) => movedItem(it, SHEET_EDGE - b[0], y + SHEET_EDGE - b[1]))]);
  // The fins: packed onto sheet after sheet until every one is placed.
  const [fw, fh] = sizes.fins;
  let left = fins.map((members, i) => ({ id: String(i), members }));
  let finSheets = 0;
  while (left.length) {
    const result = packPieces(
      left.map((p) => ({ id: p.id, outlines: p.members.flatMap((m) => itemOutlines(m)) })),
      [fw, fh],
      { gap: SHEET_GAP, turns: true, cell: 1, margin: SHEET_EDGE },
    );
    if (!result.places.length) {
      // Nothing more fits even on an empty sheet: these fins are longer than a sheet.
      const names = left.map((p) => p.members.find((it) => it.kind === "shape")?.name.replace(/^.*— fin /, "") ?? "?");
      problems.push(`${names.length === 1 ? `Fin ${names[0]} is` : `Fins ${names.join(", ")} are`} too long for a ${round(fw)} × ${round(fh)} mm sheet: ${names.length === 1 ? "it's" : "they're"} put beside the sheets. Use bigger sheets, or make the island smaller.`);
      let x = 0;
      for (const p of left) {
        const pb = box(p.members);
        out.push(...p.members.map((it) => movedItem(it, x - pb[0], y - pb[1])));
        x += pb[2] - pb[0] + SHEET_GAP;
      }
      break;
    }
    const byId = new Map(left.map((p) => [p.id, p.members]));
    const pieces: Item[][] = [];
    for (const place of result.places) {
      const members = byId.get(place.id)!;
      const pb = box(members);
      const turned = place.turns ? members.map((m) => rotatedItemAbout(m, 90 * place.turns, [(pb[0] + pb[2]) / 2, (pb[1] + pb[3]) / 2])) : members;
      const tb = box(turned);
      pieces.push(turned.map((m) => movedItem(m, place.x - tb[0], y + place.y - tb[1])));
    }
    finSheets++;
    sheet(fw, fh, `fins ${finSheets}`, pieces);
    const placedIds = new Set(result.places.map((p) => p.id));
    left = left.filter((p) => !placedIds.has(p.id));
  }
  return { items: out, sheets: count, finSheets, problems };
}

const round = (v: number) => Math.round(v * 10) / 10;
