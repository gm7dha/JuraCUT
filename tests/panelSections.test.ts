import { describe, expect, it } from "vitest";
import { OPEN_AT_FIRST, readOpen, withToggled } from "../src/model/panelSections";

describe("side panel sections", () => {
  it("start with only lining up open", () => {
    expect(readOpen(null)).toEqual(OPEN_AT_FIRST);
    expect(OPEN_AT_FIRST.lineup).toBe(true);
    expect(OPEN_AT_FIRST.more).toBe(false);
  });

  it("are remembered, and odd values fall back", () => {
    const open = withToggled(readOpen(null), "more");
    expect(open.more).toBe(true);
    expect(readOpen(JSON.stringify(open))).toEqual(open);
    expect(readOpen('{"more": "yes", "turn": true, "nonsense": 1}')).toEqual({ ...OPEN_AT_FIRST, turn: true });
    expect(readOpen("not json")).toEqual(OPEN_AT_FIRST);
  });
});
