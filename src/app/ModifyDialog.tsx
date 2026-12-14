/**
 * The adjustable windows behind the Modify bar (as LightBurn's tool windows): round corners, fill with lines, copies in a
 * grid / round a circle / along a path, tidy, simplify, dashes and removing small bits. Each has its settings beside a
 * preview of what it will make — worked out on a copy of the design (`dryRun`), so nothing changes until Apply. Settings
 * are kept with the rest of "Make more" (`juracut.makeMore`), so each window opens as it was last used.
 */
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { pathsBox, type LaserPath } from "../geometry/segments";
import { svgPathData } from "../laser/files";
import { itemOutlines } from "../model/shapes";
import { dryRun, useStore, type State } from "../model/store";
import { DEFAULT_TAB_WIDTH, OP_INFO, type Item } from "../model/types";
import { withTabs } from "../laser/tabs";
import { PATTERN_KINDS } from "../model/pattern";
import { BORDER_SHAPES, HOLE_PLACES, SIDES, fillCounts } from "../model/modifyMore";
import { boxOfItems } from "../model/repeat";
import { SIMPLIFY_TOLS, SPECK_SIZES, keepMakeMore, makeMoreSettings, type MakeMoreSettings } from "./MakeMore";
import { TIDY_GAPS } from "../model/tidy";
import { WARP_MODES, type WarpMode } from "../model/warp";
import { Modal } from "./Modal";

export type ModifyKind = "corners" | "hatch" | "grid" | "round" | "path" | "tidy" | "simplify" | "dashes" | "specks" | "warp" | "slots" | "mirror" | "border" | "holes" | "tabs" | "pattern" | "tiles" | "jigsaw" | "inlay" | "swap" | "stencil" | "fitWords" | "bend";

/** `when`: shown only while it's true (a setting only one choice uses). */
type Field = (
  | { kind: "number"; key: keyof MakeMoreSettings; label: string; unit?: string; min: number; max: number; whole?: boolean; slider?: [number, number, number] }
  | { kind: "check"; key: keyof MakeMoreSettings; label: string }
  | { kind: "choice"; key: keyof MakeMoreSettings; label: string; options: { value: number | boolean; label: string }[] }
) & { when?: (m: MakeMoreSettings) => boolean };

interface ModifyDef {
  title: string;
  intro: string;
  apply: string;
  fields: Field[];
  run: (s: State, m: MakeMoreSettings) => void;
}

const mm = (v: number) => `${v} mm`;

const warpIs = (mode: WarpMode) => (m: MakeMoreSettings) => WARP_MODES[m.warpMode] === mode;

const holesPattern = (m: MakeMoreSettings) => PATTERN_KINDS[m.patternKind] !== "hinge";
const hingePattern = (m: MakeMoreSettings) => PATTERN_KINDS[m.patternKind] === "hinge";

/** Tiles the bed's size, 5 mm in from each side so each lies well on it. */
const TILE_MARGIN = 5;
const JIGSAW_PATTERNS = ["classic", "small", "wavy", "straight"] as const;

