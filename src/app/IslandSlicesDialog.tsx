/**
 * The Island in slices window: a real island as a row of standing plywood fins, each a slice of the land along a line
 * — its top edge the hills, its ends the coast — slotted into a base board, so the fins together show the island's shape
 * and its relief. The maths is terrain/slices.ts; it goes on the bed through model/sliceItems.ts.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import type { Pt } from "../geometry/segments";
import { newId } from "../model/document";
import { sliceItems, sliceOnSheets, type SliceSheets } from "../model/sliceItems";
import { useDocument, useStore } from "../model/store";
import { BRAND_VERSION, baseThicknessOf, baseTurn, exaggerationFor, isBrandArt, makeSlices, squareTo, type BrandArt, SLICE_DEFAULTS, sliceProblems, sliceView, type SliceBase, type SliceIsland, type Slices, type SliceSpec } from "../terrain/slices";
import { Icons } from "./icons";
import { IslandChoice } from "./IslandChoice";
import { fitted, orbited, orbitViewBox, ORBIT_START, pannedBy, zoomedAt, type Orbit } from "../model/orbitView";
import { buildGuide, type Guide } from "../model/sliceGuide";
import { downloadFile, safeFileName } from "./download";
import { Num, useIslandPlace } from "./islandPlace";
import { Modal } from "./Modal";
import { PresetBar } from "./PresetBar";
import { SLICES_PRESETS_KEY } from "../model/presets";

/** The fins' usual heights: the highest ground this far above the fins' sea level (mm), until the height is set by hand. */
const USUAL_TALLEST = 35;

const DIRECTIONS: { angle: number; label: string; hint: string }[] = [
  { angle: 0, label: "W–E", hint: "Fins running west to east" },
  { angle: 90, label: "S–N", hint: "Fins running south to north" },
  { angle: 45, label: "SW–NE", hint: "Fins running south-west to north-east" },
  { angle: 135, label: "NW–SE", hint: "Fins running north-west to south-east" },
];

const BASES: { value: SliceBase; label: string; hint: string }[] = [
  { value: "coast", label: "Island shape", hint: "The base follows the coast, grown by the margin" },
  { value: "rect", label: "Rectangle", hint: "A rectangular board, with room for the name" },
  { value: "round", label: "Round", hint: "A round board, the name curved along its bottom" },
];

/** The preview: the island from above at a slant, the base in walnut, the fins in birch plywood. Turned, zoomed and moved
 * with the mouse (or fingers) as in a CAD program. */
