/**
 * The app's state: the design (with undo and redo), what's selected, the
 * active tool, open dialogs and passing messages. Every change to the design
 * goes through `commit`, which records an undo step; drags use
 * `dragStart`/`dragUpdate`/`dragEnd` so the whole drag is one step.
 */
import { create } from "zustand";

import { arrangeOnBed, movePaths, pathPoints, type Pt, type Segment } from "../geometry/segments";
import { convexHull } from "../library/outlines";
import { barcodeBars, barcodeProblem } from "../geometry/barcode";
import { newDocument, newId } from "./document";
import { copiesOf } from "./clipboard";
import { combinedRings, offsetRings, ringsShape, type CombineHow } from "./combine";
import { alongPathItems, MOST_COPIES, repeatedItems, roundItems } from "./repeat";
import { brokenApart } from "./breakApart";
import { hasPlace, namedCopies, type NameEntry } from "./names";
import { newGroupId } from "./arrange";
import { aligned, centredOnBed, distributed, grouped, mirroredPieces, tidyGroups, turnedPieces, ungrouped, withGroups, type AlignAgainst, type AlignTo } from "./arrange";
import { packPieces } from "../geometry/pack";
import { baseOf, boxCentre, itemBox, itemOutlines, makeCircle, makeRect, makeShape, makeText, movedItem, pictureSize, pieceOf, rotatedItemAbout } from "./shapes";
import { ROUNDED_SHARE } from "../geometry/photo";
import { pathFor, pathOf, placedOnPath } from "./textPath";
import { trimmed } from "./trim";
import { testCard } from "./testCard";
import { roundedOutlines } from "./corners";
import { NO_GUIDES, withGuides } from "./guides";
import { hatchLines, type HatchOptions } from "./hatch";
import { canTidy, tidyOutlines, tidyText, type TidyReport } from "./tidy";
import { editable, type NodeRef } from "./nodes";
import { flippedUpDown, invertedSelection, similarItems, openShapes, sameSize, scaledSelection, sizedSelection, cornerRadii, eachSized } from "./transform";
import { dashedOutlines, simplifiedOutlines, withoutSpecks } from "./lineTools";
import { warpedOutlines, type WarpSettings } from "./warp";
import { resizedSlots } from "./slots";
import { twoPointItems } from "./twoPoint";
import { patternFill, type PatternSpec } from "./pattern";
import { jigsawInside, MOST_TILES, splitIntoTiles, type JigsawSpec } from "./tilesJigsaw";
import { knifeCut } from "./knife";
import { materialUse } from "./measure";
import { stencilled } from "./stencilBridges";
import { wordsFittedInto } from "./fitText";
import { bendHinge, type BendSpec } from "./hingeBend";
import { borderAround, hangingHoles, inlayPiece, mirroredCopies, type BorderShape, type HolePlace, type Side, swappedShapes } from "./modifyMore";
import { repeatStep } from "./transform";
import { MOST_TABS, type Item, type JuraCUTDocument, type Material, type Op, type Outline, type PictureItem, type TextItem } from "./types";

export type Tool = "select" | "trim" | "rect" | "circle" | "ellipse" | "polygon" | "line" | "text" | "qr" | "measure" | "twoPoint" | "knife";
export type DialogName = "export" | "help" | "whatsNew" | "material" | "library" | "trace" | "island" | "slices" | "puzzleBase" | "etch" | "loch" | "commands" | "offset" | "barcode" | null;

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
  /** A button on the toast (e.g. Undo); pressing it also closes the toast. */
  action?: { label: string; run: () => void };
  /** Toasts of one kind (e.g. "undo") replace each other rather than stacking up. */
  tag?: string;
}

export interface History {
  past: JuraCUTDocument[];
  present: JuraCUTDocument;
  future: JuraCUTDocument[];
}

const MAX_UNDO = 100;

export interface State {
  history: History;
  selection: string[];
  tool: Tool;
  dialog: DialogName;
  toasts: Toast[];
  theme: "light" | "dark";
  /** The file the design was last saved to or opened from. */
  fileName: string | null;
  /** The design as last saved to a file (to show "unsaved changes"). */
  savedDoc: JuraCUTDocument | null;
  /** Why the design isn't being kept in the browser (null = it is). */
  storageProblem: string | null;
  /** Bumped to ask the bed view to zoom to fit. */
  fitRequest: number;
  /** What the last fit was for: the whole bed, or the selected shapes. */
  fitTarget: "bed" | "selection";
  /** The shape whose words are being typed (text tool): its properties panel gets the focus. */
  focusItem: string | null;
  /** The shape whose points are being edited (Edit points), and the point picked in it. */
  pointsOf: string | null;
  pickedNode: NodeRef | null;
  /** What Line up lines pieces up against (kept in this browser). */
  alignAgainst: AlignAgainst;
  /** A picture waiting to be traced (the Trace window shows it). */
  picture: { name: string; url: string } | null;

  // The design.
  commit(next: JuraCUTDocument): void;
  dragStart(): void;
  dragUpdate(change: (base: JuraCUTDocument) => JuraCUTDocument): void;
  dragEnd(): void;
  undo(): void;
  redo(): void;
  /** Undo (negative) or redo (positive) this many steps at once. */
  jumpHistory(offset: number): void;
  newDocument(): void;
  openDocument(doc: JuraCUTDocument, fileName: string | null): void;
  renameDocument(name: string): void;
  markSaved(fileName: string): void;
  setStorageProblem(problem: string | null): void;
  setMaterial(material: Material): void;
  setBed(bed: [number, number]): void;

