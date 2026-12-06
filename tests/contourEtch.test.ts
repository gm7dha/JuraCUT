import { describe, expect, it } from "vitest";
import { gridFrom } from "../src/terrain/elevation";
import { gridToLatLon } from "../src/terrain/osGrid";
import { ETCH_DEFAULTS, etchGround, haloOf, inHalo, labelBox, labelHalo, makeEtch, marchingSquares, mainPoints, MAIN_VILLAGES, movedName, movedOffsets, withKeyHills, type EtchSpec } from "../src/terrain/contourEtch";
import { KEY_HILLS, keyHillsOf } from "../src/terrain/keyHills";
import { ISLANDS } from "../src/terrain/islands";
import { FONTS, textOutline } from "../src/geometry/text";
import { pathPoints } from "../src/geometry/segments";
import { etchQuery, mapTiles, mergeMaps, packMap, readEtchMap, unpackMap, MOST_TILES, type EtchMapPoint } from "../src/terrain/etchMap";
import { dashes, etchItems, lineOutlines, offsetLine } from "../src/model/etchItems";
import type { ReliefArea } from "../src/terrain/relief";

const area: ReliefArea = { sw: { e: 100000, n: 200000 }, width: 20000, height: 16000 };
// A round hill island 500 m high in the middle of the area.
const grid = gridFrom(area.sw, area.width, area.height, 50, (e, n) => Math.max(500 * (1 - Math.hypot(e - 110000, n - 208000) / 6000), -20));

/** A little OpenStreetMap file of things at OS grid places. */
function osm(): string {
  let id = 1;
  const nodes: string[] = [];
  const node = (e: number, n: number, tags: Record<string, string> = {}) => {
    const { lat, lon } = gridToLatLon({ e, n });
    const k = id++;
    const t = Object.entries(tags).map(([a, b]) => `<tag k="${a}" v="${b}"/>`).join("");
    nodes.push(`<node id="${k}" lat="${lat}" lon="${lon}"${t ? `>${t}</node>` : "/>"}`);
    return k;
  };
  const way = (wid: number, pts: [number, number][], tags: Record<string, string>, close = false) => {
    const ids = pts.map(([e, n]) => node(e, n));
    if (close) ids.push(ids[0]);
    return `<way id="${wid}">${ids.map((r) => `<nd ref="${r}"/>`).join("")}${Object.entries(tags).map(([a, b]) => `<tag k="${a}" v="${b}"/>`).join("")}</way>`;
  };
  const ways = [
    way(1, [[106000, 208000], [114000, 208000]], { highway: "primary", ref: "A841", name: "String Road" }),
    way(2, [[110000, 205000], [110000, 207800]], { highway: "path" }),
    way(3, [[108000, 209000], [108000, 209200]], { highway: "footway", footway: "sidewalk" }),
    way(4, [[105000, 206000], [105500, 206000]], { highway: "path" }),
    way(5, [[107000, 210000], [107800, 210000], [107800, 210600], [107000, 210600]], { natural: "water", name: "Loch Tana" }, true),
    way(6, [[112000, 205000], [113000, 205000], [113000, 206000], [112000, 206000]], { landuse: "reservoir" }, true),
    way(7, [[111000, 210000], [112500, 210000], [112500, 211500], [111000, 211500]], {}, true),
    way(8, [[109000, 204000], [111000, 204500]], { waterway: "stream" }),
    way(9, [[106000, 205000], [106500, 205000]], { highway: "service" }),
    // A hamlet drawn as an outline, a village named both as a dot and an outline, and a town as a relation.
    way(10, [[105200, 209200], [105600, 209200], [105600, 209600], [105200, 209600]], { place: "hamlet", name: "Glen Sannox" }, true),
    way(11, [[106800, 206800], [107200, 206800], [107200, 207200], [106800, 207200]], { place: "village", name: "Corrie" }, true),
    way(12, [[113500, 204000], [114000, 204000], [114000, 204500], [113500, 204500]], {}, true),
  ];
  node(110000, 208000, { natural: "peak", name: "Goat Fell", ele: "500" });
  node(107000, 207000, { place: "village", name: "Corrie" });
  node(113000, 209000, { place: "town", name: "Brodick" });
  const rels = [
    `<relation id="1"><member type="way" ref="7" role="outer"/><tag k="type" v="multipolygon"/><tag k="natural" v="wood"/><tag k="name" v="Big Wood"/></relation>`,
    `<relation id="2"><member type="way" ref="4" role=""/><tag k="type" v="route"/><tag k="route" v="hiking"/></relation>`,
    `<relation id="3"><member type="way" ref="12" role="outer"/><tag k="type" v="boundary"/><tag k="place" v="town"/><tag k="name" v="Lamlash"/></relation>`,
  ];
  return `<?xml version="1.0"?><osm version="0.6">${nodes.join("")}${ways.join("")}${rels.join("")}</osm>`;
}