function SlicesPreview({ sl, thickness }: { sl: Slices; thickness: number }) {
  const [view, setView] = useState<Orbit | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // One fixed frame, however it's turned: round the board's middle, as tall as the tallest fin.
  const box = useMemo((): [number, number, number, number] => {
    const r = Math.hypot(sl.width, sl.height) / 2;
    const tallest = Math.max(0, ...sl.fins.flatMap((f) => f.profile.map((p) => p[1])));
    return [-r, -r - tallest, 2 * r, 2 * r + tallest];
  }, [sl]);
  const o = view ?? ORBIT_START;
  const v = useMemo(() => sliceView(sl, o.turn, o.tilt, thickness), [sl, o.turn, o.tilt, thickness]);
  const contentOf = (w: typeof v): [number, number, number, number] => {
    const all: Pt[] = [...w.base.flat(), ...w.fins.flatMap((f) => f.face)];
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  // Until it's moved by hand, it's fitted to the island (and fitted again when the island changes).
  const shown = view ?? fitted(ORBIT_START, contentOf(v), box);
  const vb = orbitViewBox(box, shown);
  const latest = useRef({ shown, box, vb });
  latest.current = { shown, box, vb };

  // The drawing's point under the pointer, and drawing units per screen pixel.
  const toDrawing = (clientX: number, clientY: number): { at: [number, number]; perPx: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const [x, y, w, h] = latest.current.vb;
    const perPx = Math.max(w / r.width, h / r.height);
    const [ox, oy] = [x + w / 2 - ((r.width / 2) * perPx), y + h / 2 - ((r.height / 2) * perPx)];
    return { at: [ox + (clientX - r.left) * perPx, oy + (clientY - r.top) * perPx], perPx };
  };

  // Scroll to zoom towards the pointer (a listener of its own, so the window doesn't scroll as well).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toDrawing(e.clientX, e.clientY);
      if (!p) return;
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      setView(zoomedAt(latest.current.shown, factor, p.at, latest.current.box));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  // Drag to turn; right-drag, middle-drag or Shift-drag to move; two fingers to pinch and move.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ mode: "turn" | "move"; x: number; y: number } | null>(null);
  const pinch = useRef<{ d: number; mid: [number, number] } | null>(null);
  const twoFingers = () => {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mid: [(a.x + b.x) / 2, (a.y + b.y) / 2] as [number, number] };
  };
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      drag.current = null;
      pinch.current = twoFingers();
      return;
    }
    drag.current = { mode: e.button === 1 || e.button === 2 || e.shiftKey ? "move" : "turn", x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const cur = latest.current.shown;
    if (pinch.current && pointers.current.size === 2) {
      const now = twoFingers();
      const p = toDrawing(now.mid[0], now.mid[1]);
      if (!p) return;
      let next = pannedBy(cur, now.mid[0] - pinch.current.mid[0], now.mid[1] - pinch.current.mid[1], p.perPx);
      if (pinch.current.d > 0) next = zoomedAt(next, now.d / pinch.current.d, p.at, latest.current.box);
      pinch.current = now;
      setView(next);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    drag.current = { ...d, x: e.clientX, y: e.clientY };
    if (d.mode === "turn") setView(orbited(cur, dx, dy));
    else {
      const p = toDrawing(e.clientX, e.clientY);
      if (p) setView(pannedBy(cur, dx, dy, p.perPx));
    }
  };
  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!pointers.current.size) drag.current = null;
  };
  // Arrow keys turn and tip it, + and − zoom, 0 fits it again.
  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const cur = latest.current.shown;
    const step = e.shiftKey ? 50 : 15;
    const c: [number, number] = [latest.current.vb[0] + latest.current.vb[2] / 2, latest.current.vb[1] + latest.current.vb[3] / 2];
    const next =
      e.key === "ArrowLeft" ? orbited(cur, -step, 0)
      : e.key === "ArrowRight" ? orbited(cur, step, 0)
      : e.key === "ArrowUp" ? orbited(cur, 0, -step)
      : e.key === "ArrowDown" ? orbited(cur, 0, step)
      : e.key === "+" || e.key === "=" ? zoomedAt(cur, 1.25, c, latest.current.box)
      : e.key === "-" ? zoomedAt(cur, 0.8, c, latest.current.box)
      : null;
    if (e.key === "0") {
      e.preventDefault();
      setView(null);
    } else if (next) {
      e.preventDefault();
      setView(next);
    }
  };
  const d = (pts: Pt[], close = true) => "M" + pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L") + (close ? "Z" : "");
  return (
    <div className="slices-preview-wrap">
      <svg
        ref={svgRef}
        viewBox={vb.join(" ")}
        preserveAspectRatio="xMidYMid meet"
        className="slices-preview"
        role="img"
        tabIndex={0}
        aria-label="Preview of the island in slices: drag to turn it, scroll to zoom, right-drag to move it, double-click to fit it again"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={() => setView(null)}
        onKeyDown={onKeyDown}
      >
        <path d={v.base.map((l) => d(l)).join(" ")} fill="#6b4425" stroke="#3e2714" strokeWidth={0.6} vectorEffect="non-scaling-stroke" fillRule="evenodd" />
        <path d={v.coast.map((l) => d(l)).join(" ")} fill="none" stroke="#a37a52" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
        {v.fins.map((f, i) => (
          <g key={i}>
            <path d={d(f.face)} fill={f.set ? "#dcbf8e" : "#ecd3a6"} stroke="#9b7246" strokeWidth={0.7} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <path d={d(f.top, false)} fill="none" stroke="#7a5230" strokeWidth={1.2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>
        ))}
      </svg>
      <div className="slices-view-help small muted">
        <span>Drag to turn it · scroll to zoom · right-drag or Shift-drag to move it · double-click to fit it again</span>
        {view && (
          <button type="button" className="text-button" onClick={() => setView(null)}>
            Fit the view
          </button>
        )}
      </div>
    </div>
  );
}

const NONE: string[] = [];