  // Shapes.
  addItems(items: Item[], opts?: { select?: boolean; focus?: boolean }): void;
  updateItem(id: string, change: (item: Item) => Item): void;
  updateSelected(change: (item: Item) => Item): void;
  setOp(ids: string[], op: Op): void;
  deleteSelected(): void;
  duplicateSelected(): void;
  /** Copies of shapes (from the clipboard), moved `offset` mm right and down, selected. */
  pasteItems(items: Item[], offset: number): void;
  /** The selected shapes made one: joined, the others cut out of the biggest, or only where they overlap. */
  combineSelected(how: CombineHow): void;
  /** A new shape round the selection, `distance` mm out (gaps closed in filled unless `fillGaps` is false). */
  outlineSelected(distance: number, fillGaps?: boolean, inside?: boolean, count?: number): void;
  /** Copies of the selection in a grid (`cols` × `rows`, the originals the first, bottom left), `gap` mm apart. */
  repeatSelected(cols: number, rows: number, gapX: number, gapY: number): void;
  /** Copies of the selection round a circle (`count` in all), turned with it or not. */
  repeatRoundSelected(count: number, radius: number, turn: boolean): void;
  /** Copies of the selection along the biggest selected shape's outline (the path), turned with it or not. */
  copyAlongPathSelected(count: number, turn: boolean): void;
  /** A copy of the selection for each name (its words become the name), `cols` across, `gap` apart. */
  nameCopiesSelected(names: (string | NameEntry)[], cols: number, gap: number, shrink: boolean): void;
  /** The selected words run along the other selected shape's outline. */
  putTextOnPath(): void;
  /** The stretch of a shape's line at `at` between its nearest crossings taken out (Trim). */
  trimAt(id: string, outline: number, at: [number, number]): void;
  /** The selected photo engraved only inside the other selected shape (its mask; the shape stays). */
  maskPictureWithShape(): void;
  /** A kerf and fit test card for the design's material, put on the bed (one group, selected). */
  addTestCard(): void;
  /** One cut outline hugging all the selected shapes, as a rubber band stretched round them would (LightBurn's rubber-band outline). */
  hullSelected(): void;
  /** The selection cut into tiles `w` × `h` (each tile grouped, laid `gap` apart), for designs bigger than the bed. */
  tilesSelected(w: number, h: number, gap: number): void;
  /** Jigsaw cuts inside each selected closed shape (cut lines, grouped with it). */
  jigsawSelected(spec: JigsawSpec): void;
  /** Each selected closed shape filled with a pattern of holes or a living hinge (cut, grouped with it). */
  patternSelected(spec: PatternSpec): void;
  /** A living hinge sized for a bend (thickness, radius, angle) across each selected panel, grouped with it. */
  bendSelected(spec: BendSpec): void;
  /** A mirror image of the selection beside it (new shapes, selected). */
  mirrorCopySelected(side: Side, gap: number): void;
  /** A cut border round the selection, grouped with it. */
  borderSelected(shape: BorderShape, margin: number, radius: number): void;
  /** The knife: every shape the stroke a–b crosses split along it (locked and hidden ones left alone). */
  knifeCut(a: [number, number], b: [number, number]): void;
  /** Bridges across the selected words' or shapes' strokes so their middles stay in the sheet (a stencil). */
  stencilSelected(width: number, two: boolean): void;
  /** The selected words made as big as fit inside the selected shape, `margin` mm clear of its edges. */
  fitWordsSelected(margin: number): void;
  /** A piece to fit into the hole the selection cuts, `gap` mm smaller all round, beside it. */
  inlaySelected(gap: number, flip: boolean): void;
  /** Hanging holes cut in the selection, grouped with it. */
  holesSelected(place: HolePlace, diameter: number, from: number): void;
  /** Holding tabs on every selected cut outline (0 = none). */
  tabsSelected(count: number, width: number): void;
  /** Warp and bend the selection over its box. */
  warpSelected(w: WarpSettings): void;
  /** Slots and tabs `from` wide (± tol) made `to` wide. */
  resizeSlotsSelected(from: number, to: number, tol: number): void;
  /** Turn (and scale) the selection by two points: a pivot, a point on it, and where that point goes. */
  twoPointSelected(pivot: Pt, from: Pt, to: Pt, scale: boolean): void;
  /** A Code 128 barcode (engraved bars, the words under it if `words`), `width` × `height` mm, 10 mm in from the bed's corner. */
  addBarcode(text: string, width: number, height: number, words: boolean): void;
  /** A cut shape the photo's shape (rectangle, rounded or oval) round it, behind it. */
  addCutRoundPicture(id: string): void;
  /** Start editing a shape's points (it becomes a free shape of lines and curves, one undo step). */
  editPoints(id: string): void;
  stopEditingPoints(): void;
  pickNode(node: NodeRef | null): void;
  /** A change to the edited shape's points (one undo step); a change that returns null is refused. */
  changePoints(change: (outlines: Outline[]) => Outline[] | null): void;
  /** Every picked piece but the first swapped for a copy of the first, each in its place (fitted to it, or as it is). */
  swapSelected(fit: boolean): void;
  /** Shapes made of separate pieces split into one shape per piece. */
  breakApartSelected(): void;
  /** Drawn-twice and no-length pieces taken out, near-meeting ends joined (free shapes only). Says what it did. */
  tidySelected(gap: number): void;
  /** Every guide line taken away (one undo step). */
  clearGuides(): void;
  /** Sharp corners between straight lines rounded with this radius (as much as fits). */
  roundCornersSelected(radius: number, chamfer?: boolean): void;
  /** Each selected closed shape filled with parallel lines (scored), grouped with it. */
  hatchSelected(opts: HatchOptions): void;
  /** Select every shape the laser cuts (or scores, or engraves). */
  selectOp(op: Op): void;
  /** Hide (or show) every shape of one colour. */
  setOpHidden(op: Op, hidden: boolean): void;
  moveSelected(dx: number, dy: number): void;
  rotateSelected(angle: number): void;
  mirrorSelected(): void;
  /** Flip the selection top to bottom (each piece about its own middle). */
  flipSelectedUpDown(): void;
  /** The selection made `w` × `h` mm overall (bottom-left corner stays); `keep` = in proportion, led by `changed`. */
  sizeSelected(w: number, h: number, keep: boolean, changed: "w" | "h"): void;
  /** The selection scaled by a percentage about its middle. */
  scaleSelected(percent: number): void;
  /** Every selected piece made as wide (or tall) as the first one picked, keeping its shape. */
  sameSizeSelected(dim: "w" | "h"): void;
  /** Each selected piece made `value` mm wide or tall on its own (about its own middle). */
  eachSizeSelected(dim: "w" | "h", value: number, keep: boolean): void;
  /** Every selected rectangle given rounded corners of this radius. */
  cornerRadiusSelected(radius: number): void;
  /** Fewer points in the selected shapes' lines (straightened within `tolerance` mm), optionally smoothed. */
  simplifySelected(tolerance: number, smooth: boolean): void;
  /** The selected shapes' lines broken into dashes (`dash` long, `gap` between). */
  perforateSelected(dash: number, gap: number): void;
  /** Words, QR codes, rectangles, circles and the like turned into plain lines (free shapes) that can be edited point by point. */
  convertToLinesSelected(): void;
  /** Tiny bits (closed outlines under `size`² mm², lines shorter than `size` mm) taken out of the selected free shapes. */
  removeSpecksSelected(size: number): void;
  /** Saved shapes put on the bed (copies, new ids), 10 mm in from the corner, selected. */
  addSavedShapes(items: readonly Item[]): void;
  /** Everything not selected selected instead. */
  invertSelection(): void;
  /** Select every shape with a line that doesn't close up. */
  selectOpenShapes(): void;
  /** Every shape that looks like the selected ones (same kind, op, size and area). */
  selectSimilar(): void;
  arrangeAll(gap?: number): void;
  /** Fit pieces together by their real shapes (and into each other's holes), turning them if `turns`. */
  packAll(gap?: number, turns?: boolean): void;
  /**
   * The picked shapes packed into the biggest picked closed shape — an offcut of material — which becomes a material
   * outline (drawn dashed, never cut).
   */
  packIntoSelected(gap: number, turns: boolean): void;
  groupSelected(): void;
  ungroupSelected(): void;
  alignSelected(to: AlignTo): void;
  setAlignAgainst(against: AlignAgainst): void;
  /** Move the selection, as it is, to the middle of the bed. */
  centreSelected(axis?: "x" | "y" | "both"): void;
  distributeSelected(axis: "x" | "y", gap?: number): void;
  reorder(id: string, to: number): void;
  /** The selected shapes moved to the end of the list (drawn on top, "front") or the start ("back"), keeping their order. */
  orderSelected(where: "front" | "back"): void;

  // Selection and tools.
  select(ids: string[], additive?: boolean): void;
  selectAll(): void;
  clearSelection(): void;
  setTool(tool: Tool): void;
  setFocusItem(id: string | null): void;
  /** Open the Trace window for a picture (a data: URL). */
  openTrace(name: string, url: string): void;

  // The rest.
  openDialog(dialog: DialogName): void;
  showToast(text: string, kind?: Toast["kind"], action?: Toast["action"], tag?: string): void;
  /** A toast with an Undo button for something that just changed the design. */
  undoToast(text: string): void;
  dismissToast(id: number): void;
  setTheme(theme: "light" | "dark"): void;
  requestFit(target?: "bed" | "selection"): void;
}

let dragBase: JuraCUTDocument | null = null;
/** The last Duplicate: what was copied, and the copies (so duplicating the copies again repeats the step). */
let lastDuplicate: { from: string[]; to: string[] } | null = null;

const AGAINST_KEY = "juracut.alignAgainst";
function rememberedAgainst(): AlignAgainst {
  try {
    const v = globalThis.localStorage?.getItem(AGAINST_KEY);
    return v === "key" || v === "bed" ? v : "each";
  } catch {
    return "each";
  }
}
let toastId = 0;
/** How many pop-up messages show at once. */
export const MOST_TOASTS = 3;
let toastsHeld = false;
/** The pointer is over the pop-up messages: they wait until it leaves. */
export function holdToasts(held: boolean): void {
  toastsHeld = held;
}
const EMPTY: string[] = [];

