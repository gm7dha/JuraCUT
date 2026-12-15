/**
 * A shake test: random designs (every kind of shape, some grouped, locked, hidden, turned or tiny) and random
 * selections, with every tool run on them in turn. Nothing may throw, every number left in the design must be a real
 * number, every shape must still have a size, and the design must save and open again the same.
 *
 * To hunt further by hand: FUZZ_SEED=<number> other designs, FUZZ_ROUNDS=<number> more of them, FUZZ_TRACE=1 each step
 * on stderr, FUZZ_DUMP=1 the design (as JSON, on stderr) before any step that threw or took over 10 s.
 */
import { describe, expect, it } from "vitest";
import { useStore, type State as StoreState } from "../src/model/store";
import { itemBox, itemOutlines, makeCircle, makeEllipse, makeLine, makePolygon, makeQr, makeRect, makeText } from "../src/model/shapes";
import { parseDocument, serializeDocument } from "../src/model/document";
import { makeSheet } from "../src/laser/sheet";
import { preflight } from "../src/model/preflight";
import type { Item, JuraCUTDocument } from "../src/model/types";

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomItems(rnd: () => number): Item[] {
  const n = 2 + Math.floor(rnd() * 6);
  const out: Item[] = [];
  for (let k = 0; k < n; k++) {
    const id = `f${k}`;
    const x = rnd() * 400;
    const y = rnd() * 200;
    // Now and then something tiny, to find divisions by nothing.
    const s = rnd() < 0.15 ? 0.01 + rnd() * 0.2 : 5 + rnd() * 80;
    const kind = Math.floor(rnd() * 9);
    let it: Item =
      kind === 0
        ? { ...makeRect(id, x, y, s, s * (0.3 + rnd())), radius: rnd() < 0.3 ? s / 5 : 0, angle: rnd() < 0.3 ? rnd() * 90 : 0 }
        : kind === 1
          ? makeCircle(id, x, y, s / 2)
          : kind === 2
            ? makeLine(id, x, y, x + s, y + (rnd() < 0.3 ? 0 : s / 2))
            : kind === 3
              ? makeText(id, x, y, rnd() < 0.5 ? "Hello" : "O8", Math.max(1, s / 3))
              : kind === 4
                ? makePolygon(id, x, y, s / 2, 3 + Math.floor(rnd() * 6), 90, rnd() < 0.4 ? 0.5 : undefined)
                : kind === 5
                  ? makeEllipse(id, x, y, s / 2, s / 3)
                  : kind === 6
                    ? makeQr(id, x, y, "https://example.com", Math.max(5, s))
                    : kind === 7
                      ? { id, name: "Shape", op: "cut", kind: "shape", outlines: itemOutlines(makePolygon("p", x, y, s / 2, 5, 90, 0.4)) }
                      : { ...makeRect(id, x, y, s, s), op: "score" };
    if (rnd() < 0.2) it = { ...it, op: rnd() < 0.5 ? "score" : "engrave" } as Item;
    if (rnd() < 0.08) it = { ...it, locked: true };
    if (rnd() < 0.08) it = { ...it, hidden: true };
    if (rnd() < 0.2) it = { ...it, group: "g1" };
    out.push(it);
  }
  return out;
}