/** The material's sheet sizes, kept in this browser. */
const SHEETS_KEY = "juracut.slicesSheets";
function readSheets(bed: [number, number]): { on: boolean; sizes: SliceSheets } {
  try {
    return sheetsFrom(JSON.parse(localStorage.getItem(SHEETS_KEY) ?? "null"), bed);
  } catch {
    return sheetsFrom(null, bed);
  }
}
/** Sheet sizes read back (kept in the browser, or in a preset), each checked. */
function sheetsFrom(raw: unknown, bed: [number, number]): { on: boolean; sizes: SliceSheets } {
  const usual = { on: true, sizes: { base: [bed[0], bed[1]] as [number, number], fins: [bed[0], bed[1]] as [number, number] } };
  {
    const v = raw as { on?: unknown; sizes?: { base?: unknown; fins?: unknown } } | null;
    const size = (x: unknown, d: [number, number]): [number, number] => (Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(n) && n >= 50 && n <= 3000) ? [x[0], x[1]] : d);
    if (!v || typeof v !== "object") return usual;
    return { on: v.on !== false, sizes: { base: size(v.sizes?.base, usual.sizes.base), fins: size(v.sizes?.fins, usual.sizes.fins) } };
  }
}

/** Settings a preset may hold that SLICE_DEFAULTS leaves out. */
const SLICE_OPTIONAL = ["leaveOut", "baseAngle", "details", "brand", "keyed", "alignLine", "baseThickness", "guide", "shift", "shift2"] as const;

