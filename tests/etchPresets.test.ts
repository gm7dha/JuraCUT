import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { etchGround, makeEtch, ETCH_DEFAULTS, ETCH_OPTIONAL } from "../src/terrain/contourEtch";
import { ISLANDS } from "../src/terrain/islands";
import { READY_ETCH_PRESETS, SCOTLAND_MUNROS } from "../src/model/etchPresets";
import { cleanSpec, readPresets } from "../src/model/presets";
import { etchItems, etchOnBed } from "../src/model/etchItems";
import { boxOfItems } from "../src/model/repeat";
import { R1_BED } from "../src/geometry/segments";

describe("ready-made contour etch presets", () => {
  const s = SCOTLAND_MUNROS.spec;

  it("is Scotland with the 282 Munros only, on black anodised aluminium", () => {
    expect(READY_ETCH_PRESETS).toContain(SCOTLAND_MUNROS);
    expect(ISLANDS.some((p) => p.id === SCOTLAND_MUNROS.place.placeId)).toBe(true);
    expect(s.surface).toBe("aluminium");
    expect(s.hills).toBe("munros");
    expect(s.land).toBe("all");
    expect(s.name).toBe("");
    expect(s.scaleBar).toBe(false);
    expect(s.markStyle).toBe("filled");
    // Nothing from the map.
    for (const k of ["towns", "villages", "hamlets", "lochs", "reservoirs", "woods", "rivers", "rail", "tracks", "waterNames", "contourLabels"] as const) expect(s[k]).toBe(false);
    expect(s.paths).toBe("none");
    // Every setting is one the window knows (so saving it under another name keeps it all).
    for (const k of Object.keys(ETCH_DEFAULTS)) expect(k in s).toBe(true);
  });

  it("survives being saved and read back", () => {
    const optional = ETCH_OPTIONAL;
    const back = readPresets(JSON.stringify([SCOTLAND_MUNROS]), ETCH_DEFAULTS, optional);
    expect(back[0].spec).toEqual(cleanSpec(s, ETCH_DEFAULTS, optional));
    expect(back[0].spec).toEqual(s);
  });

  it("fits an A3 sheet with every isle from St Kilda to the Out Skerries in", () => {
    const area = ISLANDS.find((p) => p.id === "scotland")!;
    // A pretend Scotland: a mainland plus the far-flung isles at the area's extremes.
    const blobs: [number, number, number][] = [
      [8000, 900000, 2500], // St Kilda (Soay)
      [472000, 1170000, 1500], // Bound Skerry, Out Skerries
      [461000, 1218000, 1500], // Out Stack, Unst
      [214000, 531000, 2000], // Mull of Galloway
      [250000, 800000, 90000], // the mainland
    ];
    const grid = gridFrom(area.sw, area.width, area.height, 1000, (e, n) => {
      let h = -10;
      for (const [x, y, r] of blobs) h = Math.max(h, 600 * (1 - Math.hypot(e - x, n - y) / r));
      return h;
    });
    const g = etchGround(grid, { sw: area.sw, width: area.width, height: area.height, only: area.only }, s);
    const etch = makeEtch(g, s, null, grid);
    const f = g.relief.frame!;
    const [w, h] = [Math.min(f.w, f.h), Math.max(f.w, f.h)];
    expect(h).toBeLessThanOrEqual(420);
    expect(w).toBeLessThanOrEqual(297);
    expect(h).toBeGreaterThan(400);
    // Every isle kept.
    expect(g.relief.islands.filter((i) => i.kept).length).toBe(blobs.length);
    expect(etch.lines.some((l) => l.layer === "coast")).toBe(true);
    // Upright it's deeper than the R1's bed, so it goes on turned a quarter, and then fits.
    let k = 0;
    const laid = etchOnBed(etchItems(etch, s, "Scotland", () => `i${k++}`), R1_BED);
    expect(laid.turned).toBe(true);
    const b = boxOfItems(laid.items)!;
    expect(b[0]).toBeCloseTo(10, 6);
    expect(b[1]).toBeCloseTo(10, 6);
    expect(b[2]).toBeLessThanOrEqual(R1_BED[0]);
    expect(b[3]).toBeLessThanOrEqual(R1_BED[1]);
    expect(b[2] - b[0]).toBeGreaterThan(b[3] - b[1]);
  });
});
