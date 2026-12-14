/**
 * Export for laser: a preview of what the laser gets, the colour key, and
 * Save SVG / Save DXF — files Bambu Studio's laser mode opens at true size.
 */
import { jobTime, timeText } from "../laser/estimate";
import { findMaterial } from "../model/materials";
import { itemArea } from "../model/measure";
import { useMaterials } from "./materialsState";
import { useEffect, useMemo, useState } from "react";

import { FILE_LAYERS, layerCounts, LASER_LAYERS } from "../geometry/segments";
import { lengthText, materialUse, pathLength } from "../model/measure";
import { preflight } from "../model/preflight";
import { DEFAULT_TIDY_GAP } from "../model/tidy";
import { colourKey, laserDxf, laserSvg } from "../laser/files";
import { CutOrder } from "./CutOrder";
import { withoutShared } from "../laser/shared";
import { sendToJuraCAD } from "./juraLinkApp";
import { makeSheet, offBed, sheetsByProcess } from "../laser/sheet";
import { itemBox } from "../model/shapes";
import { openModify } from "./ModifyDialog";
import { useDocument, useSelection, useStore } from "../model/store";
import { downloadFile, safeFileName } from "./download";
import { Icons } from "./icons";
import { Modal } from "./Modal";
import { renderPicture, type RenderedPicture } from "./pictures";

