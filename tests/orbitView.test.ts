import { describe, expect, it } from "vitest";
import { fitted, orbited, orbitViewBox, ORBIT_START, pannedBy, TILT_LEAST, TILT_MOST, zoomedAt, ZOOM_MOST } from "../src/model/orbitView";

const box: [number, number, number, number] = [-100, -150, 200, 250];

describe("turning the preview with the mouse", () => {
  it("drags across to turn it round and up and down to tip it, within limits", () => {
    const o = orbited(ORBIT_START, 50, 0);
    expect(o.turn).toBeCloseTo(ORBIT_START.turn + 20);
    expect(o.tilt).toBe(ORBIT_START.tilt);
    expect(orbited(ORBIT_START, 0, 1000).tilt).toBe(TILT_MOST);
    expect(orbited(ORBIT_START, 0, -1000).tilt).toBe(TILT_LEAST);
    // Round and round: the turn stays −180…180.
    const far = orbited(ORBIT_START, 2000, 0).turn;
    expect(far).toBeGreaterThanOrEqual(-180);
    expect(far).toBeLessThan(180);
    expect((((far - (ORBIT_START.turn + 800)) % 360) + 360) % 360).toBeCloseTo(0);
  });

  it("shows the whole frame at zoom 1, and zooms towards the pointer", () => {
    expect(orbitViewBox(box, ORBIT_START)).toEqual(box);
    const at: [number, number] = [40, -20];
    const z = zoomedAt(ORBIT_START, 2, at, box);
    const before = orbitViewBox(box, ORBIT_START);
    const after = orbitViewBox(box, z);
    expect(after[2]).toBeCloseTo(before[2] / 2);
    // The point under the pointer is at the same share across and down the view.
    expect((at[0] - after[0]) / after[2]).toBeCloseTo((at[0] - before[0]) / before[2]);
    expect((at[1] - after[1]) / after[3]).toBeCloseTo((at[1] - before[1]) / before[3]);
    expect(zoomedAt(ORBIT_START, 1e6, at, box).zoom).toBe(ZOOM_MOST);
  });

  it("moves with the pointer, and fits to what's drawn", () => {
    const p = pannedBy(ORBIT_START, 10, -5, 0.5);
    const v = orbitViewBox(box, p);
    expect(v[0]).toBeCloseTo(box[0] - 5);
    expect(v[1]).toBeCloseTo(box[1] + 2.5);
    const f = fitted(ORBIT_START, [0, 0, 50, 25], box);
    const fv = orbitViewBox(box, f);
    expect(fv[0] + fv[2] / 2).toBeCloseTo(25);
    expect(fv[1] + fv[3] / 2).toBeCloseTo(12.5);
    expect(fv[2]).toBeGreaterThanOrEqual(50);
    expect(fv[3]).toBeGreaterThanOrEqual(25);
    expect(Math.min(fv[2] / 50, fv[3] / 25)).toBeLessThan(1.1);
  });
});
