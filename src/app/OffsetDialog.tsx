/**
 * The Offset window: new cut outlines round the selected shapes (out) or inside them (in), any distance, one or several
 * each that much further on, with a preview of what will be added before anything is. Settings are remembered with the
 * rest of "Make more" (`juracut.makeMore`).
 */
import { useEffect, useMemo, useState } from "react";

import { offsetRings } from "../model/combine";
import { itemOutlines } from "../model/shapes";
import { useStore } from "../model/store";
import type { Item } from "../model/types";
import type { Pt } from "../geometry/segments";
import { pathsBox } from "../geometry/segments";
import { svgPathData } from "../laser/files";
import { keepMakeMore, makeMoreSettings } from "./MakeMore";
import { Modal } from "./Modal";

const EMPTY: readonly string[] = [];

const ringsPath = (rings: Pt[][]) => rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L")}Z`).join("");

export function OffsetDialog() {
  const close = () => useStore.getState().openDialog(null);
  const selection = useStore((s) => s.selection ?? EMPTY);
  const allItems = useStore((s) => s.history.present.items);
  const picked = useMemo(() => allItems.filter((it) => selection.includes(it.id)), [allItems, selection]);
  const [s, setS] = useState(makeMoreSettings);
  const set = (patch: Partial<typeof s>) => {
    const next = { ...s, ...patch };
    setS(next);
    keepMakeMore(next);
  };
  // What's typed, kept while it isn't a number yet.
  const [distText, setDistText] = useState(String(s.distance));
  const [countText, setCountText] = useState(String(s.outlineCount));
  useEffect(() => setDistText(String(s.distance)), [s.distance]);
  useEffect(() => setCountText(String(s.outlineCount)), [s.outlineCount]);
  const readDist = (t: string) => {
    setDistText(t);
    const v = Number(t.replace(",", "."));
    if (Number.isFinite(v) && v >= 0.05 && v <= 200) set({ distance: v });
  };
  const readCount = (t: string) => {
    setCountText(t);
    const v = Math.round(Number(t));
    if (Number.isFinite(v) && v >= 1 && v <= 20) set({ outlineCount: v });
  };

  // Worked out a moment after the settings stop changing: a detailed coastline takes a few seconds.
  const [sets, setSets] = useState<Pt[][][] | null>(null);
  useEffect(() => {
    setSets(null);
    if (!picked.length) return setSets([]);
    const t = setTimeout(() => setSets(offsetRings(picked, s.distance, s.inside, s.fill, s.outlineCount)), 150);
    return () => clearTimeout(t);
  }, [picked, s.distance, s.inside, s.fill, s.outlineCount]);
  const shown = sets ?? [];
  const shapes = useMemo(() => picked.flatMap((it: Item) => itemOutlines(it)), [picked]);
  const view = useMemo(() => {
    const loops = shapes.map((o) => ({ layer: "outer" as const, segments: o.segments, closed: o.closed }));
    const b = loops.length ? pathsBox(loops) : null;
    let [x0, y0, x1, y1] = b ?? [0, 0, 10, 10];
    for (const rings of shown) for (const r of rings) for (const [x, y] of r) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.06 + 1;
    return { box: `${x0 - pad} ${-y1 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`, loops, line: Math.max(x1 - x0, y1 - y0) / 300 };
  }, [shapes, shown]);

  const apply = () => {
    useStore.getState().outlineSelected(s.distance, s.fill, s.inside, s.outlineCount);
    close();
  };
  const nothing = !picked.length ? "Select the shapes to offset first." : sets && !sets.length ? (s.inside ? `Nothing is left ${s.distance} mm inside: the shapes are too thin for that.` : "There's nothing to go round (photos have no outline).") : null;

  return (
    <Modal
      title="Offset"
      onClose={close}
      width={560}
      footer={
        <>
          <button type="button" className="text-button" onClick={close}>
            Cancel
          </button>
          <button type="button" className="primary-button" disabled={!!nothing || !sets} onClick={apply}>
            {!sets ? "Working it out…" : sets.length > 1 ? `Add ${sets.length} outlines` : "Add outline"}
          </button>
        </>
      }
    >
      <div className="offset-window">
        <div className="offset-settings">
          <div className="segmented two" role="radiogroup" aria-label="Offset out or in">
            <button type="button" role="radio" aria-checked={!s.inside} className={!s.inside ? "selected" : ""} onClick={() => set({ inside: false })} title="Round the outside of the shapes: a border, or a backing to glue them to">
              Out
            </button>
            <button type="button" role="radio" aria-checked={s.inside} className={s.inside ? "selected" : ""} onClick={() => set({ inside: true })} title="Inside the shapes, following their edges: a frame's inner line, an inlay">
              In
            </button>
          </div>
          <label className="field">
            <span>Distance</span>
            <span className="field-input">
              <input type="text" inputMode="decimal" aria-label="Offset distance" value={distText} onChange={(e) => readDist(e.target.value)} onBlur={() => setDistText(String(s.distance))} onKeyDown={(e) => e.key === "Enter" && !nothing && apply()} />
              <span className="unit">mm</span>
            </span>
          </label>
          <input type="range" min={0.1} max={30} step={0.1} value={Math.min(30, s.distance)} aria-label="Offset distance slider" onChange={(e) => set({ distance: Number(e.target.value) })} />
          <label className="field">
            <span>How many</span>
            <span className="field-input">
              <input type="text" inputMode="numeric" aria-label="How many outlines" value={countText} onChange={(e) => readCount(e.target.value)} onBlur={() => setCountText(String(s.outlineCount))} />
            </span>
          </label>
          {!s.inside && (
            <label className="check-row">
              <input type="checkbox" checked={s.fill} onChange={(e) => set({ fill: e.target.checked })} />
              <span>Fill the gaps (one outline round letters, no holes)</span>
            </label>
          )}
          <p className="dialog-hint">{s.outlineCount > 1 ? `Each outline is ${s.distance} mm further ${s.inside ? "in" : "out"} than the one before.` : `${s.distance} mm ${s.inside ? "inside" : "outside"} the shapes' edges.`} They're added as new cut shapes.</p>
        </div>
        <svg className="offset-preview" viewBox={view.box} aria-label="Preview of the offset">
          <g transform="scale(1 -1)">
            {view.loops.map((l, i) => (
              <path key={i} d={svgPathData(l, null)} fill="none" stroke="var(--ink-3)" strokeWidth={view.line} />
            ))}
            {shown.map((rings, k) => (
              <path key={`o${k}`} d={ringsPath(rings)} fill="none" stroke="#e03131" strokeWidth={view.line * 1.4} />
            ))}
          </g>
        </svg>
      </div>
      {nothing && <p className="dialog-hint attention">{nothing}</p>}
    </Modal>
  );
}