type StoreSet = (p: Partial<State> | ((s: State) => Partial<State>)) => void;
const storeInit = (set: StoreSet, get: () => State): State => ({
  history: { past: [], present: newDocument(), future: [] },
  selection: EMPTY,
  tool: "select",
  dialog: null,
  toasts: [],
  theme: "light",
  fileName: null,
  savedDoc: null,
  storageProblem: null,
  fitRequest: 0,
  fitTarget: "bed",
  focusItem: null,
  pointsOf: null,
  pickedNode: null,
  picture: null,
  alignAgainst: rememberedAgainst(),

  commit(next) {
    const { history } = get();
    if (next === history.present) return;
    set({ history: { past: [...history.past.slice(-(MAX_UNDO - 1)), history.present], present: next, future: [] } });
  },
  dragStart() {
    dragBase = get().history.present;
  },
  dragUpdate(change) {
    if (!dragBase) dragBase = get().history.present;
    set({ history: { ...get().history, present: change(dragBase) } });
  },
  dragEnd() {
    const base = dragBase;
    dragBase = null;
    if (!base) return;
    const { history } = get();
    if (history.present === base) return;
    set({ history: { past: [...history.past.slice(-(MAX_UNDO - 1)), base], present: history.present, future: [] } });
  },
  undo() {
    const { history, selection } = get();
    if (!history.past.length) return;
    const present = history.past[history.past.length - 1];
    set({ history: { past: history.past.slice(0, -1), present, future: [history.present, ...history.future] }, selection: keepExisting(selection, present) });
  },
  redo() {
    const { history, selection } = get();
    if (!history.future.length) return;
    const present = history.future[0];
    set({ history: { past: [...history.past, history.present], present, future: history.future.slice(1) }, selection: keepExisting(selection, present) });
  },
  jumpHistory(offset) {
    const { history, selection } = get();
    const all = [...history.past, history.present, ...history.future];
    const at = Math.max(0, Math.min(all.length - 1, history.past.length + Math.round(offset)));
    if (at === history.past.length) return;
    const present = all[at];
    set({ history: { past: all.slice(0, at), present, future: all.slice(at + 1) }, selection: keepExisting(selection, present) });
  },
  newDocument() {
    get().commit(newDocument());
    set({ selection: EMPTY, fileName: null, savedDoc: null, tool: "select", focusItem: null });
  },
  openDocument(doc, fileName) {
    get().commit(doc);
    set({ selection: EMPTY, fileName, savedDoc: fileName ? doc : null, tool: "select", focusItem: null });
  },
  renameDocument(name) {
    const doc = get().history.present;
    const trimmed = name.trim();
    if (trimmed && trimmed !== doc.name) get().commit({ ...doc, name: trimmed });
  },
  markSaved(fileName) {
    set({ fileName, savedDoc: get().history.present });
  },
  setStorageProblem(problem) {
    if (problem !== get().storageProblem) set({ storageProblem: problem });
  },
  setMaterial(material) {
    get().commit({ ...get().history.present, material });
  },
  setBed(bed) {
    get().commit({ ...get().history.present, bed });
  },

  addItems(items, opts = {}) {
    if (!items.length) return;
    const doc = get().history.present;
    get().commit({ ...doc, items: [...doc.items, ...items] });
    if (opts.select !== false) set({ selection: items.map((i) => i.id) });
    if (opts.focus) set({ focusItem: items[0].id });
  },
  updateItem(id, change) {
    const doc = get().history.present;
    const items = doc.items.map((it) => (it.id === id ? change(it) : it));
    if (items.some((it, i) => it !== doc.items[i])) get().commit({ ...doc, items });
  },
  updateSelected(change) {
    const { history, selection } = get();
    const doc = history.present;
    const items = doc.items.map((it) => (selection.includes(it.id) ? change(it) : it));
    if (items.some((it, i) => it !== doc.items[i])) get().commit({ ...doc, items });
  },
  setOp(ids, op) {
    const doc = get().history.present;
    // Photos are always engraved.
    const items = doc.items.map((it) => (ids.includes(it.id) && it.op !== op && it.kind !== "picture" ? { ...it, op } : it));
    if (items.some((it, i) => it !== doc.items[i])) get().commit({ ...doc, items });
  },
  deleteSelected() {
    const { history, selection } = get();
    if (!selection.length) return;
    const doc = history.present;
    get().commit({ ...doc, items: tidyGroups(doc.items.filter((it) => !selection.includes(it.id))) });
    set({ selection: EMPTY, focusItem: null });
    const n = selection.length;
    get().undoToast(n === 1 ? "Deleted the shape." : `Deleted ${n} shapes.`);
  },
  duplicateSelected() {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.length) return;
    // Duplicate again after moving the copy: the next copy goes the same step on (a row of evenly spaced copies).
    const [dx, dy] = repeatStep(doc.items, selection, lastDuplicate) ?? [10, -10];
    const copies = copiesOf(doc.items, picked, dx, dy, copyName);
    get().commit({ ...doc, items: [...doc.items, ...copies] });
    lastDuplicate = { from: [...selection], to: copies.map((c) => c.id) };
    set({ selection: copies.map((c) => c.id) });
  },
  pasteItems(items, offset) {
    if (!items.length) return;
    const doc = get().history.present;
    const copies = copiesOf(doc.items, items, offset, -offset);
    get().commit({ ...doc, items: [...doc.items, ...copies] });
    set({ selection: copies.map((c) => c.id), tool: "select" });
  },
  combineSelected(how) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && it.kind !== "picture");
    const rings = combinedRings(picked, how);
    if (!rings) {
      get().showToast(how === "apart" && picked.length >= 2 ? "Nothing is left once the overlap is taken away." : how === "overlap" && picked.length >= 2 ? "These shapes don't overlap anywhere." : how === "cutOut" && picked.length >= 2 ? "Nothing is left once they're cut out." : "Pick two or more shapes with an area (not lines) to combine.", "info");
      return;
    }
    const names = { join: "Joined shape", cutOut: "Cut-out shape", overlap: "Overlap", apart: "Without the overlap" } as const;
    const ids = new Set(picked.map((it) => it.id));
    const at = doc.items.findIndex((it) => ids.has(it.id));
    const id = newId(doc.items.map((it) => it.id));
    const shape = ringsShape(id, names[how], picked[0].op, rings);
    const items = doc.items.filter((it) => !ids.has(it.id));
    items.splice(Math.min(at, items.length), 0, shape);
    get().commit({ ...doc, items: tidyGroups(items) });
    set({ selection: [id], focusItem: null });
  },
  outlineSelected(distance, fillGaps = true, inside = false, count = 1) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.length || !(distance > 0)) return;
    const sets = offsetRings(picked, distance, inside, fillGaps, count);
    if (!sets.length) {
      get().showToast(inside ? `Nothing is left ${distance} mm inside: the shapes are too thin for that.` : "There's nothing to go round (photos have no outline).", "info");
      return;
    }
    // Several: one shape each, in a group (as LightBurn's offset with a count).
    const ids = new Set(doc.items.map((it) => it.id));
    const group = sets.length > 1 ? newGroupId(doc.items) : undefined;
    const made: Item[] = sets.map((rings, k) => {
      const id = newId(ids);
      ids.add(id);
      const name = `${inside ? "Inside outline" : "Outline"}${sets.length > 1 ? ` ${k + 1}` : ""}`;
      const shape = ringsShape(id, name, "cut", rings);
      return group ? { ...shape, group } : shape;
    });
    // An inside outline goes on top (it's within the shape); an outside one behind.
    const at = doc.items.findIndex((it) => selection.includes(it.id));
    const items = [...doc.items];
    items.splice(inside ? at + 1 : at, 0, ...(inside ? made : [...made].reverse()));
    get().commit({ ...doc, items });
    set({ selection: made.map((m) => m.id), focusItem: null });
    if (made.length < count) get().showToast(`Made ${made.length}: there was no room inside for more.`, "info");
  },
  repeatSelected(cols, rows, gapX, gapY) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.length) return;
    if (cols * rows > MOST_COPIES) {
      get().showToast(`That's more than ${MOST_COPIES} copies: try fewer rows or columns.`, "info");
      return;
    }
    const made = repeatedItems(doc.items, picked, cols, rows, gapX, gapY);
    if (!made.length) return;
    get().commit({ ...doc, items: [...doc.items, ...made] });
    set({ selection: [...selection, ...made.map((it) => it.id)] });
  },
  repeatRoundSelected(count, radius, turn) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.length || count < 2) return;
    if (count > MOST_COPIES) {
      get().showToast(`That's more than ${MOST_COPIES} copies: try fewer.`, "info");
      return;
    }
    const made = roundItems(doc.items, picked, count, radius, turn);
    if (!made.length) return;
    get().commit({ ...doc, items: [...doc.items, ...made] });
    set({ selection: [...selection, ...made.map((it) => it.id)] });
  },
  copyAlongPathSelected(count, turn) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const route = pathFor(picked);
    if (!route) {
      get().showToast("Pick the shapes to copy and the shape to follow (the biggest one picked is the path).", "info");
      return;
    }
    const pieces = picked.filter((it) => it.id !== route.item.id);
    if (!pieces.length) {
      get().showToast("Pick the shapes to copy as well as the path to follow.", "info");
      return;
    }
    if (count > MOST_COPIES) {
      get().showToast(`That's more than ${MOST_COPIES} copies: try fewer.`, "info");
      return;
    }
    const made = alongPathItems(doc.items, pieces, route.path, count, turn);
    if (!made.length) return;
    get().commit({ ...doc, items: [...doc.items, ...made] });
    set({ selection: made.map((it) => it.id), focusItem: null });
    get().showToast(`Made ${made.length === count ? count : made.length} ${count === 1 ? "copy" : "copies"} along "${route.item.name}". The originals are where they were.`, "success");
  },
  nameCopiesSelected(names, cols, gap, shrink) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.some((it) => it.kind === "text" || (it.kind === "qr" && hasPlace(it.text)))) {
      get().showToast("Pick some words (and anything that goes with them, like a tag) first.", "info");
      return;
    }
    if (!names.length) return;
    const { renamed, made } = namedCopies(doc.items, picked, names, cols, gap, shrink);
    const byId = new Map(renamed.map((it) => [it.id, it]));
    get().commit({ ...doc, items: [...doc.items.map((it) => byId.get(it.id) ?? it), ...made] });
    set({ selection: [...selection, ...made.map((it) => it.id)] });
    const copies = names.length - 1;
    if (copies) get().showToast(`Made ${copies} ${copies === 1 ? "copy" : "copies"}: ${names.length} in all, each with its own words.`, "info");
  },
  putTextOnPath() {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const words = picked.filter((it): it is TextItem => it.kind === "text");
    const others = picked.filter((it) => it.kind !== "text");
    const path = others.length === 1 ? pathOf(others[0]) : null;
    if (words.length !== 1 || !path) {
      get().showToast("Pick some words and one other shape (a line, a circle, any outline) for them to run along.", "info");
      return;
    }
    const placed = placedOnPath(words[0], path);
    get().commit({ ...doc, items: doc.items.map((it) => (it.id === placed.id ? placed : it)) });
    set({ selection: [placed.id] });
  },
  trimAt(id, outline, at) {
    const doc = get().history.present;
    const it = doc.items.find((i) => i.id === id);
    if (!it) return;
    const others = doc.items.filter((o) => o.id !== id && !o.hidden && o.kind !== "picture");
    const result = trimmed(it, outline, at, others);
    if (result === it) {
      get().showToast("Nothing to trim there: that outline isn't crossed in two places.", "info");
      return;
    }
    get().commit({ ...doc, items: tidyGroups(result ? doc.items.map((i) => (i.id === id ? result : i)) : doc.items.filter((i) => i.id !== id)) });
    if (!result) set({ selection: get().selection.filter((s) => s !== id) });
  },
  maskPictureWithShape() {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const pic = picked.find((it): it is PictureItem => it.kind === "picture");
    const others = picked.filter((it) => it.kind !== "picture");
    const outlines = others.length === 1 ? itemOutlines(others[0]).filter((o) => o.closed) : [];
    if (!pic || !outlines.length) {
      get().showToast("Pick a photo and one closed shape (a heart, a star, any outline) to mask it with.", "info");
      return;
    }
    const clip = outlines.map((o) => ({ ...o, segments: movePaths([{ layer: "outer", segments: o.segments, closed: true }], [1, 0, 0, 1, -pic.cx, -pic.cy])[0].segments }));
    get().commit({ ...doc, items: doc.items.map((it) => (it.id === pic.id ? { ...pic, clip } : it)) });
    get().showToast("Only the part of the photo inside the shape will be engraved. The shape is still there: cut round it, or delete it.", "info");
  },
  warpSelected(w) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && !it.locked && it.kind !== "picture");
    const boxes = picked.map((it) => itemBox(it)).filter((b): b is [number, number, number, number] => !!b);
    if (!boxes.length) {
      get().showToast("Pick the shapes or words to warp (photos can't be bent).", "info");
      return;
    }
    const box: [number, number, number, number] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
    const step = Math.max(0.2, Math.max(box[2] - box[0], box[3] - box[1]) / 400);
    const ids = new Set(picked.map((it) => it.id));
    const items = doc.items.map((it): Item => (ids.has(it.id) ? { ...baseOf(it), kind: "shape", outlines: warpedOutlines(itemOutlines(it), box, w, step) } : it));
    get().commit({ ...doc, items });
  },
  resizeSlotsSelected(from, to, tol) {
    const { history, selection } = get();
    const doc = history.present;
    let count = 0;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.kind === "text" || it.kind === "qr" || it.kind === "picture") return it;
      const r = resizedSlots(itemOutlines(it), from, to, tol);
      if (!r.count) return it;
      count += r.count;
      return { ...baseOf(it), kind: "shape", outlines: r.outlines };
    });
    if (!count) {
      get().showToast(`No slots or tabs ${from} mm wide (give or take ${tol} mm) were found in the selected shapes.`, "info");
      return;
    }
    get().commit({ ...doc, items });
    get().showToast(`${count} slot${count === 1 ? "" : "s"} and tab${count === 1 ? "" : "s"} made ${to} mm wide.`, "success");
  },
  twoPointSelected(pivot, from, to, scale) {
    const { history, selection } = get();
    const doc = history.present;
    const done = twoPointItems(doc.items, selection, pivot, from, to, scale);
    if (!done) {
      get().showToast("The second point needs to be away from the first (the pivot).", "info");
      return;
    }
    const r = done.result;
    get().commit({ ...doc, items: done.items });
    get().showToast(`Turned ${Math.round(r.angle * 10) / 10}°${scale ? `, ${Math.round(r.factor * 1000) / 10}% of the size` : ""}.`, "success");
  },
  tilesSelected(w, h, gap) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && !it.locked);
    const ids = new Set(doc.items.map((it) => it.id));
    const groups = new Set(doc.items.map((it) => it.group).filter(Boolean));
    const freshId = () => {
      const id = newId(ids);
      ids.add(id);
      return id;
    };
    const groupId = () => {
      for (let k = 1; ; k++)
        if (!groups.has(`g${k}`)) {
          groups.add(`g${k}`);
          return `g${k}`;
        }
    };
    const r = splitIntoTiles(picked, w, h, gap, freshId, groupId);
    if (!r) {
      get().showToast(picked.length ? `That would make more than ${MOST_TILES} tiles: make the tiles bigger.` : "Pick the shapes to split into tiles.", "info");
      return;
    }
    if (r.across * r.up === 1) {
      get().showToast("It already fits in one tile that size: nothing to split.", "info");
      return;
    }
    const gone = new Set(picked.filter((it) => it.kind !== "picture").map((it) => it.id));
    const items = [...doc.items.filter((it) => !gone.has(it.id)), ...r.items];
    get().commit({ ...doc, items: tidyGroups(items) });
    set({ selection: r.items.map((it) => it.id), focusItem: null });
    get().showToast(`Split into ${r.across * r.up} tiles (${r.across} across, ${r.up} up)${r.skipped ? `; ${r.skipped} photo${r.skipped === 1 ? "" : "s"} left as ${r.skipped === 1 ? "it was" : "they were"}` : ""}.`, "success");
  },
  jigsawSelected(spec) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && it.kind !== "picture" && it.kind !== "qr" && it.kind !== "line");
    const ids = new Set(doc.items.map((it) => it.id));
    const made: Item[] = [];
    for (const it of picked) {
      const r = jigsawInside(itemOutlines(it), spec);
      if (!r || !r.lines.length) continue;
      const id = newId(ids);
      ids.add(id);
      made.push({ id, name: `Jigsaw cuts in ${it.name}`, op: "cut", kind: "shape", outlines: r.lines });
    }
    if (!made.length) {
      get().showToast("Pick a closed shape big enough for at least two pieces.", "info");
      return;
    }
    get().commit({ ...doc, items: withNewInGroup(doc.items, picked, made) });
  },
  bendSelected(spec) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && it.kind !== "picture" && it.kind !== "qr" && it.kind !== "line" && it.kind !== "text");
    if (!picked.length) {
      get().showToast("Pick the panel to bend — a rectangle, say.", "info");
      return;
    }
    const ids = new Set(doc.items.map((it) => it.id));
    const made: Item[] = [];
    let said = "";
    for (const it of picked) {
      const r = bendHinge(itemOutlines(it), spec);
      if (!r.cuts) {
        said = r.problem ?? said;
        continue;
      }
      if (!r.cuts.length) continue;
      const id = newId(ids);
      ids.add(id);
      made.push(makeShape(id, `Bend in ${it.name}`, r.cuts));
      if (!said) said = [`The bend takes ${Math.round(r.zone * 10) / 10} mm of the panel: ${r.rows} rows of cuts ${r.gap} mm apart.`, ...r.warnings].join(" ");
    }
    if (!made.length) {
      get().showToast(said || "There's no room in that shape for a bend.", "info");
      return;
    }
    get().commit({ ...doc, items: withNewInGroup(doc.items, picked, made) });
    set({ selection: made.map((m) => m.id), focusItem: null });
    get().showToast(said, said.includes("tight") || said.includes("Only") || said.includes("stiff") ? "info" : "success");
  },
  patternSelected(spec) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id) && it.kind !== "picture" && it.kind !== "qr" && it.kind !== "line");
    const ids = new Set(doc.items.map((it) => it.id));
    const made: Item[] = [];
    for (const it of picked) {
      const pieces = patternFill(itemOutlines(it), spec);
      if (pieces === null) {
        get().showToast("That pattern is too fine for the shape: make the holes or gaps bigger.", "info");
        return;
      }
      if (!pieces.length) continue;
      const id = newId(ids);
      ids.add(id);
      made.push({ id, name: `${spec.kind === "hinge" ? "Living hinge" : "Holes"} in ${it.name}`, op: "cut", kind: "shape", outlines: pieces });
    }
    if (!made.length) {
      get().showToast(picked.length ? "Nothing fits inside: try smaller holes or a smaller margin." : "Pick a closed shape to fill with a pattern.", "info");
      return;
    }
    get().commit({ ...doc, items: withNewInGroup(doc.items, picked, made) });
  },
  mirrorCopySelected(side, gap) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const made = mirroredCopies(doc.items, picked, side, gap);
    if (!made.length) return;
    get().commit({ ...doc, items: [...doc.items, ...made] });
    set({ selection: made.map((it) => it.id), focusItem: null });
  },
  borderSelected(shape, margin, radius) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const border = borderAround(picked, shape, margin, radius, newId(doc.items.map((it) => it.id)));
    if (!border) return;
    get().commit({ ...doc, items: withNewInGroup(doc.items, picked, [border]) });
  },
  knifeCut(a, b) {
    const doc = get().history.present;
    const ids = new Set(doc.items.map((it) => it.id));
    const fresh = () => {
      const id = newId(ids);
      ids.add(id);
      return id;
    };
    const done = knifeCut(doc.items, a, b, fresh);
    if (!done.cut.length) {
      get().showToast("Draw the line right across a shape to cut it in two (words, QR codes and photos aren't cut).", "info");
      return;
    }
    get().commit({ ...doc, items: tidyGroups(done.items) });
    set({ selection: done.made, focusItem: null });
    get().showToast(`Cut ${done.cut.length === 1 ? "1 shape" : `${done.cut.length} shapes`} into ${done.made.length} pieces.`, "success");
  },
  fitWordsSelected(margin) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const words = picked.filter((it): it is TextItem => it.kind === "text" && !it.path);
    const shapes = picked.filter((it) => it.kind !== "text" && it.kind !== "picture" && it.kind !== "line" && it.kind !== "qr");
    if (!words.length || !shapes.length) {
      get().showToast("Pick some words and the shape to fit them into.", "info");
      return;
    }
    // The biggest shape is the one they go in.
    const area = (it: Item) => {
      const b = itemBox(it);
      return b ? (b[2] - b[0]) * (b[3] - b[1]) : 0;
    };
    const shape = shapes.reduce((a, b) => (area(b) > area(a) ? b : a));
    const fitted = new Map<string, Item>();
    for (const w of words) {
      const f = wordsFittedInto(w, shape, margin);
      if (f) fitted.set(w.id, f);
    }
    if (!fitted.size) {
      get().showToast(`The words won't fit ${margin} mm clear of the edges: try a smaller gap.`, "info");
      return;
    }
    get().commit({ ...doc, items: doc.items.map((it) => fitted.get(it.id) ?? it) });
  },
  stencilSelected(width, two) {
    const { history, selection } = get();
    const doc = history.present;
    let middles = 0;
    let bridges = 0;
    let unheld = 0;
    const items = doc.items.map((it) => {
      if (!selection.includes(it.id)) return it;
      const r = stencilled(it, width, two);
      middles += r.middles;
      bridges += r.bridges;
      unheld += r.unheld;
      return r.item ?? it;
    });
    if (!middles) {
      get().showToast("Nothing needs a bridge: no letter or shape here has a middle that would fall out.", "info");
      return;
    }
    get().commit({ ...doc, items });
    const said = `${middles} ${middles === 1 ? "middle is" : "middles are"} held by ${bridges} ${bridges === 1 ? "bridge" : "bridges"}.`;
    get().showToast(unheld ? `${said} ${unheld} couldn't be held: try wider bridges.` : said, unheld ? "info" : "success");
  },
  swapSelected(fit) {
    const { history, selection } = get();
    const done = swappedShapes(history.present.items, selection, fit ? "fit" : "keep");
    if (!done) {
      get().showToast("Pick the new shape first, then the ones it should replace (Shift-click or drag a box).", "info");
      return;
    }
    get().commit({ ...history.present, items: done.items });
    set({ selection: done.added, focusItem: null });
    const n = new Set(done.items.filter((it) => done.added.includes(it.id)).map((it) => it.group ?? it.id)).size;
    get().showToast(`Swapped ${n} ${n === 1 ? "shape" : "shapes"}.`, "info");
  },
  inlaySelected(gap, flip) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const piece = inlayPiece(picked, gap, flip, 10, newId(doc.items.map((it) => it.id)));
    if (!piece) {
      get().showToast(picked.some((it) => it.kind !== "picture") ? `Nothing is left ${gap} mm smaller: the shapes are too thin for that gap.` : "Pick a shape with an area to make an inlay for.", "info");
      return;
    }
    get().commit({ ...doc, items: [...doc.items, piece] });
    set({ selection: [piece.id], focusItem: null });
  },
  holesSelected(place, diameter, from) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const ids = new Set(doc.items.map((it) => it.id));
    const fresh = [0, 1].map(() => {
      const id = newId(ids);
      ids.add(id);
      return id;
    });
    const holes = hangingHoles(picked, place, diameter, from, fresh);
    if (!holes.length) return;
    get().commit({ ...doc, items: withNewInGroup(doc.items, picked, holes) });
  },
  tabsSelected(count, width) {
    const { history, selection } = get();
    const doc = history.present;
    let n = 0;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.op !== "cut" || it.kind === "picture" || it.kind === "line") return it;
      n++;
      const next = { ...it, tabs: Math.round(Math.min(MOST_TABS, Math.max(0, count))), tabWidth: width };
      if (!next.tabs) {
        delete (next as Partial<Item>).tabs;
        delete (next as Partial<Item>).tabWidth;
      }
      return next as Item;
    });
    if (!n) {
      get().showToast("Holding tabs go on cut shapes with a closed outline: pick some (not engraved or scored ones).", "info");
      return;
    }
    get().commit({ ...doc, items });
  },
  hullSelected() {
    const doc = get().history.present;
    const picked = doc.items.filter((it) => get().selection.includes(it.id));
    const pts: [number, number][] = [];
    for (const it of picked) for (const o of itemOutlines(it)) for (const p of pathPoints(o.segments, o.closed, 0.02)) pts.push([p[0], p[1]]);
    const hull = convexHull(pts);
    if (hull.length < 3) {
      get().showToast("Pick shapes with some width to wrap an outline round.", "info");
      return;
    }
    const id = newId(doc.items.map((i) => i.id));
    const segments = hull.map((p, i): Segment => ({ kind: "line", from: p, to: hull[(i + 1) % hull.length] }));
    const shape: Item = { id, name: "Wrap outline", op: "cut", kind: "shape", outlines: [{ segments, closed: true }] };
    const at = doc.items.findIndex((it) => get().selection.includes(it.id));
    const items = [...doc.items];
    items.splice(Math.max(0, at), 0, shape);
    get().commit({ ...doc, items });
    set({ selection: [id], focusItem: null });
  },
  addBarcode(text, width, height, words) {
    const made = barcodeBars(text, width);
    if (!made) {
      get().showToast(barcodeProblem(text) ?? "That can't be made into a barcode.", "info");
      return;
    }
    const doc = get().history.present;
    const ids = new Set(doc.items.map((i) => i.id));
    const fresh = () => {
      const id = newId(ids);
      ids.add(id);
      return id;
    };
    const x0 = 10;
    const size = Math.max(2, Math.min(height * 0.2, width / Math.max(6, text.length) * 1.1));
    const y0 = 10 + (words ? size * 1.6 : 0);
    const outlines: Outline[] = made.bars.map((b) => {
      const a: [number, number][] = [[x0 + b.x, y0], [x0 + b.x + b.w, y0], [x0 + b.x + b.w, y0 + height], [x0 + b.x, y0 + height]];
      return { closed: true, segments: a.map((p, i): Segment => ({ kind: "line", from: p, to: a[(i + 1) % 4] })) };
    });
    const group = words ? newGroupId(doc.items) : undefined;
    const bars: Item = { id: fresh(), name: `Barcode ${text}`, op: "engrave", kind: "shape", outlines, ...(group ? { group } : {}) };
    const made2: Item[] = [bars];
    if (words) made2.push({ ...makeText(fresh(), x0 + width / 2, 10, text, size), name: `Barcode words`, align: "centre", group } as Item);
    get().commit({ ...doc, items: [...doc.items, ...made2] });
    set({ selection: made2.map((i) => i.id), tool: "select" });
    get().requestFit("selection");
  },
  addTestCard() {
    const doc = get().history.present;
    const ids = new Set(doc.items.map((i) => i.id));
    const fresh = () => {
      const id = newId(ids);
      ids.add(id);
      return id;
    };
    const card = testCard(doc.material, 10, 10, fresh, newGroupId(doc.items));
    get().commit({ ...doc, items: [...doc.items, ...card] });
    set({ selection: card.map((i) => i.id), tool: "select" });
    get().requestFit("selection");
    get().showToast("Test card on the bed: cut it from your material, then read it as its words say. Put the kerf you find in Materials.", "info");
  },
  addCutRoundPicture(id) {
    const doc = get().history.present;
    const at = doc.items.findIndex((i) => i.id === id);
    const p = doc.items[at];
    if (!p || p.kind !== "picture") return;
    const [W, H] = pictureSize(p);
    const nid = newId(doc.items.map((i) => i.id));
    let cut: Item;
    if (p.mask === "round") cut = W === H ? { ...makeCircle(nid, p.cx, p.cy, W / 2), name: "Photo's edge" } : { ...makeShape(nid, "Photo's edge", [{ closed: true, segments: [{ kind: "ellipse", center: [p.cx, p.cy], rx: W / 2, ry: H / 2, angle: 0 }] }]) };
    else cut = { ...makeRect(nid, p.cx - W / 2, p.cy - H / 2, W, H), radius: p.mask === "rounded" ? ROUNDED_SHARE * Math.min(W, H) : 0, name: "Photo's edge" };
    const items = [...doc.items];
    items.splice(at, 0, cut);
    get().commit({ ...doc, items });
    set({ selection: [nid] });
  },
  editPoints(id) {
    const doc = get().history.present;
    const it = doc.items.find((i) => i.id === id);
    if (!it) return;
    if (it.kind === "picture") {
      get().showToast("A photo has no points to edit.", "info");
      return;
    }
    const ready = it.kind === "shape" && it.outlines.every((o) => o.segments.every((s) => s.kind === "line" || s.kind === "bezier"));
    if (!ready) {
      const shape: Item = { ...baseOf(it), kind: "shape", outlines: editable(itemOutlines(it)) };
      get().commit({ ...doc, items: doc.items.map((i) => (i.id === id ? shape : i)) });
    }
    set({ selection: [id], pointsOf: id, pickedNode: null, tool: "select", focusItem: null });
  },
  stopEditingPoints() {
    if (get().pointsOf) set({ pointsOf: null, pickedNode: null });
  },
  pickNode(node) {
    set({ pickedNode: node });
  },
  changePoints(change) {
    const { history, pointsOf } = get();
    const doc = history.present;
    const it = doc.items.find((i) => i.id === pointsOf);
    if (!it || it.kind !== "shape") return;
    const outlines = change(it.outlines);
    if (!outlines) return;
    get().commit({ ...doc, items: doc.items.map((i) => (i.id === it.id ? { ...it, outlines } : i)) });
  },
  breakApartSelected() {
    const { history, selection } = get();
    const doc = history.present;
    const ids = new Set(doc.items.map((it) => it.id));
    const fresh = () => {
      const id = newId(ids);
      ids.add(id);
      return id;
    };
    const picked = new Set<string>();
    let split = 0;
    const items = doc.items.flatMap((it) => {
      if (!selection.includes(it.id)) return [it];
      const parts = brokenApart(it, fresh);
      if (parts.length > 1) split++;
      parts.forEach((p) => picked.add(p.id));
      return parts;
    });
    if (!split) {
      get().showToast("Nothing to break apart: each selected shape is already one piece.", "info");
      return;
    }
    get().commit({ ...doc, items: tidyGroups(items) });
    set({ selection: [...picked], focusItem: null });
  },
  clearGuides() {
    const doc = get().history.present;
    get().commit(withGuides(doc, NO_GUIDES));
  },
  tidySelected(gap) {
    const { history, selection } = get();
    const doc = history.present;
    const sum: TidyReport = { doubles: 0, tiny: 0, joins: 0, closedBefore: 0, closedAfter: 0, openAfter: 0 };
    let changed = false;
    const items = doc.items.map((it) => {
      if (!selection.includes(it.id) || !canTidy(it)) return it;
      const { outlines, report } = tidyOutlines(it.outlines, gap);
      for (const k of Object.keys(sum) as (keyof TidyReport)[]) sum[k] += report[k];
      if (!report.doubles && !report.tiny && !report.joins) return it;
      changed = true;
      return outlines.length ? { ...it, outlines } : null;
    }).filter((it): it is Item => it !== null);
    if (!changed) {
      get().showToast(`Nothing needed tidying${sum.openAfter ? ` (no open ends within ${gap} mm of each other)` : ""}.`, "info");
      return;
    }
    get().commit({ ...doc, items: tidyGroups(items) });
    if (items.length < doc.items.length) set({ selection: selection.filter((id) => items.some((it) => it.id === id)) });
    get().showToast(tidyText(sum), "success");
  },
  roundCornersSelected(radius, chamfer = false) {
    const { history, selection } = get();
    const doc = history.present;
    if (!(radius > 0)) return;
    let corners = 0;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked) return it;
      if (it.kind === "rect" && !chamfer) {
        const r = Math.min(radius, Math.min(it.w, it.h) / 2);
        if (r === it.radius) return it;
        corners += 4;
        return { ...it, radius: r };
      }
      if (it.kind === "text" || it.kind === "qr" || it.kind === "picture" || it.kind === "circle" || it.kind === "ellipse") return it;
      const r = roundedOutlines(itemOutlines(it), radius, chamfer);
      if (!r.corners) return it;
      corners += r.corners;
      return { ...baseOf(it), kind: "shape", outlines: r.outlines };
    });
    if (!corners) {
      get().showToast(`No sharp corners to ${chamfer ? "cut off" : "round"}: only corners where two straight lines meet are changed (words, circles and curves aren't).`, "info");
      return;
    }
    get().commit({ ...doc, items });
    get().showToast(`${chamfer ? "Cut off" : "Rounded"} ${corners} ${corners === 1 ? "corner" : "corners"}.`, "success");
  },
  hatchSelected(opts) {
    const { history, selection } = get();
    const doc = history.present;
    const ids = new Set(doc.items.map((it) => it.id));
    const groups = new Set(doc.items.map((it) => it.group).filter(Boolean));
    const freshGroup = () => {
      for (let k = 1; ; k++) if (!groups.has(`g${k}`)) {
        groups.add(`g${k}`);
        return `g${k}`;
      }
    };
    const made: string[] = [];
    let lines = 0;
    let tooMany = false;
    const items: Item[] = [];
    for (const it of doc.items) {
      if (!selection.includes(it.id) || it.kind === "picture") {
        items.push(it);
        continue;
      }
      const h = hatchLines(itemOutlines(it), opts);
      if (h === null) {
        tooMany = true;
        items.push(it);
        continue;
      }
      if (!h.length) {
        items.push(it);
        continue;
      }
      const group = it.group ?? freshGroup();
      const id = newId(ids);
      ids.add(id);
      items.push({ ...it, group }, { id, name: `Hatch of ${it.name}`, op: "score", kind: "shape", outlines: h, group });
      made.push(id);
      lines += h.length;
    }
    if (!made.length) {
      get().showToast(tooMany ? `That would be too many lines: space them further apart than ${opts.spacing} mm.` : "Nothing to fill: hatching needs closed shapes.", tooMany ? "error" : "info");
      return;
    }
    get().commit({ ...doc, items });
    set({ selection: made, focusItem: null });
    get().showToast(`Filled with ${lines} ${lines === 1 ? "line" : "lines"}, scored, grouped with ${made.length === 1 ? "its shape" : "their shapes"}.${tooMany ? " Some shapes needed too many lines and were left." : ""}`, "success");
  },
  selectOp(op) {
    const ids = get().history.present.items.filter((it) => it.op === op && !it.hidden).map((it) => it.id);
    set({ selection: ids.length ? ids : EMPTY });
  },
  setOpHidden(op, hidden) {
    const doc = get().history.present;
    const items = doc.items.map((it) => (it.op === op && !!it.hidden !== hidden ? { ...it, hidden } : it));
    if (items.some((it, i) => it !== doc.items[i])) get().commit({ ...doc, items });
    if (hidden) {
      const visible = get().selection.filter((id) => !items.find((it) => it.id === id)?.hidden);
      if (visible.length !== get().selection.length) set({ selection: visible.length ? visible : EMPTY });
    }
  },
  moveSelected(dx, dy) {
    get().updateSelected((it) => (it.locked ? it : movedItem(it, dx, dy)));
  },
  rotateSelected(angle) {
    const { history, selection } = get();
    if (selection.length) get().commit({ ...history.present, items: turnedPieces(history.present.items, selection, angle) });
  },
  mirrorSelected() {
    const { history, selection } = get();
    if (selection.length) get().commit({ ...history.present, items: mirroredPieces(history.present.items, selection) });
  },
  flipSelectedUpDown() {
    const { history, selection } = get();
    if (selection.length) get().commit({ ...history.present, items: flippedUpDown(history.present.items, selection) });
  },
  sizeSelected(w, h, keep, changed) {
    const { history, selection } = get();
    const items = sizedSelection(history.present.items, selection, w, h, keep, changed);
    if (items) get().commit({ ...history.present, items });
  },
  scaleSelected(percent) {
    const { history, selection } = get();
    const items = scaledSelection(history.present.items, selection, percent);
    if (items) get().commit({ ...history.present, items });
  },
  eachSizeSelected(dim, value, keep) {
    const { history, selection } = get();
    const items = eachSized(history.present.items, selection, dim, value, keep);
    if (items) get().commit({ ...history.present, items });
  },
  cornerRadiusSelected(radius) {
    const { history, selection } = get();
    const items = cornerRadii(history.present.items, selection, radius);
    if (items) get().commit({ ...history.present, items });
  },
  sameSizeSelected(dim) {
    const { history, selection } = get();
    const items = sameSize(history.present.items, selection, dim);
    if (items) get().commit({ ...history.present, items });
    else get().showToast(`Pick two or more pieces; the first one you pick sets the ${dim === "w" ? "width" : "height"}.`, "info");
  },
  simplifySelected(tolerance, smooth) {
    const { history, selection } = get();
    const doc = history.present;
    let before = 0;
    let after = 0;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.kind === "text" || it.kind === "qr" || it.kind === "picture") return it;
      const r = simplifiedOutlines(itemOutlines(it), tolerance, smooth);
      before += r.before;
      after += r.after;
      return r.after < r.before ? { ...baseOf(it), kind: "shape", outlines: r.outlines } : it;
    });
    if (after >= before) {
      get().showToast("Nothing to simplify: these lines already have as few points as they need (words, QR codes and photos aren't changed).", "info");
      return;
    }
    get().commit({ ...doc, items });
    get().showToast(`Simplified: ${before.toLocaleString()} points down to ${after.toLocaleString()}.`, "success");
  },
  perforateSelected(dash, gap) {
    const { history, selection } = get();
    const doc = history.present;
    let lines = 0;
    let tooMany = false;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.kind === "qr" || it.kind === "picture") return it;
      const dashed = dashedOutlines(itemOutlines(it), dash, gap);
      if (!dashed) {
        tooMany = true;
        return it;
      }
      if (!dashed.length) return it;
      lines += dashed.length;
      return { ...baseOf(it), tabs: undefined, kind: "shape", outlines: dashed };
    });
    if (!lines) {
      get().showToast(tooMany ? "That would make too many dashes: make them longer." : "Nothing to break into dashes.", "info");
      return;
    }
    get().commit({ ...doc, items });
    get().showToast(`Broken into ${lines.toLocaleString()} dashes.${tooMany ? " Some shapes needed too many and were left." : ""}`, "success");
  },
  convertToLinesSelected() {
    const { history, selection } = get();
    const doc = history.present;
    let made = 0;
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.kind === "shape" || it.kind === "picture") return it;
      const outlines = itemOutlines(it);
      if (!outlines.length) return it;
      made++;
      return { ...baseOf(it), kind: "shape", outlines };
    });
    if (!made) {
      get().showToast("These are already plain lines (photos can't be turned into lines — trace them instead).", "info");
      return;
    }
    get().commit({ ...doc, items });
    get().showToast(`Turned ${made} ${made === 1 ? "shape" : "shapes"} into plain lines: double-click to edit the points.`, "success");
  },
  removeSpecksSelected(size) {
    const { history, selection } = get();
    const doc = history.present;
    let removed = 0;
    const gone = new Set<string>();
    const items = doc.items.map((it): Item => {
      if (!selection.includes(it.id) || it.locked || it.kind !== "shape") return it;
      const r = withoutSpecks(it.outlines, size);
      if (!r.removed) return it;
      removed += r.removed;
      if (!r.outlines.length) gone.add(it.id);
      return { ...it, outlines: r.outlines };
    });
    if (!removed) {
      get().showToast(`No bits smaller than ${size} mm in the selected free shapes (draw or trace something first, or Convert to lines).`, "info");
      return;
    }
    get().commit({ ...doc, items: tidyGroups(items.filter((it) => !gone.has(it.id))) });
    if (gone.size) set({ selection: selection.filter((id) => !gone.has(id)) });
    get().showToast(`Took out ${removed} tiny ${removed === 1 ? "bit" : "bits"}.`, "success");
  },
  addSavedShapes(saved) {
    if (!saved.length) return;
    const doc = get().history.present;
    const copies = copiesOf(doc.items, saved, 10, 10);
    get().commit({ ...doc, items: [...doc.items, ...copies] });
    set({ selection: copies.map((c) => c.id), tool: "select" });
  },
  invertSelection() {
    const { history, selection } = get();
    const ids = invertedSelection(history.present.items, selection);
    set({ selection: ids.length ? ids : EMPTY });
  },
  selectSimilar() {
    const { history, selection } = get();
    if (!selection.length) return;
    const ids = similarItems(history.present.items, selection);
    set({ selection: ids.length ? ids : EMPTY });
    get().showToast(ids.length > selection.length ? `${ids.length} shapes like ${selection.length === 1 ? "this one" : "these"} are selected.` : "No other shapes look like this.", "info");
  },
  selectOpenShapes() {
    const ids = openShapes(get().history.present.items);
    set({ selection: ids.length ? withGroups(get().history.present.items, ids) : EMPTY });
    get().showToast(ids.length ? `${ids.length} ${ids.length === 1 ? "shape has" : "shapes have"} a line that doesn't close up.` : "Every shape's lines close up.", ids.length ? "info" : "success");
  },
  groupSelected() {
    const { history, selection } = get();
    if (selection.length < 2) return;
    get().commit({ ...history.present, items: grouped(history.present.items, selection) });
  },
  ungroupSelected() {
    const { history, selection } = get();
    if (!selection.length) return;
    get().commit({ ...history.present, items: ungrouped(history.present.items, selection) });
  },
  alignSelected(to) {
    const { history, selection, alignAgainst } = get();
    if (!selection.length) return;
    const items = aligned(history.present.items, selection, to, history.present.bed, alignAgainst);
    if (items.some((it, i) => it !== history.present.items[i])) get().commit({ ...history.present, items });
  },
  setAlignAgainst(against) {
    if (against === get().alignAgainst) return;
    set({ alignAgainst: against });
    try {
      globalThis.localStorage?.setItem(AGAINST_KEY, against);
    } catch {
      // Not remembered; fine.
    }
  },
  centreSelected(axis = "both") {
    const { history, selection } = get();
    if (!selection.length) return;
    const items = centredOnBed(history.present.items, selection, history.present.bed, axis);
    if (items.some((it, i) => it !== history.present.items[i])) get().commit({ ...history.present, items });
  },
  distributeSelected(axis, gap) {
    const { history, selection } = get();
    get().commit({ ...history.present, items: distributed(history.present.items, selection, axis, gap) });
  },
  arrangeAll(gap = 5) {
    const doc = get().history.present;
    const pieces = bedPieces(doc.items);
    if (!pieces.size) return;
    // Biggest first in rows across the bed, a quarter turn when that's the only way a piece fits; what won't fit goes beside the bed.
    const layout = arrangeOnBed(
      [...pieces].map(([id, members]) => {
        const b = unionBox(members);
        return { id, size: [b[2] - b[0] + gap, b[3] - b[1] + gap] };
      }),
      doc.bed,
      0,
    );
    const moved = new Map<string, Item>();
    for (const [id, members] of pieces) {
      const place = layout.places.find((p) => p.id === id);
      if (!place) continue;
      const centre = boxCentre(unionBox(members));
      const turned = place.turned ? members.map((m) => rotatedItemAbout(m, 90, centre)) : members;
      const b = unionBox(turned);
      const dx = place.x - (b[0] + b[2]) / 2;
      const dy = place.y - (b[1] + b[3]) / 2;
      for (const m of turned) moved.set(m.id, movedItem(m, dx, dy));
    }
    get().commit({ ...doc, items: doc.items.map((it) => moved.get(it.id) ?? it) });
    if (layout.tooBig.length || layout.noRoom.length) {
      const n = layout.tooBig.length + layout.noRoom.length;
      get().showToast(`${n} ${n === 1 ? "piece doesn't" : "pieces don't"} fit on the bed with the others, so ${n === 1 ? "it's" : "they're"} placed beside it.`, "info");
    }
  },
  packAll(gap = 3, turns = true) {
    const doc = get().history.present;
    const pieces = bedPieces(doc.items);
    if (!pieces.size) return;
    const result = packPieces(
      [...pieces].map(([id, members]) => ({ id, outlines: members.flatMap((m) => itemOutlines(m)) })),
      doc.bed,
      { gap, turns, cell: 1 },
    );
    const moved = new Map<string, Item>();
    for (const place of result.places) {
      const members = pieces.get(place.id)!;
      const centre = boxCentre(unionBox(members));
      const turned = place.turns ? members.map((m) => rotatedItemAbout(m, 90 * place.turns, centre)) : members;
      const b = unionBox(turned);
      for (const m of turned) moved.set(m.id, movedItem(m, place.x - b[0], place.y - b[1]));
    }
    // What didn't fit goes in a row beside the bed.
    let x = doc.bed[0] + 10;
    for (const id of result.left) {
      const members = pieces.get(id)!;
      const b = unionBox(members);
      for (const m of members) moved.set(m.id, movedItem(m, x - b[0], -b[1]));
      x += b[2] - b[0] + gap;
    }
    get().commit({ ...doc, items: doc.items.map((it) => moved.get(it.id) ?? it) });
    const n = result.left.length;
    if (n) get().showToast(`${n} ${n === 1 ? "piece doesn't" : "pieces don't"} fit on the bed with the others, so ${n === 1 ? "it's" : "they're"} placed beside it.`, "info");
  },
  packIntoSelected(gap, turns) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const closed = picked.filter((it) => it.kind !== "text" && it.kind !== "line" && it.kind !== "qr" && it.kind !== "picture" && itemOutlines(it).some((o) => o.closed));
    const area = (it: Item) => {
      const b = itemBox(it);
      return b ? (b[2] - b[0]) * (b[3] - b[1]) : 0;
    };
    const offcut = closed.length ? closed.reduce((a, b) => (area(b) > area(a) ? b : a)) : null;
    const others = picked.filter((it) => it !== offcut && !it.sheet);
    if (!offcut || !others.length) {
      get().showToast("Pick the offcut's outline and the shapes to fit on it.", "info");
      return;
    }
    const pieces = bedPieces(others);
    const result = packPieces(
      [...pieces].map(([id, members]) => ({ id, outlines: members.flatMap((m) => itemOutlines(m)) })),
      doc.bed,
      { gap, turns, cell: 0.5, region: itemOutlines(offcut) },
    );
    const moved = new Map<string, Item>();
    for (const place of result.places) {
      const members = pieces.get(place.id)!;
      const centre = boxCentre(unionBox(members));
      const turned = place.turns ? members.map((m) => rotatedItemAbout(m, 90 * place.turns, centre)) : members;
      const b = unionBox(turned);
      for (const m of turned) moved.set(m.id, movedItem(m, place.x - b[0], place.y - b[1]));
    }
    // What didn't fit stays in a row just right of the offcut.
    const ob = itemBox(offcut)!;
    let x = ob[2] + 10;
    for (const id of result.left) {
      const members = pieces.get(id)!;
      const b = unionBox(members);
      for (const m of members) moved.set(m.id, movedItem(m, x - b[0], ob[1] - b[1]));
      x += b[2] - b[0] + gap;
    }
    // The offcut is the material, not something to cut.
    const sheet = { ...offcut, sheet: true };
    moved.set(offcut.id, sheet);
    const items = doc.items.map((it) => moved.get(it.id) ?? it);
    get().commit({ ...doc, items });
    const fit = result.places.length;
    const n = result.left.length;
    const use = materialUse(items, sheet);
    const used = use ? ` They use about ${use}% of it.` : "";
    get().showToast(
      n
        ? `${fit} ${fit === 1 ? "piece fits" : "pieces fit"} on the offcut; ${n} ${n === 1 ? "doesn't, so it's" : "don't, so they're"} beside it.${used} Its outline is now marked as material, so it won't be cut.`
        : `${fit === 1 ? "The piece fits" : `All ${fit} pieces fit`} on the offcut.${used} Its outline is now marked as material, so it won't be cut.`,
      n ? "info" : "success",
    );
  },
  reorder(id, to) {
    const doc = get().history.present;
    const from = doc.items.findIndex((it) => it.id === id);
    if (from < 0 || to < 0 || to >= doc.items.length || from === to) return;
    const items = [...doc.items];
    const [it] = items.splice(from, 1);
    items.splice(to, 0, it);
    get().commit({ ...doc, items });
  },

  orderSelected(where) {
    const { history, selection } = get();
    const doc = history.present;
    const picked = doc.items.filter((it) => selection.includes(it.id));
    if (!picked.length) return;
    const rest = doc.items.filter((it) => !selection.includes(it.id));
    const items = where === "front" ? [...rest, ...picked] : [...picked, ...rest];
    if (items.every((it, i) => it === doc.items[i])) return;
    get().commit({ ...doc, items });
  },

  select(picked, additive = false) {
    const { selection, history } = get();
    // A shape in a group brings the rest of its group.
    const ids = withGroups(history.present.items, picked);
    let next: string[];
    if (!additive) next = ids;
    else {
      // Shift-click toggles the whole piece: off if it was all selected, else on.
      const allIn = ids.every((id) => selection.includes(id));
      next = allIn ? selection.filter((id) => !ids.includes(id)) : [...selection, ...ids.filter((id) => !selection.includes(id))];
    }
    if (!next.length) next = EMPTY;
    if (get().pointsOf && !next.includes(get().pointsOf!)) set({ pointsOf: null, pickedNode: null });
    if (next.length !== selection.length || next.some((id, i) => id !== selection[i])) set({ selection: next });
  },
  selectAll() {
    const ids = get().history.present.items.filter((it) => !it.hidden && !it.locked).map((it) => it.id);
    set({ selection: ids.length ? ids : EMPTY });
  },
  clearSelection() {
    if (get().pointsOf) set({ pointsOf: null, pickedNode: null });
    if (get().selection.length) set({ selection: EMPTY });
  },
  setTool(tool) {
    if (tool !== get().tool) set({ tool });
  },
  setFocusItem(id) {
    set({ focusItem: id });
  },
  openTrace(name, url) {
    set({ picture: { name, url }, dialog: "trace" });
  },

  openDialog(dialog) {
    set({ dialog });
  },
  showToast(text, kind = "info", action, tag) {
    const id = ++toastId;
    const others = tag ? get().toasts.filter((t) => t.tag !== tag) : get().toasts;
    // At most MOST_TOASTS on show: the oldest goes first.
    set({ toasts: [...others, { id, text, kind, ...(action ? { action } : {}), ...(tag ? { tag } : {}) }].slice(-MOST_TOASTS) });
    // They go by themselves, but not while the pointer rests on them (so there's time to read or press Undo).
    const gone = () => (toastsHeld ? setTimeout(gone, 1500) : get().dismissToast(id));
    setTimeout(gone, kind === "error" ? 9000 : action ? 7000 : 5000);
  },
  undoToast(text) {
    // Undo only while the design is still as the change left it (anything done since and the button would undo that instead).
    const after = get().history.present;
    get().showToast(text, "info", { label: "Undo", run: () => (get().history.present === after ? get().undo() : get().showToast("Something else has changed since — use Undo (Ctrl+Z) to step back.", "info")) }, "undo");
  },
  dismissToast(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  setTheme(theme) {
    if (theme !== get().theme) set({ theme });
  },
  requestFit(target = "bed") {
    set({ fitRequest: get().fitRequest + 1, fitTarget: target === "selection" && get().selection.length ? "selection" : "bed" });
  },
});

