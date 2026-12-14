import { describe, expect, it } from "vitest";
import { classifyChart, cleaned, deltaE, findTints, labOf, tintFromRgb, toLab, traceDepths, usualDepths, type ChartPixels } from "../src/terrain/lochChart";
import { loopArea } from "../src/geometry/trace";
import { depthBandsText, readDepthBands, readMessage } from "../src/link/juraLink";
import { lochItems } from "../src/model/lochItems";
import { itemBox } from "../src/model/shapes";

// A pretend survey chart, 600 × 300 px: cream paper, a loch of four blue shades in nested ellipses with black contour
// lines between them, black sounding numbers and a name on the water, an island, and a lochan off to one side.
const W = 600;
const H = 300;
const PAPER: [number, number, number] = [244, 237, 214];
const SHADES: [number, number, number][] = [
  [208, 228, 242],
  [160, 200, 232],
  [108, 160, 214],
  [58, 108, 186],
];
const SIZES = [1, 0.75, 0.5, 0.25];
const loch = { cx: 300, cy: 150, rx: 260, ry: 90 };
const island = { cx: 120, cy: 150, rx: 14, ry: 10 };

function chart(seed = 3): ChartPixels {
  const rgba = new Uint8ClampedArray(W * H * 4);
  let s = seed;
  const noise = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return (s / 2147483648 - 0.5) * 12;
  };
  const inside = (x: number, y: number, k: number) => ((x - loch.cx) / (loch.rx * SIZES[k])) ** 2 + ((y - loch.cy) / (loch.ry * SIZES[k])) ** 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = PAPER;
      let band = -1;
      for (let k = 0; k < 4; k++) if (inside(x + 0.5, y + 0.5, k) <= 1) band = k;
      if (band >= 0) c = SHADES[band];
      if (((x + 0.5 - island.cx) / island.rx) ** 2 + ((y + 0.5 - island.cy) / island.ry) ** 2 <= 1) c = PAPER;
      // A lochan in the top-left corner, palest shade.
      if (Math.hypot(x - 40, y - 30) < 12) c = SHADES[0];
      // Contour lines: one pixel of ink where the band changes.
      for (let k = 0; k < 4; k++) if (Math.abs(Math.sqrt(inside(x + 0.5, y + 0.5, k)) - 1) * loch.ry * SIZES[k] < 0.6) c = [25, 25, 30];
      // Sounding numbers (little ink blocks) and a name.
      for (const [nx, ny] of [[200, 140], [330, 150], [420, 170], [260, 110], [300, 155]]) if (x >= nx && x < nx + 7 && y >= ny && y < ny + 9 && (x + y) % 3) c = [20, 20, 20];
      if (y >= 182 && y < 190 && x >= 240 && x < 360 && x % 4 !== 0) c = [30, 30, 40];
      const i = 4 * (y * W + x);
      rgba[i] = c[0] + noise();
      rgba[i + 1] = c[1] + noise();
      rgba[i + 2] = c[2] + noise();
      rgba[i + 3] = 255;
    }
  }
  return { rgba, width: W, height: H };
}

const px = chart();