export const MODIFY: Record<ModifyKind, ModifyDef> = {
  tiles: {
    title: "Split into tiles",
    intro: "For a design bigger than the bed: it's cut into tiles that fit, each laid a little apart and grouped, so you can cut them one at a time and fit them back together. Words become outlines.",
    apply: "Split it",
    fields: [
      { kind: "check", key: "tileBed", label: "Tiles as big as the bed" },
      { kind: "number", key: "tileW", label: "Tile width", unit: "mm", min: 10, max: 5000, when: (m) => !m.tileBed },
      { kind: "number", key: "tileH", label: "Tile height", unit: "mm", min: 10, max: 5000, when: (m) => !m.tileBed },
      { kind: "number", key: "tileGap", label: "Laid apart by", unit: "mm", min: 0, max: 500, slider: [0, 40, 1] },
    ],
    run: (s, m) => {
      const [bw, bh] = s.history.present.bed;
      const w = m.tileBed ? bw - 2 * TILE_MARGIN : m.tileW;
      const h = m.tileBed ? bh - 2 * TILE_MARGIN : m.tileH;
      s.tilesSelected(w, h, m.tileGap);
    },
  },
  jigsaw: {
    title: "Jigsaw cuts",
    intro: "Turns any closed shape into a jigsaw: a heart, a circle, a traced outline or a photo's frame. The cuts are added inside it and grouped with it.",
    apply: "Add the cuts",
    fields: [
      { kind: "choice", key: "jigsawPattern", label: "Pieces", options: [
        { value: 0, label: "Classic knobs" },
        { value: 1, label: "Small knobs" },
        { value: 2, label: "Wavy" },
        { value: 3, label: "Straight" },
      ] },
      { kind: "number", key: "jigsawPieces", label: "Pieces along the longer side", min: 2, max: 40, whole: true, slider: [2, 20, 1] },
      { kind: "number", key: "jigsawSeed", label: "Puzzle number (try another for a different one)", min: 1, max: 9999, whole: true, slider: [1, 50, 1] },
    ],
    run: (s, m) => s.jigsawSelected({ pattern: JIGSAW_PATTERNS[m.jigsawPattern] ?? "classic", pieces: m.jigsawPieces, seed: m.jigsawSeed }),
  },
  bend: {
    title: "Bend a panel",
    intro: "Cuts a living hinge into just the strip of the selected panel that has to bend — sized from the sheet's thickness, how tight the bend is and how far it goes — so stiff plywood curves round a corner. You're told how much of the panel the bend takes, and warned if it's tighter than plywood usually likes.",
    apply: "Add the bend",
    fields: [
      { kind: "number", key: "bendThickness", label: "Sheet thickness (0 = the material's)", unit: "mm", min: 0, max: 50, slider: [0, 12, 0.5] },
      { kind: "number", key: "bendRadius", label: "Inside radius of the bend", unit: "mm", min: 0, max: 1000, slider: [2, 100, 1] },
      { kind: "number", key: "bendAngle", label: "How far it bends", unit: "°", min: 1, max: 360, slider: [15, 360, 5] },
      { kind: "number", key: "bendAt", label: "Bend's middle, across the panel", unit: "%", min: 0, max: 100, slider: [0, 100, 1] },
      { kind: "choice", key: "hingeUpright", label: "The bend runs", options: [
        { value: true, label: "Up and down (it bends left–right)" },
        { value: false, label: "Across (it bends up–down)" },
      ] },
      { kind: "number", key: "hingeCut", label: "Each cut", unit: "mm", min: 1, max: 500, slider: [5, 60, 1] },
      { kind: "number", key: "hingeBridge", label: "Bridge between cuts", unit: "mm", min: 0.5, max: 100, slider: [1, 10, 0.5] },
      { kind: "choice", key: "bendAutoGap", label: "Rows of cuts", options: [
        { value: true, label: "Spaced for the thickness" },
        { value: false, label: "My own spacing" },
      ] },
      { kind: "number", key: "hingeGap", label: "Rows apart", unit: "mm", min: 0.3, max: 50, slider: [0.5, 5, 0.1], when: (m) => !m.bendAutoGap },
      { kind: "number", key: "bendMargin", label: "Solid along the edges", unit: "mm", min: 0, max: 100, slider: [0, 20, 0.5] },
    ],
    run: (s, m) =>
      s.bendSelected({
        thickness: m.bendThickness > 0 ? m.bendThickness : s.history.present.material.thickness,
        radius: m.bendRadius,
        angle: m.bendAngle,
        at: m.bendAt / 100,
        upright: m.hingeUpright,
        cut: m.hingeCut,
        bridge: m.hingeBridge,
        gap: m.bendAutoGap ? 0 : m.hingeGap,
        margin: m.bendMargin,
      }),
  },
  pattern: {
    title: "Fill with a pattern",
    intro: "The inside of each selected shape filled with a pattern to cut: rows of holes (a speaker grille, a lantern, a lighter panel) or a living hinge, so stiff sheet bends.",
    apply: "Add the pattern",
    fields: [
      { kind: "choice", key: "patternKind", label: "Pattern", options: [
        { value: 0, label: "Round holes" },
        { value: 1, label: "Hexagons (honeycomb)" },
        { value: 2, label: "Square holes" },
        { value: 3, label: "Living hinge (bends)" },
      ] },
      { kind: "number", key: "patternSize", label: "Hole across", unit: "mm", min: 0.5, max: 200, slider: [1, 30, 0.5], when: holesPattern },
      { kind: "number", key: "patternGap", label: "Between holes", unit: "mm", min: 0.2, max: 200, slider: [0.5, 15, 0.5], when: holesPattern },
      { kind: "number", key: "hingeCut", label: "Each cut", unit: "mm", min: 1, max: 500, slider: [5, 60, 1], when: hingePattern },
      { kind: "number", key: "hingeBridge", label: "Bridge between cuts", unit: "mm", min: 0.5, max: 100, slider: [1, 10, 0.5], when: hingePattern },
      { kind: "number", key: "hingeGap", label: "Rows apart", unit: "mm", min: 0.3, max: 50, slider: [0.5, 5, 0.1], when: hingePattern },
      { kind: "choice", key: "hingeUpright", label: "It bends", options: [
        { value: true, label: "Left and right" },
        { value: false, label: "Up and down" },
      ], when: hingePattern },
      { kind: "number", key: "patternMargin", label: "Clear of the edge", unit: "mm", min: 0, max: 200, slider: [0, 20, 0.5] },
    ],
    run: (s, m) =>
      s.patternSelected({
        kind: PATTERN_KINDS[m.patternKind] ?? "circles",
        size: m.patternSize,
        gap: hingePattern(m) ? m.hingeGap : m.patternGap,
        margin: m.patternMargin,
        cut: m.hingeCut,
        bridge: m.hingeBridge,
        upright: m.hingeUpright,
      }),
  },
  mirror: {
    title: "Mirrored copy",
    intro: "A mirror image of the selection beside it — the other half of a symmetrical design, a left and right pair, or words to read from the back.",
    apply: "Make the copy",
    fields: [
      { kind: "choice", key: "mirrorSide", label: "Where", options: [
        { value: 0, label: "To the right" },
        { value: 1, label: "To the left" },
        { value: 2, label: "Above (upside down)" },
        { value: 3, label: "Below (upside down)" },
      ] },
      { kind: "number", key: "mirrorGap", label: "Gap", unit: "mm", min: -1000, max: 1000, slider: [0, 30, 0.5] },
    ],
    run: (s, m) => s.mirrorCopySelected(SIDES[m.mirrorSide] ?? "right", m.mirrorGap),
  },
  border: {
    title: "Border",
    intro: "A cut outline round everything selected, this far clear of it — the edge of a sign, a tag or a coaster. It's grouped with what's inside.",
    apply: "Add the border",
    fields: [
      { kind: "choice", key: "borderShape", label: "Shape", options: [
        { value: 0, label: "Rectangle" },
        { value: 1, label: "Rounded rectangle" },
        { value: 2, label: "Circle" },
        { value: 3, label: "Oval" },
      ] },
      { kind: "number", key: "borderMargin", label: "Clear of it by", unit: "mm", min: 0, max: 500, slider: [0, 30, 0.5] },
      { kind: "number", key: "borderRadius", label: "Corners", unit: "mm", min: 0, max: 500, slider: [0, 30, 0.5], when: (m) => m.borderShape === 1 },
    ],
    run: (s, m) => s.borderSelected(BORDER_SHAPES[m.borderShape] ?? "rounded", m.borderMargin, m.borderRadius),
  },
  fitWords: {
    title: "Fit words inside a shape",
    intro: "Makes the selected words as big as will fit inside the selected shape — a plaque, a tag, a heart — and puts them in its roomiest part, clear of its edges and holes.",
    apply: "Fit them",
    fields: [{ kind: "number", key: "fitMargin", label: "Clear of the edges by", unit: "mm", min: 0, max: 100, slider: [0, 30, 0.5] }],
    run: (s, m) => s.fitWordsSelected(m.fitMargin),
  },
  stencil: {
    title: "Stencil bridges",
    intro: "Adds thin strips across the letters so the middles of letters like O, A and B — the bits of sheet inside them — stay joined to the sheet when the letters are cut out. Works on words and on any shape with holes. Afterwards, with the stencil picked, drag a bridge to move it, or double-click it to take it away.",
    apply: "Add the bridges",
    fields: [
      { kind: "number", key: "stencilBridge", label: "Bridge width", unit: "mm", min: 0.5, max: 20, slider: [0.5, 6, 0.1] },
      { kind: "choice", key: "stencilTwo", label: "Bridges to each middle", options: [
        { value: false, label: "One" },
        { value: true, label: "Two, on opposite sides (steadier)" },
      ] },
    ],
    run: (s, m) => s.stencilSelected(m.stencilBridge, m.stencilTwo),
  },
  inlay: {
    title: "Inlay",
    intro: "A piece to fit into the hole the selected shapes cut — cut it from a different wood or acrylic and press it in. It's made a little smaller all round so it goes in; the laser's own cut width already takes some off, so try a test piece first.",
    apply: "Make the inlay",
    fields: [
      { kind: "number", key: "inlayGap", label: "Smaller all round by", unit: "mm", min: 0, max: 2, slider: [0, 0.5, 0.01] },
      { kind: "choice", key: "inlayFlip", label: "Which way round", options: [
        { value: false, label: "As it is" },
        { value: true, label: "Mirrored (glued face down)" },
      ] },
    ],
    run: (s, m) => s.inlaySelected(m.inlayGap, m.inlayFlip),
  },
  swap: {
    title: "Swap shapes",
    intro: "The first shape you picked takes the place of every other one picked — each copy sits where the old shape was. Handy for turning all the round holes into hexagons, or every star into a heart.",
    apply: "Swap them",
    fields: [
      { kind: "choice", key: "swapFit", label: "Size of each copy", options: [
        { value: true, label: "Fitted to the shape it replaces" },
        { value: false, label: "As the first shape is" },
      ] },
    ],
    run: (s, m) => s.swapSelected(m.swapFit),
  },
  holes: {
    title: "Hanging holes",
    intro: "Holes cut near the edge, for a ribbon, cord, key ring or screw — on ornaments, tags and signs. They're grouped with the shapes.",
    apply: "Add the holes",
    fields: [
      { kind: "choice", key: "holePlace", label: "Where", options: [
        { value: 0, label: "Top middle" },
        { value: 1, label: "Both top corners" },
        { value: 2, label: "Left middle" },
        { value: 3, label: "Both sides" },
      ] },
      { kind: "number", key: "holeSize", label: "Hole across", unit: "mm", min: 0.5, max: 100, slider: [1, 15, 0.5] },
      { kind: "number", key: "holeFrom", label: "In from the edge", unit: "mm", min: 0, max: 200, slider: [0, 20, 0.5] },
    ],
    run: (s, m) => s.holesSelected(HOLE_PLACES[m.holePlace] ?? "top", m.holeSize, m.holeFrom),
  },
  tabs: {
    title: "Holding tabs",
    intro: "Small gaps left uncut in each outline, so the pieces stay held in the sheet until you snap them out — they can't drop through the honeycomb or tip up into the head.",
    apply: "Add the tabs",
    fields: [
      { kind: "number", key: "tabCount", label: "Tabs on each outline", min: 1, max: 20, whole: true, slider: [1, 8, 1] },
      { kind: "number", key: "tabWidth", label: "Each tab", unit: "mm", min: 0.1, max: 10, slider: [0.2, 3, 0.1] },
    ],
    run: (s, m) => s.tabsSelected(m.tabCount, m.tabWidth),
  },
  warp: {
    title: "Warp and bend",
    intro: "The selection bent as a whole: over an arch (words round a badge), narrower at the top, leaning, or wavy. Words and shapes become lines; photos are left as they are.",
    apply: "Warp it",
    fields: [
      { kind: "choice", key: "warpMode", label: "Shape", options: [
        { value: 0, label: "Bend into an arch" },
        { value: 1, label: "Narrower at the top (perspective)" },
        { value: 2, label: "Lean (slant)" },
        { value: 3, label: "Wave" },
      ] },
      { kind: "number", key: "warpBend", label: "How far round", unit: "°", min: -350, max: 350, slider: [-270, 270, 5], when: warpIs("bend") },
      { kind: "number", key: "warpTaper", label: "Top as wide as", unit: "%", min: 1, max: 500, slider: [10, 200, 5], when: warpIs("taper") },
      { kind: "number", key: "warpSkew", label: "Lean", unit: "°", min: -75, max: 75, slider: [-60, 60, 1], when: warpIs("skew") },
      { kind: "number", key: "waveHeight", label: "Wave height", unit: "mm", min: -500, max: 500, slider: [0, 30, 0.5], when: warpIs("wave") },
      { kind: "number", key: "waves", label: "How many waves", min: 0.25, max: 100, slider: [0.5, 10, 0.5], when: warpIs("wave") },
    ],
    run: (s, m) => s.warpSelected({ mode: WARP_MODES[m.warpMode] ?? "bend", bend: m.warpBend, taper: m.warpTaper, skew: m.warpSkew, waveHeight: m.waveHeight, waves: m.waves }),
  },
  slots: {
    title: "Resize slots and tabs",
    intro: "For cutting a design in material of another thickness: every slot, notch, finger and tab this wide is made the new width, staying centred where it was. Measure one with the Measure tool if you're not sure.",
    apply: "Resize them",
    fields: [
      { kind: "number", key: "slotFrom", label: "Slots now", unit: "mm", min: 0.1, max: 500 },
      { kind: "number", key: "slotTo", label: "Make them", unit: "mm", min: 0.1, max: 500 },
      { kind: "number", key: "slotTol", label: "Give or take", unit: "mm", min: 0, max: 5, slider: [0, 0.5, 0.01] },
    ],
    run: (s, m) => s.resizeSlotsSelected(m.slotFrom, m.slotTo, m.slotTol),
  },
  corners: {
    title: "Round or cut corners",
    intro: "Every sharp corner of the selected shapes is rounded off, or cut off straight, by this much.",
    apply: "Change the corners",
    fields: [
      { kind: "choice", key: "chamfer", label: "Corners", options: [{ value: false, label: "Rounded" }, { value: true, label: "Cut off straight" }] },
      { kind: "number", key: "cornerRadius", label: "Size", unit: "mm", min: 0.1, max: 500, slider: [0.5, 30, 0.5] },
    ],
    run: (s, m) => s.roundCornersSelected(m.cornerRadius, m.chamfer),
  },
  hatch: {
    title: "Fill with lines",
    intro: "Lines scored across the inside of each selected shape — a quick shaded look. Holes and letters' counters stay clear.",
    apply: "Fill with lines",
    fields: [
      { kind: "number", key: "hatchSpacing", label: "Lines apart", unit: "mm", min: 0.2, max: 50, slider: [0.3, 10, 0.1] },
      { kind: "number", key: "hatchAngle", label: "Angle", unit: "°", min: -360, max: 360, slider: [0, 180, 5] },
      { kind: "check", key: "hatchCross", label: "Cross-hatch (a second set across the first)" },
    ],
    run: (s, m) => s.hatchSelected({ spacing: m.hatchSpacing, angle: m.hatchAngle, cross: m.hatchCross }),
  },
  grid: {
    title: "Copies in a grid",
    intro: "Copies of the selection in rows and columns, this far apart (the gap between them, not between their middles).",
    apply: "Make the copies",
    fields: [
      { kind: "check", key: "fillBed", label: "As many as fit on the bed" },
      { kind: "number", key: "cols", label: "Across", min: 1, max: 50, whole: true, slider: [1, 20, 1], when: (m) => !m.fillBed },
      { kind: "number", key: "rows", label: "Up", min: 1, max: 50, whole: true, slider: [1, 20, 1], when: (m) => !m.fillBed },
      { kind: "number", key: "gap", label: "Gap across", unit: "mm", min: -1000, max: 1000 },
      { kind: "number", key: "gapY", label: "Gap up", unit: "mm", min: -1000, max: 1000 },
    ],
    run: (s, m) => {
      if (!m.fillBed) return s.repeatSelected(m.cols, m.rows, m.gap, m.gapY);
      const doc = s.history.present;
      const box = boxOfItems(doc.items.filter((it) => s.selection.includes(it.id)));
      if (!box) return;
      const [across, up] = fillCounts(box, doc.bed, m.gap, m.gapY);
      if (across * up <= 1) return s.showToast("There's no room on the bed for another copy beside or above it.", "info");
      s.repeatSelected(across, up, m.gap, m.gapY);
    },
  },
  round: {
    title: "Copies round a circle",
    intro: "Copies spaced evenly round a circle whose centre is this far below the selection — petals, clock marks, a sunburst.",
    apply: "Make the copies",
    fields: [
      { kind: "number", key: "count", label: "How many in all", min: 2, max: 360, whole: true, slider: [2, 36, 1] },
      { kind: "number", key: "radius", label: "Centre this far below", unit: "mm", min: 0.1, max: 5000, slider: [1, 200, 1] },
      { kind: "check", key: "turn", label: "Turn each copy to face the centre" },
    ],
    run: (s, m) => s.repeatRoundSelected(m.count, m.radius, m.turn),
  },
  path: {
    title: "Copies along a path",
    intro: "Pick the shapes to copy and the line or shape to follow (the biggest one picked is the path). Copies are spaced evenly along it.",
    apply: "Make the copies",
    fields: [
      { kind: "number", key: "pathCount", label: "How many", min: 1, max: 500, whole: true, slider: [1, 60, 1] },
      { kind: "check", key: "pathTurn", label: "Turn each copy with the path" },
    ],
    run: (s, m) => s.copyAlongPathSelected(m.pathCount, m.pathTurn),
  },
  tidy: {
    title: "Tidy up lines",
    intro: "For drawings from other programs: lines drawn twice are kept once, and ends that nearly meet are joined, so outlines close up and cut properly.",
    apply: "Tidy up",
    fields: [{ kind: "choice", key: "tidyGap", label: "Join ends this close", options: TIDY_GAPS.map((g) => ({ value: g, label: mm(g) })) }],
    run: (s, m) => s.tidySelected(m.tidyGap),
  },
  simplify: {
    title: "Simplify lines",
    intro: "Fewer points, smoother cutting: lines are straightened wherever they stray no more than this from where they were.",
    apply: "Simplify",
    fields: [
      { kind: "choice", key: "simplifyTol", label: "May move up to", options: SIMPLIFY_TOLS.map((t) => ({ value: t, label: mm(t) })) },
      { kind: "check", key: "simplifySmooth", label: "Draw it as smooth curves" },
    ],
    run: (s, m) => s.simplifySelected(m.simplifyTol, m.simplifySmooth),
  },
  dashes: {
    title: "Dashed line",
    intro: "Lines broken into dashes: a fold line to bend card along, a tear-off edge, or a dotted look.",
    apply: "Make it dashed",
    fields: [
      { kind: "number", key: "dash", label: "Dash", unit: "mm", min: 0.2, max: 500, slider: [0.2, 20, 0.1] },
      { kind: "number", key: "dashGap", label: "Gap", unit: "mm", min: 0.2, max: 500, slider: [0.2, 20, 0.1] },
    ],
    run: (s, m) => s.perforateSelected(m.dash, m.dashGap),
  },
  specks: {
    title: "Remove small bits",
    intro: "Specks and tiny loops left by tracing a picture are taken away, so the laser doesn't stop and start for them.",
    apply: "Remove them",
    fields: [{ kind: "choice", key: "speck", label: "Smaller than", options: SPECK_SIZES.map((v) => ({ value: v, label: mm(v) })) }],
    run: (s, m) => s.removeSpecksSelected(m.speck),
  },
};

