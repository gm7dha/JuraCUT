/**
 * Two LightBurn-style bars that put the tools in plain sight: the drawing tools down the left of the bed (`CreationBar`),
 * and the Modify bar under the toolbar — offset, join, cut out, overlap, break apart, corners, fill with lines, copies in a
 * grid / round a circle / along a path, wrap outline, and More (tidy, simplify, dashes…). Buttons that need settings open
 * an adjustable window with a preview (OffsetDialog, ModifyDialog); the rest act at once.
 */
import { Fragment, useEffect, useRef, useState, type ReactElement } from "react";

import { canCombine } from "../model/combine";
import { useSelection, useStore, type Tool } from "../model/store";
import { pathFor } from "../model/textPath";
import type { Item } from "../model/types";
import { Icons } from "./icons";
import { openModify, type ModifyKind } from "./ModifyDialog";

type IconT = (p: { size?: number }) => ReactElement;

export const DRAW_TOOLS: { tool: Tool; label: string; key: string; icon: IconT; hint: string }[] = [
  { tool: "select", label: "Select", key: "V", icon: Icons.Select, hint: "Click a shape to select it, drag to move it, drag on empty bed to select several" },
  { tool: "rect", label: "Rectangle", key: "R", icon: Icons.Rectangle, hint: "Drag a box on the bed. Round its corners in the panel afterwards" },
  { tool: "circle", label: "Circle", key: "C", icon: Icons.Circle, hint: "Drag from the centre out to the edge" },
  { tool: "ellipse", label: "Oval", key: "E", icon: Icons.Ellipse, hint: "Drag a box: the oval fills it" },
  { tool: "polygon", label: "Polygon", key: "P", icon: Icons.Polygon, hint: "Drag from the centre out to a corner. Change the number of sides, or make it a star, in the panel" },
  { tool: "line", label: "Line", key: "L", icon: Icons.Line, hint: "Drag from one end to the other (cut or score it)" },
  { tool: "text", label: "Text", key: "T", icon: Icons.Text, hint: "Click where the words start, then type them in the panel" },
  { tool: "qr", label: "QR code", key: "Q", icon: Icons.Qr, hint: "Click where the code goes, then type the web address or words in the panel" },
  { tool: "trim", label: "Trim", key: "X", icon: Icons.Trim, hint: "Click a stretch of line between two places where it crosses others: it's taken away (with nothing crossing it, the whole line goes)" },
  { tool: "knife", label: "Knife", key: "K", icon: Icons.Knife, hint: "Drag a straight line right across shapes: each one it crosses is cut in two along it, and every piece becomes a shape of its own" },
  { tool: "twoPoint", label: "Turn by 2 points", key: "A", icon: Icons.TwoPoint, hint: "Turns what's selected (and can scale it): click a pivot that stays put, then a point on the shapes, then where that point should go. Snaps to corners and middles, so a slanted edge can be lined up with another" },
  { tool: "measure", label: "Measure", key: "M", icon: Icons.Measure, hint: "Drag between two points to see how far apart they are, across, up and at what angle. Snaps to shapes' corners and middles" },
];

/** The drawing tools, down the left of the bed. */
export function CreationBar() {
  const tool = useStore((s) => s.tool);
  return (
    <div className="creation-bar" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      {DRAW_TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`creation-button${tool === t.tool ? " active" : ""}`}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          onClick={() => useStore.getState().setTool(t.tool)}
          data-tip={t.hint}
          data-tip-title={t.label}
          data-tip-key={t.key}
          data-tip-side="right"
        >
          <t.icon size={20} />
        </button>
      ))}
      <div className="creation-divider" />
      <button type="button" className="creation-button" aria-label="Barcode" onClick={() => useStore.getState().openDialog("barcode")} data-tip="An ordinary barcode (Code 128) for labels and stock, engraved" data-tip-title="Barcode" data-tip-side="right">
        <Icons.Barcode size={20} />
      </button>
    </div>
  );
}

const NONE: Item[] = [];
let lastKey = "";
let lastPicked: Item[] = NONE;
function usePicked(): Item[] {
  const selection = useSelection();
  const items = useStore((s) => s.history.present.items);
  const key = selection.join("|");
  const picked = items.filter((it) => selection.includes(it.id));
  if (key !== lastKey || picked.length !== lastPicked.length || picked.some((p, i) => p !== lastPicked[i])) {
    lastKey = key;
    lastPicked = picked.length ? picked : NONE;
  }
  return lastPicked;
}

