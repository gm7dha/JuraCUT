import { describe, expect, it } from "vitest";
import { cleanSpec, freePresetName, MOST_PRESETS, presetName, readPresets, withoutPreset, withPreset, type Preset } from "../src/model/presets";
import { SLICE_DEFAULTS, type SliceSpec } from "../src/terrain/slices";
import { RELIEF_DEFAULTS, type ReliefSpec } from "../src/terrain/relief";

const place = { placeId: "arran", ref: "", kmWide: 20, kmTall: 20 };
const OPT = ["leaveOut", "baseAngle", "details", "brand"];

describe("presets", () => {
  it("saves and reads back a whole Island in slices set-up", () => {
    const spec: SliceSpec = { ...SLICE_DEFAULTS, fins: 42, base: "rect", baseAngle: 25, brand: true, details: true, leaveOut: ["a1", "b2"], name: "Isle of Arran" };
    const list = withPreset<SliceSpec>([], { name: "  Arran   gift box ", place, spec, extra: { sheets: { on: true } } });
    expect(list[0].name).toBe("Arran gift box");
    const back = readPresets(JSON.stringify(list), SLICE_DEFAULTS, OPT);
    expect(back).toEqual(list);
  });
  it("replaces one of the same name where it is, and deletes by name", () => {
    let list: Preset<ReliefSpec>[] = [];
    list = withPreset(list, { name: "A", place, spec: RELIEF_DEFAULTS });
    list = withPreset(list, { name: "B", place, spec: RELIEF_DEFAULTS });
    list = withPreset(list, { name: "A", place, spec: { ...RELIEF_DEFAULTS, size: 180 } });
    expect(list.map((p) => p.name)).toEqual(["A", "B"]);
    expect(list[0].spec.size).toBe(180);
    expect(withoutPreset(list, "A").map((p) => p.name)).toEqual(["B"]);
    expect(withPreset(list, { name: "   ", place, spec: RELIEF_DEFAULTS })).toBe(list);
  });
  it("leaves out settings of the wrong kind or unknown ones, and broken presets", () => {
    const s = cleanSpec({ fins: "lots", size: 200, angle: Infinity, hack: 1, baseAngle: 10, leaveOut: [1, 2], brand: true }, SLICE_DEFAULTS, OPT);
    expect(s.fins).toBe(SLICE_DEFAULTS.fins);
    expect(s.size).toBe(200);
    expect(s.angle).toBe(SLICE_DEFAULTS.angle);
    expect("hack" in s).toBe(false);
    expect(s.baseAngle).toBe(10);
    expect(s.leaveOut).toBeUndefined();
    expect(s.brand).toBe(true);
    expect(readPresets("not json", RELIEF_DEFAULTS, [])).toEqual([]);
    expect(readPresets(null, RELIEF_DEFAULTS, [])).toEqual([]);
    const text = JSON.stringify([{ name: "ok", place, spec: {} }, { name: "no place", spec: {} }, { name: "ok", place, spec: {} }, 5, { place }]);
    expect(readPresets(text, RELIEF_DEFAULTS, []).map((p) => p.name)).toEqual(["ok"]);
  });
  it("keeps at most so many, and finds a free name", () => {
    let list: Preset<ReliefSpec>[] = [];
    for (let k = 0; k < MOST_PRESETS + 5; k++) list = withPreset(list, { name: `P${k}`, place, spec: RELIEF_DEFAULTS });
    expect(list.length).toBe(MOST_PRESETS);
    expect(list[list.length - 1].name).toBe(`P${MOST_PRESETS + 4}`);
    expect(freePresetName([], "Mull")).toBe("Mull");
    expect(freePresetName([{ name: "Mull", place, spec: 1 }, { name: "Mull 2", place, spec: 1 }], "Mull")).toBe("Mull 3");
    expect(presetName("x".repeat(100)).length).toBe(60);
  });
});
