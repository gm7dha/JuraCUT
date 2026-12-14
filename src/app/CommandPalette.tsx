/**
 * "Find an action" (Ctrl/⌘ + K): a search box over every action in the app. Type a few letters ("flip", "dash",
 * "same width"), pick with ↑ ↓ and Enter or a click. Actions that need something selected are listed greyed until it is.
 */
import { useMemo, useState } from "react";

import { searchCommands, type Command } from "../model/commands";
import { canCombine } from "../model/combine";
import { canTidy } from "../model/tidy";
import { useStore } from "../model/store";
import { OPS, OP_INFO } from "../model/types";
import { copyFromMenu, pasteFromMenu } from "./clipboardApp";
import { openFromFile, saveToFile } from "./fileActions";
import { openModify } from "./ModifyDialog";
import { setThemeChoice } from "./theme";
import { useGrid } from "./gridState";
import { useMyShapes } from "./myShapesState";
import { freeMyShapeName } from "../model/myShapes";
import { BASIC_SHAPES } from "../library/basicShapes";
import { defaultValues, makeDesign } from "../library/designs";

type Action = Command & { run: () => void };

const mod = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+");
const alt = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌥" : "Alt+");

/** Every action, with what it needs worked out from the design and selection now. */
export function actionsNow(): Action[] {
  const s = useStore.getState;
  const st = s();
  const items = st.history.present.items;
  const picked = items.filter((it) => st.selection.includes(it.id));
  const M = mod();
  const A = alt();
  const none = picked.length ? undefined : "Select some shapes first";
  const two = picked.length > 1 ? undefined : "Select two or more shapes first";
  const lined = picked.some((it) => it.kind !== "text" && it.kind !== "qr" && it.kind !== "picture") ? undefined : none ?? "Words, QR codes and photos can't do this";
  const tool = (t: Parameters<typeof st.setTool>[0], label: string, keys: string, words = ""): Action => ({ id: `tool-${t}`, label, group: "Draw", keys, words, run: () => s().setTool(t) });
  const list: Action[] = [
    tool("select", "Select and move", "V", "pointer arrow pick"),
    tool("rect", "Draw a rectangle", "R", "square box"),
    tool("circle", "Draw a circle", "C", "round"),
    tool("ellipse", "Draw an oval", "E", "ellipse"),
    tool("polygon", "Draw a polygon or star", "P", "hexagon triangle star"),
    tool("line", "Draw a line", "L", ""),
    tool("text", "Add words", "T", "text type font letters"),
    tool("qr", "Add a QR code", "Q", "barcode link"),
    tool("trim", "Trim lines", "X", "cut away delete part"),
    tool("knife", "Knife: cut shapes in two", "K", "split slice divide halve"),
    tool("measure", "Measure", "M", "ruler distance tape"),
    tool("twoPoint", "Turn by 2 points", "A", "rotate scale align line up pivot reference two point"),
    { id: "undo", label: "Undo", group: "Edit", keys: `${M}Z`, run: () => s().undo(), disabled: st.history.past.length ? undefined : "Nothing to undo" },
    { id: "redo", label: "Redo", group: "Edit", keys: `${M}Y`, run: () => s().redo(), disabled: st.history.future.length ? undefined : "Nothing to redo" },
    { id: "copy", label: "Copy", group: "Edit", keys: `${M}C`, run: () => void copyFromMenu(false), disabled: none },
    { id: "cut", label: "Cut (to the clipboard)", group: "Edit", keys: `${M}X`, run: () => void copyFromMenu(true), disabled: none },
    { id: "paste", label: "Paste", group: "Edit", keys: `${M}V`, run: () => void pasteFromMenu() },
    { id: "duplicate", label: "Duplicate", group: "Edit", keys: `${M}D`, words: "copy clone", run: () => s().duplicateSelected(), disabled: none },
    { id: "delete", label: "Delete", group: "Edit", keys: "Del", words: "remove erase", run: () => s().deleteSelected(), disabled: none },
    { id: "select-all", label: "Select all", group: "Select", keys: `${M}A`, run: () => s().selectAll() },
    { id: "invert", label: "Select everything else (invert)", group: "Select", keys: `${M}I`, words: "inverse opposite", run: () => s().invertSelection() },
    { id: "similar", label: "Select shapes like this one", group: "Select", words: "same similar matching alike holes size", run: () => s().selectSimilar(), disabled: none },
    { id: "open-shapes", label: "Select shapes with open lines", group: "Select", words: "unclosed gaps broken", run: () => s().selectOpenShapes() },
    ...OPS.map((op): Action => ({ id: `select-${op}`, label: `Select every ${OP_INFO[op].label.toLowerCase()} shape`, group: "Select", words: "colour layer", run: () => s().selectOp(op) })),
    ...OPS.map((op): Action => ({ id: `op-${op}`, label: `Make it ${OP_INFO[op].label.toLowerCase()}`, group: "Laser", words: "cut score engrave layer colour", run: () => s().setOp(st.selection, op), disabled: none })),
    { id: "turn90", label: "Turn a quarter turn", group: "Arrange", words: "rotate 90", run: () => s().rotateSelected(90), disabled: none },
    { id: "flip-lr", label: "Flip left to right", group: "Arrange", words: "mirror horizontal", run: () => s().mirrorSelected(), disabled: none },
    { id: "flip-ud", label: "Flip top to bottom", group: "Arrange", words: "mirror vertical upside down", run: () => s().flipSelectedUpDown(), disabled: none },
    { id: "same-w", label: "Make the same width", group: "Arrange", words: "size match equal", run: () => s().sameSizeSelected("w"), disabled: two },
    { id: "same-h", label: "Make the same height", group: "Arrange", words: "size match equal", run: () => s().sameSizeSelected("h"), disabled: two },
    { id: "group", label: "Group", group: "Arrange", keys: `${M}G`, run: () => s().groupSelected(), disabled: two },
    { id: "ungroup", label: "Ungroup", group: "Arrange", keys: `Shift+${M}G`, run: () => s().ungroupSelected(), disabled: picked.some((it) => it.group) ? undefined : "No group selected" },
    { id: "front", label: "Bring to front", group: "Arrange", keys: `${M}]`, words: "top order raise", run: () => s().orderSelected("front"), disabled: none },
    { id: "back", label: "Send to back", group: "Arrange", keys: `${M}[`, words: "bottom order lower", run: () => s().orderSelected("back"), disabled: none },
    { id: "centre", label: "Centre on the bed", group: "Arrange", keys: `${A}C`, words: "middle center", run: () => s().centreSelected(), disabled: none },
    { id: "align-left", label: "Line up left edges", group: "Arrange", keys: `${A}A`, words: "align", run: () => s().alignSelected("left"), disabled: none },
    { id: "align-right", label: "Line up right edges", group: "Arrange", keys: `${A}D`, words: "align", run: () => s().alignSelected("right"), disabled: none },
    { id: "align-top", label: "Line up tops", group: "Arrange", keys: `${A}W`, words: "align", run: () => s().alignSelected("top"), disabled: none },
    { id: "align-bottom", label: "Line up bottoms", group: "Arrange", keys: `${A}S`, words: "align", run: () => s().alignSelected("bottom"), disabled: none },
    { id: "space-x", label: "Space out across", group: "Arrange", keys: `Shift+${A}H`, words: "distribute evenly", run: () => s().distributeSelected("x"), disabled: two },
    { id: "space-y", label: "Space out up and down", group: "Arrange", keys: `Shift+${A}V`, words: "distribute evenly", run: () => s().distributeSelected("y"), disabled: two },
    { id: "pack", label: "Pack tightly on the bed", group: "Arrange", words: "nest nesting arrange save material", run: () => s().packAll() },
    { id: "rows", label: "Arrange in rows", group: "Arrange", words: "layout tidy", run: () => s().arrangeAll() },
    { id: "join", label: "Join shapes", group: "Shapes", words: "weld union combine merge", run: () => s().combineSelected("join"), disabled: canCombine(picked) ? undefined : two },
    { id: "cut-out", label: "Cut out of the biggest", group: "Shapes", words: "subtract difference combine", run: () => s().combineSelected("cutOut"), disabled: canCombine(picked) ? undefined : two },
    { id: "overlap", label: "Keep the overlap", group: "Shapes", words: "intersect combine", run: () => s().combineSelected("overlap"), disabled: canCombine(picked) ? undefined : two },
    { id: "outline", label: "Offset… (outlines in or out)", group: "Shapes", words: "offset outline border inset outset contour", run: () => s().openDialog("offset"), disabled: none },
    { id: "break", label: "Break apart", group: "Shapes", words: "split separate", run: () => s().breakApartSelected(), disabled: picked.some((it) => it.kind === "shape" || it.kind === "text") ? undefined : none ?? "Only free shapes and words break apart" },
    { id: "tidy", label: "Tidy up lines…", group: "Shapes", words: "close gaps duplicates doubles join", run: () => openModify("tidy"), disabled: picked.some(canTidy) ? undefined : none ?? "Only free shapes can be tidied" },
    { id: "simplify", label: "Simplify lines…", group: "Shapes", words: "optimise optimize reduce nodes points smooth", run: () => openModify("simplify"), disabled: lined },
    { id: "apart", label: "Keep them without the overlap", group: "Shapes", words: "xor exclude exclusive difference combine apart", run: () => s().combineSelected("apart"), disabled: canCombine(picked) ? undefined : two },
    { id: "pattern", label: "Fill with a pattern…", group: "Shapes", words: "holes grille speaker honeycomb hexagon living hinge flex bend lantern perforated", run: () => openModify("pattern"), disabled: lined },
    { id: "jigsaw", label: "Jigsaw cuts…", group: "Shapes", words: "puzzle pieces knobs jigsaw heart shaped", run: () => openModify("jigsaw"), disabled: lined },
    { id: "tiles", label: "Split into tiles…", group: "Shapes", words: "tile big large bigger than bed split pieces sections panels", run: () => openModify("tiles"), disabled: none },
    { id: "mirror-copy", label: "Mirrored copy…", group: "Shapes", words: "mirror reflect symmetry symmetrical pair flip copy", run: () => openModify("mirror"), disabled: none },
    { id: "border", label: "Border…", group: "Shapes", words: "frame outline edge surround box rectangle circle oval sign tag", run: () => openModify("border"), disabled: none },
    { id: "holes", label: "Hanging holes…", group: "Shapes", words: "hole hang ribbon cord keyring key ring screw ornament tag", run: () => openModify("holes"), disabled: none },
    { id: "offcut", label: "Pack onto an offcut", group: "Arrange", words: "scrap leftover remnant nest fit material waste", run: () => s().packIntoSelected(3, true), disabled: picked.length >= 2 ? undefined : "Pick the offcut's outline and the pieces" },
    { id: "bend", label: "Bend a panel (living hinge)…", group: "Shapes", words: "living hinge bend curve corner radius flex kerf bending", run: () => openModify("bend"), disabled: none },
    { id: "fit-words", label: "Fit words inside a shape…", group: "Words", words: "fit text scale plaque sign tag inside biggest", run: () => openModify("fitWords"), disabled: picked.some((it) => it.kind === "text") && picked.some((it) => it.kind !== "text" && it.kind !== "picture" && it.kind !== "line" && it.kind !== "qr") ? undefined : "Pick some words and a shape" },
    { id: "stencil", label: "Stencil bridges…", group: "Shapes", words: "stencil bridge letters middles islands hold fall out", run: () => openModify("stencil"), disabled: none },
    { id: "swap", label: "Swap shapes…", group: "Shapes", words: "replace exchange change substitute holes hexagon", run: () => openModify("swap"), disabled: none },
    { id: "inlay", label: "Inlay…", group: "Shapes", words: "inset marquetry veneer insert fit plug pocket", run: () => openModify("inlay"), disabled: none },
    { id: "tabs", label: "Holding tabs…", group: "Shapes", words: "bridges micro joints tabs hold uncut gaps", run: () => openModify("tabs"), disabled: none },
    { id: "warp", label: "Warp and bend…", group: "Shapes", words: "arch curve bend arc perspective taper skew slant wave deform distort envelope", run: () => openModify("warp"), disabled: none },
    { id: "slots", label: "Resize slots and tabs…", group: "Shapes", words: "thickness material finger joint notch width kerf", run: () => openModify("slots"), disabled: lined },
    { id: "dashes", label: "Dashed line…", group: "Shapes", words: "perforate perforation dotted tear fold dashes", run: () => openModify("dashes"), disabled: lined },
    { id: "round", label: "Round or cut corners…", group: "Shapes", words: "fillet radius chamfer bevel", run: () => openModify("corners"), disabled: lined },
        { id: "hatch", label: "Fill with lines…", group: "Shapes", words: "hatch fill shade", run: () => openModify("hatch"), disabled: lined },
    { id: "repeat", label: "Copies in a grid…", group: "Shapes", words: "array grid copies step repeat", run: () => openModify("grid"), disabled: none },
    { id: "along-path", label: "Copies along a path…", group: "Shapes", words: "array copies follow line curve", run: () => openModify("path"), disabled: none },
    { id: "wrap", label: "Wrap an outline round them", group: "Shapes", words: "rubber band hull convex outline", run: () => s().hullSelected(), disabled: none },
    { id: "barcode", label: "Add a barcode…", group: "Draw", words: "code 128 label stock scan", run: () => s().openDialog("barcode") },
    { id: "repeat-round", label: "Copies round a circle…", group: "Shapes", words: "circular array rotate copies repeat", run: () => openModify("round"), disabled: none },
    { id: "to-lines", label: "Convert to lines (edit letters point by point)", group: "Shapes", words: "path outline text words letters vector curves", run: () => s().convertToLinesSelected(), disabled: picked.some((it) => it.kind !== "shape" && it.kind !== "picture") ? undefined : none ?? "Already plain lines" },
    { id: "specks", label: "Remove small bits…", group: "Shapes", words: "specks crumbs dots tidy clean trace noise", run: () => openModify("specks"), disabled: picked.some((it) => it.kind === "shape") ? undefined : none ?? "Only free shapes (traced or imported) have bits to remove" },
    {
      id: "save-mine",
      label: "Save to My shapes",
      group: "Shapes",
      words: "keep library favourite reuse art",
      run: () => {
        const list = useMyShapes.getState().list;
        const name = freeMyShapeName(list, picked.length === 1 ? picked[0].name : "My shape");
        const problem = useMyShapes.getState().save(name, picked);
        s().showToast(problem ?? `Saved "${name}" in My shapes, at the top of the Library.`, problem ? "info" : "success");
      },
      disabled: none,
    },
    ...useMyShapes.getState().list.map((m): Action => ({ id: `mine-${m.name}`, label: `Add ${m.name}`, group: "My shapes", words: "saved mine library", run: () => s().addSavedShapes(m.items) })),
    ...BASIC_SHAPES.map((d): Action => ({
      id: `add-${d.id}`,
      label: `Add a ${d.name.toLowerCase()}`,
      group: "Basic shapes",
      words: "shape library insert",
      run: () => {
        const doc = s().history.present;
        const made = makeDesign(d, doc.material, defaultValues(d, doc.material), doc.items.map((it) => it.id));
        s().addItems(made.items, { select: true });
      },
    })),
    { id: "grid-show", label: useGrid.getState().show ? "Hide the grid" : "Show the grid", group: "View", words: "lines squares", run: () => useGrid.getState().setGrid({ show: !useGrid.getState().show }) },
    { id: "grid-snap", label: useGrid.getState().snap ? "Stop snapping to the grid" : "Snap to the grid", group: "View", words: "align lines squares", run: () => useGrid.getState().setGrid({ snap: !useGrid.getState().snap }) },
    { id: "fit", label: "Fit the bed in view", group: "View", keys: "F", words: "zoom all", run: () => s().requestFit("bed") },
    { id: "fit-sel", label: "Zoom to the selection", group: "View", keys: "Shift+F", run: () => s().requestFit("selection"), disabled: none },
    { id: "dark", label: "Dark mode", group: "View", words: "theme night", run: () => setThemeChoice("dark") },
    { id: "light", label: "Light mode", group: "View", words: "theme day", run: () => setThemeChoice("light") },
    { id: "guides-off", label: "Remove all guide lines", group: "View", run: () => s().clearGuides(), disabled: st.history.present.guides ? undefined : "No guide lines" },
    { id: "save", label: "Save…", group: "File", keys: `${M}S`, words: "save as copy file keep", run: () => void saveToFile(false) },
    { id: "open", label: "Open…", group: "File", keys: `${M}O`, run: () => void openFromFile() },
    { id: "import", label: "Import a drawing or picture…", group: "File", words: "svg dxf png jpg photo trace", run: () => void openFromFile(true) },
    { id: "export", label: "Export for the laser…", group: "File", words: "svg dxf bambu save file", run: () => s().openDialog("export") },
    { id: "library", label: "Design library…", group: "File", words: "box designs templates", run: () => s().openDialog("library") },
    { id: "materials", label: "Materials…", group: "File", words: "kerf thickness plywood acrylic", run: () => s().openDialog("material") },
    { id: "test-card", label: "Kerf and fit test card", group: "File", words: "calibrate kerf test", run: () => s().addTestCard() },
    { id: "help", label: "Help and shortcuts", group: "Help", keys: "?", words: "keys keyboard", run: () => s().openDialog("help") },
    { id: "whats-new", label: "What's new", group: "Help", words: "changes version", run: () => s().openDialog("whatsNew") },
  ];
  return list;
}

