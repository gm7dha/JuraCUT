import { describe, expect, it } from "vitest";
import { wordsFittedInto } from "../src/model/fitText";
import { bridgeAt, bridgeMoved, bridgeRemoved, liveStencil, looseMiddles, stencilled } from "../src/model/stencilBridges";
import { itemBox, itemOutlines, makeCircle, makeRect, makeText, movedItem, rotatedItem } from "../src/model/shapes";
import { pathPoints, type Pt } from "../src/geometry/segments";
import { inside } from "../src/model/pattern";
import { newDocument, parseDocument, serializeDocument } from "../src/model/document";
import { useStore } from "../src/model/store";
import type { Item, ShapeItem, TextItem } from "../src/model/types";

const box = (it: Item) => itemBox(it)!;

describe("fit words inside a shape", () => {
  it("fills a plaque's width less the margin, centred", () => {
    const plaque = makeRect("p", 0, 0, 200, 80);
    const words = makeText("w", 0, 0, "HELLO", 10);
    const f = wordsFittedInto(words, plaque, 10)!;
    const b = box(f);
    // Wide words: the width is what stops them (180 mm across, within a small step).
    expect(b[2] - b[0]).toBeGreaterThan(179);
    expect(b[0]).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(b[2]).toBeLessThanOrEqual(190 + 1e-6);
    expect((b[1] + b[3]) / 2).toBeCloseTo(40, 0);
    expect(f.size).toBeGreaterThan(words.size);
  });

  it("keeps every corner of the words inside a circle", () => {
    const disc = makeCircle("c", 50, 50, 40);
    const f = wordsFittedInto(makeText("w", 0, 0, "HI THERE", 10), disc, 3)!;
    const b = box(f);
    for (const p of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] as Pt[]) expect(Math.hypot(p[0] - 50, p[1] - 50)).toBeLessThanOrEqual(37 + 0.05);
  });

  it("goes in the roomiest part, clear of a hole", () => {
    // A plate with a big hole on its left: the words sit to the right of it.
    const plate: ShapeItem = {
      id: "s", name: "Plate", op: "cut", kind: "shape",
      outlines: [...itemOutlines(makeRect("a", 0, 0, 200, 60)), ...itemOutlines(makeCircle("h", 40, 30, 25))],
    };
    const f = wordsFittedInto(makeText("w", 0, 0, "SHED", 10), plate, 2)!;
    const b = box(f);
    expect(b[0]).toBeGreaterThan(65);
    const rings = itemOutlines(plate).map((o) => pathPoints(o.segments, true, 0.05) as Pt[]);
    expect(inside(rings, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])).toBe(true);
  });

  it("the store fits words into the biggest picked shape", () => {
    const words = makeText("w", 300, 300, "SIGN", 5);
    useStore.setState({ history: { past: [], present: { ...newDocument(), items: [makeRect("p", 0, 0, 100, 40), words] }, future: [] }, selection: ["p", "w"] });
    useStore.getState().fitWordsSelected(5);
    const f = useStore.getState().history.present.items.find((i) => i.id === "w") as TextItem;
    const b = box(f);
    expect(b[0]).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(b[2]).toBeLessThanOrEqual(95 + 1e-6);
    expect(b[3]).toBeLessThanOrEqual(35 + 1e-6);
  });
});

describe("moving stencil bridges", () => {
  const o = () => stencilled(makeText("o", 0, 0, "O", 30), 2, false).item!;

  it("keeps a record that follows the stencil when it's moved, and lapses when it's turned", () => {
    const s = o();
    expect(liveStencil(s)).not.toBeNull();
    const moved = movedItem(s, 15, -4);
    expect(liveStencil(moved)).not.toBeNull();
    expect(liveStencil(moved)!.bridges[0].box[0]).toBeCloseTo(s.stencil!.bridges[0].box[0] + 15, 9);
    expect(liveStencil(rotatedItem(s, 90))).toBeNull();
  });

  it("finds a bridge under the pointer and moves it, cutting the letter again", () => {
    const s = o();
    const b = s.stencil!.bridges[0].box;
    const mid: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    expect(bridgeAt(s, mid, 0.5)).toBe(0);
    expect(bridgeAt(s, [mid[0] + 100, mid[1]], 0.5)).toBe(-1);
    // Slid along the stroke (across its own direction), it still holds the middle.
    const vertical = s.stencil!.bridges[0].dir === "up" || s.stencil!.bridges[0].dir === "down";
    const moved = bridgeMoved(s, 0, vertical ? 3 : 0, vertical ? 0 : 3) as ShapeItem;
    expect(moved.outlines).not.toEqual(s.outlines);
    expect(moved.outlines.filter((x) => x.closed).length).toBe(1);
    expect(liveStencil(moved)).not.toBeNull();
    expect(looseMiddles(moved)).toBe(0);
  });

  it("says when a middle is no longer held", () => {
    const s = o();
    expect(looseMiddles(s)).toBe(0);
    const gone = bridgeRemoved(s, 0) as ShapeItem;
    expect(looseMiddles(gone)).toBe(1);
    // Back to an O: outside and middle.
    expect(gone.outlines.filter((x) => x.closed).length).toBe(2);
    // Dragged well off the letter, the bridge holds nothing either.
    expect(looseMiddles(bridgeMoved(s, 0, 200, 200))).toBe(1);
  });

  it("is saved in files, and a damaged record is dropped", () => {
    const s = o();
    const back = parseDocument(JSON.parse(serializeDocument({ ...newDocument(), items: [s] })))!.items[0];
    expect(liveStencil(back)).not.toBeNull();
    const raw = JSON.parse(serializeDocument({ ...newDocument(), items: [s] }));
    raw.items[0].stencil.bridges[0].dir = "sideways";
    expect((parseDocument(raw)!.items[0] as ShapeItem).stencil).toBeUndefined();
  });

  it("bridging a stencil again starts from its letters, not from the cut outline", () => {
    const s = o();
    const again = stencilled(s, 2, true);
    expect(again.middles).toBe(1);
    expect(again.bridges).toBe(2);
  });
});
