import { describe, expect, it } from "vitest";
import { FONTS, textOutline } from "../src/geometry/text";
import { itemBox, itemOutlines, makeCircle, makeRect, makeText } from "../src/model/shapes";
import { similarItems } from "../src/model/transform";
import { stencilled } from "../src/model/stencilBridges";
import { parseDocument, serializeDocument, newDocument } from "../src/model/document";
import { scaledItem } from "../src/model/resize";
import type { Item } from "../src/model/types";

const width = (it: Item) => {
  const b = itemBox(it)!;
  return b[2] - b[0];
};

describe("letter and line spacing", () => {
  it("adds the spacing between every pair of letters", () => {
    const plain = makeText("t", 0, 0, "HELLO", 10);
    const spaced = { ...plain, letterSpacing: 2 };
    expect(width(spaced) - width(plain)).toBeCloseTo(8, 6);
    const tight = { ...plain, letterSpacing: -0.5 };
    expect(width(plain) - width(tight)).toBeCloseTo(2, 6);
  });

  it("line spacing moves later lines down by that share", () => {
    const f = FONTS["inter-regular"];
    const one = textOutline(f, "H\nH", 10).box!;
    const two = textOutline(f, "H\nH", 10, "left", 0, undefined, { lines: 2 }).box!;
    const line = one[3] - one[1] - 10;
    expect(two[3] - two[1] - 10).toBeCloseTo(2 * line, 6);
  });

  it("centred lines stay centred with spacing", () => {
    const a = textOutline(FONTS["inter-regular"], "WIDE", 10, "centre").box!;
    const b = textOutline(FONTS["inter-regular"], "WIDE", 10, "centre", 0, undefined, { letters: 3 }).box!;
    // The letters spread equally both ways: the middle stays where it was.
    expect((b[0] + b[2]) / 2).toBeCloseTo((a[0] + a[2]) / 2, 6);
    expect(b[2] - b[0] - (a[2] - a[0])).toBeCloseTo(9, 6);
  });

  it("is saved in files, and scaled with the words", () => {
    const t = { ...makeText("t", 0, 0, "AB", 10), letterSpacing: 1.5, lineSpacing: 1.4 };
    const back = parseDocument(JSON.parse(serializeDocument({ ...newDocument(), items: [t] })))!.items[0] as typeof t;
    expect(back.letterSpacing).toBe(1.5);
    expect(back.lineSpacing).toBe(1.4);
    const big = scaledItem(t, 2, 2, [0, 0]) as typeof t;
    expect(big.letterSpacing).toBeCloseTo(3, 9);
  });
});

describe("select shapes like this", () => {
  it("finds every hole of the same size and op, turned or not", () => {
    const items: Item[] = [
      makeCircle("a", 10, 10, 2.5),
      makeCircle("b", 30, 10, 2.5),
      makeCircle("c", 50, 10, 3),
      { ...makeCircle("d", 70, 10, 2.5), op: "score" },
      makeRect("r1", 0, 0, 20, 10),
      { ...makeRect("r2", 40, 0, 10, 20) },
      { ...makeCircle("e", 90, 10, 2.5), locked: true },
    ];
    expect(similarItems(items, ["a"]).sort()).toEqual(["a", "b"]);
    expect(similarItems(items, ["r1"]).sort()).toEqual(["r1", "r2"]);
  });

  it("words match only the same words", () => {
    const items: Item[] = [makeText("x", 0, 0, "Hi", 10), makeText("y", 0, 30, "Hi", 10), makeText("z", 0, 60, "Ho", 10)];
    expect(similarItems(items, ["x"]).sort()).toEqual(["x", "y"]);
  });
});

describe("stencil bridges", () => {
  it("holds the middle of an O with a bridge, so it becomes one piece of sheet", () => {
    const o = makeText("o", 0, 0, "O", 30);
    const r = stencilled(o, 2, false);
    expect(r.middles).toBe(1);
    expect(r.bridges).toBe(1);
    expect(r.unheld).toBe(0);
    expect(r.item!.kind).toBe("shape");
    expect(r.item!.op).toBe(o.op);
    expect(r.item!.name).toBe(`${o.name} (stencil)`);
    // An O was two loops (outside and middle); with a bridge it's one outline round a C-shape.
    expect(itemOutlines(o).length).toBe(2);
    expect(r.item!.outlines.filter((x) => x.closed).length).toBe(1);
  });

  it("two bridges split the O into two pieces", () => {
    const r = stencilled(makeText("o", 0, 0, "O", 30), 2, true);
    expect(r.bridges).toBe(2);
    expect(r.item!.outlines.filter((x) => x.closed).length).toBe(2);
  });

  it("leaves shapes with no middles alone", () => {
    expect(stencilled(makeText("l", 0, 0, "L", 30), 2, false).item).toBeNull();
    expect(stencilled(makeRect("r", 0, 0, 10, 10), 2, false).item).toBeNull();
  });
});
