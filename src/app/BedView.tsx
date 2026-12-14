/**
 * The bed: the laser's work area drawn to scale as an SVG, with every shape
 * on it. Clicks select, drags move, the drawing tools draw, the wheel zooms
 * towards the pointer, and two fingers pan and pinch.
 *
 * Coordinates: bed millimetres, y up. The SVG's inner group flips y and
 * scales, so paths are written in millimetres as they are (files.ts
 * `svgPathData(path, null)`).
 */
import { bridgeAt, bridgeMoved, bridgeRemoved, liveStencil, looseMiddles } from "../model/stencilBridges";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from "react";

import { svgPathData } from "../laser/files";
import { keyPiece } from "../model/arrange";
import { itemAt, itemBox, itemOutlines, itemsInBox, makeCircle, makeEllipse, makeLine, makePolygon, makeQr, makeRect, makeText, movedItem } from "../model/shapes";
import { newId } from "../model/document";
import { nearestLine, rulerStep, shapePoints, snapBoxMove, snapLines, snapPoint, snapPointsMove, type SnapLines } from "../model/snap";
import { copyName, useDocument, useSelection, useStore, type Tool } from "../model/store";
import { copiesOf } from "../model/clipboard";
import { gapsAround, type Box, type Gap } from "../model/gaps";
import { readSize, sizeFields, withSize, type SizeField } from "../model/drawnSize";
import { DEFAULT_TAB_WIDTH, OP_INFO, type Item, type PictureItem } from "../model/types";
import { tabPlaces } from "../laser/tabs";
import { outlineNear } from "../model/trim";
import { usePicturePreview } from "./pictures";
import { scrollBars, scrolledBy, type ScrollBar } from "../model/scrollBars";
import { anchorOf, canStretch, dragScale, handlePoint, resizedItems, type Handle } from "../model/resize";
import { addedNode, handlesOf, movedHandle, movedNode, nodesOf, pieceAt, type HandleRef, type NodeRef } from "../model/nodes";
import { rotatedItemAbout } from "../model/shapes";
import { polygonStyle } from "./polygonStyle";
import { Icons } from "./icons";
import { openFromFile } from "./fileActions";
import { twoPointItems, twoPointMove } from "../model/twoPoint";

const TWO_POINT_SCALE = "juracut.twoPointScale";
import { BedMenu } from "./BedMenu";
import { guideNear, guidesOf, withGuideAt, withoutGuide, type GuideAxis } from "../model/guides";
import type { Pt } from "../geometry/segments";
import { useGrid } from "./gridState";
import { NUDGE_GAPS_MS, useNudge } from "./nudgeState";
import { ago } from "./RecentMenu";
import { isCurrent, listRecent, onRecentChange, openRecentDesign } from "./recentApp";
import type { RecentMeta } from "../model/recent";
import { straightAxis, straightDraw, straightMove } from "../model/straight";
import { gridLines, gridMove, onGrid } from "../model/grid";

interface View {
  /** Screen pixels per millimetre. */
  scale: number;
  /** Where the bed's origin lands on screen (px, from the top-left of the view). */
  x: number;
  y: number;
}

/** How far from an outline a click still counts, in screen pixels. */
const REACH_PX = 6;
/** How near (screen px) a press must be to grab a stencil bridge. */
const BRIDGE_PX = 4;
/** How close (screen pixels) a point or edge must come to another shape's edge to snap to it. */
const SNAP_PX = 8;
/** The rulers' width in pixels. */
const RULER = 22;
/** How near (screen px) the pointer must be to a guide line to pick it up. */
const GUIDE_PX = 4;
const MIN_SCALE = 0.05;
const MAX_SCALE = 60;

/** The selection's handles: corners and edges resize, the round one above turns. */
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_PX = 8;
/** How far above the selection the turning handle sits (screen px). */
const TURN_PX = 26;
const HANDLE_CURSOR: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };

type Gesture =
  | { kind: "pan"; start: Pt; view: View; button: number; moved: boolean }
  | { kind: "resize"; handle: Handle; box: [number, number, number, number]; ids: string[]; stretch: boolean }
  | { kind: "turn"; centre: Pt; from: number; ids: string[] }
  | { kind: "node"; node: NodeRef }
  | { kind: "measure"; start: Pt; end: Pt }
  | { kind: "knife"; start: Pt; end: Pt }
  | { kind: "bridge"; id: string; k: number; start: Pt; moved: boolean }
  | { kind: "handle"; handle: HandleRef }
  | { kind: "move"; start: Pt; moved: boolean; box: [number, number, number, number] | null; copies?: Item[] | null }
  | { kind: "box"; start: Pt; end: Pt }
  | { kind: "draw"; tool: Exclude<Tool, "select" | "text">; start: Pt; end: Pt }
  | { kind: "pinch"; ids: [number, number]; dist: number; mid: Pt; view: View }
  | { kind: "guide"; axis: GuideAxis; index: number };

