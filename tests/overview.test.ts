import { describe, expect, it } from "vitest";
import { designOverview } from "../src/model/overview";
import { makeCircle, makeLine, makeRect, makeText } from "../src/model/shapes";
import { newDocument } from "../src/model/document";

describe("the design at a glance", () => {
  it("counts shapes and line by laser setting, and the room they take", () => {
    const doc = {
      ...newDocument(),
      items: [
        makeRect("r", 0, 0, 100, 50),
        makeCircle("c", 150, 25, 10),
        { ...makeLine("l", 0, 60, 40, 60), op: "score" as const },
        makeText("t", 0, 70, "Hi", 10),
        { ...makeRect("h", 0, 0, 10, 10), hidden: true },
        { ...makeRect("s", -50, -50, 600, 300), sheet: true },
      ],
    };
    const o = designOverview(doc);
    expect(o.byOp.cut.shapes).toBe(2);
    expect(o.byOp.cut.amount).toBeCloseTo(300 + 20 * Math.PI, 1);
    expect(o.byOp.score).toEqual({ shapes: 1, amount: 40 });
    expect(o.byOp.engrave.shapes).toBe(1);
    expect(o.byOp.engrave.amount).toBeGreaterThan(0);
    expect(o.size![0]).toBeCloseTo(160, 6);
    expect(o.hidden).toBe(1);
    expect(o.sheets).toBe(1);
    expect(o.offBed).toBe(0);
  });

  it("notices shapes off the bed", () => {
    const o = designOverview({ ...newDocument(), items: [makeRect("r", 2000, 0, 10, 10)] });
    expect(o.offBed).toBe(1);
  });
});
