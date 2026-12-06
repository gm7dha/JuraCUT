import { describe, expect, it } from "vitest";
import { fullDetail, readHeights, terrariumHeight, worldPixel, FULL_ZOOM, MOST_FULL_TILES, type TilePixels } from "../src/terrain/elevation";
import { gridToLatLon } from "../src/terrain/osGrid";
import { ISLANDS } from "../src/terrain/islands";

/** A pretend tile server: a smooth hill whose height depends on where the pixel is on the Earth. */
function fakeLoader(calls: { n: number; most: number; now: number }) {
  return async (z: number, x: number, y: number): Promise<TilePixels> => {
    calls.n++;
    calls.now++;
    calls.most = Math.max(calls.most, calls.now);
    await new Promise((r) => setTimeout(r, 1));
    const data = new Uint8ClampedArray(256 * 256 * 4);
    for (let iy = 0; iy < 256; iy++)
      for (let ix = 0; ix < 256; ix++) {
        const size = 256 * 2 ** z;
        const [wx, wy] = [x * 256 + ix + 0.5, y * 256 + iy + 0.5];
        const lon = (wx / size) * 360 - 180;
        const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / size))) * 180) / Math.PI;
        const h = 400 + 300 * Math.sin(lat * 40) * Math.cos(lon * 30);
        const v = h + 32768;
        const k = (iy * 256 + ix) * 4;
        data[k] = Math.floor(v / 256);
        data[k + 1] = Math.floor(v % 256);
        data[k + 2] = Math.round((v - Math.floor(v)) * 256);
        data[k + 3] = 255;
      }
    calls.now--;
    return { width: 256, height: 256, data };
  };
}

describe("heights in full detail", () => {
  it("reads the same heights as point-by-point, a few tiles at a time, with progress", async () => {
    const sw = { e: 190000, n: 630000 };
    const [w, h] = [8000, 6000];
    const exactCalls = { n: 0, most: 0, now: 0 };
    const fullCalls = { n: 0, most: 0, now: 0 };
    const exact = await readHeights(fakeLoader(exactCalls), sw, w, h, 25, 12);
    let seen = 0;
    const full = await readHeights(fakeLoader(fullCalls), sw, w, h, 25, 12, { atOnce: 3, progress: (d) => (seen = d) });
    expect(full.nx).toBe(exact.nx);
    expect(full.ny).toBe(exact.ny);
    let worst = 0;
    for (let i = 0; i < full.h.length; i++) worst = Math.max(worst, Math.abs(full.h[i] - exact.h[i]));
    // Decimetres kept, and grid points placed by straight lines between exact ones: well under a metre either way.
    expect(worst).toBeLessThan(0.3);
    expect(fullCalls.most).toBeLessThanOrEqual(3);
    expect(seen).toBe(fullCalls.n);
    expect(terrariumHeight(128, 0, 0)).toBe(0);
    expect(worldPixel(0, 0, 0)).toEqual([128, 128]);
  });

  it("gets every island its height data's own detail, within the tile budget", () => {
    for (const isl of ISLANDS) {
      const f = fullDetail(isl.sw, isl.width, isl.height);
      expect(f.tiles, isl.id).toBeLessThanOrEqual(MOST_FULL_TILES);
      if (isl.id === "great-britain" || isl.id === "scotland") continue;
      // Every listed island: the finest tiles there are (≈ 21 m), Shetland's size allowing one step coarser (≈ 38 m).
      expect(f.zoom, isl.id).toBeGreaterThanOrEqual(isl.id === "shetland" ? FULL_ZOOM - 1 : FULL_ZOOM);
      expect(f.spacing, isl.id).toBeLessThan(45);
    }
    const arran = ISLANDS.find((i) => i.id === "arran")!;
    const lat = gridToLatLon({ e: arran.sw.e, n: arran.sw.n }).lat;
    expect(lat).toBeGreaterThan(55);
    expect(fullDetail(arran.sw, arran.width, arran.height).spacing).toBeLessThan(25);
  });
});
