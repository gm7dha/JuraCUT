import { describe, expect, it } from "vitest";
import { dryRun, useStore } from "../src/model/store";
import { makeRect } from "../src/model/shapes";

describe("a dry run of an action", () => {
  it("shows the result without changing the design", () => {
    const st = useStore.getState();
    st.newDocument();
    st.addItems([makeRect("r1", 10, 10, 40, 20)], { select: true });
    const before = useStore.getState().history;
    const run = dryRun((s) => s.repeatSelected(3, 1, 5, 5));
    expect(run.after.items.length).toBe(3);
    expect(run.before.items.length).toBe(1);
    expect(useStore.getState().history).toBe(before);
    expect(useStore.getState().history.present.items.length).toBe(1);
  });
  it("catches what the action would have said", () => {
    const toasts = useStore.getState().toasts.length;
    const run = dryRun((s) => s.outlineSelected(50, true, true));
    expect(run.message).toMatch(/too thin/);
    expect(run.after).toBe(run.before);
    expect(useStore.getState().toasts.length).toBe(toasts);
  });
});

import { readCode128 } from "../src/geometry/barcode";
describe("wrap outline and barcodes", () => {
  it("wraps one outline round two shapes", () => {
    const st = useStore.getState();
    st.newDocument();
    st.addItems([makeRect("a", 0, 0, 10, 10), makeRect("b", 30, 0, 10, 10)], { select: true });
    useStore.getState().select(["a", "b"]);
    useStore.getState().hullSelected();
    const it = useStore.getState().history.present.items.find((i) => i.name === "Wrap outline")!;
    expect(it.kind).toBe("shape");
    const pts = (it as { outlines: { segments: { from: number[] }[] }[] }).outlines[0].segments.map((s) => s.from);
    expect(pts.length).toBe(4);
  });
  it("makes a barcode that reads back, with its words grouped under it", () => {
    const st = useStore.getState();
    st.newDocument();
    st.addBarcode("JURA-42", 60, 15, true);
    const items = useStore.getState().history.present.items;
    expect(items.length).toBe(2);
    expect(items[0].group).toBeTruthy();
    expect(items[1].group).toBe(items[0].group);
    // Bars left to right → runs of modules, read back.
    const bars = (items[0] as { outlines: { segments: { from: number[]; to: number[] }[] }[] }).outlines
      .map((o) => { const xs = o.segments.map((s) => s.from[0]); return [Math.min(...xs), Math.max(...xs)]; })
      .sort((a, b) => a[0] - b[0]);
    const m = Math.min(...bars.map((b) => b[1] - b[0]));
    const runs: number[] = [];
    bars.forEach((b, i) => {
      if (i > 0) runs.push(Math.round((b[0] - bars[i - 1][1]) / m));
      runs.push(Math.round((b[1] - b[0]) / m));
    });
    expect(readCode128(runs)).toBe("JURA-42");
  });
});
