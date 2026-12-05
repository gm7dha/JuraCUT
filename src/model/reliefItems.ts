/**
 * The island relief put on the bed as ordinary shapes (pure): the depth picture (engraved in greys, only inside the
 * coast), the coast and any jigsaw cuts (cut), contour lines (scored), and the frame with the island's name. All one
 * group, placed `corner` mm in from the bed's front-left corner. Marking only (`spec.finish` "mark", for slate): the
 * picture is engraved in dots (the hills palest unless asked otherwise), and the coast and frame are scored, not cut.
 */
import type { Segment } from "../geometry/segments";
import { passBrightness, type Relief, type ReliefSpec } from "../terrain/relief";
import { makeCircle, makePicture, makeRect, makeText, makeShape, movedItem } from "./shapes";
import type { Item, Outline, PictureItem } from "./types";

const line = (from: [number, number], to: [number, number]): Segment => ({ kind: "line", from, to });
const outlines = (loops: Segment[][], closed: boolean): Outline[] => loops.map((segments) => ({ segments, closed }));

/**
 * Ids are taken from `freshId` in turn; `src` is the depth picture (a data: URL of `relief.greys`). Carving in passes,
 * the same picture is put down once per pass, each engraved black and white at its own level (passBrightness).
 */
export function reliefItems(relief: Relief, spec: ReliefSpec, src: string, name: string, freshId: () => string, corner: [number, number] = [10, 10]): Item[] {
  const group = freshId();
  const label = name.trim() || "Island";
  const items: Item[] = [];
  const W = relief.width;
  const H = relief.height;
  const coast = outlines(relief.coast, true);
  // Only the land is carved: the pictures are clipped to the coast (measured from the picture's middle).
  const clip = coast.map((o) => moveOutline(o, -W / 2, -H / 2));
  const mark = spec.finish === "mark";
  if (mark) {
    // On slate the laser marks pale: the hills get the most laser (black in the picture) unless the low ground is wanted palest.
    const picture: PictureItem = { ...makePicture(freshId(), `${label} — shades`, src, W / 2, H / 2, W, H), mode: "dots", dither: "jarvis", invert: spec.paleHills !== false, dpm: 10, clip };
    items.push(picture);
  } else if (spec.carve === "passes") {
    const passes = Math.max(1, Math.round(spec.steps) - 1);
    const layer = Math.round((spec.depth / passes) * 100) / 100;
    for (let k = 1; k <= passes; k++) {
      const picture: PictureItem = { ...makePicture(freshId(), `${label} — pass ${k} of ${passes} (${layer} mm)`, src, W / 2, H / 2, W, H), mode: "black", brightness: passBrightness(k, passes), dpm: 10, clip };
      items.push(picture);
    }
  } else {
    const picture: PictureItem = { ...makePicture(freshId(), `${label} — depth`, src, W / 2, H / 2, W, H), mode: "greys", dpm: 10, clip };
    items.push(picture);
  }
  if (relief.contours.length) items.push({ ...makeShape(freshId(), `${label} — contours`, outlines(relief.contours, true)), op: "score" });
  if (!mark) items.push(makeShape(freshId(), `${label} — coast`, coast));
  else if (spec.scoreCoast !== false) items.push({ ...makeShape(freshId(), `${label} — coast`, coast), op: "score" });
  if (relief.cuts.length) items.push(makeShape(freshId(), `${label} — jigsaw cuts`, outlines(relief.cuts, false)));
  if (relief.frame) {
    const f = relief.frame;
    const frameOp = mark ? { op: "score" as const } : {};
    if (f.round) items.push({ ...makeCircle(freshId(), f.round.cx, f.round.cy, f.round.r), name: `${label} — frame`, ...frameOp });
    else items.push({ ...makeRect(freshId(), f.x, f.y, f.w, f.h), name: `${label} — frame`, radius: Math.min(4, f.w / 20), ...frameOp });
    if (f.scale) {
      // A bar with ticks at its ends (scored), and its distance engraved to its left.
      const { at, length, label: words, size } = f.scale;
      const [x1, y] = at;
      const x0 = x1 - length;
      const t = size * 0.5;
      const bar: Outline = { closed: false, segments: [line([x0, y + t], [x0, y]), line([x0, y], [x1, y]), line([x1, y], [x1, y + t])] };
      items.push({ ...makeShape(freshId(), `${label} — scale bar`, [bar]), op: "score" });
      items.push({ ...makeText(freshId(), x0 - 2, y, words, size), name: `${label} — scale`, align: "right" });
    }
    if (f.nameAt && spec.name.trim()) items.push({ ...makeText(freshId(), f.nameAt[0], f.nameAt[1], spec.name.trim(), f.nameSize), name: `${label} — name`, align: "centre", font: "inter-bold", ...(f.round ? { curve: f.round.nameCurve } : {}) });
  }
  // Placed with the whole thing's lower-left corner at `corner`.
  const [x0, y0] = relief.frame ? [relief.frame.x, relief.frame.y] : [0, 0];
  return items.map((it) => ({ ...movedItem(it, corner[0] - x0, corner[1] - y0), group }));
}

function moveOutline(o: Outline, dx: number, dy: number): Outline {
  // A shape item moved by the shared code, so every kind of segment moves the same way.
  const moved = movedItem(makeShape("x", "x", [o]), dx, dy);
  return moved.kind === "shape" ? moved.outlines[0] : o;
}

/**
 * A depth test strip: squares from no burn to full depth (an engraved greys picture), each labelled with its depth,
 * and a cut line round it, to try on scrap before the real thing. `src` is testStripGreys' picture; `levels` its shares.
 */
export function testStripItems(levels: number[], depth: number, src: string, freshId: () => string, corner: [number, number] = [10, 10], cell = 10, mark = false): Item[] {
  const group = freshId();
  const n = levels.length;
  const W = n * cell;
  const margin = 3;
  const labelSize = 3;
  const items: Item[] = [];
  const pic: PictureItem = mark
    ? { ...makePicture(freshId(), "Shade test — squares", src, W / 2, labelSize + 2 + cell / 2, W, cell), mode: "dots", dither: "jarvis", dpm: 10 }
    : { ...makePicture(freshId(), "Depth test — squares", src, W / 2, labelSize + 2 + cell / 2, W, cell), mode: "greys", dpm: 10 };
  items.push(pic);
  levels.forEach((share, k) => {
    if (mark) {
      const pc = Math.round(share * 100);
      items.push({ ...makeText(freshId(), k * cell + cell / 2, 0.5, `${pc}%`, labelSize), name: `Shade test — ${pc}%`, align: "centre" });
      return;
    }
    const mm = Math.round(share * depth * 10) / 10;
    items.push({ ...makeText(freshId(), k * cell + cell / 2, 0.5, `${mm}`, labelSize), name: `Depth test — ${mm} mm`, align: "centre" });
  });
  if (mark) items.push({ ...makeRect(freshId(), -margin, -margin, W + 2 * margin, labelSize + 2 + cell + 2 * margin), name: "Shade test — outline", op: "score" });
  else items.push({ ...makeRect(freshId(), -margin, -margin, W + 2 * margin, labelSize + 2 + cell + 2 * margin), name: "Depth test — cut out" });
  return items.map((it) => ({ ...movedItem(it, corner[0] + margin, corner[1] + margin), group }));
}