export const useStore = create<State>((set, get) => storeInit(set, get));

/** What an action would do, worked out on a copy of the store: the design after it and anything it would have said. */
export interface DryRun {
  before: JuraCUTDocument;
  after: JuraCUTDocument;
  selection: string[];
  message: string | null;
}

/**
 * Run an action on a throwaway copy of the store (the design and selection as they are now), so a window can show what it
 * would make before anything changes. Nothing it does reaches the real store, its undo or the screen.
 */
/** The items with `made` added right after the picked ones, all in one group (the picked ones' own, if they share one). */
function withNewInGroup(items: readonly Item[], picked: readonly Item[], made: Item[]): Item[] {
  const shared = picked.length && picked.every((it) => it.group && it.group === picked[0].group) ? picked[0].group : undefined;
  const group = shared ?? newGroupId(items);
  const ids = new Set(picked.map((it) => it.id));
  const out = items.map((it) => (ids.has(it.id) && !shared ? { ...it, group } : it));
  const last = Math.max(...out.map((it, i) => (ids.has(it.id) ? i : -1)));
  out.splice(last + 1, 0, ...made.map((it) => ({ ...it, group })));
  return tidyGroups(out);
}

export function dryRun(run: (s: State) => void): DryRun {
  const real = useStore.getState();
  let message: string | null = null;
  let state: State;
  const set: StoreSet = (p) => {
    state = { ...state, ...(typeof p === "function" ? p(state) : p) };
  };
  state = storeInit(set, () => state);
  state = { ...state, history: real.history, selection: real.selection, alignAgainst: real.alignAgainst, showToast: (text: string) => void (message = text) };
  run(state);
  return { before: real.history.present, after: state.history.present, selection: state.selection, message };
}