/** Every tool, with sensible settings: what each button and window would do. */
const ACTIONS: [string, (s: StoreState) => void][] = [
  ["duplicate", (s) => s.duplicateSelected()],
  ["delete", (s) => s.deleteSelected()],
  ["join", (s) => s.combineSelected("join")],
  ["cut out", (s) => s.combineSelected("cutOut")],
  ["overlap", (s) => s.combineSelected("overlap")],
  ["apart", (s) => s.combineSelected("apart")],
  ["offset out", (s) => s.outlineSelected(2, true, false, 2)],
  ["offset in", (s) => s.outlineSelected(1, true, true, 1)],
  ["repeat", (s) => s.repeatSelected(2, 2, 3, 3)],
  ["repeat round", (s) => s.repeatRoundSelected(5, 30, true)],
  ["copy along path", (s) => s.copyAlongPathSelected(4, true)],
  ["named copies", (s) => s.nameCopiesSelected(["Ann", "Bob"], 2, 3, true)],
  ["words on path", (s) => s.putTextOnPath()],
  ["hull", (s) => s.hullSelected()],
  ["tiles", (s) => s.tilesSelected(100, 80, 2)],
  ["jigsaw", (s) => s.jigsawSelected({ pattern: "classic", pieces: 4, seed: 1 })],
  ["holes", (s) => s.patternSelected({ kind: "circles", size: 3, gap: 2, margin: 2, cut: 10, bridge: 3, upright: true } as never)],
  ["hinge", (s) => s.patternSelected({ kind: "hinge", size: 3, gap: 2, margin: 2, cut: 10, bridge: 3, upright: true } as never)],
  ["bend", (s) => s.bendSelected({ thickness: 3, radius: 10, angle: 90, at: 0.5, margin: 2, cut: 10, bridge: 3, gap: 1, upright: true } as never)],
  ["mirror copy", (s) => s.mirrorCopySelected("right" as never, 2)],
  ["border", (s) => s.borderSelected("rounded" as never, 5, 3)],
  ["stencil", (s) => s.stencilSelected(1.5, false)],
  ["fit words", (s) => s.fitWordsSelected(2)],
  ["inlay", (s) => s.inlaySelected(0.1, true)],
  ["hanging holes", (s) => s.holesSelected("top" as never, 4, 5)],
  ["tabs", (s) => s.tabsSelected(3, 0.5)],
  ["warp bend", (s) => s.warpSelected({ mode: "bend", bend: 60, taper: 70, skew: 10, waveHeight: 3, waves: 2 } as never)],
  ["warp wave", (s) => s.warpSelected({ mode: "wave", bend: 60, taper: 70, skew: 10, waveHeight: 3, waves: 2 } as never)],
  ["slots", (s) => s.resizeSlotsSelected(3, 5, 0.1)],
  ["two point", (s) => s.twoPointSelected([0, 0], [10, 0], [10, 10], true)],
  ["swap fit", (s) => s.swapSelected(true)],
  ["swap keep", (s) => s.swapSelected(false)],
  ["break apart", (s) => s.breakApartSelected()],
  ["tidy", (s) => s.tidySelected(0.5)],
  ["round corners", (s) => s.roundCornersSelected(2)],
  ["chamfer", (s) => s.roundCornersSelected(2, true)],
  ["hatch", (s) => s.hatchSelected({ spacing: 2, angle: 45, cross: true })],
  ["move", (s) => s.moveSelected(3, -2)],
  ["turn", (s) => s.rotateSelected(37)],
  ["mirror", (s) => s.mirrorSelected()],
  ["flip up", (s) => s.flipSelectedUpDown()],
  ["size", (s) => s.sizeSelected(50, 20, false, "w")],
  ["scale", (s) => s.scaleSelected(150)],
  ["same size", (s) => s.sameSizeSelected("h")],
  ["each size", (s) => s.eachSizeSelected("w", 12, true)],
  ["corner radius", (s) => s.cornerRadiusSelected(4)],
  ["simplify", (s) => s.simplifySelected(0.2, true)],
  ["dashes", (s) => s.perforateSelected(3, 1)],
  ["to lines", (s) => s.convertToLinesSelected()],
  ["specks", (s) => s.removeSpecksSelected(1)],
  ["invert", (s) => s.invertSelection()],
  ["open shapes", (s) => s.selectOpenShapes()],
  ["similar", (s) => s.selectSimilar()],
  ["arrange", (s) => s.arrangeAll(5)],
  ["pack", (s) => s.packAll(3, true)],
  ["pack into", (s) => s.packIntoSelected(2, true)],
  ["group", (s) => s.groupSelected()],
  ["ungroup", (s) => s.ungroupSelected()],
  ["align left", (s) => s.alignSelected("left" as never)],
  ["centre", (s) => s.centreSelected()],
  ["space out", (s) => s.distributeSelected("x")],
  ["to front", (s) => s.orderSelected("front")],
  ["knife", (s) => s.knifeCut([0, 100], [600, 120])],
  ["undo", (s) => s.undo()],
  ["redo", (s) => s.redo()],
];

