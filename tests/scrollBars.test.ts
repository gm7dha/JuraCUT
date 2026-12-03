import { describe, expect, it } from "vitest";
import { SCROLL_ROOM, scrollBars, scrolledBy } from "../src/model/scrollBars";

// A 600 × 300 bed shown in a 1000 × 600 px area starting at (22, 22) (after the rulers).
const area: [number, number, number, number] = [22, 22, 1022, 622];
const bed: [number, number, number, number] = [0, 0, 600, 300];

describe("scroll bars", () => {
  it("shows none when everything is in view", () => {
    const fitted = { scale: 1.5, x: 72, y: 547 };
    expect(scrollBars(fitted, area, bed)).toEqual({ across: null, up: null });
  });
  it("shows the share in view, and where, when zoomed in", () => {
    // 4 px/mm: the bed is 2400 × 1200 px; the left edge of the bed (less the room) is at the area's left.
    const v = { scale: 4, x: 22 + SCROLL_ROOM * 4, y: 22 + (300 + SCROLL_ROOM) * 4 };
    const { across, up } = scrollBars(v, area, bed);
    const total = (600 + 2 * SCROLL_ROOM) * 4;
    expect(across!.start).toBeCloseTo(0, 9);
    expect(across!.size).toBeCloseTo(1000 / total, 9);
    // Top of the bed (plus room) at the top: the vertical thumb at the start too.
    expect(up!.start).toBeCloseTo(0, 9);
    expect(up!.size).toBeCloseTo(600 / ((300 + 2 * SCROLL_ROOM) * 4), 9);
  });
  it("counts shapes beside the bed, and what's in view though empty", () => {
    const v = { scale: 2, x: 22 + 20 * 2, y: 300 };
    const wide = scrollBars(v, area, [0, 0, 900, 300]).across!;
    expect(wide.to - wide.from).toBeCloseTo((900 + 2 * SCROLL_ROOM) * 2, 9);
    // Scrolled far off to the right of everything: the view itself counts, the thumb at the end.
    const off = scrollBars({ scale: 2, x: -5000, y: 300 }, area, bed).across!;
    expect(off.start + off.size).toBeCloseTo(1, 9);
  });
  it("moves the view by the thumb's drag, scaled to the track", () => {
    const v = { scale: 4, x: 102, y: 1302 };
    const across = scrollBars(v, area, bed).across!;
    // Dragging the thumb the whole track moves the view by everything there is, the other way.
    expect(scrolledBy(across, 1000, 1000)).toBeCloseTo(-(across.to - across.from), 9);
    expect(scrolledBy(across, 10, 0)).toBe(0);
  });
});
