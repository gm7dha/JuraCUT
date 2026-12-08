import { describe, expect, it } from "vitest";
import { preflight } from "../src/model/preflight";
import { makeCircle, makeRect, makeText } from "../src/model/shapes";
import type { Item, Outline, ShapeItem } from "../src/model/types";

const poly = (pts: [number, number][], closed = true): Outline => ({
  closed,
  segments: (closed ? pts : pts.slice(0, -1)).map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] })),
});
const ids = (cs: ReturnType<typeof preflight>, id: string) => cs.find((c) => c.id === id)?.ids ?? [];

describe("before you cut", () => {
  it("finds nothing wrong with plain shapes", () => {
    expect(preflight([makeRect("r", 0, 0, 50, 30), makeCircle("c", 100, 100, 10)], 0.1)).toEqual([]);
  });

  it("spots a square whose lines don't quite meet, and lines drawn twice", () => {
    const gappy: ShapeItem = { id: "g", name: "Traced", op: "cut", kind: "shape", outlines: [poly([[0, 0], [40, 0], [40, 40], [0, 40], [0, 0.1]], false)] };
    const doubled: ShapeItem = { id: "d", name: "Twice", op: "cut", kind: "shape", outlines: [poly([[100, 0], [140, 0], [140, 40], [100, 40]]), poly([[100, 0], [140, 0], [140, 40], [100, 40]])] };
    const cs = preflight([gappy, doubled], 0.1);
    const c = cs.find((x) => x.id === "gaps")!;
    expect(c.level).toBe("warn");
    expect(c.fix).toBe("tidy");
    expect(c.ids.sort()).toEqual(["d", "g"]);
    expect(c.text).toMatch(/1 gap/);
    expect(c.text).toMatch(/drawn twice/);
  });

  it("warns about details narrower than the beam can cut", () => {
    const cs = preflight([makeRect("thin", 0, 0, 30, 0.3), makeRect("ok", 0, 10, 30, 3)], 0.1);
    expect(ids(cs, "small")).toEqual(["thin"]);
    // A wider beam raises the bar.
    expect(ids(preflight([makeRect("r", 0, 0, 30, 0.8)], 0.5), "small")).toEqual(["r"]);
  });

  it("notes tiny pieces that may fall through the bed, but not small holes in a bigger piece", () => {
    const plate: ShapeItem = { id: "p", name: "Plate", op: "cut", kind: "shape", outlines: [poly([[0, 0], [50, 0], [50, 50], [0, 50]]), poly([[10, 10], [13, 10], [13, 13], [10, 13]])] };
    const cs = preflight([plate, makeCircle("dot", 100, 100, 1.5)], 0.1);
    expect(ids(cs, "tiny")).toEqual(["dot"]);
  });

  it("notes cut-out words whose letter middles drop out, and offers bridges", () => {
    const cut = (t: Item) => ({ ...t, op: "cut" }) as Item;
    const cs = preflight([cut(makeText("w", 0, 0, "BOAT", 20)), cut(makeText("l", 0, 40, "LIT", 20))], 0.1);
    const c = cs.find((x) => x.id === "middles")!;
    expect(c.ids).toEqual(["w"]);
    expect(c.fix).toBe("stencil");
    // Engraved words aren't cut, so nothing drops out.
    expect(ids(preflight([{ ...makeText("e", 0, 0, "BOAT", 20), op: "engrave" } as Item], 0.1), "middles")).toEqual([]);
  });

  it("says when hidden shapes are left out, and ignores material outlines", () => {
    const cs = preflight([{ ...makeRect("h", 0, 0, 10, 10), hidden: true }, { ...makeRect("s", 0, 0, 200, 200), sheet: true }], 0.1);
    expect(cs.map((c) => c.id)).toEqual(["hidden"]);
    expect(ids(cs, "hidden")).toEqual(["h"]);
  });
});