/** Coast & Contour's artwork for each island, fetched once (null: none for it, or not to be had). */
const artKept = new Map<string, BrandArt | null>();
function useBrandArt(id: string): BrandArt | null {
  const [art, setArt] = useState<{ id: string; art: BrandArt | null } | null>(() => (artKept.has(id) ? { id, art: artKept.get(id)! } : null));
  useEffect(() => {
    if (artKept.has(id)) {
      setArt({ id, art: artKept.get(id)! });
      return;
    }
    let live = true;
    fetch(`${import.meta.env.BASE_URL}brand/${encodeURIComponent(id)}.json?v=${BRAND_VERSION}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((v: unknown) => {
        const a = isBrandArt(v) ? v : null;
        artKept.set(id, a);
        if (live) setArt({ id, art: a });
      })
      .catch(() => live && setArt({ id, art: null }));
    return () => {
      live = false;
    };
  }, [id]);
  return art && art.id === id ? art.art : null;
}
/** Pixels per mm of the build guide's picture (sharp when printed), and its longest side at most. */
const GUIDE_PX_PER_MM = 8;
const GUIDE_MOST_PX = 6000;

/** The build guide's SVG drawn into a PNG, white behind. */
function guidePng(guide: Guide): Promise<Blob> {
  const k = Math.min(GUIDE_PX_PER_MM, GUIDE_MOST_PX / Math.max(guide.width, guide.height));
  const [w, h] = [Math.round(guide.width * k), Math.round(guide.height * k)];
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png");
    };
    img.onerror = () => reject(new Error("the guide didn't draw"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(guide.svg.replace(/width="[^"]*mm" height="[^"]*mm"/, `width="${w}" height="${h}"`));
  });
}

export function IslandSlicesDialog() {
  const openDialog = useStore((s) => s.openDialog);
  const doc = useDocument();
  const close = () => openDialog(null);
  const { area, areaKey, problem, placeName, grid, loading, loadingNote, error, picker, coast, coastNote, names, placeId, placeSettings, setPlaceSettings } = useIslandPlace();
  const art = useBrandArt(placeId);
  const [spec, setSpec] = useState<SliceSpec>(() => ({
    ...SLICE_DEFAULTS,
    details: true,
    brand: true,
    keyed: true,
    thickness: doc.material.thickness > 0 ? doc.material.thickness : SLICE_DEFAULTS.thickness,
    size: Math.min(SLICE_DEFAULTS.size, Math.round(Math.min(doc.bed[0], doc.bed[1]) - 40)),
    // As many fins as fit, a gap as wide as a fin between each (the owner's choice; old presets come in this way too).
    evenGaps: true,
  }));
  const branded = spec.base === "rect" && !!spec.brand && !!art;
  const set = <K extends keyof SliceSpec>(k: K, v: SliceSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  const [heightTyped, setHeightTyped] = useState(false);
  // The name follows the island chosen, unless it was typed (or came with a preset) for that same island.
  const [nameFor, setNameFor] = useState<string | null>(null);
  useEffect(() => {
    if (nameFor !== placeId) setSpec((s) => ({ ...s, name: placeName }));
  }, [placeName, placeId, nameFor]);

  const later = useDeferredValue(spec);
  const problems = sliceProblems(later);
  const made = useMemo((): { sl: Slices | null; error: string | null } => {
    if (!grid || !area || problems.length) return { sl: null, error: null };
    try {
      return { sl: makeSlices(grid, area, later, coast, names, art), error: null };
    } catch (e) {
      return { sl: null, error: e instanceof Error ? e.message : "This area couldn't be sliced." };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, areaKey, later, problems.length, coast, names, art]);
  const sl = made.sl;

  // Until the height is set by hand, the highest ground stands USUAL_TALLEST mm above the fins' sea level.
  useEffect(() => {
    if (!sl || heightTyped) return;
    const x = Math.round(exaggerationFor(USUAL_TALLEST, sl.highest, sl.scale) * 10) / 10;
    if (Math.abs(x - spec.exaggeration) > 0.05) setSpec((s) => ({ ...s, exaggeration: x }));
  }, [sl, heightTyped, spec.exaggeration]);

  const baseBox = sl ? (sl.base.kind === "rect" ? [sl.base.w, sl.base.h] : sl.base.kind === "round" ? [2 * sl.base.r, 2 * sl.base.r] : [sl.width + 2 * spec.margin, sl.height + 2 * spec.margin]) : [0, 0];
  const longest = sl ? Math.max(...sl.fins.map((f) => f.length)) : 0;
  const bedProblems: string[] = [];
  if (sl) {
    const fits = (w: number, h: number) => (w + 10 <= doc.bed[0] && h + 10 <= doc.bed[1]) || (h + 10 <= doc.bed[0] && w + 10 <= doc.bed[1]);
    if (!fits(baseBox[0], baseBox[1])) bedProblems.push("The base is bigger than the bed: make the island smaller.");
    if (!fits(longest, sl.tallest + baseThicknessOf(spec))) bedProblems.push("The longest fin doesn't fit on the bed: make the island smaller, or the fins lower.");
  }
  // The material: the pieces laid out on sheets of it (kept in this browser).
  const [mat, setMat] = useState<{ on: boolean; sizes: SliceSheets }>(() => readSheets(doc.bed));
  const setSheets = (m: { on: boolean; sizes: SliceSheets }) => {
    setMat(m);
    try {
      localStorage.setItem(SHEETS_KEY, JSON.stringify(m));
    } catch {
      // Not kept: fine.
    }
  };
  const laidOut = useMemo(() => {
    if (!sl || !mat.on) return null;
    let k = 0;
    return sliceOnSheets(sl, later, later.name || "Island", () => `s${k++}`, mat.sizes);
  }, [sl, later, mat]);
  const tooBigForBed = mat.on
    ? (["base", "fins"] as const).filter((k) => {
        const [w, h] = mat.sizes[k];
        return !((w <= doc.bed[0] + 1e-6 && h <= doc.bed[1] + 1e-6) || (h <= doc.bed[0] + 1e-6 && w <= doc.bed[1] + 1e-6));
      })
    : [];
  if (mat.on) bedProblems.length = 0;
  const allProblems = [...sliceProblems(spec), ...bedProblems];
  const sheetNotes = [
    ...(laidOut?.problems ?? []),
    ...tooBigForBed.map((k) => `The ${k === "base" ? "base" : "fin"} sheet is bigger than the laser's ${doc.bed[0]} × ${doc.bed[1]} mm bed: it won't go in the machine whole.`),
  ];

  // Fins with numbers (all of them with Numbers; with own tabs, only those that couldn't be keyed).
  const numbered = sl && (spec.numbers || spec.keyed) && !spec.alignLine ? sl.labels.length : 0;
  const saveGuide = () => {
    if (!sl) return;
    const guide = buildGuide(sl, spec, spec.name || placeName || "Island");
    if (!guide) return;
    const title = spec.name || placeName || "Island";
    void guidePng(guide)
      .then((png) => {
        downloadFile(png, `${safeFileName(title)} build guide.png`, "image/png");
        useStore.getState().showToast(`Saved the build guide: ${guide.numbers} numbered ${guide.numbers === 1 ? "fin" : "fins"} placed on the base, north up.`, "success");
      })
      .catch(() => useStore.getState().showToast("The build guide couldn't be made into a picture in this browser.", "error"));
  };

  const insert = () => {
    if (!sl) return;
    const s = useStore.getState();
    const taken = new Set(doc.items.map((it) => it.id));
    const freshId = () => {
      const id = newId(taken);
      taken.add(id);
      return id;
    };
    const label = spec.name || placeName || "Island";
    if (mat.on) {
      const laid = sliceOnSheets(sl, spec, label, freshId, mat.sizes);
      s.addItems(laid.items);
      close();
      s.requestFit();
      s.showToast(`Laid out on ${laid.sheets} sheets: the base on sheet 1, the fins on ${laid.finSheets === 1 ? "sheet 2" : `sheets 2–${laid.sheets}`}. To cut one, click any piece on it (the whole sheet is picked) and Export › Selected.`, "success");
      return;
    }
    const items = sliceItems(sl, spec, label, freshId, doc.bed[0]);
    s.addItems(items);
    close();
    s.requestFit();
    s.showToast(`Put ${sl.fins.length} fins and the base on the bed. Arrange › Pack tightly fits them onto fewer sheets.`, "success");
  };

  const angle = ((spec.angle % 180) + 180) % 180;
  const fmt = (n: number) => Math.round(n * 10) / 10;

  return (
    <Modal title="Island in slices" onClose={close} width={1020}>
      <p className="small" style={{ marginTop: 0 }}>
        A real island as a row of standing plywood fins. Each fin is one slice of the land, its top edge following the hills along that line and its ends the coast, so together they show the island's shape and its relief. They slot into a base board.
      </p>
      <div className="trace-layout slices-layout">
        <div className="trace-preview">
          {sl ? <SlicesPreview sl={sl} thickness={spec.thickness} /> : <p className="muted">{loading ? loadingNote : error ?? made.error ?? problem ?? (allProblems[0] || "Working it out…")}</p>}
        </div>
        <div className="trace-side slices-side">
          <PresetBar<SliceSpec>
            storageKey={SLICES_PRESETS_KEY}
            defaults={SLICE_DEFAULTS}
            optional={SLICE_OPTIONAL}
            suggested={spec.name || placeName || "Island"}
            current={() => ({ place: placeSettings, spec, extra: { sheets: mat } })}
            onLoad={(p) => {
              setPlaceSettings(p.place);
              setSpec({ ...p.spec, evenGaps: true });
              setHeightTyped(true);
              setNameFor(p.place.placeId);
              if (p.extra && "sheets" in p.extra) setSheets(sheetsFrom(p.extra.sheets, doc.bed));
              useStore.getState().showToast(`Using the preset “${p.name}”.`, "success");
            }}
            onToast={(t) => useStore.getState().showToast(t, "info")}
          />
          {picker}
          {coastNote(sl?.coastFrom)}
          <div className="field-label">Nearby islands</div>
          <div className="segmented two" role="radiogroup" aria-label="Nearby islands">
            {(
              [
                ["islands", "Include them"],
                ["biggest", "Main island only"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={spec.land === k} className={spec.land === k ? "selected" : ""} onClick={() => set("land", k)}>
                {label}
              </button>
            ))}
          </div>
          {spec.land !== "biggest" && sl && <IslandChoice islands={sl.islands} leaveOut={spec.leaveOut ?? NONE} onChange={(v) => set("leaveOut", v)} state={(x: SliceIsland) => (x.why === "small" ? "smaller than your limit below" : x.fins ? `${x.fins} ${x.fins === 1 ? "fin" : "fins"}` : "too small for a fin — coast only")} />}
          {spec.land !== "biggest" && <Num label="Leave out islands smaller than" value={spec.smallest} onChange={(v) => set("smallest", v)} unit="mm" min={0} max={200} hint="Islands smaller than this across, on the board, are left out (0: keep every one big enough to cut)." />}

          <div className="field-label">Fins</div>
          <div className="field-row">
            <Num label="Thickness" value={spec.thickness} onChange={(v) => set("thickness", v)} unit="mm" min={0.5} max={20} step={0.5} hint="The fins' material thickness (sets the slots' width)." />
            <Num label="Base thickness" value={baseThicknessOf(spec)} onChange={(v) => set("baseThickness", v)} unit="mm" min={0.5} max={30} step={0.5} hint="The base's material thickness (sets how long the tabs are, so they go just through it) — 6 mm walnut under 3 mm plywood fins, say." />
          </div>
          <p className="small muted">
            As many fins as fit, with a gap as wide as a fin between each: one every {fmt(2 * spec.thickness)} mm
            {sl ? `, ${sl.fins.length} ${sl.fins.length === 1 ? "fin" : "fins"} in all` : ""}. Thicker material means fewer, wider-spaced fins.
          </p>
          {(spec.crossed ? ([["shift", "Shift the fins"], ["shift2", "Shift the second set"]] as const) : ([["shift", "Shift the fins"]] as const)).map(([key, label]) => (
            <div className="field-row slices-shift" key={key}>
              <label className="field slices-shift-slider" title="Slide the fins sideways (across the way they run) to choose where they start: a fin on a summit, say, or one more fitted in at the edge.">
                <span>{label}</span>
                <input
                  type="range"
                  min={-spec.thickness}
                  max={spec.thickness}
                  step={0.1}
                  value={Math.max(-spec.thickness, Math.min(spec.thickness, spec[key] ?? 0))}
                  onChange={(e) => set(key, Number(e.target.value))}
                  aria-label={label}
                />
              </label>
              <span className="small">{(spec[key] ?? 0) > 0 ? "+" : ""}{fmt(spec[key] ?? 0)} mm</span>
              {!!spec[key] && (
                <button type="button" className="text-button" onClick={() => set(key, 0)}>
                  Centre them
                </button>
              )}
            </div>
          ))}
          <div className="segmented four" role="radiogroup" aria-label="Fins run">
            {DIRECTIONS.map((d) => (
              <button key={d.angle} type="button" role="radio" aria-checked={angle === d.angle} className={angle === d.angle ? "selected" : ""} title={d.hint} onClick={() => set("angle", d.angle)}>
                {d.label}
              </button>
            ))}
          </div>
          <label className="check-row" title="A second set of fins square to the first, slotted together where they cross like an egg box's dividers: the coast is outlined from both ways.">
            <input type="checkbox" checked={spec.crossed} onChange={(e) => set("crossed", e.target.checked)} />
            Crossed: a second set of fins at right angles, slotted together
          </label>
          <div className="field-row">
            <Num label="Or any angle" value={spec.angle} onChange={(v) => set("angle", v)} unit="°" min={-180} max={180} hint="Degrees anticlockwise from west–east." />
            <button type="button" className="text-button make-button" onClick={() => set("angle", ((spec.angle + 90 + 180) % 360) - 180)} title="Turn the fins a quarter turn, square to how they run now">
              Turn a quarter turn
            </button>
          </div>

          <div className="field-label">Height</div>
          <div className="field-row">
            <Num
              label="Height ×"
              value={spec.exaggeration}
              onChange={(v) => {
                setHeightTyped(true);
                set("exaggeration", v);
              }}
              min={0.1}
              max={200}
              step={0.5}
              hint="How many times taller than real the hills are."
            />
            <Num
              label="Tallest fin"
              value={sl ? fmt(sl.tallest - spec.lift) : USUAL_TALLEST}
              onChange={(v) => {
                if (!sl) return;
                setHeightTyped(true);
                set("exaggeration", Math.round(exaggerationFor(v, sl.highest, sl.scale) * 100) / 100);
              }}
              unit="mm"
              min={2}
              max={280}
              hint="How tall the highest ground stands above the fins' sea level — sets the height multiplier for you."
            />
          </div>
          <label className="field" title="Left lifts the lower ground so more of the island stands up; right makes the peaks stand out.">
            <span>Hills {spec.curve < 0.95 ? "(low ground lifted)" : spec.curve > 1.05 ? "(peaks sharpened)" : "(as they are)"}</span>
            <input type="range" min={0.4} max={2} step={0.05} value={spec.curve} aria-label="Hills" onChange={(e) => set("curve", Number(e.target.value))} />
          </label>
          <div className="field-row">
            <Num label="Height at the coast" value={spec.lift} onChange={(v) => set("lift", v)} unit="mm" min={1} max={40} step={0.5} hint="How high the fins stand where they meet the sea, so even the coast ends stand up." />
            <Num label="Smoothing" value={spec.smooth} onChange={(v) => set("smooth", v)} unit="mm" min={0} max={10} step={0.5} hint="Evens out small bumps along each fin (0: every bump kept)." />
          </div>

          <div className="field-label">The base</div>
          <div className="segmented three" role="radiogroup" aria-label="Base shape">
            {BASES.map((b) => (
              <button key={b.value} type="button" role="radio" aria-checked={spec.base === b.value} className={spec.base === b.value ? "selected" : ""} title={b.hint} onClick={() => set("base", b.value)}>
                {b.label}
              </button>
            ))}
          </div>
          <div className="field-row">
            <Num label="Island size" value={spec.size} onChange={(v) => set("size", v)} unit="mm" min={50} max={1000} hint="The island's longer side." />
            <Num label="Margin" value={spec.margin} onChange={(v) => set("margin", v)} unit="mm" min={3} max={60} hint="How far the base reaches past the coast." />
          </div>
          {spec.base === "rect" && (
            <div className="field-row">
              <Num label="Turn the base" value={spec.baseAngle ?? 0} onChange={(v) => set("baseAngle", baseTurn(v))} unit="°" min={-180} max={180} hint="Degrees anticlockwise. The board stays just big enough for the island and the margin, and the name turns with it." />
              <button type="button" className="text-button make-button" onClick={() => set("baseAngle", squareTo(spec.angle))} title="Turn the base (by the least it can) so the fins run along its edges">
                Square to the fins
              </button>
              {(spec.baseAngle ?? 0) !== 0 && (
                <button type="button" className="text-button make-button" onClick={() => set("baseAngle", 0)} title="Back to square with the map, north at the top">
                  Level
                </button>
              )}
            </div>
          )}
          {spec.base === "rect" && art && (
            <label className="check-row" title="The Coast & Contour logo top left and the north arrow top right; under the island, centred, its name in the logos' capitals with the details below, and the island's outline from the insert card bottom left.">
              <input type="checkbox" checked={!!spec.brand} onChange={(e) => set("brand", e.target.checked)} />
              Coast &amp; Contour name, details and logo
            </label>
          )}
          {spec.base !== "coast" && !branded && (
            <label className="field">
              <span>Name on the base</span>
              <input
                type="text"
                value={spec.name}
                maxLength={60}
                aria-label="Name on the base"
                onChange={(e) => {
                  setNameFor(placeId);
                  set("name", e.target.value);
                }}
              />
            </label>
          )}
          {spec.base === "rect" && !branded && (
            <label className="check-row" title="Under the name: where the island is, its highest point and how much the heights are stretched — and a north arrow in the corner.">
              <input type="checkbox" checked={!!spec.details} onChange={(e) => set("details", e.target.checked)} />
              Add the details and a north arrow
            </label>
          )}
          <label className="check-row">
            <input type="checkbox" checked={spec.coastOnBase} onChange={(e) => set("coastOnBase", e.target.checked)} />
            Score the coastline onto the base
          </label>
          <div className="field-label">How each fin finds its place</div>
          <div className="segmented three" role="radiogroup" aria-label="How each fin finds its place">
            {(
              [
                ["keyed", "Own tabs", "Each fin gets tabs of its own sizes and places, so it goes into its own slots only, and only the right way round — no numbers needed. Only the tiniest slivers (room for one tab) are still numbered, out of sight."],
                ["line", "A line", "One line scored across the base, crossing every fin, and a small tick scored at each fin's foot: line the tick up with the line and the fin is in its place, the right way round. The tabs stay their usual size."],
                ["numbers", "Numbers", "Every fin and its slots numbered — the fin's number on a tab (hidden in the base) where it fits, the base's under the fin."],
              ] as const
            ).map(([k, label, hint]) => {
              const on = k === "keyed" ? !!spec.keyed : k === "line" ? !!spec.alignLine : !spec.keyed && !spec.alignLine;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={on ? "selected" : ""}
                  title={hint}
                  onClick={() => setSpec((p) => ({ ...p, keyed: k === "keyed", alignLine: k === "line", numbers: k === "numbers" }))}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {numbered > 0 && (
            <label className="check-row" title="The fins keep their numbers, but none are engraved on the base: save the build guide — a picture of the base with each numbered fin's place — and build from that.">
              <input type="checkbox" checked={!!spec.guide} onChange={(e) => set("guide", e.target.checked)} />
              Keep the numbers off the base — use a build guide instead
            </label>
          )}
          <div className="field-label">Your material</div>
          <label className="check-row" title="The base goes on a sheet of its own; the fins are packed onto as many sheets as they need. Each sheet exports as its own file, the pieces where they sit on it.">
            <input type="checkbox" checked={mat.on} onChange={(e) => setSheets({ ...mat, on: e.target.checked })} />
            Lay the pieces out on sheets of my material
          </label>
          {mat.on && (
            <>
              <div className="field-row">
                <Num label="Base sheet width" value={mat.sizes.base[0]} onChange={(v) => setSheets({ ...mat, sizes: { ...mat.sizes, base: [v, mat.sizes.base[1]] } })} unit="mm" min={50} max={3000} hint="The board the base is cut from, as it lies on the laser's bed." />
                <Num label="Base sheet height" value={mat.sizes.base[1]} onChange={(v) => setSheets({ ...mat, sizes: { ...mat.sizes, base: [mat.sizes.base[0], v] } })} unit="mm" min={50} max={3000} />
              </div>
              <div className="field-row">
                <Num label="Fin sheet width" value={mat.sizes.fins[0]} onChange={(v) => setSheets({ ...mat, sizes: { ...mat.sizes, fins: [v, mat.sizes.fins[1]] } })} unit="mm" min={50} max={3000} hint="Each sheet the fins are cut from. They're packed onto as many as they need." />
                <Num label="Fin sheet height" value={mat.sizes.fins[1]} onChange={(v) => setSheets({ ...mat, sizes: { ...mat.sizes, fins: [mat.sizes.fins[0], v] } })} unit="mm" min={50} max={3000} />
              </div>
              {laidOut && (
                <p className="small muted">
                  Needs {laidOut.sheets} {laidOut.sheets === 1 ? "sheet" : "sheets"}: 1 for the base, {laidOut.finSheets} for the fins.
                </p>
              )}
            </>
          )}
          <details>
            <summary className="small">Tabs and slots</summary>
            <div className="field-row">
              <Num label="Tab length" value={spec.tab} onChange={(v) => set("tab", v)} unit="mm" min={3} max={40} hint="Each tab's length along its fin. With fins that fit only their own slots, the tabs vary from 3 mm shorter to 3 mm longer than this (short fins may get small 3–4 mm tabs)." />
              <Num label="Slot room" value={spec.fit} onChange={(v) => set("fit", v)} unit="mm" min={0} max={1} step={0.05} hint="Extra room in each slot, on top of the kerf allowance Export adds." />
            </div>
          </details>

          {sl && (
            <p className="dialog-hint" aria-live="polite">
              {new Set(sl.fins.map((f) => f.number)).size} rows of fins{sl.fins.length > new Set(sl.fins.map((f) => f.number)).size ? ` (${sl.fins.length} pieces, as some rows cross water)` : ""}, {fmt(sl.spacing)} mm apart · tallest {fmt(sl.tallest)} mm · highest ground {Math.round(sl.highest)} m · hills ×{fmt(spec.exaggeration)} · base {fmt(baseBox[0])} × {fmt(baseBox[1])} mm
            </p>
          )}
          {[...allProblems, ...sheetNotes, ...(sl?.warnings ?? [])].map((w) => (
            <p key={w} className="dialog-hint attention">
              <Icons.Warning size={14} /> {w}
            </p>
          ))}
        </div>
      </div>
      <details className="relief-how">
        <summary>How to make it</summary>
        <ol className="small">
          <li>Cut the base and the fins (they can be different materials: set both thicknesses). Export with the kerf allowance on, so the tabs fit their slots snugly.</li>
          <li>In Bambu Suite, pick all the red lines with the Color selection tool and set them to Laser cutting; the blue lines (score) to Laser line engraving; the black areas (the logo, name and details) to Laser fill engraving. Set the processing order to follow the colour layers, so the engraving and scoring are done before anything is cut free.</li>
          <li>Find each fin's place: with own tabs, each fin only goes into its own slots, the right way round; with the line, stand the fin with its tick on the line; with numbers, the fin's number (on a tab, or at its foot) matches the number under its place on the base — or, with a build guide, its number on the guide.</li>
          <li>A dab of wood glue in the slots holds them for good. A darker stain on the base, as in walnut, makes the fins stand out.</li>
        </ol>
      </details>
      <div className="modal-actions">
        {numbered > 0 && (
          <button type="button" className="text-button" style={{ marginRight: "auto" }} disabled={!sl || allProblems.length > 0} onClick={saveGuide} title="A picture of the base, north up, with each numbered fin's line and number where it stands — to print and build from.">
            Save build guide
          </button>
        )}
        <button type="button" className="text-button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary-button" disabled={!sl || allProblems.length > 0} onClick={insert}>
          <Icons.Plus size={18} /> Put on the bed
        </button>
      </div>
    </Modal>
  );
}