/** A hint without its "Name: " start (the tip shows the name), beginning with a capital. */
function tipText(hint: string): string {
  const t = hint.replace(/^[^:]*: /, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

interface Btn {
  /** A thin line before it, starting a new group. */
  group?: boolean;
  label: string;
  icon: IconT;
  hint: string;
  run: () => void;
  off?: string | false;
}

export function ModifyBar() {
  const picked = usePicked();
  const s = useStore.getState;
  const none = picked.length ? false : "Select some shapes first";
  const areas = picked.some((it) => it.kind !== "picture" && it.kind !== "line");
  const combinable = canCombine(picked) ? false : "Select two or more shapes with an area";
  const win = (k: ModifyKind) => () => openModify(k);
  const buttons: Btn[] = [
    { label: "Offset", icon: Icons.Offset, hint: "Offset: new outlines round the shapes or inside them, any distance, one or several", run: () => s().openDialog("offset"), off: none },
    { group: true, label: "Join", icon: Icons.Join, hint: "Join (weld): overlapping shapes become one outline", run: () => s().combineSelected("join"), off: combinable },
    { label: "Cut out", icon: Icons.CutOut, hint: "Cut out: the other shapes are taken out of the biggest", run: () => s().combineSelected("cutOut"), off: combinable },
    { label: "Overlap", icon: Icons.Overlap, hint: "Keep the overlap: only where the shapes overlap is kept", run: () => s().combineSelected("overlap"), off: combinable },
    { label: "Apart", icon: Icons.Apart, hint: "Without the overlap: keep the shapes but take away where they overlap", run: () => s().combineSelected("apart"), off: combinable },
    { label: "Break apart", icon: Icons.BreakApart, hint: "Break apart: each separate piece of a shape (or each letter) becomes its own shape", run: () => s().breakApartSelected(), off: picked.some((it) => it.kind === "shape" || it.kind === "text") ? false : "Select a shape made of several pieces, or words" },
    { group: true, label: "Corners", icon: Icons.Corners, hint: "Round or cut off the corners, by as much as you choose", run: win("corners"), off: areas ? false : none || "Select shapes with corners" },
    { label: "Fill lines", icon: Icons.Hatch, hint: "Fill with lines: scored lines across the inside, spacing and angle as you choose", run: win("hatch"), off: areas ? false : none || "Select shapes with an inside" },
    { label: "Pattern", icon: Icons.Pattern, hint: "Fill with a pattern: rows of holes (round, honeycomb or square) or a living hinge so the sheet bends", run: win("pattern"), off: areas ? false : none || "Select a closed shape to fill" },
    { group: true, label: "Grid", icon: Icons.GridCopies, hint: "Copies in a grid: rows and columns, with the gaps you choose", run: win("grid"), off: none },
    { label: "Circle", icon: Icons.RoundCopies, hint: "Copies round a circle: as many as you like, spaced evenly", run: win("round"), off: none },
    { label: "Along path", icon: Icons.AlongPath, hint: "Copies along a path: pick the shapes and the line to follow", run: win("path"), off: pathFor(picked) ? false : none || "Select the shapes to copy and a line or shape to follow" },
    { label: "Mirror", icon: Icons.MirrorCopy, hint: "Mirrored copy: a mirror image beside the selection, for symmetrical designs and pairs", run: win("mirror"), off: none },
    { group: true, label: "Border", icon: Icons.Border, hint: "Border: a cut rectangle, rounded rectangle, circle or oval round the selection, as clear of it as you choose", run: win("border"), off: none },
  ];
  return (
    <div className="modify-bar" role="toolbar" aria-label="Modify">
      <span className="modify-title">Modify</span>
      {buttons.map((b) => (
        <Fragment key={b.label}>
          {b.group && <span className="modify-divider" aria-hidden="true" />}
          <button
            type="button"
            className="modify-button"
            disabled={!!b.off}
            onClick={b.run}
            aria-label={b.off ? `${b.label} (${b.off})` : b.label}
            data-tip={tipText(b.hint)}
            data-tip-title={b.label}
            data-tip-off={b.off || undefined}
          >
            <b.icon size={18} />
            <span>{b.label}</span>
          </button>
        </Fragment>
      ))}
      <MoreMenu picked={picked} />
    </div>
  );
}

function MoreMenu({ picked }: { picked: Item[] }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".modify-more")) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const s = useStore.getState;
  const any = picked.length > 0;
  const shapes = picked.some((it) => it.kind === "shape");
  const words = picked.length === 2 && picked.filter((it) => it.kind === "text").length === 1 && picked.some((it) => it.kind !== "text" && it.kind !== "qr" && it.kind !== "picture");
  const photo = picked.length === 2 && picked.some((it) => it.kind === "picture") && picked.some((it) => it.kind !== "picture" && it.kind !== "line");
  const items: { label: string; hint: string; run: () => void; off: boolean }[] = [
    { label: "Jigsaw cuts…", hint: "Turn any closed shape into a jigsaw", run: () => openModify("jigsaw"), off: !picked.some((it) => !["picture", "qr", "line"].includes(it.kind)) },
    { label: "Split into tiles…", hint: "For a design bigger than the bed", run: () => openModify("tiles"), off: !any },
    { label: "Wrap an outline round them", hint: "One outline round everything selected, as a rubber band would sit", run: () => s().hullSelected(), off: !any },
    { label: "Hanging holes…", hint: "Holes near the edge for a ribbon, cord or screw", run: () => openModify("holes"), off: !any },
    { label: "Bend a panel…", hint: "A living hinge sized for a bend round a corner", run: () => openModify("bend"), off: !picked.some((it) => it.kind !== "picture" && it.kind !== "line" && it.kind !== "text" && it.kind !== "qr") },
    { label: "Fit words inside…", hint: "Words as big as fit inside a shape — pick both", run: () => openModify("fitWords"), off: !(picked.some((it) => it.kind === "text") && picked.some((it) => it.kind !== "text" && it.kind !== "picture" && it.kind !== "line" && it.kind !== "qr")) },
    { label: "Stencil bridges…", hint: "Strips so the middles of letters like O and A don't fall out", run: () => openModify("stencil"), off: !picked.some((it) => it.kind !== "picture" && it.kind !== "line") },
    { label: "Swap shapes…", hint: "The first one picked takes the place of all the others", run: () => openModify("swap"), off: new Set(picked.map((it) => it.group ?? it.id)).size < 2 },
    { label: "Inlay…", hint: "A piece to fit into the hole they cut, a little smaller", run: () => openModify("inlay"), off: !picked.some((it) => it.kind !== "picture" && it.kind !== "line") },
    { label: "Holding tabs…", hint: "Small uncut gaps so pieces stay in the sheet", run: () => openModify("tabs"), off: !picked.some((it) => it.op === "cut" && it.kind !== "picture" && it.kind !== "line") },
    { label: "Warp and bend…", hint: "Bend into an arch, narrow the top, lean or wave", run: () => openModify("warp"), off: !picked.some((it) => it.kind !== "picture") },
    { label: "Resize slots and tabs…", hint: "For material of another thickness", run: () => openModify("slots"), off: !picked.some((it) => it.kind !== "text" && it.kind !== "qr" && it.kind !== "picture") },
    { label: "Tidy up lines…", hint: "Join ends that nearly meet and remove lines drawn twice", run: () => openModify("tidy"), off: !shapes },
    { label: "Simplify lines…", hint: "Fewer points, smoother cutting", run: () => openModify("simplify"), off: !any },
    { label: "Dashed line…", hint: "Fold lines, tear-off edges, dotted lines", run: () => openModify("dashes"), off: !any },
    { label: "Remove small bits…", hint: "Specks left by tracing a picture", run: () => openModify("specks"), off: !shapes },
    { label: "Convert to lines", hint: "Words, QR codes and shapes become plain outlines you can edit point by point", run: () => s().convertToLinesSelected(), off: !picked.some((it) => it.kind !== "shape" && it.kind !== "picture") },
    { label: "Put the words along the shape", hint: "Pick some words and one shape", run: () => s().putTextOnPath(), off: !words },
    { label: "Engrave the photo only inside the shape", hint: "Pick a photo and one closed shape", run: () => s().maskPictureWithShape(), off: !photo },
  ];
  return (
    <>
      <button
        type="button"
        className={`modify-button modify-more${open ? " active" : ""}`}
        aria-expanded={open}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ top: r.bottom + 6, left: Math.min(r.left, window.innerWidth - 320) });
          setOpen(!open);
        }}
        title="More ways to change the selected shapes"
      >
        <Icons.More size={18} />
        <span>More</span>
      </button>
      {open && (
        <div ref={ref} className="settings-menu arrange-menu" role="menu" aria-label="More" style={at ? { top: at.top, left: at.left, right: "auto" } : undefined}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className="menu-choice"
              disabled={it.off}
              onClick={() => {
                setOpen(false);
                it.run();
              }}
            >
              <strong>{it.label}</strong>
              <span className="muted small">{it.hint}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