export function ExportDialog() {
  const doc = useDocument();
  const selection = useSelection();
  const openDialog = useStore((s) => s.openDialog);
  const [what, setWhat] = useState<"all" | "selected">(selection.length ? "selected" : "all");
  const [mirror, setMirror] = useState(false);
  const [wholeBed, setWholeBed] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  const [once, setOnce] = useState(true);
  const kerf = doc.material.kerf;
  const [useKerf, setUseKerf] = useState(kerf > 0);
  // Kept the same between redraws, so the sheet (and the photos drawn from it) only change when something does.
  const items = useMemo(() => (what === "selected" ? doc.items.filter((it) => selection.includes(it.id)) : doc.items), [what, doc.items, selection]);
  // A sheet of material among what's exported (Island in slices lays pieces out on sheets): its pieces go where they sit on it.
  const sheets = useMemo(() => items.filter((it) => it.sheet && !it.hidden), [items]);
  const allSheets = useMemo(() => doc.items.filter((it) => it.sheet).length, [doc.items]);
  const onSheet = sheets.length === 1 ? sheets[0] : null;
  const [keepSheet, setKeepSheet] = useState(true);
  const sheetBox = onSheet && keepSheet ? (itemBox(onSheet) ?? undefined) : undefined;
  const sheet = useMemo(() => makeSheet(doc, { items, mirror, wholeBed, kerf: useKerf ? kerf : 0, once, ...(sheetBox ? { sheetBox } : {}) }), [doc, items, mirror, wholeBed, useKerf, kerf, once, sheetBox?.join(",")]);
  // How much doubled line there is (cut lines lying on top of each other), so the box can say.
  const doubled = useMemo(() => {
    const twice = makeSheet(doc, { items, kerf: useKerf ? kerf : 0 }).paths.filter((p) => p.layer === "inner" || p.layer === "outer");
    const all = twice.reduce((s, p) => s + pathLength(p.segments, p.closed), 0);
    const left = withoutShared(twice).reduce((s, p) => s + pathLength(p.segments, p.closed), 0);
    return all - left;
  }, [doc, items, useKerf, kerf]);
  const counts = layerCounts(sheet);
  const lengths = useMemo(() => {
    const out: Record<string, number> = { outer: 0, inner: 0, score: 0, engrave: 0 };
    for (const p of sheet.paths) out[p.layer] += pathLength(p.segments, p.closed);
    return out;
  }, [sheet]);
  // A rough time from the speeds given for this material (the list's copy first: it may have been changed since).
  const materials = useMaterials();
  const speeds = findMaterial(materials, doc.material)?.speeds ?? doc.material.speeds;
  const engraveArea = useMemo(() => items.reduce((a, it) => a + (!it.hidden && !it.sheet && it.op === "engrave" ? Math.abs(itemArea(it)) : 0), 0), [items]);
  const time = speeds ? jobTime({ cut: lengths.outer + lengths.inner, score: lengths.score, engrave: engraveArea }, speeds) : null;
  // Photos: drawn small for the preview straight away, and at full detail for the files.
  const [small, setSmall] = useState<(RenderedPicture | null)[]>([]);
  const [full, setFull] = useState<(RenderedPicture | null)[] | null>(null);
  useEffect(() => {
    let live = true;
    setFull(null);
    const pics = sheet.pictures;
    void Promise.all(pics.map((p) => renderPicture(p.item, Math.min(4, p.item.dpm), p.mirrored).catch(() => null))).then((r) => live && setSmall(r));
    void Promise.all(pics.map((p) => renderPicture(p.item, p.item.dpm, p.mirrored).catch(() => null))).then((r) => live && setFull(r));
    return () => {
      live = false;
    };
  }, [sheet]);
  const imagesOf = (r: (RenderedPicture | null)[]) => sheet.pictures.flatMap((p, i) => (r[i] ? [{ box: p.box, href: r[i]!.url }] : []));
  const preview = useMemo(() => laserSvg(sheet, { preview: true, title: doc.name, images: imagesOf(small) }), [sheet, doc.name, small]);
  const outside = sheetBox ? [] : offBed(doc).filter((it) => items.includes(it));
  // Before you cut: the usual things that spoil a job.
  const checks = useMemo(() => preflight(items, useKerf ? kerf : 0), [items, useKerf, kerf]);
  // Shapes too big for the bed whichever way round: offered Split into tiles.
  const tooBig = sheetBox
    ? []
    : outside.filter((it) => {
        const b = itemBox(it);
        if (!b) return false;
        const [w, h] = [b[2] - b[0], b[3] - b[1]];
        const [bw, bh] = doc.bed;
        return (w > bw || h > bh) && (h > bw || w > bh);
      });
  const photos = sheet.pictures.length;
  const photosReady = !photos || !!full;
  const empty = sheet.paths.length === 0 && !photos;
  const n = (v: number) => Math.round(v * 10) / 10;
  const base = safeFileName(doc.name, "JuraCUT design");

  const sheetPartName = sheetBox && onSheet ? (/sheet \d+/.exec(onSheet.name)?.[0] ?? "") : "";
  const fileName = `${base}${sheetPartName ? ` — ${sheetPartName}` : ""}${mirror ? " (mirrored)" : ""}`;

  const save = (kind: "svg" | "dxf") => {
    const text = kind === "svg" ? laserSvg(sheet, { title: doc.name, images: imagesOf(full ?? []) }) : laserDxf(sheet);
    const name = `${fileName}.${kind}`;
    downloadFile(new Blob([text], { type: kind === "svg" ? "image/svg+xml" : "application/dxf" }), name);
    const photoNote = photos ? (kind === "dxf" ? " DXF files can't hold photos: save them as PNG too." : " The photos are inside it as pictures.") : "";
    useStore.getState().showToast(`Saved ${name}. In Bambu Studio's laser mode, open it and set each colour as in the key.${photoNote}`, "success");
  };
  // One file per process, for Bambu Suite: each file brought in gets one process for everything in it.
  const processes = useMemo(() => sheetsByProcess(sheet), [sheet]);
  const PROCESS_NAME = { engraving: "Laser fill engraving", scoring: "Laser line engraving", cutting: "Laser cutting" } as const;
  const saveProcess = (k: number) => {
    const p = processes[k];
    const step = (["engraving", "scoring", "cutting"] as const).indexOf(p.process) + 1;
    const sheetPart = sheetBox && onSheet ? (/sheet \d+/.exec(onSheet.name)?.[0] ?? "") : "";
    const name = `${base}${sheetPart ? ` — ${sheetPart}` : ""} — ${step} ${p.process}${mirror ? " (mirrored)" : ""}.svg`;
    const images = p.sheet.pictures.length ? imagesOf(full ?? []) : [];
    downloadFile(new Blob([laserSvg(p.sheet, { title: `${doc.name} — ${p.process}`, images })], { type: "image/svg+xml" }), name);
    useStore.getState().showToast(`Saved ${name}. In Bambu Suite, import it and choose ${PROCESS_NAME[p.process]} for all of it. Every file is the same size, so they line up.`, "success");
  };
  const savePhotos = () => {
    if (!full) return;
    full.forEach((r, i) => {
      if (!r) return;
      const p = sheet.pictures[i];
      const name = `${base} - ${safeFileName(p.item.name, "photo")}${mirror ? " (mirrored)" : ""}.png`;
      downloadFile(new Blob([r.bytes as BlobPart], { type: "image/png" }), name);
    });
    useStore.getState().showToast(
      `Saved ${photos === 1 ? "the photo" : `${photos} photos`} as PNG at true size (${full[0]?.dpm ?? 10} dots per mm). In Bambu Studio, import ${photos === 1 ? "it" : "them"} as an engraving and place ${photos === 1 ? "it" : "them"} over the cut lines.`,
      "success",
    );
  };

  const warnings = checks.filter((c) => c.level === "warn").length + (outside.length ? 1 : 0);
  const toLook = checks.length + (outside.length ? 1 : 0);

  return (
    <Modal title="Export for laser" onClose={() => openDialog(null)} width={880}>
      <div className="export-layout">
        <div className="export-main">
          <div className="export-preview" aria-label="Preview of the exported sheet">
            {empty ? (
              <p className="muted">Nothing to export: every shape is hidden, or there are none.</p>
            ) : showOrder ? (
              <CutOrder sheet={sheet} />
            ) : (
              <div className="preview-svg" dangerouslySetInnerHTML={{ __html: preview }} />
            )}
            {!empty && sheet.paths.length > 0 && (
              <button type="button" className="text-button order-toggle" onClick={() => setShowOrder(!showOrder)} title="Watch the lines go in the order they're cut">
                {showOrder ? "Back to the preview" : "Show the cut order"}
              </button>
            )}
          </div>
          <p className="export-size">
            {n(sheet.size[0])} × {n(sheet.size[1])} mm, true size{mirror ? ", mirrored" : ""}
            {useKerf && kerf > 0 ? `, kerf ${kerf} mm allowed for` : ""}
          </p>
          <div className="colour-key">
            {FILE_LAYERS.map((group) => {
              const l = group[0];
              const count = group.reduce((a, g) => a + counts[g], 0);
              const length = group.reduce((a, g) => a + lengths[g], 0);
              return count ? (
                <div key={l} className="colour-key-row">
                  <span className="op-dot big" style={{ background: LASER_LAYERS[l].colour, borderColor: LASER_LAYERS[l].colour === "#000000" ? "var(--line)" : "transparent" }} />
                  <span>
                    <strong>{LASER_LAYERS[l].label}</strong> ({count}{l !== "engrave" ? `, ${lengthText(length)} of line` : ""}): {LASER_LAYERS[l].hint}
                  </span>
                </div>
              ) : null;
            })}
          </div>
        </div>
        <div className="export-side">
          <section className="export-step" aria-label="What goes in the file">
            <h3 className="export-step-title">
              <span className="export-step-number">1</span> What goes in the file
            </h3>
            {selection.length > 0 && (
              <div className="segmented two" role="radiogroup" aria-label="What to export">
                <button type="button" role="radio" aria-checked={what === "all"} className={what === "all" ? "selected" : ""} onClick={() => setWhat("all")}>
                  Everything
                </button>
                <button type="button" role="radio" aria-checked={what === "selected"} className={what === "selected" ? "selected" : ""} onClick={() => setWhat("selected")}>
                  Selected ({selection.length})
                </button>
              </div>
            )}
            {onSheet && (
              <label className="check-row" title="The file is the whole sheet, so each piece is cut where it sits on your material">
                <input type="checkbox" checked={keepSheet} onChange={(e) => setKeepSheet(e.target.checked)} />
                Lay it out as on {onSheet.name.replace(/^.*— /, "")}
              </label>
            )}
            {onSheet &&
              (() => {
                const use = materialUse(items, onSheet);
                return use !== null && use > 0 ? <p className="small muted">The pieces use about {use}% of {onSheet.name.replace(/^.*— /, "") || "the sheet"}.</p> : null;
              })()}
            {!onSheet && allSheets > 1 && (
              <p className="small muted">This design is laid out on {allSheets} sheets of material. For one file per sheet, click a piece on a sheet (the whole sheet is picked) and export Selected.</p>
            )}
            <label className="check-row">
              <input type="checkbox" checked={wholeBed} disabled={!!sheetBox} onChange={(e) => setWholeBed(e.target.checked)} />
              Keep the bed layout (the file is the whole {doc.bed[0]} × {doc.bed[1]} mm bed)
            </label>
            <label className="check-row">
              <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
              Mirror (flip left to right, for engraving on the back)
            </label>
          </section>
          <section className="export-step" aria-label="How it's cut">
            <h3 className="export-step-title">
              <span className="export-step-number">2</span> How it's cut
            </h3>
            <label className="check-row" title="The beam takes away a strip as wide as the kerf, half each side of the line. Moving the lines by half of it makes pieces and holes come out the size you drew. Set the kerf for your material in Settings.">
              <input type="checkbox" checked={useKerf} disabled={kerf <= 0} onChange={(e) => setUseKerf(e.target.checked)} />
              {kerf > 0 ? `Allow for the kerf (${kerf} mm, ${doc.material.name}): cut lines moved out by half of it, holes in` : "Allow for the kerf (set the material's kerf in Settings first)"}
            </label>
            <label className="check-row" title="Pieces butted together share an edge: cut twice, it burns and takes longer">
              <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
              Cut lines lying on top of each other once{doubled > 0.05 ? ` (${lengthText(doubled)} doubled)` : ""}
            </label>
            <div className="export-time small">
              {time ? (
                <>
                  <strong>{timeText(time.total).replace(/^./, (c) => c.toUpperCase())} of burning</strong>
                  {time.total >= 120 &&
                    ` (${[
                      ["cut", time.cut],
                      ["lines", time.score],
                      ["fill", time.engrave],
                    ]
                      .filter(([, t]) => (t as number) >= 60)
                      .map(([w, t]) => `${w} ${timeText(t as number).replace(/^about /, "")}`)
                      .join(", ")})`}
                  , at the speeds given for {doc.material.name}. Moving between shapes adds a little more.
                </>
              ) : (
                <>
                  For a rough time,{" "}
                  <button type="button" className="link-button" onClick={() => openDialog("material")}>
                    add the speeds you use
                  </button>{" "}
                  to {doc.material.name} in Materials.
                </>
              )}
            </div>
          </section>
          <section className="export-step" aria-label="Before you cut">
            <h3 className="export-step-title">
              <span className="export-step-number">3</span> Before you cut
              {!empty && (
                <span className={`export-step-badge ${warnings ? "warn" : toLook ? "note" : "ok"}`}>
                  {toLook ? `${toLook} to look at` : "All good"}
                </span>
              )}
            </h3>
            <div className="preflight">
              {checks.length === 0 ? (
                <p className="preflight-ok small">
                  <Icons.Check size={14} /> Nothing looks wrong: lines join up, nothing's too small, nothing's hidden.
                </p>
              ) : (
                <ul className="preflight-list">
                  {checks.map((c) => (
                    <li key={c.id} className={c.level === "warn" ? "warn" : ""}>
                      <span className="small">
                        {c.level === "warn" && <Icons.Warning size={14} />} {c.text}
                      </span>
                      <span className="preflight-actions">
                        {c.fix === "tidy" && (
                          <button
                            type="button"
                            className="text-button small-button"
                            onClick={() => {
                              const st = useStore.getState();
                              const before = st.selection;
                              st.select(c.ids);
                              st.tidySelected(DEFAULT_TIDY_GAP);
                              st.select(before);
                            }}
                          >
                            Tidy them up
                          </button>
                        )}
                        {c.fix === "stencil" && (
                          <button
                            type="button"
                            className="text-button small-button"
                            onClick={() => {
                              const st = useStore.getState();
                              st.select(c.ids);
                              st.openDialog(null);
                              openModify("stencil");
                            }}
                          >
                            Add bridges…
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-button small-button"
                          onClick={() => {
                            const st = useStore.getState();
                            st.select(c.ids);
                            st.openDialog(null);
                            st.requestFit("selection");
                          }}
                        >
                          Show {c.ids.length === 1 ? "it" : "them"}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {outside.length > 0 && (
              <p className="dialog-hint attention">
                <Icons.Warning size={16} /> {outside.length === 1 ? `"${outside[0].name}" lies` : `${outside.length} shapes lie`} outside the bed. Move {outside.length === 1 ? "it" : "them"} back on, or use Arrange.
              </p>
            )}
            {tooBig.length > 0 && (
              <div className="dialog-hint tiles-hint">
                <span>
                  {tooBig.length === 1 ? "It's" : "Some are"} bigger than the bed. Cut {tooBig.length === 1 ? "it" : "them"} in bed-sized tiles to fit back
                  together:
                </span>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    const st = useStore.getState();
                    st.select(tooBig.map((it) => it.id));
                    st.openDialog(null);
                    openModify("tiles");
                  }}
                >
                  Split into tiles…
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
      <details className="whats-new-earlier">
        <summary>In Bambu Studio</summary>
        <ol className="help-steps">
          <li>Switch to laser mode and choose your material, then Import the SVG (or DXF) — it comes in at true size.</li>
          <li>Each colour is a layer, one for each of Bambu Suite's processes: in Bambu Suite, use the Color selection tool to pick all the red lines and set them to Laser cutting, the blue lines to Laser line engraving (a light score), and the black areas to Laser fill engraving.</li>
          <li>To work them in the file's order — engraving, then scoring, then cutting, holes before the outlines round them, so pieces don't move before their holes are done — set the processing order to follow the colour layers.</li>
        </ol>
        <p className="muted small">{colourKey().join(". ")}.</p>
      </details>
      {processes.length > 1 && (
        <details className="whats-new-earlier process-files">
          <summary>One file per process (for Bambu Suite)</summary>
          <p className="small muted">
            Bambu Suite asks what an imported file is for and sets the same process for everything in it. Save one file for each process, import them in this order and choose the process once for each — no picking colours. Every file is the same size, so they line up.
          </p>
          <div className="icon-row">
            {processes.map((p, k) => (
              <button key={p.process} type="button" className="text-button small-button" disabled={!photosReady && p.sheet.pictures.length > 0} onClick={() => saveProcess(k)} title={`Only the ${p.process} lines: choose ${PROCESS_NAME[p.process]} for them in Bambu Suite`}>
                <Icons.Export size={16} /> {k + 1}. {p.process[0].toUpperCase() + p.process.slice(1)}
              </button>
            ))}
          </div>
        </details>
      )}
      {photos > 0 && (
        <p className="dialog-hint">
          {photos === 1 ? "The photo is" : `${photos} photos are`} in the SVG as {photos === 1 ? "a picture" : "pictures"}, at true size. If Bambu Studio leaves {photos === 1 ? "it" : "them"} out, save {photos === 1 ? "it" : "them"} as PNG and import {photos === 1 ? "it" : "them"} as an engraving.
          {!photosReady && " Getting the photos ready…"}
        </p>
      )}
      {!empty && (
        <p className="export-file-name small muted">
          Saves as <strong>{fileName}.svg</strong> (or .dxf)
        </p>
      )}
      <div className="modal-actions">
        {photos > 0 && (
          <button type="button" className="text-button" onClick={savePhotos} disabled={!photosReady} style={{ marginRight: "auto" }} title="Each photo as a PNG at true size (it says its dots per mm), ready for the laser">
            <Icons.Export size={18} /> Save {photos === 1 ? "photo" : "photos"} as PNG
          </button>
        )}
        <button
          type="button"
          className="text-button send-to-juracad"
          onClick={() => void sendToJuraCAD(doc.name, laserDxf(makeSheet(doc, { items }))).then((ok) => ok && openDialog(null))}
          disabled={sheet.paths.length === 0}
          title="Open these outlines in JuraCAD as a sketch, ready to extrude into a part (true size, not mirrored, no kerf)"
        >
          <Icons.Share size={18} /> Send to JuraCAD
        </button>
        <button type="button" className="text-button" onClick={() => save("dxf")} disabled={empty} title="DXF: for Bambu Studio and every other laser or CAD program; arcs stay exact">
          <Icons.Export size={18} /> Save DXF
        </button>
        <button type="button" className="primary-button" onClick={() => save("svg")} disabled={empty || !photosReady} title="SVG: what Bambu Studio's laser mode opens, with each colour as a layer">
          <Icons.Export size={18} /> Save SVG
        </button>
      </div>
    </Modal>
  );
}