describe("loch depths from a chart", () => {
  it("finds the four blue shades, palest first, and nothing from the paper or ink", () => {
    const tints = findTints(px);
    expect(tints).toHaveLength(4);
    for (let k = 0; k < 4; k++) expect(deltaE(tints[k].lab, toLab(...SHADES[k]))).toBeLessThan(4);
    expect(tints[0].lab[0]).toBeGreaterThan(tints[3].lab[0]);
  });

  it("gives the same shades every time", () => {
    expect(findTints(px)).toEqual(findTints(px));
  });

  it("finds no shades on plain paper", () => {
    const blank = { rgba: new Uint8ClampedArray(100 * 100 * 4).fill(240), width: 100, height: 100 };
    expect(findTints(blank)).toEqual([]);
  });

  it("traces nested bands whose areas match the chart's, with numbers, lines and the name cleaned away", () => {
    const tints = findTints(px).map((t) => t.lab);
    const c = classifyChart(px, null, tints);
    expect(c.filled).toBeGreaterThan(500);
    const size = 300; // mm across the 600 px side: 0.5 mm a pixel
    const d = traceDepths(c, { depths: [0, 50, 100, 200], size });
    expect(d.bands.map((b) => b.depth)).toEqual([0, 50, 100, 200]);
    const mm2 = (k: number) => Math.PI * loch.rx * loch.ry * SIZES[k] ** 2 * 0.25;
    const islandMm2 = Math.PI * island.rx * island.ry * 0.25;
    expect(Math.abs(d.bands[0].area / (mm2(0) - islandMm2) - 1)).toBeLessThan(0.015);
    for (let k = 1; k < 4; k++) expect(Math.abs(d.bands[k].area / mm2(k) - 1)).toBeLessThan(0.03);
    // The shallowest band has the loch's outside and the island (a hole); the lochan was left out.
    expect(d.bands[0].rings).toHaveLength(2);
    expect(d.bands[0].rings.filter((r) => loopArea(r) < 0)).toHaveLength(1);
    // The deeper bands are one piece each: no holes where the numbers were.
    for (let k = 1; k < 4; k++) expect(d.bands[k].rings).toHaveLength(1);
    expect(d.width).toBeCloseTo(300, 5);
    expect(d.warnings).toEqual([]);
  });

  it("keeps the lochan when asked for every stretch of water", () => {
    const tints = findTints(px).map((t) => t.lab);
    const d = traceDepths(classifyChart(px, null, tints), { depths: [0, 50, 100, 200], size: 300, biggestOnly: false });
    expect(d.bands[0].rings).toHaveLength(3);
  });

  it("works on a box round part of the chart and warns when the water reaches its edge", () => {
    const tints = findTints(px, [300, 0, 600, 300]).map((t) => t.lab);
    const d = traceDepths(classifyChart(px, [300, 0, 600, 300], tints), { depths: usualDepths(tints.length), size: 150 });
    expect(d.width).toBeCloseTo(150, 5);
    expect(d.warnings[0]).toMatch(/edge of the box/);
  });

  it("puts shades with the same depth together", () => {
    const tints = findTints(px).map((t) => t.lab);
    const d = traceDepths(classifyChart(px, null, tints), { depths: [0, 50, 50, 100], size: 300 });
    expect(d.bands.map((b) => b.depth)).toEqual([0, 50, 100]);
  });

  it("cleans specks and pinholes but keeps the outside", () => {
    const w = 20;
    const h = 20;
    const m = new Uint8Array(w * h);
    for (let y = 2; y < 18; y++) for (let x = 2; x < 18; x++) m[y * w + x] = 1;
    m[10 * w + 10] = 0; // a pinhole
    m[0] = 1; // a speck in the corner
    const c = cleaned(m, w, h, 4);
    expect(c[10 * w + 10]).toBe(1);
    expect(c[0]).toBe(0);
    expect(c[1 * w + 1]).toBe(0);
  });

  it("reads a yellowed scan as well: its paper is brought back to cream before the blues are judged", () => {
    // The whole chart yellowed: blue taken out of every pixel, as old paper and varnish do.
    const yellow = { ...px, rgba: px.rgba.map((v, i) => (i % 4 === 2 ? Math.max(0, v - 34) : i % 4 === 0 ? Math.min(255, v + 6) : v)) };
    const tints = findTints(yellow);
    expect(tints).toHaveLength(4);
    // Shown in the chart's own (yellowed) colours.
    expect(Math.abs(tints[0].rgb[2] - (SHADES[0][2] - 34))).toBeLessThan(8);
    const d = traceDepths(classifyChart(yellow, null, tints.map((t) => t.lab)), { depths: [0, 50, 100, 200], size: 300 });
    expect(d.bands.map((b) => b.depth)).toEqual([0, 50, 100, 200]);
    expect(Math.abs(d.bands[0].area / traceDepths(classifyChart(px, null, findTints(px).map((t) => t.lab)), { depths: [0, 50, 100, 200], size: 300 }).bands[0].area - 1)).toBeLessThan(0.02);
    // A shade picked by hand lands on the same one.
    const i = 4 * (150 * W + 300);
    const picked = tintFromRgb([yellow.rgba[i], yellow.rgba[i + 1], yellow.rgba[i + 2]], labOf(yellow, [0, 0, W, H]).shift);
    expect(deltaE(picked.lab, tints[3].lab)).toBeLessThan(10);
  });

  it("starts depths as the survey's keys usually go", () => {
    expect(usualDepths(8)).toEqual([0, 25, 50, 100, 150, 200, 300, 400]);
  });
});

describe("loch depths on the bed and sent to JuraCAD", () => {
  const tints = findTints(px).map((t) => t.lab);
  const d = traceDepths(classifyChart(px, null, tints), { depths: [0, 50, 100, 200], size: 300 });

  it("puts the shore, the contours and the name down as one group, 10 mm in", () => {
    let n = 0;
    const items = lochItems(d.bands, { shore: "score", name: "Loch Test" }, "Loch Test", () => `i${n++}`);
    expect(items.map((it) => it.name)).toEqual(["Loch Test — shore", "Loch Test — depth contours", "Loch Test — name"]);
    expect(items.map((it) => it.op)).toEqual(["score", "score", "engrave"]);
    expect(new Set(items.map((it) => it.group)).size).toBe(1);
    const shore = itemBox(items[0])!;
    expect(shore[0]).toBeCloseTo(10, 5);
    expect(shore[1]).toBeGreaterThan(10);
    const cut = lochItems(d.bands, { shore: "cut", name: "" }, "", () => `j${n++}`);
    expect(cut).toHaveLength(2);
    expect(cut[0].op).toBe("cut");
    expect(itemBox(cut[0])![1]).toBeCloseTo(10, 5);
  });

  it("sends the bands as a parcel JuraCAD can read, and refuses odd ones", () => {
    const text = depthBandsText({ name: "Loch Test", units: "ft", width: d.width, height: d.height, bands: d.bands.map((b) => ({ depth: b.depth, rings: b.rings })), source: "Murray & Pullar" });
    const back = readDepthBands(text)!;
    expect(back.bands.map((b) => b.depth)).toEqual([0, 50, 100, 200]);
    expect(back.bands[0].rings).toHaveLength(2);
    expect(back.source).toBe("Murray & Pullar");
    expect(readMessage({ type: "parcel", tab: "t", parcel: { id: "p", from: "juracut", to: "juracad", name: "Loch", kind: "depth-bands", content: text } })).toBeTruthy();
    const bad = (o: object) => readDepthBands(JSON.stringify({ format: "jura-depth-bands", version: 1, name: "x", units: "ft", width: 10, height: 10, bands: [{ depth: 0, rings: [[[0, 0], [1, 0], [0, 1]]] }], ...o }));
    expect(bad({})).toBeTruthy();
    expect(bad({ units: "fathoms" })).toBeNull();
    expect(bad({ bands: [{ depth: 5, rings: [[[0, 0], [1, 0], [0, 1]]] }, { depth: 5, rings: [[[0, 0], [1, 0], [0, 1]]] }] })).toBeNull();
    expect(bad({ bands: [{ depth: 0, rings: [[[0, 0], [1, 0]]] }] })).toBeNull();
    expect(readDepthBands("not json")).toBeNull();
  });
});
