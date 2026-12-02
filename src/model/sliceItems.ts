/**
 * An island in slices put on the bed (pure): the base (cut, with a slot for every tab, the coast scored on it, the fins'
 * numbers and the name engraved; a turned rectangle laid square to the bed) and every fin laid flat (cut, its number engraved near its foot), each its own group,
 * in rows from `corner`.
 */
import type { Pt } from "../geometry/segments";
import { inRows } from "../library/kit";
import type { Slices, SliceSpec } from "../terrain/slices";
import { makeCircle, makeRect, makeShape, makeText, movedItem, rotatedItemAbout } from "./shapes";
import type { Item, Outline } from "./types";

const loop = (pts: Pt[]): Outline => ({ closed: true, segments: pts.map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] })) });

/** How big the numbers on the fins are (mm), or 0 when there's no room at the coast. */
export const finNumberSize = (lift: number) => (lift >= 3.6 ? Math.min(3, lift - 1.2) : 0);

export function sliceItems(sl: Slices, s: SliceSpec, name: string, freshId: () => string, bedWidth = 600, corner: [number, number] = [10, 10]): Item[] {
  const label = name.trim() || "Island";
  const baseGroup = freshId();
  const base: Item[] = [];
  const b = sl.base;
  if (b.kind === "rect") base.push({ ...makeRect(freshId(), b.x, b.y, b.w, b.h), name: `${label} — base`, radius: 4, angle: b.angle });
  else if (b.kind === "round") base.push({ ...makeCircle(freshId(), b.cx, b.cy, b.r), name: `${label} — base` });
  else base.push(makeShape(freshId(), `${label} — base`, b.loops.map(loop)));
  base.push(makeShape(freshId(), `${label} — slots`, sl.slots.map(loop)));
  if (s.coastOnBase) base.push({ ...makeShape(freshId(), `${label} — coast`, sl.coastRings.map(loop)), op: "score" });
  if (s.numbers)
    for (const l of sl.labels) {
      // Centred across the fin's line, reading along it, ending just before its first slot.
      const size = 2.5;
      const a = (l.angle * Math.PI) / 180;
      const at: Pt = [l.at[0] + Math.sin(a) * (size / 2), l.at[1] - Math.cos(a) * (size / 2)];
      base.push({ ...makeText(freshId(), at[0], at[1], l.text, size), name: `${label} — number ${l.text}`, align: "right", angle: l.angle, font: "inter-bold" });
    }
  if (sl.name && s.name.trim()) base.push({ ...makeText(freshId(), sl.name.at[0], sl.name.at[1], s.name.trim(), sl.name.size), name: `${label} — name`, align: "centre", font: "inter-bold", ...(sl.name.curve !== undefined ? { curve: sl.name.curve } : {}), ...(sl.name.angle ? { angle: sl.name.angle } : {}) });
  if (sl.info) base.push({ ...makeText(freshId(), sl.info.at[0], sl.info.at[1], sl.info.text, sl.info.size), name: `${label} — details`, align: "centre", ...(sl.info.angle ? { angle: sl.info.angle } : {}) });
  if (sl.brand) {
    base.push({ ...makeShape(freshId(), `${label} — Coast & Contour logo`, sl.brand.logo.map(loop)), op: "engrave" });
    base.push({ ...makeShape(freshId(), `${label} — island card`, sl.brand.card.map(loop)), op: "engrave" });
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
  // A turned base is laid square to the bed (turned back about its middle), so it takes no more room than it needs.
  const straight = b.kind === "rect" && b.angle ? base.map((it) => rotatedItemAbout(it, -b.angle, [b.x + b.w / 2, b.y + b.h / 2])) : base;
  const pieces: Item[][] = [straight.map((it) => ({ ...it, group: baseGroup }))];
  const size = finNumberSize(s.lift);
  for (const f of sl.fins) {
    const group = freshId();
    const fin: Item[] = [makeShape(freshId(), `${label} — fin ${f.label}`, [loop(f.outline)])];
    // Its number at its foot, in the first place clear of its joints (notches reach down or up there).
    const wide = f.label.length * size * 0.72;
    const keep = (s.thickness + s.fit) / 2 + 0.6;
    let x = 1.2;
    while (x + wide < f.length - 1 && f.crossings.some((c) => c + keep > x && c - keep < x + wide)) x += 0.5;
    if (s.numbers && size && x + wide < f.length - 1) fin.push({ ...makeText(freshId(), x, 0.6, f.label, size), name: `${label} — fin ${f.label} number`, font: "inter-bold" });
    pieces.push(fin.map((it) => ({ ...it, group })));
  }
  return inRows(pieces, 4, Math.max(100, bedWidth - 20)).map((it) => movedItem(it, corner[0], corner[1]));
}
