/**
 * The Loch depths window (the owner's wish: depth models and etches of Scottish lochs from the Murray & Pullar
 * Bathymetrical Survey). A picture of one of the survey's charts is opened, a box drawn round the loch, its blue shades
 * found (src/terrain/lochChart.ts) and each given the depth it stands for on the chart's key; the depth bands are then
 * traced and either put on the bed (the shore and contour lines, model/lochItems.ts) or sent to JuraCAD's Loch depth
 * model, which prints them as a stepped loch.
 *
 * The chart is read at up to `WORK_SIDE` pixels across the box (enough for a fine outline on a 300 mm piece; bigger
 * would make the colour work slow); the box is drawn on the whole chart, shown as it is.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { depthBandsText } from "../link/juraLink";
import { svgPathData } from "../laser/files";
import { newId, nameFromFileName } from "../model/document";
import { lochItems } from "../model/lochItems";
import { useDocument, useStore } from "../model/store";
import { classifyChart, findTints, labOf, tintFromRgb, traceDepths, USUAL_TOLERANCE, usualDepths, type Box, type ChartPixels, type Classified, type Tint } from "../terrain/lochChart";
import { Icons } from "./icons";
import { Num } from "./islandPlace";
import { sendDepthsToJuraCAD } from "./juraLinkApp";
import { Modal } from "./Modal";

/** The box is read at up to this many pixels along its longer side. */
export const WORK_SIDE = 2400;
const DETAIL = { fine: 0.5, normal: 0.8, simple: 1.4 } as const;
type Detail = keyof typeof DETAIL;
const CREDIT = "Depths from the Bathymetrical Survey of the Fresh-Water Lochs of Scotland (Murray & Pullar, 1897–1909), National Library of Scotland, CC-BY";

interface Chart {
  img: HTMLImageElement;
  url: string;
  name: string;
  width: number;
  height: number;
}

interface Work {
  px: ChartPixels;
  /** The box's picture as a data: URL (for the preview). */
  url: string;
}

function readWork(chart: Chart, box: Box): Work {
  const [x0, y0, x1, y1] = box;
  const k = Math.min(1, WORK_SIDE / Math.max(x1 - x0, y1 - y0));
  const width = Math.max(1, Math.round((x1 - x0) * k));
  const height = Math.max(1, Math.round((y1 - y0) * k));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't read pictures here.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(chart.img, x0, y0, x1 - x0, y1 - y0, 0, 0, width, height);
  return { px: { rgba: ctx.getImageData(0, 0, width, height).data, width, height }, url: canvas.toDataURL("image/jpeg", 0.85) };
}

/** A loch's usual name from the file's: "Loch Ness (Vol. 2, Plate 54)" → "Loch Ness". */
function lochName(file: string): string {
  const n = nameFromFileName(file).replace(/\(.*?\)/g, "").replace(/[_-]+/g, " ").trim();
  return n.length > 1 && n.length < 60 ? n : "";
}

const later = () => new Promise<void>((r) => setTimeout(r, 30));