/**
 * The design's shapes as pieces for laying out: a group is one piece, and a shape inside another (a hole, words on a
 * tag) goes with that one — and with its group, if it has one. Hidden and empty shapes are left where they are.
 */
function bedPieces(items: readonly Item[]): Map<string, Item[]> {
  const parents = pieceOf(items);
  const pieces = new Map<string, Item[]>();
  for (const it of items) {
    if (it.hidden || !itemBox(it)) continue;
    const holder = items.find((x) => x.id === (parents.get(it.id) ?? it.id)) ?? it;
    const root = it.group ? `group:${it.group}` : holder.group ? `group:${holder.group}` : holder.id;
    pieces.set(root, [...(pieces.get(root) ?? []), it]);
  }
  return pieces;
}

function unionBox(members: Item[]): [number, number, number, number] {
  const boxes = members.map((m) => itemBox(m)!);
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}

function keepExisting(selection: string[], doc: JuraCUTDocument): string[] {
  const kept = selection.filter((id) => doc.items.some((it) => it.id === id));
  return kept.length ? kept : EMPTY;
}

/** "Rectangle" → "Rectangle copy", "Rectangle copy" → "Rectangle copy 2". */
export function copyName(name: string): string {
  const m = /^(.*?) copy(?: (\d+))?$/.exec(name);
  if (!m) return `${name} copy`;
  return `${m[1]} copy ${(Number(m[2]) || 1) + 1}`;
}

// Selectors (shared constants, so React never loops on a fresh array).
export const useDocument = () => useStore((s) => s.history.present);
export const useSelection = () => useStore((s) => s.selection);
export const canUndo = (s: State) => s.history.past.length > 0;
export const canRedo = (s: State) => s.history.future.length > 0;
export const selectedItems = (s: State): Item[] => s.history.present.items.filter((it) => s.selection.includes(it.id));

// Editing points ends as soon as the shape is gone or no longer made of lines and curves the point tools know (after
// Undo, Round corners and the like), so no point tool ever works on a shape it can't handle.
useStore.subscribe((s) => {
  if (!s.pointsOf) return;
  const it = s.history.present.items.find((i) => i.id === s.pointsOf);
  const ok = !!it && it.kind === "shape" && it.outlines.every((o) => o.segments.every((g) => g.kind === "line" || g.kind === "bezier"));
  if (!ok) useStore.setState({ pointsOf: null, pickedNode: null });
});
