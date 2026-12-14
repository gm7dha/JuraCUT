import { describe, expect, it } from "vitest";
import { jobTime, readSpeeds, STARTING_SPEEDS, timeText } from "../src/laser/estimate";
import { parseMaterial, materialForDesign } from "../src/model/materials";
import { newDocument, parseDocument, serializeDocument } from "../src/model/document";

describe("a rough job time", () => {
  it("adds up the burning", () => {
    const t = jobTime({ cut: 600, score: 1000, engrave: 100 }, { cut: 10, passes: 2, score: 100, engrave: 200, lineGap: 0.1 });
    expect(t.cut).toBeCloseTo(120);
    expect(t.score).toBeCloseTo(10);
    expect(t.engrave).toBeCloseTo(5);
    expect(t.total).toBeCloseTo(135);
  });
  it("says it in words", () => {
    expect(timeText(30)).toBe("under a minute");
    expect(timeText(135)).toBe("about 2 min");
    expect(timeText(85 * 60)).toBe("about 1 h 25 min");
    expect(timeText(120 * 60)).toBe("about 2 h");
  });
  it("reads speeds carefully", () => {
    expect(readSpeeds(STARTING_SPEEDS)).toEqual(STARTING_SPEEDS);
    expect(readSpeeds({ ...STARTING_SPEEDS, cut: -1 })).toBeUndefined();
    expect(readSpeeds("fast")).toBeUndefined();
  });
  it("keeps them with the material and the design", () => {
    const m = parseMaterial({ name: "3 mm ply", thickness: 3, kerf: 0.15, speeds: STARTING_SPEEDS })!;
    expect(m.speeds).toEqual(STARTING_SPEEDS);
    expect(parseMaterial({ name: "x", thickness: 3, kerf: 0.1 })!.speeds).toBeUndefined();
    const doc = { ...newDocument(), material: materialForDesign(m) };
    const back = parseDocument(JSON.parse(serializeDocument(doc)))!;
    expect(back.material.speeds).toEqual(STARTING_SPEEDS);
  });
});