function problemsIn(doc: JuraCUTDocument): string[] {
  const out: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (typeof v === "number" && !Number.isFinite(v)) out.push(`${path} = ${v}`);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  doc.items.forEach((it, i) => walk(it, `items[${i}](${it.kind})`));
  for (const it of doc.items) if (!itemBox(it)) out.push(`${it.name} (${it.kind}) has no size`);
  const ids = doc.items.map((it) => it.id);
  if (new Set(ids).size !== ids.length) out.push("two shapes share an id");
  return out;
}

describe("shaking every tool", () => {
  it("never breaks a design", () => {
    const rnd = seeded(Number(process.env.FUZZ_SEED) || 20261215);
    const failures: string[] = [];
    const slow: string[] = [];
    for (let round = 0; round < (Number(process.env.FUZZ_ROUNDS) || 30); round++) {
      const st = useStore.getState();
      st.newDocument();
      st.addItems(randomItems(rnd), { select: false });
      for (let step = 0; step < 12; step++) {
        const s = useStore.getState();
        const items = s.history.present.items;
        // Copies multiply quickly; past a few dozen shapes it's only slower, not more telling.
        if (!items.length || items.length > 30) break;
        // A random handful picked, sometimes everything.
        const ids = rnd() < 0.2 ? items.map((it) => it.id) : items.filter(() => rnd() < 0.4).map((it) => it.id);
        s.select(ids.length ? ids : [items[Math.floor(rnd() * items.length)].id]);
        const [name, run] = ACTIONS[Math.floor(rnd() * ACTIONS.length)];
        if (process.env.FUZZ_TRACE) process.stderr.write(`${round}.${step} ${name} [${useStore.getState().selection.length}/${items.length}]\n`);
        const before = useStore.getState();
        const t0 = performance.now();
        try {
          run(useStore.getState());
          const ms = performance.now() - t0;
          if (ms > 1500) {
            slow.push(`${name} ${Math.round(ms)} ms`);
            if (process.env.FUZZ_DUMP && ms > 10000) process.stderr.write(`DUMP ${JSON.stringify({ name, selection: before.selection, doc: before.history.present })}\n`);
          }
        } catch (e) {
          if (process.env.FUZZ_DUMP) process.stderr.write(`DUMP ${JSON.stringify({ name, selection: before.selection, doc: before.history.present })}\n`);
          failures.push(`round ${round}, ${name}: threw ${(e as Error).message}`);
          continue;
        }
        const doc = useStore.getState().history.present;
        const bad = problemsIn(doc);
        if (bad.length) failures.push(`round ${round}, ${name}: ${bad.slice(0, 3).join("; ")}`);
        const back = parseDocument(JSON.parse(serializeDocument(doc)));
        if (!back || back.items.length !== doc.items.length) failures.push(`round ${round}, ${name}: didn't save and open again (${back?.items.length} of ${doc.items.length})`);
        try {
          makeSheet(doc, { items: doc.items, kerf: 0.15, once: true });
          preflight(doc.items, 0.15);
        } catch (e) {
          failures.push(`round ${round}, ${name}: export threw ${(e as Error).message}`);
        }
      }
    }
    if (slow.length) console.log("SLOW " + slow.join(" | "));
    if (failures.length) console.log(failures.join("\n"));
    expect(failures).toEqual([]);
  }, 240_000);
});