export const useModify = create<{ kind: ModifyKind | null }>(() => ({ kind: null }));
export const openModify = (kind: ModifyKind) => useModify.setState({ kind });

const EMPTY: readonly string[] = [];
/** What's drawn in the preview: each outline, with its holding tabs left out as the laser will. */
const loops = (items: readonly Item[]): LaserPath[] =>
  items.flatMap((it) =>
    itemOutlines(it).flatMap((o): LaserPath[] => {
      const runs = it.tabs && it.op === "cut" && o.closed ? withTabs(o.segments, it.tabs, it.tabWidth ?? DEFAULT_TAB_WIDTH) : null;
      return runs ? runs.map((segments) => ({ layer: "outer", segments, closed: false })) : [{ layer: "outer", segments: o.segments, closed: o.closed }];
    }),
  );

function NumberField({ f, value, onChange }: { f: Extract<Field, { kind: "number" }>; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const read = (t: string) => {
    setText(t);
    let v = Number(t.replace(",", "."));
    if (!Number.isFinite(v) || t.trim() === "") return;
    if (f.whole) v = Math.round(v);
    if (v >= f.min && v <= f.max) onChange(v);
  };
  return (
    <div className="modify-field">
      <label className="field">
        <span>{f.label}</span>
        <span className="field-input">
          <input type="text" inputMode="decimal" aria-label={f.label} value={text} onChange={(e) => read(e.target.value)} onBlur={() => setText(String(value))} />
          {f.unit && <span className="unit">{f.unit}</span>}
        </span>
      </label>
      {f.slider && <input type="range" aria-label={`${f.label} slider`} min={f.slider[0]} max={f.slider[1]} step={f.slider[2]} value={Math.min(f.slider[1], Math.max(f.slider[0], value))} onChange={(e) => onChange(Number(e.target.value))} />}
    </div>
  );
}

export function ModifyDialog() {
  const kind = useModify((m) => m.kind);
  if (!kind) return null;
  return <ModifyWindow key={kind} kind={kind} />;
}

function ModifyWindow({ kind }: { kind: ModifyKind }) {
  const def = MODIFY[kind];
  const close = () => useModify.setState({ kind: null });
  const selection = useStore((s) => s.selection ?? EMPTY);
  const doc = useStore((s) => s.history.present);
  const [m, setM] = useState(makeMoreSettings);
  const set = (patch: Partial<MakeMoreSettings>) => {
    const next = { ...m, ...patch };
    setM(next);
    keepMakeMore(next);
  };
  // What it would make, worked out a moment after the settings stop changing.
  const [result, setResult] = useState<{ made: Item[]; kept: Item[]; message: string | null } | null>(null);
  useEffect(() => {
    setResult(null);
    const t = setTimeout(() => {
      const run = dryRun((s) => def.run(s, m));
      const was = new Set(run.before.items);
      const made = run.after.items.filter((it) => !was.has(it));
      const kept = run.after.items.filter((it) => was.has(it) && selection.includes(it.id));
      setResult({ made, kept, message: run.message });
    }, 120);
    return () => clearTimeout(t);
  }, [m, doc, selection, def]);

  const view = useMemo(() => {
    const picked = doc.items.filter((it) => selection.includes(it.id));
    const all = [...picked, ...(result?.made ?? [])];
    const b = pathsBox(loops(all)) ?? [0, 0, 10, 10];
    const pad = Math.max(b[2] - b[0], b[3] - b[1]) * 0.06 + 1;
    return { box: `${b[0] - pad} ${-b[3] - pad} ${b[2] - b[0] + 2 * pad} ${b[3] - b[1] + 2 * pad}`, line: Math.max(b[2] - b[0], b[3] - b[1], 1) / 320 };
  }, [doc, selection, result]);

  const nothing = !selection.length ? "Select the shapes to change first." : result && !result.made.length ? result.message ?? "That doesn't change anything here." : null;
  const apply = () => {
    def.run(useStore.getState(), m);
    close();
  };

  return (
    <Modal
      title={def.title}
      onClose={close}
      width={620}
      footer={
        <>
          <button type="button" className="text-button" onClick={close}>
            Cancel
          </button>
          <button type="button" className="primary-button" disabled={!!nothing || !result} onClick={apply}>
            {result ? def.apply : "Working it out…"}
          </button>
        </>
      }
    >
      <div className="offset-window">
        <div className="offset-settings">
          <p className="dialog-hint">{def.intro}</p>
          {def.fields.filter((f) => !f.when || f.when(m)).map((f) =>
            f.kind === "number" ? (
              <NumberField key={f.key} f={f} value={m[f.key] as number} onChange={(v) => set({ [f.key]: v } as Partial<MakeMoreSettings>)} />
            ) : f.kind === "check" ? (
              <label key={f.key} className="check-row">
                <input type="checkbox" checked={m[f.key] as boolean} onChange={(e) => set({ [f.key]: e.target.checked } as Partial<MakeMoreSettings>)} />
                <span>{f.label}</span>
              </label>
            ) : (
              <label key={f.key} className="field">
                <span>{f.label}</span>
                <select aria-label={f.label} value={String(m[f.key])} onChange={(e) => set({ [f.key]: f.options.find((o) => String(o.value) === e.target.value)?.value } as Partial<MakeMoreSettings>)}>
                  {f.options.map((o) => (
                    <option key={String(o.value)} value={String(o.value)}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
        </div>
        <div className="offset-shown">
        <svg className="offset-preview" viewBox={view.box} aria-label="Preview">
          <g transform="scale(1 -1)">
            {loops(doc.items.filter((it) => selection.includes(it.id) && !(result?.made ?? []).some((n) => n.id === it.id))).map((l, i) => (
              <path key={`b${i}`} d={svgPathData(l, null)} fill="none" stroke="var(--ink-3)" strokeWidth={view.line} strokeDasharray={result?.kept.length ? undefined : `${view.line * 4} ${view.line * 3}`} />
            ))}
            {(result?.made ?? []).map((it) =>
              loops([it]).map((l, i) => <path key={`${it.id}-${i}`} d={svgPathData(l, null)} fill="none" stroke={OP_INFO[it.op].colour} strokeWidth={view.line * 1.4} />),
            )}
          </g>
        </svg>
        {result?.message && result.made.length > 0 && <p className="dialog-hint preview-note">{result.message}</p>}
        </div>
      </div>
      {nothing && <p className="dialog-hint attention">{nothing}</p>}
    </Modal>
  );
}
