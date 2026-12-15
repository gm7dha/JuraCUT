import { describe, expect, it } from "vitest";
import { useStore } from "../src/model/store";
import { itemBox, makeRect } from "../src/model/shapes";
import type { Item } from "../src/model/types";

describe("bugs the shake test found", () => {
  it("Tidy up lines takes away a shape that was nothing but pieces of no length (it was left with no size)", () => {
    const st = useStore.getState();
    st.newDocument();
    const scrap: Item = {
      id: "s",
      name: "Scrap",
      op: "cut",
      kind: "shape",
      outlines: [
        { segments: [{ kind: "line", from: [5, 5], to: [5, 5] }], closed: false },
        { segments: [{ kind: "line", from: [9, 9], to: [9, 9] }], closed: false },
      ],
    };
    const plate = makeRect("p", 0, 0, 20, 10);
    st.addItems([plate, scrap], { select: false });
    useStore.getState().select(["s", "p"]);
    useStore.getState().tidySelected(0.1);
    const s = useStore.getState();
    expect(s.history.present.items.map((it) => it.id)).toEqual(["p"]);
    for (const it of s.history.present.items) expect(itemBox(it)).not.toBe(null);
    expect(s.selection).toEqual(["p"]);
  });
});