export function LochDepthsDialog() {
  const doc = useDocument();
  const close = () => useStore.getState().openDialog(null);
  const [chart, setChart] = useState<Chart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [drag, setDrag] = useState<{ from: [number, number]; to: [number, number] } | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [tints, setTints] = useState<Tint[]>([]);
  const [depths, setDepths] = useState<number[]>([]);
  const [units, setUnits] = useState<"ft" | "m">("ft");
  const [tolerance, setTolerance] = useState(USUAL_TOLERANCE);
  const [classified, setClassified] = useState<Classified | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [size, setSize] = useState(() => Math.min(250, Math.max(50, Math.max(doc.bed[0], doc.bed[1]) - 20)));
  const [detail, setDetail] = useState<Detail>("normal");
  const [biggestOnly, setBiggestOnly] = useState(true);
  const [shore, setShore] = useState<"cut" | "score">("score");
  const [name, setName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const openPicture = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("That isn't a picture. Save the chart as a JPG or PNG and open that.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    img
      .decode()
      .then(() => {
        setChart({ img, url, name: file.name, width: img.naturalWidth, height: img.naturalHeight });
        setBox(null);
        setWork(null);
        setTints([]);
        setClassified(null);
        setError(null);
        setName((n) => n || lochName(file.name));
      })
      .catch(() => setError("That picture couldn't be read. Try saving it as a JPG or PNG."));
  };
  useEffect(
    () => () => {
      if (chart) URL.revokeObjectURL(chart.url);
    },
    [chart],
  );

  // A box drawn: read it and find its shades.
  useEffect(() => {
    if (!chart || !box) return;
    let live = true;
    void (async () => {
      setBusy("Reading the chart…");
      await later();
      try {
        const w = readWork(chart, box);
        if (!live) return;
        setWork(w);
        setBusy("Finding the blue shades…");
        await later();
        const found = findTints(w.px);
        if (!live) return;
        setTints(found);
        setDepths(usualDepths(found.length));
        if (!found.length) setError("No blue shades were found in the box. Draw it round the loch's coloured water.");
        else setError(null);
      } catch {
        if (live) setError("That part of the chart couldn't be read.");
      } finally {
        if (live) setBusy(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [chart, box]);

  // The shades (or how closely they must match) changed: sort every pixel again.
  useEffect(() => {
    if (!work || !tints.length) {
      setClassified(null);
      return;
    }
    let live = true;
    void (async () => {
      setBusy("Sorting the water by depth…");
      await later();
      const c = classifyChart(work.px, null, tints.map((t) => t.lab), tolerance);
      if (live) {
        setClassified(c);
        setBusy(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [work, tints, tolerance]);

  const traced = useMemo(() => (classified ? traceDepths(classified, { depths, size, biggestOnly, tolerance: DETAIL[detail] }) : null), [classified, depths, size, biggestOnly, detail]);

  // Where the pointer is on the chart (or the box's picture), in its pixels.
  const toPicture = (e: ReactPointerEvent<SVGSVGElement>): [number, number] | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const p = toPicture(e);
    if (!p || !chart) return;
    if (picking && work && traced) {
      // A shade picked from the box's picture (preview coordinates are mm, y down from the top).
      const k = work.px.width / traced.width;
      const x = Math.floor(p[0] * k);
      const y = Math.floor(p[1] * k);
      if (x >= 0 && y >= 0 && x < work.px.width && y < work.px.height) {
        const i = 4 * (y * work.px.width + x);
        const t = tintFromRgb([work.px.rgba[i], work.px.rgba[i + 1], work.px.rgba[i + 2]], labOf(work.px, [0, 0, work.px.width, work.px.height]).shift);
        const next = [...tints, t].sort((a, b) => b.lab[0] - a.lab[0]);
        const at = next.indexOf(t);
        setDepths((d) => [...d.slice(0, at), d[at - 1] ?? 0, ...d.slice(at)]);
        setTints(next);
      }
      setPicking(false);
      return;
    }
    if (box) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ from: p, to: p });
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const p = toPicture(e);
    if (p) setDrag({ ...drag, to: p });
  };
  const onUp = () => {
    if (!drag || !chart) return;
    const [a, b] = [drag.from, drag.to];
    setDrag(null);
    const bx: Box = [Math.max(0, Math.min(a[0], b[0])), Math.max(0, Math.min(a[1], b[1])), Math.min(chart.width, Math.max(a[0], b[0])), Math.min(chart.height, Math.max(a[1], b[1]))];
    if (bx[2] - bx[0] < 20 || bx[3] - bx[1] < 20) return;
    setBox(bx);
  };

  const removeTint = (k: number) => {
    setTints((t) => t.filter((_, i) => i !== k));
    setDepths((d) => d.filter((_, i) => i !== k));
  };
  const setDepth = (k: number, v: number) => setDepths((d) => d.map((x, i) => (i === k ? v : x)));

  const bands = traced?.bands ?? [];
  const ready = bands.length > 0 && !busy;
  const label = name.trim() || "Loch";
  const insert = () => {
    if (!traced || !bands.length) return;
    const s = useStore.getState();
    const taken = doc.items.map((it) => it.id);
    const freshId = () => {
      const id = newId(taken);
      taken.push(id);
      return id;
    };
    s.addItems(lochItems(bands, { shore, name }, label, freshId), { select: true });
    close();
    s.requestFit();
    s.showToast(`${label}: the shore and ${bands.length - 1} depth ${bands.length === 2 ? "contour" : "contours"}, ${Math.round(traced.width)} × ${Math.round(traced.height)} mm.`, "success");
  };
  const send = () => {
    if (!traced || !bands.length) return;
    const text = depthBandsText({
      name: label,
      units,
      width: Math.round(traced.width * 1000) / 1000,
      height: Math.round(traced.height * 1000) / 1000,
      bands: bands.map((b) => ({ depth: b.depth, rings: b.rings.map((r) => r.map(([x, y]): [number, number] => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])) })),
      source: CREDIT,
    });
    void sendDepthsToJuraCAD(label, text);
  };

  // What the preview shows: the whole chart (to draw the box on) or the box with the traced bands over it.
  const preview = (() => {
    if (!chart) return null;
    if (!box || !work || !traced) {
      const d = drag;
      const r = d ? [Math.min(d.from[0], d.to[0]), Math.min(d.from[1], d.to[1]), Math.abs(d.to[0] - d.from[0]), Math.abs(d.to[1] - d.from[1])] : null;
      return (
        <svg ref={svgRef} viewBox={`0 0 ${chart.width} ${chart.height}`} preserveAspectRatio="xMidYMid meet" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} style={{ cursor: box ? "progress" : "crosshair", touchAction: "none" }}>
          <image href={chart.url} x={0} y={0} width={chart.width} height={chart.height} />
          {r && <rect x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill="rgba(0,120,255,0.08)" stroke="var(--accent)" strokeWidth={Math.max(2, chart.width / 600)} strokeDasharray="8 6" vectorEffect="non-scaling-stroke" />}
        </svg>
      );
    }
    const W = traced.width;
    const H = traced.height;
    return (
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" onPointerDown={onDown} style={{ cursor: picking ? "copy" : "default", touchAction: "none" }}>
        <image href={work.url} x={0} y={0} width={W} height={H} opacity={0.35} preserveAspectRatio="none" />
        <g transform={`translate(0 ${H}) scale(1 -1)`}>
          {bands.map((b, k) => {
            const tint = tints[depths.indexOf(b.depth)] ?? tints[k];
            return (
              <path
                key={k}
                d={b.loops.map((segments) => svgPathData({ layer: "outer", segments, closed: true }, null)).join(" ")}
                fill={tint ? `rgb(${tint.rgb.join(",")})` : "none"}
                fillOpacity={0.9}
                fillRule="evenodd"
                stroke={k === 0 ? "var(--ink)" : "#1d4ed8"}
                strokeWidth={k === 0 ? 1.4 : 1}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </g>
      </svg>
    );
  })();

  return (
    <Modal title="Loch depths" onClose={close} width={980}>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        aria-label="Open a chart picture"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openPicture(f);
          e.target.value = "";
        }}
      />
      {error && (
        <p className="dialog-hint attention">
          <Icons.Warning size={16} /> {error}
        </p>
      )}
      <div className="trace-layout">
        <div
          className="trace-preview loch-preview"
          aria-label="The chart"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) openPicture(f);
          }}
        >
          {preview ?? (
            <div className="loch-empty">
              <p>
                Open a picture of one of the <b>Bathymetrical Survey</b> charts (Murray &amp; Pullar, 1897–1909) — on the National Library of Scotland's map
                site, find the loch's plate and save it at its biggest size.
              </p>
              <button type="button" className="primary-button" onClick={() => fileInput.current?.click()}>
                <Icons.Open size={18} /> Open a chart picture
              </button>
              <p className="muted small">Or drop the picture here.</p>
            </div>
          )}
          {busy && <div className="loch-busy">{busy}</div>}
        </div>
        <div className="trace-side">
          {!chart && <p className="dialog-hint">The chart's blue shades become the depth bands: the palest is the shallow water by the shore, each darker one deeper.</p>}
          {chart && !box && <p className="dialog-hint">Drag a box round the loch — all of it, with a little paper round the edge, and none of the key or other lochs if you can help it.</p>}
          {chart && box && (
            <>
              <div className="loch-row">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setBox(null);
                    setWork(null);
                    setTints([]);
                    setClassified(null);
                    setPicking(false);
                  }}
                >
                  Draw the box again
                </button>
                <button type="button" className="text-button" onClick={() => fileInput.current?.click()}>
                  Another chart…
                </button>
              </div>
              <div className="field-label">Depth of each shade</div>
              <p className="dialog-hint" style={{ marginTop: 0 }}>
                Type the shallowest depth each shade stands for, as on the chart's key (the palest is the shore, 0). Shades with the same depth go together.
              </p>
              <div className="segmented two" role="radiogroup" aria-label="Depths in">
                {(["ft", "m"] as const).map((u) => (
                  <button key={u} type="button" role="radio" aria-checked={units === u} className={units === u ? "selected" : ""} onClick={() => setUnits(u)}>
                    {u === "ft" ? "Feet (the survey's)" : "Metres"}
                  </button>
                ))}
              </div>
              <ul className="loch-tints">
                {tints.map((t, k) => (
                  <li key={`${t.lab.join(",")}-${k}`}>
                    <span className="loch-swatch" style={{ background: `rgb(${t.rgb.join(",")})` }} title={t.share ? `${Math.round(t.share * 100)}% of the water` : "Picked by hand"} />
                    <input type="number" min={0} max={5000} step="any" value={depths[k] ?? 0} aria-label={`Depth of shade ${k + 1}`} onChange={(e) => setDepth(k, Math.max(0, Number(e.target.value) || 0))} />
                    <span className="unit">{units} and deeper</span>
                    <button type="button" className="icon-button" aria-label={`Leave shade ${k + 1} out`} title="Not a depth shade — leave it out" onClick={() => removeTint(k)}>
                      <Icons.Cross size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="loch-row">
                <button type="button" className={picking ? "text-button selected" : "text-button"} disabled={!traced} onClick={() => setPicking((p) => !p)} title="Click a shade on the chart that was missed">
                  {picking ? "Click the shade on the chart…" : "Add a shade from the chart"}
                </button>
              </div>
              <div className="field-label">How closely the shades must match</div>
              <input type="range" className="trace-slider" min={6} max={30} value={tolerance} aria-label="How closely the shades must match" onChange={(e) => setTolerance(Number(e.target.value))} />
              <div className="trace-slider-row muted small">
                <span>Closely</span>
                <span>Loosely</span>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={biggestOnly} onChange={(e) => setBiggestOnly(e.target.checked)} />
                Only the loch (leave out other water in the box)
              </label>
              <div className="field-label">Detail</div>
              <div className="segmented three" role="radiogroup" aria-label="Detail">
                {(["fine", "normal", "simple"] as Detail[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={detail === k} className={detail === k ? "selected" : ""} onClick={() => setDetail(k)}>
                    {k === "fine" ? "Fine" : k === "normal" ? "Normal" : "Simple"}
                  </button>
                ))}
              </div>
              <div className="field-row">
                <Num label="Longest side" value={size} onChange={setSize} unit="mm" min={20} max={2000} />
                <label className="field">
                  <span>Name</span>
                  <input type="text" value={name} maxLength={60} placeholder="Loch …" onChange={(e) => setName(e.target.value)} />
                </label>
              </div>
              <div className="field-label">The shore line</div>
              <div className="segmented two" role="radiogroup" aria-label="The shore line">
                {(
                  [
                    ["score", "Etched (on a plate)"],
                    ["cut", "Cut out"],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={shore === k} className={shore === k ? "selected" : ""} onClick={() => setShore(k)}>
                    {l}
                  </button>
                ))}
              </div>
              {traced && (
                <p className="dialog-hint">
                  {Math.round(traced.width)} × {Math.round(traced.height)} mm · {bands.length} {bands.length === 1 ? "depth" : "depths"}
                  {bands.length ? ` (${bands.map((b) => b.depth).join(", ")} ${units})` : ""}
                </p>
              )}
              {traced?.warnings.map((w) => (
                <p key={w} className="dialog-hint attention">
                  <Icons.Warning size={16} /> {w}
                </p>
              ))}
              <p className="muted small">{CREDIT}.</p>
            </>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="text-button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="text-button" disabled={!ready} onClick={send} title="Make a stepped 3D model of the loch in JuraCAD, each depth a step and a colour">
          <Icons.Share size={18} /> Send to JuraCAD
        </button>
        <button type="button" className="primary-button" disabled={!ready} onClick={insert}>
          <Icons.Plus size={18} /> Put on the bed
        </button>
      </div>
    </Modal>
  );
}