export function BedView() {
  const doc = useDocument();
  const selection = useSelection();
  const alignAgainst = useStore((st) => st.alignAgainst);
  const tool = useStore((s) => s.tool);
  const grid = useGrid();
  // What can be picked on the bed: everything but locked shapes.
  const pickable = useMemo(() => doc.items.filter((it) => !it.locked), [doc.items]);
  const pointsOf = useStore((s) => s.pointsOf);
  const pickedNode = useStore((s) => s.pickedNode);
  // The shape whose points are being edited (only while it's a free shape and selected).
  const editing = (() => {
    if (!pointsOf || !selection.includes(pointsOf)) return null;
    const it = doc.items.find((i) => i.id === pointsOf);
    // Only while it's made of straight lines and curves the point tools know (Undo or Round corners may change that).
    return it && it.kind === "shape" && it.outlines.every((o) => o.segments.every((s) => s.kind === "line" || s.kind === "bezier")) ? it : null;
  })();
  // A stencil picked on its own: its bridges can be dragged (and double-clicked away).
  const bridgeItem = (() => {
    if (selection.length !== 1 || editing) return null;
    const it = doc.items.find((i) => i.id === selection[0]);
    return it && !it.locked && liveStencil(it) ? it : null;
  })();
  const [overBridge, setOverBridge] = useState(false);
  const fitRequest = useStore((s) => s.fitRequest);
  const theme = useStore((s) => s.theme);
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scale: 1, x: 40, y: 40 });
  const viewRef = useRef(view);
  viewRef.current = view;
  /** The bed and every shape (mm), for the scroll bars. */
  const extent = useMemo((): [number, number, number, number] => {
    let [x0, y0, x1, y1] = [0, 0, doc.bed[0], doc.bed[1]];
    for (const it of doc.items) {
      const b = itemBox(it);
      if (b) [x0, y0, x1, y1] = [Math.min(x0, b[0]), Math.min(y0, b[1]), Math.max(x1, b[2]), Math.max(y1, b[3])];
    }
    return [x0, y0, x1, y1];
  }, [doc.bed, doc.items]);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const spaceHeld = useRef(false);
  const [pointerMm, setPointerMm] = useState<Pt | null>(null);
  // A shape just drawn: its sizes offered in a little box by it, to type exact ones.
  const [offer, setOffer] = useState<string | null>(null);
  /** The lines snapped to right now, drawn as guides. */
  const [guides, setGuides] = useState<{ x: number | null; y: number | null; point?: Pt }>({ x: null, y: null });
  // While moving: how far the selection is from its neighbours and the bed's edges.
  const [gaps, setGaps] = useState<Gap[]>([]);
  // Nudged with the arrow keys: the gaps round the selection show for a moment.
  const nudgedAt = useNudge((n) => n.at);
  useEffect(() => {
    if (!nudgedAt) return;
    const st = useStore.getState();
    const items = st.history.present.items;
    const box = selectionBox(items, st.selection);
    if (!box || gestureRef.current) return;
    const others = items.flatMap((it) => (st.selection.includes(it.id) || it.hidden || it.sheet ? [] : [itemBox(it)].filter((b): b is Box => !!b)));
    setGaps(gapsAround(box, others, [st.history.present.bed[0], st.history.present.bed[1]]));
    const t = setTimeout(() => !gestureRef.current && setGaps([]), NUDGE_GAPS_MS);
    return () => clearTimeout(t);
  }, [nudgedAt]);
  const otherBoxes = useRef<Box[]>([]);
  const linesRef = useRef<SnapLines>({ xs: [], ys: [] });
  const ownPoints = useRef<Pt[]>([]);
  /** The last measurement, shown until the next click or tool change. */
  const [measured, setMeasured] = useState<[Pt, Pt] | null>(null);
  useEffect(() => setMeasured(null), [tool]);
  /** Turn by two points: the pivot and the point on the shapes clicked so far, where the pointer would put it, and
   *  whether it scales too (kept for next time). */
  const [twoPts, setTwoPts] = useState<Pt[]>([]);
  const [twoHover, setTwoHover] = useState<Pt | null>(null);
  const [twoScale, setTwoScaleState] = useState(() => {
    try {
      return localStorage.getItem(TWO_POINT_SCALE) === "1";
    } catch {
      return false;
    }
  });
  const setTwoScale = (on: boolean) => {
    setTwoScaleState(on);
    try {
      localStorage.setItem(TWO_POINT_SCALE, on ? "1" : "0");
    } catch {
      /* kept for this visit only */
    }
  };
  useEffect(() => {
    setTwoPts([]);
    setTwoHover(null);
  }, [tool, selection]);
  const twoLines = useMemo(() => (tool === "twoPoint" ? snapLines(doc.items, [], doc.bed, doc.guides) : null), [tool, doc.items, doc.bed, doc.guides]);
  /** What a resize or turn is doing, shown by the pointer ("120 × 40 mm", "30°"). */
  const [readout, setReadout] = useState("");
  const [hoverHandle, setHoverHandle] = useState<Handle | "turn" | null>(null);
  const [hoverGuide, setHoverGuide] = useState<GuideAxis | null>(null);
  // The shape (and the rest of its group) under the pointer, with the Select tool and nothing being dragged.
  const [hoverId, setHoverId] = useState<string | null>(null);
  const hoverWait = useRef(0);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  /** A right-drag that panned the view: no menu when the button comes up. */
  const panned = useRef(false);

  const setGestureBoth = (g: Gesture | null) => {
    gestureRef.current = g;
    setGesture(g);
    // While something is dragged on the bed, pop-up messages fade and let the pointer through.
    document.body.classList.toggle("bed-busy", !!g);
  };
  useEffect(() => () => document.body.classList.remove("bed-busy"), []);

  /** Screen px (relative to the view) → bed mm. */
  const toMm = useCallback((px: number, py: number, v: View = viewRef.current): Pt => [(px - v.x) / v.scale, (v.y - py) / v.scale], []);

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = host.current?.getBoundingClientRect();
    return [e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0)];
  };

  /** The whole bed is in view as Fit left it (not zoomed or panned since): it's fitted again when the window changes size. */
  const wholeBed = useRef(false);
  /** Zoom so the whole bed is in view with a margin. */
  const fit = useCallback(() => {
    const el = host.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const margin = 36;
    const aw = w - RULER;
    const ah = h - RULER;
    const st = useStore.getState();
    // Zoom to the selection when asked (Shift + F), else the whole bed.
    const sel = st.fitTarget === "selection" ? selectionBox(st.history.present.items, st.selection) : null;
    const [x0, y0, x1, y1] = sel ?? [0, 0, doc.bed[0], doc.bed[1]];
    const bw = Math.max(x1 - x0, 1);
    const bh = Math.max(y1 - y0, 1);
    const scale = Math.max(MIN_SCALE, Math.min(sel ? 20 : MAX_SCALE, (aw - 2 * margin) / bw, (ah - 2 * margin) / bh));
    setView({ scale, x: RULER + (aw - bw * scale) / 2 - x0 * scale, y: RULER + (ah + bh * scale) / 2 + y0 * scale });
    wholeBed.current = !sel;
  }, [doc.bed]);

  const fitRef = useRef(fit);
  fitRef.current = fit;
  // Fit when the view first appears and when asked (F, the Fit button, an import).
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && host.current?.clientWidth) {
      fitted.current = true;
      fit();
    }
  });
  useEffect(() => {
    if (fitRequest) fit();
  }, [fitRequest, fit]);
  useEffect(() => {
    const el = host.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let last = [el.clientWidth, el.clientHeight];
    const ro = new ResizeObserver(() => {
      if (!fitted.current) return;
      const now = [el.clientWidth, el.clientHeight];
      if (wholeBed.current) {
        last = now;
        fitRef.current();
        return;
      }
      // Keep the bed where it was relative to the middle of the view.
      setView((v) => ({ ...v, x: v.x + (now[0] - last[0]) / 2, y: v.y + (now[1] - last[1]) / 2 }));
      last = now;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Space held = pan with any button.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) spaceHeld.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceHeld.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Wheel: zoom towards the pointer (a non-passive listener, so the page itself never zooms or scrolls).
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [px, py] = local(e);
      const v = viewRef.current;
      const factor = Math.exp(-Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 50) * 0.012 * (e.ctrlKey ? 1.5 : 1));
      zoomAt(v, [px, py], factor);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomAt = (v: View, at: Pt, factor: number) => {
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
    const k = scale / v.scale;
    wholeBed.current = false;
    setView({ scale, x: at[0] - (at[0] - v.x) * k, y: at[1] - (at[1] - v.y) * k });
  };

  /**
   * Snap a drawn point: onto another shape's edge or middle when one is within reach (a guide shows),
   * else to the millimetre grid (half millimetres zoomed in). Shift = no snapping at all.
   */
  const snap = (p: Pt, shift: boolean): Pt => {
    if (shift) {
      setGuides({ x: null, y: null });
      return p;
    }
    const near = snapPoint(p, linesRef.current, SNAP_PX / viewRef.current.scale);
    setGuides({ x: near.guideX, y: near.guideY, point: near.point });
    if (near.point) return near.point;
    const grid = useGrid.getState();
    const step = grid.snap ? grid.step : viewRef.current.scale > 8 ? 0.5 : 1;
    return [near.guideX ?? onGrid(p[0], step), near.guideY ?? onGrid(p[1], step)];
  };

  /** Screen px (relative to the view) of a bed point. */
  const toScreen = (p: Pt, v: View = viewRef.current): Pt => [v.x + p[0] * v.scale, v.y - p[1] * v.scale];

  /** The selection's handle under a screen point (resize corners and edges, or the turning handle above), if any. */
  const handleAt = (at: Pt): Handle | "turn" | null => {
    const st = useStore.getState();
    if (!st.selection.length) return null;
    const box = selectionBox(st.history.present.items, st.selection);
    if (!box) return null;
    const reach = HANDLE_PX / 2 + 4;
    const top = toScreen(handlePoint(box, "n"));
    if (Math.hypot(at[0] - top[0], at[1] - (top[1] - TURN_PX)) <= reach + 2) return "turn";
    const shown = handlesShown(box, viewRef.current.scale);
    for (const h of shown) {
      const p = toScreen(handlePoint(box, h));
      if (Math.abs(at[0] - p[0]) <= reach && Math.abs(at[1] - p[1]) <= reach) return h;
    }
    return null;
  };

  /** The edited shape's curve handle (of the picked point) or point under a screen point, if any. */
  const pointAt = (at: Pt): NodeRef | HandleRef | null => {
    const st = useStore.getState();
    const it = st.history.present.items.find((i) => i.id === st.pointsOf);
    if (!it || it.kind !== "shape") return null;
    const reach = HANDLE_PX / 2 + 4;
    const near = (p: Pt) => {
      const q = toScreen(p);
      return Math.hypot(at[0] - q[0], at[1] - q[1]) <= reach;
    };
    if (st.pickedNode) for (const h of handlesOf(it.outlines, st.pickedNode)) if (near(h.at)) return h.ref;
    let best: { ref: NodeRef; d: number } | null = null;
    for (const n of nodesOf(it.outlines)) {
      const q = toScreen(n.at);
      const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
      if (d <= reach && (!best || d < best.d)) best = { ref: n.ref, d };
    }
    return best?.ref ?? null;
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const s = useStore.getState();
    setOffer(null);
    const [px, py] = local(e);
    pointers.current.set(e.pointerId, [px, py]);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    // A second finger: pinch (and drop whatever the first was doing).
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.entries()];
      if (gestureRef.current?.kind === "move") s.dragEnd();
      setGestureBoth({ kind: "pinch", ids: [a[0], b[0]], dist: Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1]), mid: [(a[1][0] + b[1][0]) / 2, (a[1][1] + b[1][1]) / 2], view: viewRef.current });
      return;
    }
    if (pointers.current.size > 2) return;
    setMenu(null);
    setMeasured(null);
    if (e.button === 1 || e.button === 2 || spaceHeld.current) {
      panned.current = false;
      setGestureBoth({ kind: "pan", start: [px, py], view: viewRef.current, button: e.button, moved: false });
      return;
    }
    if (e.button !== 0) return;
    const mm = toMm(px, py);
    // Pulled out of a ruler: a new guide line (from the top ruler a level one, from the left an upright one).
    if (px < RULER || py < RULER) {
      if (px < RULER && py < RULER) return;
      const axis: GuideAxis = py < RULER ? "y" : "x";
      const g = guidesOf(doc);
      const index = (axis === "x" ? g.xs : g.ys).length;
      linesRef.current = snapLines(doc.items, [], doc.bed);
      s.dragStart();
      setGestureBoth({ kind: "guide", axis, index });
      return;
    }
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (tool === "select" && editing) {
      // Editing points: a curve handle or a point is dragged; a click on the shape's lines just lets the picked point go.
      const hit = pointAt([px, py]);
      if (hit) {
        s.dragStart();
        // Snap to other shapes, and to this shape's other points.
        const lines = snapLines(doc.items, [editing.id], doc.bed, doc.guides);
        const own = nodesOf(editing.outlines)
          .filter((n) => "which" in hit || n.ref.outline !== hit.outline || n.ref.index !== hit.index)
          .map((n) => n.at);
        linesRef.current = { ...lines, points: [...(lines.points ?? []), ...own] };
        if ("which" in hit) setGestureBoth({ kind: "handle", handle: hit });
        else {
          s.pickNode(hit);
          setGestureBoth({ kind: "node", node: hit });
        }
        return;
      }
      if (pieceAt(editing.outlines, mm, REACH_PX / viewRef.current.scale)) {
        s.pickNode(null);
        return;
      }
      // Anywhere else: editing is done, and the click goes on as usual.
      s.stopEditingPoints();
    }
    if (tool === "select") {
      // A handle of the selection: resize or turn it.
      const h = handleAt([px, py]);
      if (h) {
        const ids = useStore.getState().selection;
        const box = selectionBox(doc.items, ids)!;
        s.dragStart();
        if (h === "turn") {
          const centre: Pt = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
          setGestureBoth({ kind: "turn", centre, from: Math.atan2(mm[1] - centre[1], mm[0] - centre[0]), ids });
        } else setGestureBoth({ kind: "resize", handle: h, box, ids, stretch: canStretch(doc.items.filter((it) => ids.includes(it.id))) });
        return;
      }
      // A bridge of a picked stencil: drag it somewhere else.
      if (bridgeItem) {
        const k = bridgeAt(bridgeItem, mm, BRIDGE_PX / viewRef.current.scale);
        if (k >= 0) {
          s.dragStart();
          setGestureBoth({ kind: "bridge", id: bridgeItem.id, k, start: mm, moved: false });
          return;
        }
      }
      // A guide line: picked up to move it (or drop it back on a ruler to remove it).
      const onGuide = guideNear(guidesOf(doc), mm, GUIDE_PX / viewRef.current.scale);
      if (onGuide) {
        linesRef.current = snapLines(doc.items, [], doc.bed);
        s.dragStart();
        setGestureBoth({ kind: "guide", ...onGuide });
        return;
      }
      const hit = itemAt(pickable, mm, REACH_PX / viewRef.current.scale);
      if (hit) {
        if (additive) s.select([hit.id], true);
        else if (!selection.includes(hit.id)) s.select([hit.id]);
        const ids = useStore.getState().selection;
        linesRef.current = snapLines(doc.items, ids, doc.bed, doc.guides);
        // The moving shapes' own points (a few hundred at most), to snap onto other shapes' points.
        ownPoints.current = doc.items.filter((it) => ids.includes(it.id)).flatMap(shapePoints).slice(0, 300);
        otherBoxes.current = doc.items.flatMap((it) => (ids.includes(it.id) || it.hidden || it.sheet ? [] : [itemBox(it)].filter((b): b is Box => !!b)));
        s.dragStart();
        setGestureBoth({ kind: "move", start: mm, moved: false, box: selectionBox(doc.items, ids) });
      } else {
        if (!additive) s.clearSelection();
        setGestureBoth({ kind: "box", start: mm, end: mm });
      }
      return;
    }
    if (tool === "trim") {
      // The topmost shape with a line within reach of the click (lines only, not the inside of shapes).
      const reach = REACH_PX / viewRef.current.scale;
      let best: { id: string; index: number } | null = null;
      for (const it of [...pickable].reverse()) {
        if (it.hidden || it.kind === "picture" || it.kind === "text" || it.kind === "qr") continue;
        const b = itemBox(it);
        if (!b || mm[0] < b[0] - reach || mm[0] > b[2] + reach || mm[1] < b[1] - reach || mm[1] > b[3] + reach) continue;
        const index = outlineNear(it, mm, reach);
        if (index !== null) {
          best = { id: it.id, index };
          break;
        }
      }
      if (best) s.trimAt(best.id, best.index, mm);
      return;
    }
    if (tool === "qr") {
      linesRef.current = snapLines(doc.items, [], doc.bed, doc.guides);
      const p = snap(mm, e.shiftKey);
      const id = newId(doc.items.map((it) => it.id));
      s.addItems([makeQr(id, p[0], p[1])], { select: true, focus: true });
      s.setTool("select");
      return;
    }
    if (tool === "text") {
      linesRef.current = snapLines(doc.items, [], doc.bed, doc.guides);
      const p = snap(mm, e.shiftKey);
      setGuides({ x: null, y: null });
      const id = newId(doc.items.map((it) => it.id));
      s.addItems([makeText(id, p[0], p[1])], { select: true, focus: true });
      s.setTool("select");
      return;
    }
    linesRef.current = snapLines(doc.items, [], doc.bed, doc.guides);
    const p = snap(mm, e.shiftKey);
    if (tool === "measure") {
      setMeasured(null);
      setGestureBoth({ kind: "measure", start: p, end: p });
      return;
    }
    if (tool === "knife") {
      setGestureBoth({ kind: "knife", start: p, end: p });
      return;
    }
    if (tool === "twoPoint") {
      if (!selection.length) {
        s.showToast("Select the shapes to turn first, then click the pivot.", "info");
        return;
      }
      const pts = [...twoPts, p];
      if (pts.length < 3) setTwoPts(pts);
      else {
        s.twoPointSelected(pts[0], pts[1], pts[2], twoScale);
        setTwoPts([]);
      }
      return;
    }
    setGestureBoth({ kind: "draw", tool, start: p, end: p });
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const [px, py] = local(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, [px, py]);
    const mm = toMm(px, py);
    setPointerMm(mm);
    const g = gestureRef.current;
    if (!g) {
      if (tool === "twoPoint" && twoLines) {
        linesRef.current = twoLines;
        setTwoHover(snap(mm, e.shiftKey));
      }
      if (tool === "select") {
        const onHandle = handleAt([px, py]);
        setHoverHandle(onHandle);
        // Looked up at most so often that a big design (a contour etch's thousands of lines) never slows the pointer.
        const now = performance.now();
        if (now >= hoverWait.current) {
          const id = onHandle || editing ? null : (itemAt(pickable, mm, REACH_PX / viewRef.current.scale)?.id ?? null);
          const took = performance.now() - now;
          hoverWait.current = took > 8 ? performance.now() + took * 8 : 0;
          if (id !== hoverId) setHoverId(id);
        }
      } else if (hoverId) setHoverId(null);
      setOverBridge(!!bridgeItem && tool === "select" && bridgeAt(bridgeItem, mm, BRIDGE_PX / viewRef.current.scale) >= 0);
      const onRuler = px < RULER !== py < RULER ? (py < RULER ? "y" : "x") : null;
      setHoverGuide(onRuler ?? (tool === "select" ? (guideNear(guidesOf(doc), mm, GUIDE_PX / viewRef.current.scale)?.axis ?? null) : null));
      return;
    }
    const s = useStore.getState();
    switch (g.kind) {
      case "pan":
        if (!g.moved && Math.hypot(px - g.start[0], py - g.start[1]) < 4) break;
        g.moved = true;
        panned.current = true;
        wholeBed.current = false;
        setView({ ...g.view, x: g.view.x + px - g.start[0], y: g.view.y + py - g.start[1] });
        break;
      case "node":
      case "handle": {
        const to: Pt = snap(mm, e.shiftKey);
        const id = useStore.getState().pointsOf;
        s.dragUpdate((base) => ({
          ...base,
          items: base.items.map((it) => (it.id === id && it.kind === "shape" ? { ...it, outlines: g.kind === "node" ? movedNode(it.outlines, g.node, to) : movedHandle(it.outlines, g.handle, to) } : it)),
        }));
        const n = (v: number) => Math.round(v * 100) / 100;
        setReadout(`${n(to[0])}, ${n(to[1])} mm`);
        break;
      }
      case "bridge": {
        const raw: Pt = [mm[0] - g.start[0], mm[1] - g.start[1]];
        if (!g.moved && Math.hypot(raw[0], raw[1]) * viewRef.current.scale < 3) break;
        g.moved = true;
        // Tenths of a millimetre (Shift: anywhere).
        const d: Pt = e.shiftKey ? raw : [Math.round(raw[0] * 10) / 10, Math.round(raw[1] * 10) / 10];
        s.dragUpdate((base) => ({ ...base, items: base.items.map((it) => (it.id === g.id ? bridgeMoved(it, g.k, d[0], d[1]) : it)) }));
        break;
      }
      case "resize": {
        const step = viewRef.current.scale > 8 ? 0.5 : 1;
        const to: Pt = [Math.round(mm[0] / step) * step, Math.round(mm[1] / step) * step];
        // Shift keeps the proportions (circles and words always do: stretched, they'd become outlines).
        const keep = e.shiftKey || !g.stretch;
        const [sx, sy] = dragScale(g.box, g.handle, to, keep);
        const about = anchorOf(g.box, g.handle);
        s.dragUpdate((base) => ({ ...base, items: resizedItems(base.items, g.ids, sx, sy, about) }));
        const n = (v: number) => Math.round(v * 10) / 10;
        setReadout(`${n((g.box[2] - g.box[0]) * sx)} × ${n((g.box[3] - g.box[1]) * sy)} mm`);
        break;
      }
      case "turn": {
        let angle = ((Math.atan2(mm[1] - g.centre[1], mm[0] - g.centre[0]) - g.from) * 180) / Math.PI;
        angle = ((angle % 360) + 540) % 360 - 180;
        // Steps of 15° (Shift: any angle).
        if (!e.shiftKey) angle = Math.round(angle / 15) * 15;
        else angle = Math.round(angle * 10) / 10;
        s.dragUpdate((base) => ({ ...base, items: base.items.map((it) => (g.ids.includes(it.id) ? rotatedItemAbout(it, angle, g.centre) : it)) }));
        setReadout(`${angle > 0 ? "+" : ""}${angle}°`);
        break;
      }
      case "pinch": {
        const a = pointers.current.get(g.ids[0]);
        const b = pointers.current.get(g.ids[1]);
        if (!a || !b) break;
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, (g.view.scale * dist) / Math.max(1, g.dist)));
        const k = scale / g.view.scale;
        wholeBed.current = false;
        setView({ scale, x: mid[0] - (g.mid[0] - g.view.x) * k, y: mid[1] - (g.mid[1] - g.view.y) * k });
        break;
      }
      case "move": {
        const free: Pt = [mm[0] - g.start[0], mm[1] - g.start[1]];
        if (!g.moved && Math.hypot(free[0], free[1]) * viewRef.current.scale < 3) break;
        // Ctrl (⌘) held: only straight across or straight up, whichever way it has gone further.
        const straight = e.ctrlKey || e.metaKey ? straightAxis(free) : null;
        const raw: Pt = straight ? straightMove(free) : free;
        if (!g.moved) {
          // Alt (Option on a Mac) held as the drag starts: drag out a copy, the originals stay where they are.
          if (e.altKey) {
            const base = s.history.present;
            const ids = s.selection;
            g.copies = copiesOf(base.items, base.items.filter((it) => ids.includes(it.id)), 0, 0, copyName);
            s.select(g.copies.map((c) => c.id));
          }
          setHoverId(null);
        }
        g.moved = true;
        const grid = useGrid.getState();
        const step = e.shiftKey ? 0 : viewRef.current.scale > 8 ? 0.5 : 1;
        // Snap to the grid: the bottom-left corner of what's moved lands on it; else the move goes in whole millimetres.
        let d: Pt = !e.shiftKey && grid.snap && g.box ? gridMove(g.box, raw[0], raw[1], grid.step) : step ? [Math.round(raw[0] / step) * step, Math.round(raw[1] / step) * step] : raw;
        const onPoint = !e.shiftKey ? snapPointsMove(ownPoints.current, raw[0], raw[1], linesRef.current.points ?? [], SNAP_PX / viewRef.current.scale) : null;
        if (onPoint) {
          // A corner (or end, or centre) lands on another shape's.
          d = [onPoint.dx, onPoint.dy];
          setGuides({ x: null, y: null, point: onPoint.point });
        } else if (!e.shiftKey && g.box) {
          // Edges and middles of what's being moved line up with other shapes when they come close.
          const sn = snapBoxMove(g.box, raw[0], raw[1], linesRef.current, SNAP_PX / viewRef.current.scale);
          d = [sn.guideX !== null ? sn.dx : d[0], sn.guideY !== null ? sn.dy : d[1]];
          setGuides({ x: sn.guideX, y: sn.guideY });
        } else setGuides({ x: null, y: null });
        if (straight === "x") d = [d[0], 0];
        else if (straight === "y") d = [0, d[1]];
        const copies = g.copies;
        if (copies) s.dragUpdate((base) => ({ ...base, items: [...base.items, ...copies.map((it) => movedItem(it, d[0], d[1]))] }));
        else {
          const ids = useStore.getState().selection;
          s.dragUpdate((base) => ({ ...base, items: base.items.map((it) => (ids.includes(it.id) ? movedItem(it, d[0], d[1]) : it)) }));
        }
        if (g.box) setGaps(gapsAround([g.box[0] + d[0], g.box[1] + d[1], g.box[2] + d[0], g.box[3] + d[1]], otherBoxes.current, [doc.bed[0], doc.bed[1]]));
        const r = (v: number) => Math.round(v * 100) / 100;
        const way = straight === "x" ? " (straight across)" : straight === "y" ? " (straight up and down)" : "";
        setReadout(`${copies ? "copy " : "moved "}${r(d[0]) >= 0 ? "+" : ""}${r(d[0])}, ${r(d[1]) >= 0 ? "+" : ""}${r(d[1])} mm${way}`);
        break;
      }
      case "box":
        setGestureBoth({ ...g, end: mm });
        break;
      case "guide": {
        const raw = g.axis === "x" ? mm[0] : mm[1];
        const step = viewRef.current.scale > 8 ? 0.5 : 1;
        // Onto other shapes' edges and middles (and the bed's) when near; else whole millimetres. Shift: anywhere.
        const near = e.shiftKey ? null : nearestLine(raw, g.axis === "x" ? linesRef.current.xs : linesRef.current.ys, SNAP_PX / viewRef.current.scale);
        const at = near ?? (e.shiftKey ? Math.round(raw * 100) / 100 : Math.round(raw / step) * step);
        s.dragUpdate((base) => withGuideAt(base, g.axis, g.index, at));
        const off = px < RULER || py < RULER;
        setReadout(off ? "let go to remove the guide" : `guide at ${g.axis} = ${Math.round(at * 100) / 100} mm`);
        break;
      }
      case "draw": {
        const end = snap(mm, e.shiftKey);
        // Ctrl (⌘): lines in 15° steps, rectangles and ovals square and round.
        setGestureBoth({ ...g, end: e.ctrlKey || e.metaKey ? straightDraw(g.tool, g.start, end) : end });
        break;
      }
      case "measure":
      case "knife":
        setGestureBoth({ ...g, end: snap(mm, e.shiftKey) });
        break;
    }
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gestureRef.current;
    if (!g) return;
    const s = useStore.getState();
    if (g.kind === "pinch") {
      // Nothing more until every finger is off.
      if (pointers.current.size === 0) setGestureBoth(null);
      return;
    }
    setGestureBoth(null);
    setGuides({ x: null, y: null });
    setGaps([]);
    if (g.kind === "guide") {
      const [px, py] = local(e);
      // Dropped back on a ruler (or never pulled out of it): no guide.
      if (px < RULER || py < RULER) {
        const count = (d: typeof doc) => (g.axis === "x" ? guidesOf(d).xs : guidesOf(d).ys).length;
        s.dragUpdate((base) => (g.index < count(base) ? withoutGuide(base, g.axis, g.index) : base));
      }
      s.dragEnd();
      setReadout("");
      return;
    }
    switch (g.kind) {
      case "measure":
        // It stays on show until the next click.
        setMeasured([g.start, g.end]);
        break;
      case "knife":
        // A click (or a tiny drag) isn't a cut.
        if (Math.hypot(g.end[0] - g.start[0], g.end[1] - g.start[1]) * viewRef.current.scale > 6) s.knifeCut(g.start, g.end);
        break;
      case "bridge": {
        s.dragEnd();
        const it = useStore.getState().history.present.items.find((i) => i.id === g.id);
        const loose = it ? looseMiddles(it) : 0;
        if (g.moved && loose) s.showToast(`${loose === 1 ? "A middle isn't" : `${loose} middles aren't`} held by any bridge now — ${loose === 1 ? "it" : "they"} would fall out. Move the bridge back across the letter, or Undo.`, "info");
        break;
      }
      case "move":
      case "resize":
      case "turn":
      case "node":
      case "handle":
        s.dragEnd();
        setReadout("");
        break;
      case "box": {
        const picked = itemsInBox(pickable, [g.start[0], g.start[1], g.end[0], g.end[1]]);
        if (picked.length) s.select(picked.map((it) => it.id), e.shiftKey || e.ctrlKey || e.metaKey);
        break;
      }
      case "draw": {
        const made = drawnItem(g, doc.items.map((it) => it.id));
        if (made) {
          s.addItems([made]);
          if (sizeFields(made).length) setOffer(made.id);
        }
        break;
      }
    }
  };

  const onPointerCancel = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    const k = gestureRef.current?.kind;
    if (k === "move" || k === "resize" || k === "turn" || k === "guide") useStore.getState().dragEnd();
    setReadout("");
    setGestureBoth(null);
    setGuides({ x: null, y: null });
  };

  // What to draw: every shape's path data, worked out once per design.
  const drawn = useMemo(() => doc.items.filter((it) => !it.hidden).map((it) => ({ item: it, d: itemPathData(it), box: itemBox(it) })), [doc.items]);
  const draft = gesture?.kind === "draw" ? drawnItem(gesture, [], true) : null;
  const selectedBoxes = drawn.filter((x) => selection.includes(x.item.id) && x.box);
  const keyBox = useMemo(() => (alignAgainst === "key" ? (keyPiece(doc.items, selection)?.box ?? null) : null), [alignAgainst, doc.items, selection]);
  const handleCursor = (h: Handle | "turn" | null) => (h === "turn" ? "grab" : h ? HANDLE_CURSOR[h] : null);
  const cursor =
    gesture?.kind === "pan" && gesture.moved
      ? "grabbing"
      : gesture?.kind === "resize"
        ? HANDLE_CURSOR[gesture.handle]
        : gesture?.kind === "turn" || gesture?.kind === "bridge"
          ? "grabbing"
          : !gesture && overBridge && bridgeItem
            ? "grab"
          : gesture?.kind === "guide" || (!gesture && hoverGuide)
            ? (gesture?.kind === "guide" ? gesture.axis : hoverGuide) === "x"
              ? "ew-resize"
              : "ns-resize"
            : tool === "select"
            ? (handleCursor(hoverHandle) ?? "default")
            : tool === "text"
              ? "text"
              : "crosshair";
  const tabMarks = useMemo(() => {
    const out = new Map<string, Pt[]>();
    for (const it of doc.items) {
      if (!it.tabs || it.op !== "cut" || it.hidden || it.kind === "picture") continue;
      const marks: Pt[] = [];
      for (const o of itemOutlines(it)) {
        if (!o.closed) continue;
        const { points, along, gaps } = tabPlaces(o.segments, it.tabs, it.tabWidth ?? DEFAULT_TAB_WIDTH);
        for (const [a, b] of gaps) {
          const m = (a + b) / 2;
          let i = 1;
          while (i < along.length - 1 && along[i] < m) i++;
          const t = (m - along[i - 1]) / Math.max(along[i] - along[i - 1], 1e-12);
          marks.push([points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t]);
        }
      }
      if (marks.length) out.set(it.id, marks);
    }
    return out;
  }, [doc.items]);
  const selBox = !editing && tool === "select" && (!gesture || gesture.kind === "resize" || gesture.kind === "turn") ? selectionBox(doc.items, selection) : null;
  const [W, H] = doc.bed;
  const px = 1 / view.scale; // one screen pixel in mm
  const lines = gridLines(grid.step, view.scale);
  const dark = theme === "dark";

  return (
    <div className="bed-area" ref={host} data-tool={tool}>
      <svg
        className="bed-svg"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => {
          setPointerMm(null);
          setHoverId(null);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          // Not after a right-drag that panned the view.
          if (panned.current) {
            panned.current = false;
            return;
          }
          if (gestureRef.current?.kind === "pan") setGestureBoth(null);
          const [x, y] = local(e);
          const hit = itemAt(pickable, toMm(x, y), REACH_PX / view.scale);
          const s = useStore.getState();
          if (hit && !s.selection.includes(hit.id)) s.select([hit.id]);
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        onDoubleClick={(e) => {
          if (tool !== "select") return;
          const [x, y] = local(e);
          const mm = toMm(x, y);
          const s = useStore.getState();
          if (editing) {
            // A double-click on a line adds a point there (the shape doesn't change).
            const on = pieceAt(editing.outlines, mm, REACH_PX / view.scale);
            if (on && !pointAt([x, y])) {
              s.changePoints((o) => addedNode(o, on.outline, on.index, on.t));
              s.pickNode({ outline: on.outline, index: on.index + 1 });
            }
            return;
          }
          // A bridge of a picked stencil: take it away.
          if (bridgeItem) {
            const k = bridgeAt(bridgeItem, mm, BRIDGE_PX / view.scale);
            if (k >= 0) {
              const after = bridgeRemoved(bridgeItem, k);
              s.updateItem(bridgeItem.id, () => after);
              const loose = looseMiddles(after);
              s.showToast(loose ? `Bridge taken away: ${loose === 1 ? "a middle" : `${loose} middles`} would now fall out.` : "Bridge taken away.", "info");
              return;
            }
          }
          const hit = itemAt(pickable, mm, REACH_PX / view.scale);
          if (!hit) return;
          // Words: type them. Anything else (but photos): edit its points.
          if (hit.kind === "text" || hit.kind === "qr") s.setFocusItem(hit.id);
          else if (hit.kind !== "picture") s.editPoints(hit.id);
        }}
      >
        <defs>
          {lines.minor !== null && (
            <pattern id="gridMinor" width={lines.minor} height={lines.minor} patternUnits="userSpaceOnUse">
              <path d={`M${lines.minor} 0H0V${lines.minor}`} fill="none" stroke="var(--grid)" strokeWidth={px} />
            </pattern>
          )}
          {lines.major !== null && (
            <pattern id="gridMajor" width={lines.major} height={lines.major} patternUnits="userSpaceOnUse">
              {lines.minor !== null && <rect width={lines.major} height={lines.major} fill="url(#gridMinor)" />}
              <path d={`M${lines.major} 0H0V${lines.major}`} fill="none" stroke="var(--grid-2)" strokeWidth={px} />
            </pattern>
          )}
        </defs>
        <g transform={`matrix(${view.scale} 0 0 ${-view.scale} ${view.x} ${view.y})`}>
          {/* The bed. */}
          <rect x={0} y={0} width={W} height={H} className="bed-plate" />
          {grid.show && (lines.major !== null || lines.minor !== null) && <rect x={0} y={0} width={W} height={H} fill={lines.major !== null ? "url(#gridMajor)" : "url(#gridMinor)"} />}
          <rect x={0} y={0} width={W} height={H} fill="none" stroke="var(--bed-edge)" strokeWidth={2 * px} />
          {/* Bed size, written along the bottom edge (text is flipped back the right way up). */}
          <g transform={`translate(${W / 2} ${-14 * px}) scale(1 -1)`}>
            <text className="bed-label" textAnchor="middle" fontSize={11 * px}>
              {W} × {H} mm
            </text>
          </g>
          {/* Shapes, with a halo under the selected ones. */}
          {drawn.map(({ item, d, box }) => {
            const selected = selection.includes(item.id);
            if (item.kind === "picture")
              return (
                <g key={item.id} className={`shape picture${selected ? " selected" : ""}`}>
                  {box && <PictureOnBed item={item} box={box} />}
                  {selected && <path d={d} fill="none" stroke="var(--accent)" strokeOpacity={0.35} strokeWidth={7 * px} strokeLinejoin="round" />}
                  <path d={d} fill="none" stroke="var(--ink-3)" strokeWidth={px} strokeDasharray={`${3 * px} ${3 * px}`} />
                </g>
              );
            if (item.sheet)
              return (
                <g key={item.id} className={`shape sheet-outline${selected ? " selected" : ""}`}>
                  <path d={d} fill="none" stroke="var(--ink-3)" strokeWidth={1.25 * px} strokeDasharray={`${8 * px} ${5 * px}`} />
                </g>
              );
            const colour = opColour(item.op, dark);
            const engrave = item.op === "engrave";
            return (
              <g key={item.id} className={`shape op-${item.op}${selected ? " selected" : ""}`}>
                {selected && <path d={d} fill="none" stroke="var(--accent)" strokeOpacity={0.35} strokeWidth={7 * px} strokeLinejoin="round" strokeLinecap="round" />}
                <path d={d} fill={engrave ? colour : "none"} fillRule="evenodd" fillOpacity={engrave ? 0.85 : undefined} stroke={colour} strokeWidth={(engrave ? 0.75 : 1.5) * px} strokeLinejoin="round" strokeLinecap="round" />
                {/* Holding tabs: a little break in the line where it isn't cut. */}
                {tabMarks.get(item.id)?.map(([x, y], k) => <circle key={k} cx={x} cy={y} r={3.5 * px} className="tab-mark" stroke={colour} strokeWidth={1.5 * px} />)}
              </g>
            );
          })}
          {/* While moving (and just after an arrow-key nudge): the gaps to the nearest shapes and the bed's edges, measured. */}
          {(gesture?.kind === "move" || (!gesture && gaps.length > 0)) &&
            gaps.map((gp, k) => {
              const mid: Pt = [(gp.from[0] + gp.to[0]) / 2, (gp.from[1] + gp.to[1]) / 2];
              const across = gp.from[0] === gp.to[0];
              const label = `${Math.round(gp.length * 10) / 10}`;
              if (gp.length * view.scale < 18) return null;
              return (
                <g key={`gap-${k}`} className={`gap-measure${gp.toBed ? " to-bed" : ""}`}>
                  <line x1={gp.from[0]} y1={gp.from[1]} x2={gp.to[0]} y2={gp.to[1]} strokeWidth={px} strokeDasharray={gp.toBed ? `${4 * px} ${3 * px}` : undefined} />
                  {[gp.from, gp.to].map(([x, y], i) => (across ? <line key={i} x1={x - 4 * px} y1={y} x2={x + 4 * px} y2={y} strokeWidth={px} /> : <line key={i} x1={x} y1={y - 4 * px} x2={x} y2={y + 4 * px} strokeWidth={px} />))}
                  <g transform={`translate(${mid[0] + (across ? 6 * px : 0)} ${mid[1] + (across ? 0 : 5 * px)}) scale(1 -1)`}>
                    <text className="gap-label" textAnchor={across ? "start" : "middle"} dominantBaseline={across ? "middle" : "auto"} fontSize={11 * px} strokeWidth={3 * px}>
                      {label}
                    </text>
                  </g>
                </g>
              );
            })}
          {/* The shape under the pointer (and its group), outlined lightly — what a click would pick. */}
          {hoverId && !gesture && !selection.includes(hoverId) && (() => {
            const hovered = drawn.find((x) => x.item.id === hoverId)?.item;
            const group = hovered?.group;
            return drawn
              .filter((x) => x.item.id === hoverId || (group && x.item.group === group))
              .map(({ item, d }) => <path key={`hover-${item.id}`} d={d} className="hover-outline" strokeWidth={2.5 * px} strokeLinejoin="round" strokeLinecap="round" />);
          })()}
          {/* The selection's box with handles. */}
          {!editing && selectedBoxes.map(({ item, box }) => (
            <rect key={`sel-${item.id}`} x={box![0]} y={box![1]} width={box![2] - box![0]} height={box![3] - box![1]} className="selection-box" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />
          ))}
          {/* Lining up against the key shape: it's outlined, as it's the one the others line up with. */}
          {keyBox && <rect x={keyBox[0] - 3 * px} y={keyBox[1] - 3 * px} width={keyBox[2] - keyBox[0] + 6 * px} height={keyBox[3] - keyBox[1] + 6 * px} className="key-box" strokeWidth={2.5 * px} />}
          {/* Editing points: every point a small square (the picked one filled), its curve handles as dots on stalks. */}
          {editing && (
            <g className="nodes">
              {pickedNode &&
                handlesOf(editing.outlines, pickedNode).map((h, k) => (
                  <g key={`h${k}`}>
                    <line x1={h.from[0]} y1={h.from[1]} x2={h.at[0]} y2={h.at[1]} className="node-stalk" strokeWidth={px} />
                    <circle cx={h.at[0]} cy={h.at[1]} r={4 * px} className="node-handle" strokeWidth={1.5 * px} />
                  </g>
                ))}
              {nodesOf(editing.outlines).map((n) => {
                const on = pickedNode && pickedNode.outline === n.ref.outline && pickedNode.index === n.ref.index;
                return <rect key={`${n.ref.outline}-${n.ref.index}`} x={n.at[0] - 3.5 * px} y={n.at[1] - 3.5 * px} width={7 * px} height={7 * px} className={`node${on ? " picked" : ""}`} strokeWidth={1.5 * px} />;
              })}
            </g>
          )}
          {/* Handles: corners and edges resize (the edges only when the selection is big enough on screen), the round one turns. */}
          {selBox && (
            <g className="handles">
              <rect x={selBox[0]} y={selBox[1]} width={selBox[2] - selBox[0]} height={selBox[3] - selBox[1]} className="handle-frame" strokeWidth={px} />
              <line x1={(selBox[0] + selBox[2]) / 2} y1={selBox[3]} x2={(selBox[0] + selBox[2]) / 2} y2={selBox[3] + TURN_PX * px} className="handle-stem" strokeWidth={px} />
              <circle cx={(selBox[0] + selBox[2]) / 2} cy={selBox[3] + TURN_PX * px} r={(HANDLE_PX / 2 + 1) * px} className="handle turn-handle" strokeWidth={1.5 * px} />
              {handlesShown(selBox, view.scale).map((h) => {
                const [hx, hy] = handlePoint(selBox, h);
                return <rect key={h} x={hx - (HANDLE_PX / 2) * px} y={hy - (HANDLE_PX / 2) * px} width={HANDLE_PX * px} height={HANDLE_PX * px} className={`handle handle-${h}`} strokeWidth={1.5 * px} />;
              })}
            </g>
          )}
          {guidesOf(doc).xs.map((x, i) => (
            <line key={`gx${i}`} x1={x} y1={-1e5} x2={x} y2={1e5} className="guide-line" strokeWidth={px} />
          ))}
          {guidesOf(doc).ys.map((y, i) => (
            <line key={`gy${i}`} x1={-1e5} y1={y} x2={1e5} y2={y} className="guide-line" strokeWidth={px} />
          ))}
          {draft && <path d={itemPathData(draft)} className="draft" fill="none" stroke="var(--accent)" strokeWidth={1.5 * px} strokeDasharray={`${4 * px} ${3 * px}`} />}
          {guides.x !== null && <line x1={guides.x} y1={-1e4} x2={guides.x} y2={1e4} className="snap-guide" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />}
          {(() => {
            const m = gesture?.kind === "measure" ? ([gesture.start, gesture.end] as [Pt, Pt]) : measured;
            if (!m) return null;
            const [a, b] = m;
            return (
              <g className="measure">
                <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={1.5 * px} />
                <circle cx={a[0]} cy={a[1]} r={3 * px} strokeWidth={1.5 * px} />
                <circle cx={b[0]} cy={b[1]} r={3 * px} strokeWidth={1.5 * px} />
              </g>
            );
          })()}
          {bridgeItem && tool === "select" && (
            <g className="bridge-handles">
              {liveStencil(bridgeItem)!.bridges.map((b, k) => (
                <rect key={k} x={b.box[0]} y={b.box[1]} width={b.box[2] - b.box[0]} height={b.box[3] - b.box[1]} strokeWidth={1.5 * px} />
              ))}
            </g>
          )}
          {gesture?.kind === "knife" && (
            <g className="knife-line">
              <line x1={gesture.start[0]} y1={gesture.start[1]} x2={gesture.end[0]} y2={gesture.end[1]} strokeWidth={1.5 * px} strokeDasharray={`${5 * px} ${3 * px}`} />
              <circle cx={gesture.start[0]} cy={gesture.start[1]} r={3 * px} strokeWidth={1.5 * px} />
            </g>
          )}
          {tool === "twoPoint" &&
            (() => {
              const pts = twoHover && twoPts.length < 3 ? [...twoPts, twoHover] : twoPts;
              if (!pts.length) return null;
              const ghost =
                twoPts.length === 2 && twoHover
                  ? twoPointItems(
                      doc.items.filter((it) => selection.includes(it.id)),
                      selection,
                      twoPts[0],
                      twoPts[1],
                      twoHover,
                      twoScale,
                    )
                  : null;
              return (
                <g className="two-point">
                  {ghost?.items.map((it) => (
                    <path key={it.id} d={itemPathData(it)} className="draft" fill="none" stroke="var(--accent)" strokeWidth={1.5 * px} strokeDasharray={`${4 * px} ${3 * px}`} />
                  ))}
                  {pts.slice(1).map((q, i) => (
                    <line key={i} x1={pts[0][0]} y1={pts[0][1]} x2={q[0]} y2={q[1]} strokeWidth={1.5 * px} strokeDasharray={i ? `${4 * px} ${3 * px}` : undefined} />
                  ))}
                  {pts.map((q, i) => (
                    <circle key={i} cx={q[0]} cy={q[1]} r={(i ? 3 : 4.5) * px} strokeWidth={1.5 * px} />
                  ))}
                </g>
              );
            })()}
          {guides.point && <circle cx={guides.point[0]} cy={guides.point[1]} r={6 * px} className="snap-point" strokeWidth={1.5 * px} />}
          {guides.y !== null && <line x1={-1e4} y1={guides.y} x2={1e4} y2={guides.y} className="snap-guide" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />}
          {gesture?.kind === "box" && (
            <rect
              x={Math.min(gesture.start[0], gesture.end[0])}
              y={Math.min(gesture.start[1], gesture.end[1])}
              width={Math.abs(gesture.end[0] - gesture.start[0])}
              height={Math.abs(gesture.end[1] - gesture.start[1])}
              className="rubber-band"
              strokeWidth={px}
            />
          )}
        </g>
        <Rulers view={view} width={host.current?.clientWidth ?? 0} height={host.current?.clientHeight ?? 0} pointer={pointerMm} />
      </svg>
      {tool === "twoPoint" && (
        <div className="two-point-panel" role="status">
          <strong>Turn by 2 points</strong>
          <ol>
            {["Click the pivot — the point that stays put", "Click a point on the selected shapes", "Click where that point should go"].map((t, i) => (
              <li key={i} className={!selection.length ? "" : i === twoPts.length ? "now" : i < twoPts.length ? "done" : ""}>
                {t}
              </li>
            ))}
          </ol>
          {!selection.length && <p className="two-point-note">Select the shapes to turn first.</p>}
          <label className="check-row">
            <input type="checkbox" checked={twoScale} onChange={(e) => setTwoScale(e.target.checked)} />
            <span>Also scale, so the point lands exactly there</span>
          </label>
          <p className="two-point-note">Snaps to corners and middles · Shift: no snapping · Esc: stop</p>
        </div>
      )}
      {!doc.items.length && tool === "select" && <StartCard />}
      {/* While drawing: the size by the pointer. */}
      {draft && gesture?.kind === "draw" && pointerMm && (
        <div className="draw-size" style={{ left: view.x + pointerMm[0] * view.scale + 16, top: view.y - pointerMm[1] * view.scale + 16 }}>
          {draftSize(gesture)}
        </div>
      )}
      {offer && !gesture && (() => {
        const it = doc.items.find((i) => i.id === offer);
        const box = it && itemBox(it);
        if (!it || !box || !selection.includes(offer)) return null;
        return <SizeOffer key={offer} item={it} at={[view.x + box[2] * view.scale + 10, view.y - box[3] * view.scale]} area={host.current} onDone={() => setOffer(null)} />;
      })()}
      <div className="bed-readout" aria-live="off">
        {pointerMm ? `${pointerMm[0].toFixed(1)}, ${pointerMm[1].toFixed(1)} mm` : ""}
        {draft && gesture?.kind === "draw" && ` · ${draftSize(gesture)}`}
        {readout && ` · ${readout}`}
        {(() => {
          const m = gesture?.kind === "measure" ? ([gesture.start, gesture.end] as [Pt, Pt]) : measured;
          return m ? ` · ${measureText(m[0], m[1])}` : "";
        })()}
        {tool === "twoPoint" &&
          twoPts.length === 2 &&
          twoHover &&
          (() => {
            const r = twoPointMove(twoPts[0], twoPts[1], twoHover, twoScale);
            return r ? ` · turn ${Math.round(r.angle * 10) / 10}°${twoScale ? `, ${Math.round(r.factor * 1000) / 10}%` : ""}` : "";
          })()}
        {selection.length > 0 &&
          (() => {
            const b = selectionBox(doc.items, selection);
            if (!b) return null;
            const n = selection.length;
            return <span className="bed-selected">{`${n} selected · ${(b[2] - b[0]).toFixed(1)} × ${(b[3] - b[1]).toFixed(1)} mm`}</span>;
          })()}
        <span className="bed-zoom"> {Math.round(view.scale * 100) / 100 >= 1 ? `${(view.scale).toFixed(1)} px/mm` : `${(view.scale * 100).toFixed(0)}%`}</span>
      </div>
      <ScrollBars
        view={view}
        width={host.current?.clientWidth ?? 0}
        height={host.current?.clientHeight ?? 0}
        extent={extent}
        onScroll={(dx, dy) => {
          wholeBed.current = false;
          setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }}
      />
      {menu && <BedMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** The scroll bars' thickness (px). */
const BAR = 10;

/**
 * Scroll bars along the bottom and down the right of the bed view: the thumb is the share of the bed and shapes in view;
 * drag it, or click the track to move a view's worth that way.
 */
function ScrollBars({ view, width, height, extent, onScroll }: { view: View; width: number; height: number; extent: [number, number, number, number]; onScroll: (dx: number, dy: number) => void }) {
  if (!width || !height) return null;
  const { across, up } = scrollBars(view, [RULER, RULER, width, height], extent);
  const drag = (e: ReactPointerEvent<HTMLDivElement>, bar: ScrollBar, track: number, axis: "x" | "y") => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let last = axis === "x" ? e.clientX : e.clientY;
    const move = (m: PointerEvent) => {
      const now = axis === "x" ? m.clientX : m.clientY;
      const d = scrolledBy(bar, now - last, track);
      last = now;
      if (axis === "x") onScroll(d, 0);
      else onScroll(0, d);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  // A click on the track (not the thumb) moves a view's worth towards it.
  const page = (e: ReactPointerEvent<HTMLDivElement>, bar: ScrollBar, track: number, axis: "x" | "y") => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const at = ((axis === "x" ? e.clientX - r.left : e.clientY - r.top) / track) as number;
    const step = (axis === "x" ? width - RULER : height - RULER) * 0.9;
    const d = at < bar.start ? step : at > bar.start + bar.size ? -step : 0;
    if (axis === "x") onScroll(d, 0);
    else onScroll(0, d);
  };
  const trackX = width - RULER - BAR;
  const trackY = height - RULER - BAR;
  return (
    <>
      {across && (
        <div className="bed-scroll across" style={{ left: RULER, width: trackX, height: BAR }} onPointerDown={(e) => page(e, across, trackX, "x")} aria-hidden="true">
          <div className="bed-scroll-thumb" style={{ left: `${across.start * 100}%`, width: `${across.size * 100}%` }} onPointerDown={(e) => drag(e, across, trackX, "x")} />
        </div>
      )}
      {up && (
        <div className="bed-scroll up" style={{ top: RULER, height: trackY, width: BAR }} onPointerDown={(e) => page(e, up, trackY, "y")} aria-hidden="true">
          <div className="bed-scroll-thumb" style={{ top: `${up.start * 100}%`, height: `${up.size * 100}%` }} onPointerDown={(e) => drag(e, up, trackY, "y")} />
        </div>
      )}
    </>
  );
}

/** "52.3 mm (across 40, up 33.7) at 40.1°" */
/** On an empty bed: the ways to start, one click each. */
function StartCard() {
  const s = useStore.getState;
  const ways: { icon: (p: { size?: number }) => ReactElement; title: string; text: string; go: () => void }[] = [
    { icon: Icons.Rectangle, title: "Draw a shape", text: "Rectangles, circles, stars, lines — the tools on the left", go: () => s().setTool("rect") },
    { icon: Icons.Text, title: "Add some words", text: "Click where they go, then type", go: () => s().setTool("text") },
    { icon: Icons.Library, title: "Pick a ready-made design", text: "Boxes, signs, coasters, gifts and more, sized for you", go: () => s().openDialog("library") },
    { icon: Icons.Import, title: "Bring in a drawing or picture", text: "SVG, DXF, or a photo to trace or engrave", go: () => void openFromFile(true) },
  ];
  return (
    <div className="start-card" role="region" aria-label="Start a design">
      <h2>Start a design</h2>
      <div className="start-ways">
        {ways.map((w) => (
          <button key={w.title} type="button" className="start-way" onClick={w.go}>
            <w.icon size={22} />
            <span>
              <strong>{w.title}</strong>
              <span className="muted small">{w.text}</span>
            </span>
          </button>
        ))}
      </div>
      <RecentRow />
    </div>
  );
}

/** The start card's last few designs, to carry on with one. */
function RecentRow() {
  const [list, setList] = useState<RecentMeta[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void listRecent().then((l) => live && setList(l.filter((m) => !isCurrent(m.id) && m.shapes > 0).slice(0, 4))).catch(() => undefined);
    load();
    const off = onRecentChange(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  if (!list.length) return null;
  return (
    <div className="start-recent">
      <div className="field-label">Carry on with</div>
      <div className="start-recent-row">
        {list.map((m) => (
          <button key={m.id} type="button" className="start-recent-item" onClick={() => void openRecentDesign(m.id)} title={`Open "${m.name}"`}>
            <span className="recent-thumb" dangerouslySetInnerHTML={{ __html: m.thumb }} />
            <span className="start-recent-name">{m.name}</span>
            <span className="muted small">{ago(m.at)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function measureText(a: Pt, b: Pt): string {
  const n = (v: number) => Math.round(v * 10) / 10;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return `${n(Math.hypot(dx, dy))} mm (across ${n(Math.abs(dx))}, up ${n(Math.abs(dy))}) at ${n(angle)}°`;
}

/** Which handles to show: the corners always, the edge handles only when the box is big enough on screen to tell them apart. */
function handlesShown(box: [number, number, number, number], scale: number): Handle[] {
  const w = (box[2] - box[0]) * scale;
  const h = (box[3] - box[1]) * scale;
  return HANDLES.filter((k) => (k.length === 2 ? true : k === "n" || k === "s" ? w > 40 : h > 40));
}

/** A photo on the bed, as it'll engrave (the bed's group flips y, so the picture is flipped back inside it). */
function PictureOnBed({ item, box }: { item: PictureItem; box: [number, number, number, number] }) {
  const url = usePicturePreview(item);
  const [x0, y0, x1, y1] = box;
  return (
    <g transform={`translate(${x0} ${y1}) scale(1 -1)`}>
      {url ? (
        <image href={url} x={0} y={0} width={x1 - x0} height={y1 - y0} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} />
      ) : (
        <rect x={0} y={0} width={x1 - x0} height={y1 - y0} fill="var(--line-2)" />
      )}
    </g>
  );
}

/** Millimetre rulers along the top and left edges of the view (screen coordinates), with the pointer marked. */
function Rulers({ view, width, height, pointer }: { view: View; width: number; height: number; pointer: Pt | null }) {
  if (!width || !height) return null;
  const step = rulerStep(view.scale);
  const minor = step / (step % 10 === 0 || step >= 10 ? 5 : 2);
  const xTicks: { x: number; mm: number; big: boolean }[] = [];
  const x0 = Math.floor((RULER - view.x) / view.scale / minor) * minor;
  const x1 = (width - view.x) / view.scale;
  for (let mm = x0; mm <= x1 && xTicks.length < 2000; mm += minor) {
    const r = Math.round(mm * 1e6) / 1e6;
    xTicks.push({ x: view.x + r * view.scale, mm: r, big: Math.abs(r / step - Math.round(r / step)) < 1e-6 });
  }
  const yTicks: { y: number; mm: number; big: boolean }[] = [];
  const yTop = (view.y - RULER) / view.scale;
  const yBottom = (view.y - height) / view.scale;
  const y0 = Math.floor(yBottom / minor) * minor;
  for (let mm = y0; mm <= yTop && yTicks.length < 2000; mm += minor) {
    const r = Math.round(mm * 1e6) / 1e6;
    yTicks.push({ y: view.y - r * view.scale, mm: r, big: Math.abs(r / step - Math.round(r / step)) < 1e-6 });
  }
  return (
    <g className="rulers" pointerEvents="none">
      <rect x={0} y={0} width={width} height={RULER} className="ruler-bg" />
      <rect x={0} y={0} width={RULER} height={height} className="ruler-bg" />
      {xTicks.map((t) => (
        <g key={`x${t.mm}`}>
          <line x1={t.x} y1={RULER} x2={t.x} y2={t.big ? RULER - 9 : RULER - 4} className="ruler-tick" />
          {t.big && (
            <text x={t.x + 3} y={10} className="ruler-text">
              {t.mm}
            </text>
          )}
        </g>
      ))}
      {yTicks.map((t) => (
        <g key={`y${t.mm}`}>
          <line x1={RULER} y1={t.y} x2={t.big ? RULER - 9 : RULER - 4} y2={t.y} className="ruler-tick" />
          {t.big && (
            <text x={10} y={t.y - 3} className="ruler-text" transform={`rotate(-90 10 ${t.y - 3})`}>
              {t.mm}
            </text>
          )}
        </g>
      ))}
      {pointer && (
        <>
          <line x1={view.x + pointer[0] * view.scale} y1={0} x2={view.x + pointer[0] * view.scale} y2={RULER} className="ruler-pointer" />
          <line x1={0} y1={view.y - pointer[1] * view.scale} x2={RULER} y2={view.y - pointer[1] * view.scale} className="ruler-pointer" />
        </>
      )}
      <rect x={0} y={0} width={RULER} height={RULER} className="ruler-bg" />
    </g>
  );
}

/** The box round some shapes, or null when there are none. */
function selectionBox(items: readonly Item[], ids: readonly string[]): [number, number, number, number] | null {
  let box: [number, number, number, number] | null = null;
  for (const it of items) {
    if (!ids.includes(it.id)) continue;
    const b = itemBox(it);
    if (!b) continue;
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  return box;
}

/** A shape's outlines as SVG path data in bed millimetres (y up — the view's group flips it). */
export function itemPathData(item: Item): string {
  return itemOutlines(item)
    .map((o) => svgPathData({ layer: "outer", segments: o.segments, closed: o.closed }, null))
    .join(" ");
}

/** Colours for the bed: the laser colours, a little softer in dark mode. */
function opColour(op: Item["op"], dark: boolean): string {
  if (op === "engrave") return dark ? "#d8dde3" : "#1f2a37";
  if (op === "score") return dark ? "#6f9dff" : OP_INFO.score.colour;
  return dark ? "#ff6b6b" : OP_INFO.cut.colour;
}

/** The shape a drag with a drawing tool makes (null when it's too small to mean anything). */
function drawnItem(g: Extract<Gesture, { kind: "draw" }>, taken: string[], preview = false): Item | null {
  const id = preview ? "draft" : newId(taken);
  const [x0, y0] = g.start;
  const [x1, y1] = g.end;
  switch (g.tool) {
    case "rect": {
      const w = Math.abs(x1 - x0);
      const h = Math.abs(y1 - y0);
      if (!preview && (w < 0.5 || h < 0.5)) return null;
      return makeRect(id, Math.min(x0, x1), Math.min(y0, y1), Math.max(w, 0.01), Math.max(h, 0.01));
    }
    case "circle": {
      const r = Math.hypot(x1 - x0, y1 - y0);
      if (!preview && r < 0.25) return null;
      return makeCircle(id, x0, y0, Math.max(r, 0.01));
    }
    case "ellipse": {
      const w = Math.abs(x1 - x0);
      const h = Math.abs(y1 - y0);
      if (!preview && (w < 0.5 || h < 0.5)) return null;
      return makeEllipse(id, (x0 + x1) / 2, (y0 + y1) / 2, Math.max(w, 0.02) / 2, Math.max(h, 0.02) / 2);
    }
    case "polygon": {
      const r = Math.hypot(x1 - x0, y1 - y0);
      if (!preview && r < 0.25) return null;
      // A corner follows the pointer, in steps of 15° (the pointer itself snaps to the grid).
      const st = polygonStyle();
      const angle = r > 0 ? Math.round(((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI) / 15) * 15 : 90;
      return makePolygon(id, x0, y0, Math.max(r, 0.01), st.sides, r > 0 ? ((angle % 360) + 360) % 360 : 90, st.star || undefined);
    }
    case "line":
      if (!preview && Math.hypot(x1 - x0, y1 - y0) < 0.5) return null;
      return makeLine(id, x0, y0, x1, y1);
    default:
      return null;
  }
}

/**
 * The sizes of a shape just drawn, by it: start typing a number and it goes into the first box; Tab to the next,
 * Enter to set them (one undo step), Esc to leave it as drawn.
 */
function SizeOffer({ item, at, area, onDone }: { item: Item; at: Pt; area: HTMLElement | null; onDone: () => void }) {
  const fields = sizeFields(item);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Until a number is typed only a hint shows (it never gets in the way of the next click or drag).
  const [first, setFirst] = useState<string | null>(null);
  const apply = () => {
    const typed: Partial<Record<SizeField["key"], number>> = {};
    fields.forEach((f, i) => {
      const v = readSize(refs.current[i]?.value ?? "");
      if (v !== null) typed[f.key] = v;
    });
    useStore.getState().updateItem(item.id, (it) => withSize(it, typed) ?? it);
    onDone();
  };
  // A number typed anywhere (not in a text box) opens the boxes with it in the first.
  useEffect(() => {
    if (first !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !/^[0-9.,]$/.test(e.key)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      setFirst(e.key);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [first]);
  useEffect(() => {
    const box = refs.current[0];
    if (first === null || !box) return;
    box.focus();
    box.value = first;
    box.setSelectionRange(first.length, first.length);
  }, [first]);
  const width = area?.clientWidth ?? 1e4;
  const height = area?.clientHeight ?? 1e4;
  const left = Math.max(8, Math.min(at[0], width - 230));
  const top = Math.max(8, Math.min(at[1], height - 90));
  if (first === null)
    return (
      <div className="size-offer-tip" style={{ left, top }}>
        Type a number to set its {fields.length > 1 ? "size" : fields[0].label.toLowerCase()}
      </div>
    );
  return (
    <form
      className="size-offer"
      style={{ left, top }}
      aria-label="Size of the shape just drawn"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          (document.activeElement as HTMLElement | null)?.blur();
          onDone();
        }
      }}
    >
      {fields.map((f, i) => (
        <label key={f.key}>
          <span>{f.label}</span>
          <input
            ref={(el) => {
              refs.current[i] = el;
            }}
            defaultValue={String(f.value)}
            inputMode="decimal"
            aria-label={f.label}
            onFocus={(e) => {
              if (i > 0) e.currentTarget.select();
            }}
          />
          <span className="unit">mm</span>
        </label>
      ))}
      <button type="submit" className="primary-button">
        Set
      </button>
      <p className="size-offer-hint">Tab to the next · Enter sets it · Esc leaves it</p>
    </form>
  );
}

function draftSize(g: Extract<Gesture, { kind: "draw" }>): string {
  const [x0, y0] = g.start;
  const [x1, y1] = g.end;
  const n = (v: number) => (Math.round(v * 10) / 10).toString();
  switch (g.tool) {
    case "rect":
    case "ellipse":
      return `${n(Math.abs(x1 - x0))} × ${n(Math.abs(y1 - y0))} mm`;
    case "circle":
    case "polygon":
      return `⌀ ${n(2 * Math.hypot(x1 - x0, y1 - y0))} mm`;
    case "line": {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len === 0) return "0 mm";
      const a = Math.round((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI);
      return `${n(len)} mm at ${a}°`;
    }
    default:
      return "";
  }
}
