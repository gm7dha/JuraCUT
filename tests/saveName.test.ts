import { describe, expect, it } from "vitest";
import { withExtension } from "../src/app/download";

describe("the Save window's file name", () => {
  it("adds the extension once", () => {
    expect(withExtension("Island stand", ".juracut")).toBe("Island stand.juracut");
    expect(withExtension("Island stand.JURACUT", ".juracut")).toBe("Island stand.JURACUT");
  });
  it("leaves out what a computer won't take", () => {
    expect(withExtension('a/b:c*?"<>|', ".juracut")).toBe("abc.juracut");
    expect(withExtension("  ...  ", ".juracut")).toBe("");
  });
});
