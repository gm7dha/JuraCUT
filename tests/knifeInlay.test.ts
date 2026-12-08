import { describe, expect, it } from "vitest";
import { knifeCrosses, knifeCut, knifePieces } from "../src/model/knife";
import { inlayPiece } from "../src/model/modifyMore";
import { itemRings } from "../src/model/combine";
import { itemBox, makeCircle, makeLine, makeRect, makeText } from "../src/model/shapes";
import { signedArea } from "../src/geometry/boolean";
import { dryRun, useStore } from "../src/model/store";
import { newDocument } from "../src/model/document";
import type { Item, Outline } from "../src/model/types";

const area = (it: Item) => itemRings(it).reduce((a, r) => a + signedArea(r), 0);
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
let n = 0;
const fresh = () => `k${++n}`;

describe("knife", () => {
  it("cuts a rectangle in two along the line, the halves adding up", () => {
    const r = makeRect("r", 0, 0, 40, 20);
    const out = knifeCut([r], [10, -5], [10, 25], fresh);
    expect(out.cut).toEqual(["r"]);
    expect(out.made).toHaveLength(2);
    const [a, b] = out.items;
    const boxes = [itemBox(a)!, itemBox(b)!].sort((p, q) => p[0] - q[0]);
    expect(boxes[0].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, 10, 20]);
    expect(boxes[1].map((v) => Math.round(v * 1000) / 1000)).toEqual([10, 0, 40, 20]);
    expect(near(Math.abs(area(a)) + Math.abs(area(b)), 800, 1e-3)).toBe(true);
    expect(a.op).toBe("cut");
    expect(a.name).toBe(`${r.name} piece 1`);
  });

  it("goes right across: a short stroke over the edge still cuts the whole shape", () => {
    const r = makeRect("r", 0, 0, 40, 20);
    expect(knifePieces(r, [20, -2], [20, 3])).toHaveLength(2);
  });

  it("keeps holes with their piece and splits a hole the line crosses", () => {
    const outer = makeRect("o", 0, 0, 60, 20);
    const ring: Item = { id: "w", name: "Washer", op: "cut", kind: "shape", outlines: [...itemOutlinesOf(outer), ...itemOutlinesOf(makeCircle("h", 45, 10, 4))] };
    const pieces = knifePieces(ring, [20, -1], [20, 21])!;
    expect(pieces).toHaveLength(2);
    // The right piece still has its hole: two loops.
    const right = pieces.find((p) => p.some((o) => o.segments.some((s) => s.kind === "line" && (s.from[0] > 40 || s.to[0] > 40))))!;
    expect(right.length).toBe(2);
  });

  it("cuts a U into three pieces when the line crosses both arms", () => {
    // A U: 30 wide, arms 10 wide, 30 tall, 10 thick floor.
    const u: Item = {
      id: "u", name: "U", op: "cut", kind: "shape",
      outlines: [{ closed: true, segments: poly([[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]]) }],
    };
    expect(knifePieces(u, [-5, 20], [35, 20])).toHaveLength(3);
  });

  it("cuts open lines where they cross, and leaves words alone", () => {
    const l = makeLine("l", 0, 0, 40, 0);
    expect(knifePieces(l, [10, -5], [10, 5])).toHaveLength(2);
    expect(knifeCrosses(makeText("t", 0, 0, "Hi", 10), [5, -5], [5, 20])).toBe(false);
  });

  it("leaves shapes the stroke doesn't reach, and locked ones", () => {
    const a = makeRect("a", 0, 0, 10, 10);
    const b = { ...makeRect("b", 50, 0, 10, 10), locked: true };
    const out = knifeCut([a, b], [55, -5], [55, 20], fresh);
    expect(out.cut).toEqual([]);
    expect(out.items).toEqual([a, b]);
  });

  it("the store cuts in one undo step and selects the pieces", () => {
    useStore.setState({ history: { past: [], present: { ...newDocument(), items: [makeRect("r", 0, 0, 40, 20)] }, future: [] }, selection: [] });
    useStore.getState().knifeCut([10, -5], [10, 25]);
    const st = useStore.getState();
    expect(st.history.present.items).toHaveLength(2);
    expect(st.selection).toHaveLength(2);
    st.undo();
    expect(useStore.getState().history.present.items).toHaveLength(1);
  });
});

describe("inlay", () => {
  it("is the shape, smaller all round by the gap, to the right", () => {
    const r = makeRect("r", 0, 0, 40, 20);
    const p = inlayPiece([r], 0.5, false, 10, "i")!;
    const b = itemBox(p)!.map((v) => Math.round(v * 1000) / 1000);
    expect(b).toEqual([50.5, 0.5, 89.5, 19.5]);
    expect(near(Math.abs(area(p)), 39 * 19, 1e-3)).toBe(true);
    expect(p.op).toBe("cut");
    expect(p.name).toBe(`Inlay of ${r.name}`);
  });

  it("at gap 0 is the same size; mirrored, it reads backwards", () => {
    const tri: Item = { id: "t", name: "T", op: "cut", kind: "shape", outlines: [{ closed: true, segments: poly([[0, 0], [30, 0], [0, 10]]) }] };
    const p = inlayPiece([tri], 0, true, 10, "i")!;
    const b = itemBox(p)!;
    expect(near(b[0], 40, 1e-9) && near(b[2], 70, 1e-9)).toBe(true);
    expect(near(Math.abs(area(p)), 150, 1e-6)).toBe(true);
    // The tall corner was at the left; mirrored it's at the right.
    const pts = itemRings(p)[0];
    const tall = pts.find((q) => near(q[1], 10, 1e-9))!;
    expect(near(tall[0], 70, 1e-9)).toBe(true);
  });

  it("nothing left when too thin for the gap", () => {
    expect(inlayPiece([makeRect("r", 0, 0, 40, 1)], 0.6, false, 10, "i")).toBeNull();
  });

  it("previews in a dry run without changing the design", () => {
    useStore.setState({ history: { past: [], present: { ...newDocument(), items: [makeRect("r", 0, 0, 40, 20)] }, future: [] }, selection: ["r"] });
    const r = dryRun((s) => s.inlaySelected(0.1, false));
    expect(r.after.items).toHaveLength(2);
    expect(useStore.getState().history.present.items).toHaveLength(1);
  });
});

function poly(pts: [number, number][]) {
  return pts.map((p, i) => ({ kind: "line" as const, from: p, to: pts[(i + 1) % pts.length] }));
}
function itemOutlinesOf(it: Item): Outline[] {
  return itemRings(it).map((r) => ({ closed: true, segments: poly(r as [number, number][]) }));
}
