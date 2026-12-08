import { describe, expect, it } from "vitest";
import { packPieces } from "../src/geometry/pack";
import { materialUse, piecesArea } from "../src/model/measure";
import { itemBox, itemOutlines, makeCircle, makeRect } from "../src/model/shapes";
import { newDocument } from "../src/model/document";
import { useStore } from "../src/model/store";
import type { Item, Outline, ShapeItem } from "../src/model/types";

const poly = (pts: [number, number][]): Outline => ({ closed: true, segments: pts.map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] })) });
const square = (id: string, s: number) => ({ id, outlines: [poly([[0, 0], [s, 0], [s, s], [0, s]])] });

// An L-shaped offcut 100 × 100 with its top-right 60 × 60 missing, sitting at (200, 50).
const L = poly([[200, 50], [300, 50], [300, 90], [240, 90], [240, 150], [200, 150]]);
const insideL = (x: number, y: number) => x >= 200 && x <= 300 && y >= 50 && y <= 150 && !(x > 240 && y > 90);

describe("packing into an offcut", () => {
  it("places every piece wholly on the offcut, clear of its edges, and none in the cut-away corner", () => {
    const pieces = [square("a", 30), square("b", 30), square("c", 15), square("d", 15)];
    const r = packPieces(pieces, [600, 300], { gap: 2, turns: true, cell: 0.5, region: [L] });
    expect(r.left).toEqual([]);
    for (const p of r.places) {
      const s = p.id === "a" || p.id === "b" ? 30 : 15;
      for (const [x, y] of [[p.x, p.y], [p.x + s, p.y], [p.x + s, p.y + s], [p.x, p.y + s]]) expect(insideL(x, y)).toBe(true);
    }
    // Two 30 mm squares and two 15s don't overlap.
    const boxes = r.places.map((p) => [p.x, p.y, p.x + (p.id < "c" ? 30 : 15), p.y + (p.id < "c" ? 30 : 15)]);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a[2] <= b[0] + 1e-9 || b[2] <= a[0] + 1e-9 || a[3] <= b[1] + 1e-9 || b[3] <= a[1] + 1e-9).toBe(true);
      }
  });

  it("keeps clear of a hole in the offcut, and says what doesn't fit", () => {
    // A 50 × 50 offcut with a 30 mm knot hole in the middle: a 30 mm square can't go anywhere.
    const knot = makeCircle("k", 25, 25, 15);
    const region = [poly([[0, 0], [50, 0], [50, 50], [0, 50]]), ...itemOutlines(knot)];
    const r = packPieces([square("big", 30), square("small", 8)], [600, 300], { gap: 1, turns: false, cell: 0.5, region });
    expect(r.left).toEqual(["big"]);
    const s = r.places.find((p) => p.id === "small")!;
    // The small one sits outside the knot.
    const cx = s.x + 4;
    const cy = s.y + 4;
    expect(Math.hypot(cx - 25, cy - 25)).toBeGreaterThan(15 + 4);
  });

  it("the store packs the picked pieces onto the biggest picked shape and marks it as material", () => {
    const offcut: ShapeItem = { id: "off", name: "Offcut", op: "cut", kind: "shape", outlines: [L] };
    const items: Item[] = [offcut, makeRect("a", 0, 0, 30, 30), makeRect("b", 0, 40, 30, 30)];
    useStore.setState({ history: { past: [], present: { ...newDocument(), items }, future: [] }, selection: ["off", "a", "b"] });
    useStore.getState().packIntoSelected(2, true);
    const after = useStore.getState().history.present.items;
    expect(after.find((i) => i.id === "off")!.sheet).toBe(true);
    for (const id of ["a", "b"]) {
      const b = itemBox(after.find((i) => i.id === id)!)!;
      expect(insideL(b[0], b[1]) && insideL(b[2], b[3]) && insideL(b[0], b[3]) && insideL(b[2], b[1])).toBe(true);
    }
    useStore.getState().undo();
    expect(useStore.getState().history.present.items).toEqual(items);
  });
});

describe("how much material is used", () => {
  it("counts pieces less their holes, against the sheet's area", () => {
    const sheet = { ...makeRect("s", 0, 0, 100, 100), sheet: true };
    const plate = makeRect("p", 10, 10, 50, 20);
    const hole = makeCircle("h", 20, 20, 5);
    const engraving = { ...makeRect("e", 70, 70, 10, 10), op: "engrave" as const };
    expect(piecesArea([plate, hole])).toBeCloseTo(1000 - Math.PI * 25, 0);
    expect(materialUse([sheet, plate, hole, engraving], sheet)).toBe(Math.round((1000 - Math.PI * 25) / 100));
  });
});