describe("contour etch", () => {
  it("draws contours where the ground crosses each level", () => {
    // A cone 100 high, radius 50 (in lattice units of 1 mm): the 50 level is a circle of radius 25.
    const w = 101;
    const v = new Float32Array(w * w);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) v[j * w + i] = 100 - 2 * Math.hypot(i - 50, j - 50);
    const runs = marchingSquares(v, w, w, 1, 50);
    expect(runs.length).toBe(1);
    const r = runs[0];
    expect(Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1])).toBeLessThan(1e-9);
    for (const p of r) expect(Math.hypot(p[0] - 50, p[1] - 50)).toBeCloseTo(25, 0);
  });

  it("makes contours every so many metres over the island, the hundreds thicker", () => {
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 50, index: 100, frame: 0, knockout: false };
    const ground = etchGround(grid, area, s);
    const levels = [...new Set(ground.contours.map((c) => c.level))];
    expect(levels).toEqual([50, 100, 150, 200, 250, 300, 350, 400, 450]);
    for (const c of ground.contours) expect(c.closed).toBe(true);
    const etch = makeEtch(ground, s, null, grid);
    const index = etch.lines.filter((l) => l.layer === "index");
    expect(index.length).toBe(4);
    for (const l of index) expect(l.weight).toBe(2);
    expect(etch.lines.filter((l) => l.layer === "coast").length).toBeGreaterThan(0);
    // Heights written along the thick ones.
    expect(etch.labels.filter((l) => l.layer === "contour").map((l) => l.text).sort()).toContain("200");
  });

  it("reads the map's roads, paths, water, woods and names", () => {
    const m = readEtchMap(osm());
    const kinds = Object.fromEntries(m.lines.map((l) => [l.id, l.kind]));
    expect(kinds).toEqual({ w1: "primary", w2: "path", w4: "path", w8: "stream", w9: "service" });
    expect(m.lines.find((l) => l.id === "w4")?.hike).toBe(true);
    expect(m.lines.find((l) => l.id === "w1")?.ref).toBe("A841");
    expect(m.areas.map((a) => [a.id, a.kind, a.water ?? ""]).sort()).toEqual([["r1", "wood", ""], ["w5", "water", "loch"], ["w6", "water", "reservoir"]]);
    expect(m.points.find((p) => p.kind === "peak")).toMatchObject({ name: "Goat Fell", ele: 500 });
    expect(m.points.find((p) => p.name === "Corrie")?.place).toBe("village");
    // Places on the OS grid to within a metre.
    const peak = m.points.find((p) => p.kind === "peak")!;
    expect(Math.hypot(peak.at[0] - 110000, peak.at[1] - 208000)).toBeLessThan(1);
  });

  it("names places drawn as outlines too, once each", () => {
    const m = readEtchMap(osm());
    const names = m.points.map((p) => p.name).sort();
    expect(names).toEqual(["Brodick", "Corrie", "Glen Sannox", "Goat Fell", "Lamlash"]);
    const glen = m.points.find((p) => p.name === "Glen Sannox")!;
    expect(glen.kind === "place" && glen.place).toBe("hamlet");
    expect(Math.hypot(glen.at[0] - 105400, glen.at[1] - 209400)).toBeLessThan(150);
    expect(m.points.find((p) => p.name === "Lamlash")!.place).toBe("town");
    // Woods and hamlets are named unless turned off, and names come before the contour heights.
    expect(ETCH_DEFAULTS.woodNames && ETCH_DEFAULTS.hamlets).toBe(true);
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const e = makeEtch(etchGround(grid, area, s), s, m, grid);
    for (const n of ["Brodick", "Corrie", "Glen Sannox", "Big Wood"]) expect(e.labels.some((l) => l.text === n), n).toBe(true);
    expect(e.labels.some((l) => l.text.startsWith("Goat Fell"))).toBe(true);
    expect(e.namesLeftOut).toBeGreaterThanOrEqual(0);
  });

  it("hides names clicked off, keeping them in place to click back", () => {
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const g = etchGround(grid, area, s);
    const all = makeEtch(g, s, m, grid);
    const brodick = all.labels.find((l) => l.text === "Brodick")!;
    expect(brodick.id).toBeTruthy();
    expect(all.labels.filter((l) => l.layer === "contour").every((l) => !!l.id)).toBe(true);
    const hid = makeEtch(g, { ...s, hiddenNames: [brodick.id!] }, m, grid);
    expect(hid.labels.some((l) => l.text === "Brodick")).toBe(false);
    expect(hid.hiddenLabels.map((l) => l.text)).toEqual(["Brodick"]);
    expect(hid.hiddenLabels[0].at).toEqual(brodick.at);
    expect(hid.pickedOff).toBe(all.pickedOff + 1);
    // Every other name stays exactly where it was.
    expect(hid.labels.map((l) => [l.text, l.at])).toEqual(all.labels.filter((l) => l.text !== "Brodick").map((l) => [l.text, l.at]));
    // The same id comes back however the map's put together.
    const again = makeEtch(g, s, mergeMaps([m, m]), grid);
    expect(again.labels.find((l) => l.text === "Brodick")!.id).toBe(brodick.id);
  });

  it("moves a name where it's dragged, the lines broken round it there instead", () => {
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const g = etchGround(grid, area, s);
    const before = makeEtch(g, s, m, grid);
    const corrie = before.labels.find((l) => l.text === "Corrie")!;
    expect(corrie.home).toBeTruthy();
    // Offsets round-trip through the preset-friendly list.
    const list = movedName(undefined, corrie.id!, [12, -8]);
    expect(movedOffsets(list).get(corrie.id!)).toEqual([12, -8]);
    expect(movedName(list, corrie.id!, null)).toBeUndefined();
    const after = makeEtch(g, { ...s, movedNames: list }, m, grid);
    const moved = after.labels.find((l) => l.text === "Corrie")!;
    expect(moved.moved).toBe(true);
    expect(moved.at[0]).toBeCloseTo(corrie.home![0] + 12, 6);
    expect(moved.at[1]).toBeCloseTo(corrie.home![1] - 8, 6);
    // Lines stop round it where it is now, and come back where it was.
    const now = labelHalo(moved)!;
    const was = labelHalo(corrie)!;
    const etched = (e: typeof after) => e.lines.filter((l) => l.layer !== "frame" && l.layer !== "mark").flatMap((l) => l.pts);
    expect(etched(after).some((p) => inHalo(now, p))).toBe(false);
    expect(etched(before).some((p) => inHalo(was, p))).toBe(false);
    expect(etched(after).some((p) => inHalo(was, p))).toBe(true);
    // No other name sits on it.
    const b = labelBox(moved)!;
    for (const l of after.labels) {
      if (l === moved) continue;
      const o = labelBox(l)!;
      expect(o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1], l.text).toBe(false);
    }
  });

  it("keeps only the main hills and towns when asked", () => {
    const pt = (o: Partial<EtchMapPoint>): EtchMapPoint => ({ kind: "peak", name: "x", at: [0, 0], ...o });
    const hills = Array.from({ length: 10 }, (_, i) => pt({ name: `Hill ${i}`, ele: 100 + i * 50 }));
    const famous = pt({ name: "Wee Famous", ele: 120, notable: true });
    const town = pt({ kind: "place", place: "town", name: "Brodick" });
    const villages = Array.from({ length: 11 }, (_, i) => pt({ kind: "place", place: "village", name: `V${i}` }));
    const big = pt({ kind: "place", place: "village", name: "Big", population: 900 });
    const known = pt({ kind: "place", place: "village", name: "Known", notable: true });
    const hamlet = pt({ kind: "place", place: "hamlet", name: "Tiny", population: 40 });
    const hut = pt({ kind: "hut", name: "Bothy" });
    const all = [...hills, famous, town, ...villages, big, known, hamlet, hut];
    const main = mainPoints(all, (p) => p.ele ?? 0);
    // The six highest, and the famous little one.
    expect(hills.filter((h) => main.has(h)).map((h) => h.name)).toEqual(["Hill 4", "Hill 5", "Hill 6", "Hill 7", "Hill 8", "Hill 9"]);
    expect(main.has(famous)).toBe(true);
    expect(main.has(town)).toBe(true);
    // The big village first, then the well known one, then others up to eight.
    expect(main.has(big) && main.has(known)).toBe(true);
    expect([...main].filter((p) => p.place === "village").length).toBe(MAIN_VILLAGES);
    expect(main.has(hamlet) || main.has(hut)).toBe(false);

    // In the etch: hamlets and the unknown little hills go.
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const g = etchGround(grid, area, s);
    const every = makeEtch(g, s, m, grid).labels.map((l) => l.text);
    const mainOnly = makeEtch(g, { ...s, mainOnly: true }, m, grid).labels.map((l) => l.text);
    expect(every).toContain("Glen Sannox");
    expect(mainOnly).not.toContain("Glen Sannox");
    expect(mainOnly).toContain("Brodick");
    expect(mainOnly).toContain("Corrie");
    expect(mainOnly.some((t) => t.startsWith("Goat Fell"))).toBe(true);
  });

  it("reads which hills and towns are well known, and how many live there", () => {
    const m = readEtchMap(`<osm><node id="1" lat="55.62" lon="-5.19"><tag k="natural" v="peak"/><tag k="name" v="Goat Fell"/><tag k="corbett" v="yes"/></node><node id="2" lat="55.58" lon="-5.14"><tag k="place" v="village"/><tag k="name" v="Brodick"/><tag k="population" v="1,200"/></node><node id="3" lat="55.6" lon="-5.2"><tag k="natural" v="peak"/><tag k="name" v="Wee Hill"/></node></osm>`);
    expect(m.points.find((p) => p.name === "Goat Fell")!.notable).toBe(true);
    expect(m.points.find((p) => p.name === "Wee Hill")!.notable).toBeUndefined();
    expect(m.points.find((p) => p.name === "Brodick")!.population).toBe(1200);
    const back = unpackMap(packMap(m, 1000), 2000)!;
    // Kept in the browser with the same notes (places to the nearest metre).
    const plain = (ps: EtchMapPoint[]) => ps.map(({ at: _at, ...p }) => p);
    expect(plain(back.points)).toEqual(plain(m.points));
  });

  it("always names an island's key hills: missing from the map, crowded out or filtered", () => {
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const g = etchGround(grid, area, s);
    // A key hill the map hasn't got is added; one it has (Goat Fell, 300 m off) is the map's own.
    const keys = [
      { name: "Goat Fell", ele: 874, at: [110200, 208200] as [number, number] },
      { name: "Wee Ben", ele: 300, at: [112000, 207000] as [number, number] },
    ];
    const e = makeEtch(g, { ...s, mainOnly: true }, m, grid, keys);
    const texts = e.labels.map((l) => l.text);
    expect(texts).toContain("Goat Fell 500");
    expect(texts.some((t) => t.startsWith("Wee Ben"))).toBe(true);
    // A name dragged right on top of Goat Fell doesn't push it off the map.
    const corrie = makeEtch(g, s, m, grid, keys).labels.find((l) => l.text === "Corrie")!;
    const goat = makeEtch(g, s, m, grid, keys).labels.find((l) => l.text === "Goat Fell 500")!;
    const onTop = movedName(undefined, corrie.id!, [goat.at[0] - corrie.home![0], goat.at[1] - corrie.home![1]]);
    const crowded = makeEtch(g, { ...s, movedNames: onTop }, m, grid, keys);
    expect(crowded.labels.some((l) => l.text === "Goat Fell 500")).toBe(true);
    // withKeyHills on its own: the highest hill is always a key one.
    const pts: EtchMapPoint[] = [
      { kind: "peak", name: "Low", ele: 100, at: [0, 0] },
      { kind: "peak", name: "High", ele: 900, at: [5000, 0] },
    ];
    const k = withKeyHills(pts, [], (p) => p.ele ?? 0);
    expect([...k.keys].map((p) => p.name)).toEqual(["High"]);
  });

  it("has key hills for every island in the list, each inside its island's area", () => {
    for (const isl of ISLANDS) {
      const hills = keyHillsOf(isl.id);
      expect(hills.length, isl.id).toBeGreaterThan(0);
      expect(hills.length, isl.id).toBe(KEY_HILLS[isl.id].length);
      for (const h of hills) {
        expect(h.at[0] >= isl.sw.e && h.at[0] <= isl.sw.e + isl.width && h.at[1] >= isl.sw.n && h.at[1] <= isl.sw.n + isl.height, `${isl.id}: ${h.name}`).toBe(true);
      }
      // The first listed is the highest.
      expect(Math.max(...hills.map((h) => h.ele)), isl.id).toBe(hills[0].ele);
    }
    expect(keyHillsOf("arran")[0].name).toBe("Goat Fell");
  });

  it("puts on what's ticked, leaves off what isn't, and what's picked off by hand", () => {
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 50, frame: 0 };
    const ground = etchGround(grid, area, s);
    const on = makeEtch(ground, s, m, grid);
    const ids = (e: typeof on, layer: string) => [...new Set(e.lines.filter((l) => l.layer === layer).map((l) => l.id))];
    expect(ids(on, "road")).toEqual(["w1"]);
    // The path climbing to the summit is a hill path; the one on a walking route too; the pavement is never drawn.
    expect(ids(on, "path").sort()).toEqual(["w2", "w4"]);
    expect(ids(on, "stream")).toEqual([]);
    expect(ids(on, "water").sort()).toEqual(["w5", "w6"]);
    expect(ids(on, "wood")).toEqual(["r1"]);
    const names = on.labels.map((l) => l.text);
    expect(names).toContain("Goat Fell 500");
    expect(names).toContain("Corrie");
    expect(names).toContain("Brodick");
    expect(names).toContain("Loch Tana");
    expect(on.lines.some((l) => l.layer === "mark")).toBe(true);
    // No two names overlap.
    const boxes = on.labels.map((l) => labelBox(l)!);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], `${on.labels[i].text} / ${on.labels[j].text}`).toBe(false);
      }
    const fewer = makeEtch(ground, { ...s, roadPrimary: false, paths: "all", streams: true, roadService: true, dropped: ["w5"], peakHeights: false, lochs: false }, m, grid);
    expect(ids(fewer, "road")).toEqual(["w9"]);
    expect(ids(fewer, "stream")).toEqual(["w8"]);
    expect(ids(fewer, "water")).toEqual(["w6"]);
    expect(fewer.labels.map((l) => l.text)).toContain("Goat Fell");
    const picked = makeEtch(ground, { ...s, dropped: ["w1", "w2"] }, m, grid);
    expect(ids(picked, "road")).toEqual([]);
    expect(ids(picked, "path")).toEqual(["w4"]);
    expect(picked.pickedOff).toBe(2);
  });

  it("keeps lines clear of the names", () => {
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 10, frame: 0 };
    const ground = etchGround(grid, area, s);
    const e = makeEtch(ground, s, m, grid);
    const label = e.labels.find((l) => l.text === "Brodick")!;
    const h = labelHalo(label)!;
    const letters = textOutline(FONTS[label.font], label.text, label.size, "centre").loops.map((lp) => pathPoints(lp, true));
    const r = (label.angle * Math.PI) / 180;
    // Distance from a board point to the nearest letter edge.
    const toLetters = (p: [number, number]) => {
      const dx = p[0] - label.at[0];
      const dy = p[1] - label.at[1];
      const q = [dx * Math.cos(r) + dy * Math.sin(r), -dx * Math.sin(r) + dy * Math.cos(r)];
      let best = Infinity;
      for (const lp of letters)
        for (let i = 0; i < lp.length; i++) {
          const a = lp[i];
          const b = lp[(i + 1) % lp.length];
          const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ex + (q[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)));
          best = Math.min(best, Math.hypot(q[0] - a[0] - t * ex, q[1] - a[1] - t * ey));
        }
      return best;
    };
    let nearBox = 0;
    const b = labelBox(label)!;
    for (const l of e.lines)
      if (l.layer !== "frame" && l.layer !== "mark")
        for (const p of l.pts) {
          expect(inHalo(h, p), l.layer).toBe(false);
          expect(toLetters(p) > haloOf(label.size) * 0.8, l.layer).toBe(true);
          if (p[0] > b[0] - 0.3 && p[0] < b[2] + 0.3 && p[1] > b[1] - 0.3 && p[1] < b[3] + 0.3) nearBox++;
        }
    // The gap follows the letters: lines may come closer than the old box allowed.
    expect(nearBox).toBeGreaterThan(0);
    // Every name gets the same halo as the heights: no etched line comes within it.
    for (const label of e.labels) {
      const lh = labelHalo(label)!;
      for (const l of e.lines) if (l.layer !== "frame" && l.layer !== "mark") for (const p of l.pts) expect(inHalo(lh, p), `${label.text} / ${l.layer}`).toBe(false);
    }
  });

  it("puts it on the bed as scored lines and engraved names, thick lines doubled and dashes cut", () => {
    expect(offsetLine([[0, 0], [10, 0]], false, 0.5)).toEqual([[0, 0.5], [10, 0.5]]);
    const d = dashes([[0, 0], [10, 0]], false, 1, 1);
    expect(d.length).toBe(5);
    expect(lineOutlines({ pts: [[0, 0], [10, 0]], closed: false, layer: "road", weight: 3 }).length).toBe(3);
    const m = readEtchMap(osm());
    const s: EtchSpec = { ...ETCH_DEFAULTS, size: 200, interval: 50, name: "Testing", frame: 12 };
    const ground = etchGround(grid, area, s);
    const e = makeEtch(ground, s, m, grid);
    let k = 0;
    const items = etchItems(e, s, "Testing", () => `i${k++}`);
    const group = items[0].group;
    expect(items.every((it) => it.group === group)).toBe(true);
    expect(items.filter((it) => it.kind === "shape").every((it) => it.op === "score")).toBe(true);
    expect(items.filter((it) => it.kind === "text" && it.name.includes("Corrie")).every((it) => it.op === "engrave")).toBe(true);
    expect(items.some((it) => it.name === "Testing — roads")).toBe(true);
    expect(items.some((it) => it.name === "Testing — frame")).toBe(true);
  });

  it("fetches big islands in tiles, keeps them, and puts them back together", () => {
    const tiles = mapTiles({ e: 100000, n: 200000 }, 30000, 25000)!;
    expect(tiles.length).toBe(4);
    expect(mapTiles({ e: 0, n: 526000 }, 476000, 700000)).toBeNull();
    expect(MOST_TILES).toBeGreaterThanOrEqual(36);
    expect(etchQuery(tiles[0].sw, tiles[0].width, tiles[0].height)).toContain('way["highway"]');
    expect(etchQuery(tiles[0].sw, tiles[0].width, tiles[0].height, true)).toContain('way["building"]');
    const m = readEtchMap(osm());
    const back = unpackMap(packMap(m, 1000), 2000)!;
    expect(back.lines.map((l) => l.id)).toEqual(m.lines.map((l) => l.id));
    expect(back.points.length).toBe(m.points.length);
    expect(unpackMap(packMap(m, 1000), 1000 + 31 * 86400000)).toBeNull();
    expect(unpackMap("{not json", 0)).toBeNull();
    const merged = mergeMaps([m, m]);
    expect(merged.lines.length).toBe(m.lines.length);
    expect(merged.points.length).toBe(m.points.length);
  });
});
