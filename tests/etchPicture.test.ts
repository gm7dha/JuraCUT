import { describe, expect, it } from "vitest";
import { MOST_PICTURE_PIXELS, MOST_PICTURE_SIDE, pictureBox, pictureSize } from "../src/model/etchPicture";

describe("contour etch picture", () => {
  it("is the asked detail when it fits", () => {
    const s = pictureSize(400, 280, 10);
    expect(s.w).toBe(4000);
    expect(s.h).toBe(2800);
    expect(s.shrunk).toBe(false);
  });
  it("is made smaller, keeping its shape, past what browsers draw", () => {
    const s = pictureSize(416, 290, 20);
    expect(s.shrunk).toBe(true);
    expect(s.w * s.h).toBeLessThanOrEqual(MOST_PICTURE_PIXELS);
    expect(Math.max(s.w, s.h)).toBeLessThanOrEqual(MOST_PICTURE_SIDE);
    expect(Math.abs(s.w / s.h - 416 / 290)).toBeLessThan(0.01);
    const long = pictureSize(2000, 50, 10);
    expect(long.w).toBeLessThanOrEqual(MOST_PICTURE_SIDE);
  });
  it("leaves a little bare surface round the etch", () => {
    const [x, y, w, h] = pictureBox([0, -300, 400, 0]);
    expect(x).toBeCloseTo(-8);
    expect(y).toBeCloseTo(-308);
    expect(w).toBeCloseTo(416);
    expect(h).toBeCloseTo(316);
  });
});