export function CommandPalette() {
  const openDialog = useStore((s) => s.openDialog);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const all = useMemo(actionsNow, []);
  const found = useMemo(() => searchCommands(all, typed) as Action[], [all, typed]);
  const close = () => openDialog(null);
  const run = (a: Action | undefined) => {
    if (!a || a.disabled) return;
    close();
    a.run();
  };
  const shown = Math.min(at, Math.max(0, found.length - 1));
  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label="Find an action">
        <input
          autoFocus
          className="palette-input"
          type="text"
          placeholder="Find an action… (flip, dashes, same width, export)"
          value={typed}
          aria-label="Find an action"
          onChange={(e) => {
            setTyped(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt(Math.min(found.length - 1, shown + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt(Math.max(0, shown - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(found[shown]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
          }}
        />
        <ul className="palette-list" role="listbox" aria-label="Actions">
          {found.slice(0, 60).map((a, i) => (
            <li
              key={a.id}
              role="option"
              aria-selected={i === shown}
              aria-disabled={!!a.disabled}
              className={`palette-item${i === shown ? " current" : ""}${a.disabled ? " off" : ""}`}
              title={a.disabled}
              onMouseEnter={() => setAt(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                run(a);
              }}
            >
              <span className="palette-label">{a.label}</span>
              <span className="palette-group">{a.disabled ?? a.group}</span>
              {a.keys && <kbd>{a.keys}</kbd>}
            </li>
          ))}
          {!found.length && <li className="palette-empty">Nothing matches “{typed}”.</li>}
        </ul>
      </div>
    </div>
  );
}
