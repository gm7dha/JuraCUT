/**
 * The Contour etch window: a real island etched into anodised aluminium or wood as a map — coast, contours (the hundreds thicker and
 * labelled), and whichever of roads, tracks, paths, railways, rivers, streams, lochs, reservoirs, woods, buildings and
 * names are wanted. Any road, path, river, loch or wood can also be clicked off (and on again) in the preview. Heights
 * come from the height tiles; the land and coast from the same code as Island relief (terrain/relief.ts); the map from
 * OpenStreetMap (etchMapFetch.ts, kept in this browser so it loads at once next time). The pure work is in
 * terrain/contourEtch.ts and model/etchItems.ts.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";

import { FONTS, textOutline, type FontId } from "../geometry/text";
import { newId } from "../model/document";
import { etchItems, etchOnBed, lineOutlines } from "../model/etchItems";
import { ETCH_PRESETS_KEY } from "../model/presets";
import { makeText } from "../model/shapes";
import { useDocument, useStore } from "../model/store";
import { ETCH_OPTIONAL, ANODISED, SURFACES, surfaceOf, type Surface, ETCH_DEFAULTS, MARK_GAP, MARK_SIZE, MOST_MARK_HALO, USUAL_MARK_HALO, etchGround, etchProblems, groundKey, makeEtch, movedName, ROAD_KEYS, type Etch, type EtchLine, type EtchSpec } from "../terrain/contourEtch";
import { mapSummary, mergeMaps, readEtchMap, type EtchMap } from "../terrain/etchMap";
import { islandAt, LEAST_ISLET, type ReliefIsland } from "../terrain/relief";
import { islandLabel } from "../terrain/islandList";
import { itemPathData } from "./BedView";
import { useEtchMap } from "./etchMapFetch";
import { keyHillsOf } from "../terrain/keyHills";
import { Icons } from "./icons";
import { IslandChoice } from "./IslandChoice";
import { Num, useIslandPlace } from "./islandPlace";
import { Modal } from "./Modal";
import { PresetBar } from "./PresetBar";
import { READY_ETCH_PRESETS } from "../model/etchPresets";
import { PICTURE_DETAIL, USUAL_PICTURE_DETAIL, pictureBox, pictureSize } from "../model/etchPicture";
import { downloadFile, safeFileName } from "./download";
import { fitted, orbitViewBox, pannedBy, zoomedAt, ORBIT_START, type Orbit } from "../model/orbitView";

const NONE: string[] = [];
/** Names' fonts offered (those that read well small). */
const LABEL_FONTS: FontId[] = ["inter-regular", "inter-bold", "poppins-regular", "lora-regular"];
const PICKED_OFF = "#c0392b";
/** A name hidden by hand: still there to click back, but greyed. */
const HIDDEN_NAME = "#b3a48c";

function textWidth(t: { text: string; size: number; font: FontId }): number {
  const b = textOutline(FONTS[t.font], t.text, t.size, "centre").box;
  return b ? b[2] - b[0] : t.text.length * t.size * 0.6;
}

type Key = keyof EtchSpec;

export function ContourEtchDialog() {
  const openDialog = useStore((s) => s.openDialog);
  const doc = useDocument();
  const close = () => openDialog(null);
  const { area, areaKey, problem, placeName, grid, loading, loadingNote, error, picker, coast, coastNote, names, placeId, placeSettings, setPlaceSettings } = useIslandPlace();
  const [spec, setSpec] = useState<EtchSpec>(() => ({ ...ETCH_DEFAULTS, size: Math.min(ETCH_DEFAULTS.size, Math.round(Math.min(doc.bed[0], doc.bed[1]) - 40)) }));
  const set = <K extends Key>(k: K, v: EtchSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  // The name follows the island chosen, unless it was typed (or came with a preset) for that same island.
  const [nameFor, setNameFor] = useState<string | null>(null);
  useEffect(() => {
    if (nameFor !== placeId) setSpec((s) => ({ ...s, name: placeName }));
  }, [placeName, placeId, nameFor]);
  // Things picked off by hand belong to that island.
  const [droppedFor, setDroppedFor] = useState(areaKey);
  useEffect(() => {
    if (droppedFor !== areaKey) {
      setDroppedFor(areaKey);
      if (!loadingPreset.current) setSpec((s) => ({ ...s, dropped: undefined, hiddenNames: undefined, movedNames: undefined }));
      loadingPreset.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey]);
  const loadingPreset = useRef(false);

  const later = useDeferredValue(spec);
  const problems = etchProblems(later);
  // The land and contours: worked out again only when they change.
  const gKey = groundKey(later);
  const ground = useMemo(() => {
    if (!grid || !area || problems.length) return { ground: null, error: null as string | null };
    try {
      return { ground: etchGround(grid, area, later, coast, names), error: null };
    } catch (e) {
      return { ground: null, error: e instanceof Error ? e.message : "This area couldn't be drawn." };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, areaKey, gKey, problems.length, coast, names]);

  // The map: OpenStreetMap's for the land's box (with a kilometre round it), or a file chosen by hand.
  const [fileMap, setFileMap] = useState<{ key: string; name: string; map: EtchMap } | null>(null);
  const [again, setAgain] = useState(0);
  const g = ground.ground;
  const box = useMemo(() => {
    if (!g) return null;
    const k = g.relief.scale;
    return { sw: { e: g.relief.origin.e - 1000, n: g.relief.origin.n - 1000 }, width: g.relief.width / k + 2000, height: g.relief.height / k + 2000 };
  }, [g]);
  const fetched = useEtchMap(fileMap && fileMap.key === areaKey ? null : box, spec.buildings, again);
  const map = fileMap && fileMap.key === areaKey ? fileMap.map : fetched.status === "ready" ? fetched.map : null;

  // The island's highest and best-known hills (keyHills.ts): always named.
  const keyHills = useMemo(() => keyHillsOf(placeId), [placeId]);
  const made = useMemo((): { etch: Etch | null; error: string | null } => {
    if (!g || !grid) return { etch: null, error: ground.error };
    try {
      return { etch: makeEtch(g, later, map, grid, keyHills), error: null };
    } catch (e) {
      return { etch: null, error: e instanceof Error ? e.message : "This couldn't be drawn." };
    }
  }, [g, later, map, grid, ground.error, keyHills]);
  const etch = made.etch;

  const [outW, outH] = etch ? (etch.frame ? [etch.frame.w, etch.frame.h] : [etch.width, etch.height]) : [0, 0];
  const fits = !etch || (outW + 10 <= doc.bed[0] && outH + 10 <= doc.bed[1]) || (outH + 10 <= doc.bed[0] && outW + 10 <= doc.bed[1]);
  const allProblems = [...etchProblems(spec), ...(fits ? [] : ["That's bigger than the bed: make it smaller, or the frame narrower."])];

  const insert = () => {
    if (!etch) return;
    const s = useStore.getState();
    const taken = new Set(doc.items.map((it) => it.id));
    const freshId = () => {
      const id = newId(taken);
      taken.add(id);
      return id;
    };
    const laid = etchOnBed(etchItems(etch, spec, spec.name || placeName || "Island", freshId), doc.bed);
    const items = laid.items;
    s.addItems(items);
    close();
    s.requestFit();
    s.showToast(`Put the contour etch on the bed (${items.length} shapes): the lines are scored (line engraving) and the names ${spec.labelStyle === "score" ? "outlined" : "filled in"}. ${laid.turned ? " It's turned a quarter turn (north to the left) so it fits across the bed." : ""} Try the power on an offcut of the same ${surfaceOf(spec) === "wood" ? "wood" : "aluminium"} first.`, "success");
  };

  const toggleDropped = (id: string) =>
    setSpec((s) => {
      const d = new Set(s.dropped ?? []);
      if (d.has(id)) d.delete(id);
      else d.add(id);
      return { ...s, dropped: d.size ? [...d] : undefined };
    });

  // One or more files (several small exports stitched together), added to any already chosen for this area.
  // An island clicked in the preview: left out, or put back (never the last one on the board).
  const toggleIsland = (key: string, kept: number) =>
    setSpec((s) => {
      const d = new Set(s.leaveOut ?? []);
      if (d.has(key)) d.delete(key);
      else if (kept <= 1) {
        useStore.getState().showToast("That's the only island on the board, so it stays.", "info");
        return s;
      } else d.add(key);
      return { ...s, leaveOut: d.size ? [...d] : undefined };
    });
  const toggleName = (id: string) =>
    setSpec((s) => {
      const d = new Set(s.hiddenNames ?? []);
      if (d.has(id)) d.delete(id);
      else d.add(id);
      return { ...s, hiddenNames: d.size ? [...d] : undefined };
    });

  const moveName = (id: string, offset: [number, number] | null) => setSpec((s) => ({ ...s, movedNames: movedName(s.movedNames, id, offset) }));

  const readFiles = async (files: File[], add: boolean) => {
    const maps: EtchMap[] = [];
    const names: string[] = [];
    for (const file of files)
      try {
        maps.push(readEtchMap(await file.text()));
        names.push(file.name);
      } catch (e) {
        useStore.getState().showToast(`${file.name}: ${e instanceof Error ? e.message : "it couldn't be read."}`, "error");
      }
    if (!maps.length) return;
    const before = add && fileMap && fileMap.key === areaKey ? fileMap : null;
    const m = mergeMaps(before ? [before.map, ...maps] : maps);
    const name = before ? `${before.name}, ${names.join(", ")}` : names.join(", ");
    setFileMap({ key: areaKey, name, map: m });
    useStore.getState().showToast(`Using ${names.length === 1 ? names[0] : `${names.length} map files`}${before ? " as well" : ""}: ${mapSummary(m)}.`, "success");
  };

  const check = (k: Key, label: string, hint?: string) => (
    <label className="check-row" title={hint}>
      <input type="checkbox" checked={!!spec[k]} onChange={(e) => set(k, e.target.checked as never)} />
      {label}
    </label>
  );
  const choice = (k: Key, label: string, options: [number, string][], hint?: string) => (
    <label className="field" title={hint}>
      <span>{label}</span>
      <select value={String(spec[k])} aria-label={label} onChange={(e) => set(k, Number(e.target.value) as never)}>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  const n = (layer: keyof Etch["counts"]) => (etch?.counts[layer] ? ` (${etch.counts[layer]})` : "");

  const mapStatus = (() => {
    if (fileMap && fileMap.key === areaKey)
      return (
        <p className="small muted">
          Using the map file {fileMap.name}: {mapSummary(fileMap.map)}.{" "}
          <label className="text-button">
            Add more files…
            <input type="file" hidden multiple accept=".osm,.xml,application/xml,text/xml" aria-label="More OpenStreetMap files" onChange={(e) => {
              const f = [...(e.target.files ?? [])];
              e.target.value = "";
              if (f.length) void readFiles(f, true);
            }} />
          </label>{" "}
          <button type="button" className="text-button" onClick={() => setFileMap(null)}>
            Fetch it instead
          </button>
        </p>
      );
    if (fetched.status === "none") return fetched.message ? <p className="small muted">{fetched.message}</p> : null;
    if (fetched.status === "fetching")
      return (
        <p className="small muted" aria-live="polite">
          Getting the roads, paths, water and names from OpenStreetMap — {fetched.done} of {fetched.total} {fetched.total === 1 ? "piece" : "pieces"}… A big island can take a few minutes the first time; this browser keeps it, so next time it's quick.
        </p>
      );
    if (fetched.status === "failed")
      return (
        <p className="small muted">
          {fetched.message}{" "}
          <button type="button" className="text-button" onClick={() => setAgain((a) => a + 1)}>
            Try again
          </button>
        </p>
      );
    return (
      <p className="small muted">
        Map details from OpenStreetMap (© OpenStreetMap contributors): {mapSummary(fetched.map)}.{fetched.kept ? ` ${fetched.kept === fetched.tiles ? "Loaded from this browser." : `${fetched.kept} of ${fetched.tiles} pieces from this browser.`}` : " Kept in this browser for a month."}
        {fetched.failed ? (
          <>
            {" "}
            {fetched.failed} {fetched.failed === 1 ? "piece" : "pieces"} couldn't be fetched ({fetched.message}).{" "}
            <button type="button" className="text-button" onClick={() => setAgain((a) => a + 1)}>
              Try again
            </button>
          </>
        ) : null}
      </p>
    );
  })();

  return (
    <Modal title="Contour etch" onClose={close} width={1180}>
      <p className="small" style={{ marginTop: 0 }}>
        A real island etched into anodised aluminium or wood as a map: the coast, contour lines (every hundred metres thicker, with its height), and as much of the map as you like — roads, tracks, paths up the hills, railways, rivers and streams, lochs and reservoirs, woods, buildings, and the names of hills, towns, villages and lochs. Tick what you want; click any road, path, river, loch or wood in the preview to leave it off (and again to put it back).
      </p>
      <div className="trace-layout etch-layout">
        <div className="trace-preview etch-preview-box" aria-label="Preview of the contour etch">
          {etch ? <EtchPreview etch={etch} spec={later} fileName={spec.name || placeName || "Contour etch"} onToggleIsland={later.land === "biggest" ? undefined : toggleIsland} onToggle={toggleDropped} onToggleName={toggleName} onMoveName={moveName} /> : <p className="muted">{loading ? loadingNote : error ?? made.error ?? problem ?? (allProblems.length ? allProblems[0] : "Working it out…")}</p>}
        </div>
        <div className="trace-side etch-side">
          <PresetBar<EtchSpec>
            storageKey={ETCH_PRESETS_KEY}
            defaults={ETCH_DEFAULTS}
            optional={ETCH_OPTIONAL}
            suggested={spec.name || placeName || "Island"}
            current={() => ({ place: placeSettings, spec })}
            onLoad={(p) => {
              loadingPreset.current = true;
              setPlaceSettings(p.place);
              setSpec(p.spec);
              setNameFor(p.place.placeId);
              useStore.getState().showToast(`Using the preset “${p.name}”.`, "success");
            }}
            onToast={(t) => useStore.getState().showToast(t, "info")}
            ready={READY_ETCH_PRESETS}
          />
          {picker}
          {coastNote(etch?.coastFrom)}
          <label className="field">
            <span>Land kept</span>
            <select value={spec.land} onChange={(e) => set("land", e.target.value as EtchSpec["land"])} aria-label="Land kept">
              <option value="islands">Every island (not land running off the edge)</option>
              <option value="biggest">Only the biggest island</option>
              <option value="all">All the land</option>
            </select>
          </label>
          {spec.land !== "biggest" && (
            <Num label="Smallest island kept" value={spec.smallestIsland ?? LEAST_ISLET} onChange={(v) => set("smallestIsland", v)} unit="mm²" min={0} max={100} step={0.1} hint="Islands smaller than this on the plate are left off. Anodised aluminium shows tiny ones (0.3 mm² is an islet about half a millimetre across); wood needs bigger." />
          )}
          {spec.land !== "biggest" && etch && <IslandChoice islands={etch.islands} leaveOut={spec.leaveOut ?? NONE} onChange={(v) => set("leaveOut", v)} state={(x: ReliefIsland) => (x.why === "small" ? "too small at this size" : "on the board")} />}
          {mapStatus}
          <details className="etch-file">
            <summary className="small">Use a map file instead…</summary>
            <p className="small muted">
              On openstreetmap.org, zoom in until the scale bar shows 200 m (or at least 1 km), move to the area, press Export and save the .osm file it gives you — then choose it here. Export only takes small areas, so you can choose several files at once (or add more later) and they're joined together. Usually you don't need to: the map fetched for you already has everything OpenStreetMap holds, at full detail.
            </p>
            <input type="file" accept=".osm,.xml,application/xml,text/xml" aria-label="OpenStreetMap file" multiple onChange={(e) => {
                const f = [...(e.target.files ?? [])];
                e.target.value = "";
                if (f.length) void readFiles(f, false);
              }} />
          </details>

          <div className="field-label">What it's etched into</div>
          <div className="field-row">
            <label className="field" title="On anodised aluminium the laser takes the colour off in fine silver lines, so contours can come much closer together than on wood, where lines burn wider.">
              <span>Material</span>
              <select value={surfaceOf(spec)} aria-label="Material" onChange={(e) => set("surface", e.target.value as Surface)}>
                <option value="aluminium">{SURFACES.aluminium.name}</option>
                <option value="wood">{SURFACES.wood.name}</option>
              </select>
            </label>
            {surfaceOf(spec) === "aluminium" && (
              <div className="field">
                <span>Colour (for the preview)</span>
                <div className="anodised-swatches" role="radiogroup" aria-label="Anodised colour">
                  {ANODISED.map(([name, hex]) => (
                    <button
                      key={hex}
                      type="button"
                      role="radio"
                      aria-checked={(spec.anodised ?? ANODISED[0][1]) === hex}
                      aria-label={name}
                      title={name}
                      className="anodised-swatch"
                      style={{ backgroundColor: hex }}
                      onClick={() => set("anodised", hex)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="field-label">Size</div>
          <div className="field-row">
            <Num label="Island size" value={spec.size} onChange={(v) => set("size", v)} unit="mm" min={40} max={2000} hint="The island's longer side." />
            <Num label="Frame" value={spec.frame} onChange={(v) => set("frame", v)} unit="mm" min={0} max={60} hint="A scored border this far round it, with the name along the bottom (0: none)." />
          </div>
          {spec.frame > 0 && (
            <>
              <label className="field">
                <span>Name on the frame</span>
                <input type="text" value={spec.name} placeholder="None (left blank)" aria-label="Name on the frame" onChange={(e) => (setNameFor(placeId), set("name", e.target.value))} />
              </label>
              {check("scaleBar", "A scale bar along the top")}
            </>
          )}

          <div className="field-label">Coast and contours</div>
          {check("coast", "The coast's outline")}
          {spec.coast && choice("coastWeight", "Coast thickness", [[1, "1 line"], [2, "2 lines"], [3, "3 lines"], [4, "4 lines"]], "Thicker lines are etched as several lines side by side.")}
          {choice("interval", "A contour every", [[0, "No contours"], [5, "5 m"], [10, "10 m"], [20, "20 m"], [25, "25 m"], [50, "50 m"], [100, "100 m"]])}
          {spec.interval > 0 && (
            <>
              {choice("index", "Thicker every", [[0, "None thicker"], [50, "50 m"], [100, "100 m"], [200, "200 m"], [250, "250 m"], [500, "500 m"]])}
              {spec.index > 0 && choice("indexWeight", "Thick contours", [[2, "2 lines"], [3, "3 lines"], [4, "4 lines"]])}
              <label className="field" title="How finely the contours follow the ground. Finer shows every little knoll and gully, but takes longer to work out (several seconds for all of Scotland) and makes a bigger file.">
                <span>Contour detail</span>
                <select value={spec.detail ?? "usual"} aria-label="Contour detail" onChange={(e) => set("detail", e.target.value as EtchSpec["detail"])}>
                  <option value="usual">Usual</option>
                  <option value="fine">Fine</option>
                  <option value="finest">As fine as the heights allow</option>
                </select>
              </label>
              {spec.index > 0 && check("contourLabels", "Heights written along the thick contours")}
              <label className="field">
                <span>Smoothing</span>
                <input type="range" className="trace-slider" min={0} max={3} step={1} value={spec.smooth} aria-label="Smoothing" onChange={(e) => set("smooth", Number(e.target.value))} />
              </label>
            </>
          )}

          <div className="field-label">Roads{n("road")}</div>
          {ROAD_KEYS.map(([, k, label]) => (
            <span key={k}>{check(k, label)}</span>
          ))}
          <div className="field-label">Tracks and paths</div>
          {check("tracks", `Tracks (long dashes)${n("track")}`)}
          <label className="field">
            <span>Footpaths (short dashes){n("path")}</span>
            <select value={spec.paths} aria-label="Footpaths" onChange={(e) => set("paths", e.target.value as EtchSpec["paths"])}>
              <option value="none">None</option>
              <option value="hills">Only paths up the hills</option>
              <option value="all">Every footpath</option>
            </select>
          </label>
          {spec.paths === "hills" && <Num label="Counts as up a hill if it climbs" value={spec.hillClimb} onChange={(v) => set("hillClimb", v)} unit="m" min={10} max={1000} step={10} hint="Also any path on a walking route, graded as a mountain path, or reaching the higher ground." />}
          {check("rail", `Railways${n("rail")}`)}

          <div className="field-label">Water</div>
          {check("rivers", `Rivers${n("river")}`)}
          {check("canals", "Canals")}
          {check("streams", `Streams and burns${n("stream")}`)}
          {check("lochs", "Lochs and lakes")}
          {check("reservoirs", "Reservoirs")}
          {check("ponds", "Ponds and lochans")}
          {choice("waterHatch", "Water shading", [[0, "Outline only"], [0.5, "Lines 0.5 mm apart"], [0.8, "Lines 0.8 mm apart"], [1.2, "Lines 1.2 mm apart"]], "Fills lochs and reservoirs with fine lines so they stand out.")}

          <div className="field-label">Woods and buildings</div>
          {check("woods", `Woods' edges (dotted)${n("wood")}`)}
          {check("trees", "Little trees inside woods")}
          {check("buildings", `Buildings${n("building")}`, "Towns have thousands: they're fetched only when this is ticked.")}

          <div className="field-label">Names</div>
          {check("peakNames", "Hill names")}
          {check("peakHeights", "Hill heights")}
          <label className="field" title="The map's hills, or every one of Scotland's 282 Munros (they don't need the map: they're built in).">
            <span>Which hills</span>
            <select value={spec.hills ?? "map"} aria-label="Which hills" onChange={(e) => {
                const hills = e.target.value as EtchSpec["hills"];
                set("hills", hills);
                if (hills === "munros" && spec.markHalo === undefined) set("markHalo", USUAL_MARK_HALO);
              }}>
              <option value="map">The map's hills</option>
              <option value="munros">The Munros (all 282)</option>
            </select>
          </label>
          {check("summitMarks", "A triangle on each summit")}
          {spec.summitMarks && (
            <div className="field-row">
              <label className="field">
                <span>Triangles</span>
                <select value={spec.markStyle ?? "outline"} aria-label="Triangles" onChange={(e) => set("markStyle", e.target.value as EtchSpec["markStyle"])}>
                  <option value="outline">Outlined (scored)</option>
                  <option value="filled">Filled in (engraved)</option>
                </select>
              </label>
              <Num label="Triangle size" value={spec.markSize ?? MARK_SIZE} onChange={(v) => set("markSize", v)} unit="mm" min={0.6} max={10} step={0.1} />
              <Num label="Clear space round them" value={spec.markHalo ?? 0} onChange={(v) => set("markHalo", v)} unit="mm" min={0} max={MOST_MARK_HALO} step={0.1} hint="The contours, coast and map lines stop this far from each triangle, so the triangles stand out (0: lines run right up to them)." />
              {spec.markStyle === "filled" && <Num label="Gap where they overlap" value={spec.markGap ?? MARK_GAP} onChange={(v) => set("markGap", v)} unit="mm" min={0} max={2} step={0.05} hint="Triangles that overlap are kept apart by a strip of bare surface this wide, the higher hill on top (0: they run together)." />}
            </div>
          )}
          {check("towns", "Towns")}
          {check("villages", "Villages")}
          {check("hamlets", "Hamlets and farms")}
          {check("mainOnly", "Only the main hills and towns", "The highest hills and the well-known ones (Munros, Corbetts, Grahams, Marilyns, or with their own Wikipedia page), every town, and the biggest villages. Hamlets, farms and huts are left off.")}
          {check("waterNames", "Lochs and reservoirs")}
          {check("woodNames", "Woods")}
          {check("huts", "Bothies and huts")}
          <div className="field-row">
            <Num label="Name size" value={spec.labelSize} onChange={(v) => set("labelSize", v)} unit="mm" min={0.8} max={20} step={0.1} hint="Capital height of a village's name; towns are bigger, farms smaller." />
            <label className="field">
              <span>Font</span>
              <select value={spec.labelFont} aria-label="Font" onChange={(e) => set("labelFont", e.target.value as FontId)}>
                {LABEL_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {FONTS[f].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="segmented two" role="radiogroup" aria-label="Names are">
            {(
              [
                ["engrave", "Filled in", "Engraved solid: bold and easy to read."],
                ["score", "Outlined", "Only the letters' outlines, scored: much quicker, finer."],
              ] as const
            ).map(([k, label, hint]) => (
              <button key={k} type="button" role="radio" aria-checked={spec.labelStyle === k} className={spec.labelStyle === k ? "selected" : ""} title={hint} onClick={() => set("labelStyle", k)}>
                {label}
              </button>
            ))}
          </div>
          {check("knockout", "Keep lines clear of the names")}

          {etch && etch.pickedOff > 0 && (
            <p className="small">
              {etch.pickedOff} picked off by hand.{" "}
              <button type="button" className="text-button" onClick={() => setSpec((s) => ({ ...s, dropped: undefined, hiddenNames: undefined }))}>
                Put them all back
              </button>
            </p>
          )}
          {spec.movedNames && spec.movedNames.length > 0 && (
            <p className="small">
              {spec.movedNames.length} {spec.movedNames.length === 1 ? "name" : "names"} moved by hand.{" "}
              <button type="button" className="text-button" onClick={() => set("movedNames", undefined)}>
                Put them back where they were
              </button>
            </p>
          )}
          {etch && etch.namesLeftOut > 0 && (
            <p className="small muted">
              {etch.namesLeftOut} {etch.namesLeftOut === 1 ? "name has" : "names have"} no room without touching another — make the words smaller or the island bigger to fit more.
            </p>
          )}
          {etch?.warnings.map((w) => (
            <p key={w} className="dialog-hint attention">
              {w}
            </p>
          ))}
          {allProblems.map((p) => (
            <p key={p} className="dialog-hint attention">
              {p}
            </p>
          ))}
          <p className="muted small">Heights from the open Terrain Tiles on AWS (Mapzen: SRTM, EU-DEM, OS Terrain and other open data).</p>
        </div>
      </div>
      <div className="modal-actions">
        <button type="button" className="text-button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary-button" disabled={!etch || allProblems.length > 0} onClick={insert}>
          <Icons.Plus size={18} /> Put on the bed
        </button>
      </div>
    </Modal>
  );
}

/**
 * Anodised aluminium's look over its colour: a soft sheen across the plate (lighter at the top left, darker at the
 * bottom right) and fine brushed grain running across it.
 */
function MetalSheen({ box }: { box: number[] }) {
  // Grain lines at uneven spacings and strengths in a 2 mm tile, so it doesn't look ruled.
  const grain: [number, number][] = [
    [0.1, 0.08],
    [0.37, 0.05],
    [0.55, 0.1],
    [0.9, 0.04],
    [1.12, 0.07],
    [1.41, 0.05],
    [1.63, 0.09],
    [1.86, 0.04],
  ];
  return (
    <>
      <defs>
        <linearGradient id="etch-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity={0.22} />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity={0.04} />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity={0.1} />
          <stop offset="1" stopColor="#000000" stopOpacity={0.22} />
        </linearGradient>
        <pattern id="etch-grain" width={40} height={2} patternUnits="userSpaceOnUse">
          {grain.map(([y, o], i) => (
            <rect key={i} x={0} y={y} width={40} height={0.06} fill={i % 2 ? "#000000" : "#ffffff"} opacity={o} />
          ))}
        </pattern>
      </defs>
      <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="url(#etch-grain)" />
      <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="url(#etch-sheen)" />
    </>
  );
}

/** How wide each layer's lines come out on wood (mm); other surfaces scale these to their own line width. */
const STROKE: Partial<Record<EtchLine["layer"], number>> = { contour: 0.14, index: 0.14, coast: 0.16, hatch: 0.08, tree: 0.1, building: 0.1, wood: 0.12 };

/** The etch on its surface: lines as they'll come out (thick ones as wide as their lines), names, the frame. Scroll to zoom, drag to move, click a map line to leave it off. */
function EtchPreview({ etch, spec, fileName, onToggleIsland, onToggle, onToggleName, onMoveName }: { etch: Etch; spec: EtchSpec; fileName: string; onToggleIsland?: (key: string, kept: number) => void; onToggle: (id: string) => void; onToggleName: (id: string) => void; onMoveName: (id: string, offset: [number, number] | null) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<Orbit | null>(null);
  const [hover, setHover] = useState<{ id: string; name?: string; off?: boolean; name2?: boolean } | null>(null);
  // A name being dragged: how far (mm, board's way up) from where it was.
  const [nameDrag, setNameDragState] = useState<{ id: string; x: number; y: number; dx: number; dy: number; moved: boolean; from: [number, number]; home: [number, number] } | null>(null);
  const nameDragRef = useRef(nameDrag);
  const setNameDrag = (d: typeof nameDrag) => {
    nameDragRef.current = d;
    setNameDragState(d);
  };
  const frame = etch.frame;
  const content: [number, number, number, number] = frame ? [frame.x, -(frame.y + frame.h), frame.x + frame.w, -frame.y] : [0, -etch.height, etch.width, 0];
  // The view also takes in the islands left out by hand (shown faintly where they'd be), so they can be clicked back.
  const seen: [number, number, number, number] = [...content];
  for (const loop of etch.leftOut)
    for (const [x, y] of loop) {
      seen[0] = Math.min(seen[0], x);
      seen[2] = Math.max(seen[2], x);
      seen[1] = Math.min(seen[1], -y);
      seen[3] = Math.max(seen[3], -y);
    }
  const pad = Math.max(seen[2] - seen[0], seen[3] - seen[1]) * 0.03;
  const box: [number, number, number, number] = [seen[0] - pad, seen[1] - pad, seen[2] - seen[0] + 2 * pad, seen[3] - seen[1] + 2 * pad];
  const shown = view ?? fitted(ORBIT_START, seen, box);
  const [detail, setDetail] = useState(USUAL_PICTURE_DETAIL);
  const [saving, setSaving] = useState(false);
  /** The preview drawn again without its click boxes, hidden names or left-off lines, framed on the etch, as a JPG. */
  const savePicture = async () => {
    const svg = svgRef.current;
    if (!svg || saving) return;
    setSaving(true);
    try {
      const pb = pictureBox(content);
      const size = pictureSize(pb[2], pb[3], detail);
      const copy = svg.cloneNode(true) as SVGSVGElement;
      copy.querySelectorAll('[data-picture="skip"]').forEach((el) => el.remove());
      copy.querySelectorAll("[opacity]").forEach((el) => el.removeAttribute("opacity"));
      copy.removeAttribute("class");
      copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      copy.setAttribute("viewBox", pb.join(" "));
      copy.setAttribute("width", String(size.w));
      copy.setAttribute("height", String(size.h));
      copy.setAttribute("preserveAspectRatio", "none");
      // The surface reaches past the picture's edges whatever the view was.
      const bare = copy.querySelectorAll("rect");
      bare.forEach((r) => {
        if (r.parentNode === copy) {
          r.setAttribute("x", String(pb[0] - 1));
          r.setAttribute("y", String(pb[1] - 1));
          r.setAttribute("width", String(pb[2] + 2));
          r.setAttribute("height", String(pb[3] + 2));
        }
      });
      const text = new XMLSerializer().serializeToString(copy);
      const blob = await new Promise<Blob>((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
        img.onload = () => {
          URL.revokeObjectURL(url);
          const canvas = document.createElement("canvas");
          canvas.width = size.w;
          canvas.height = size.h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return reject(new Error("This browser couldn't make a picture that big."));
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, size.w, size.h);
          ctx.drawImage(img, 0, 0, size.w, size.h);
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("This browser couldn't make a picture that big — try less detail."))), "image/jpeg", 0.92);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("The picture couldn't be drawn."));
        };
        img.src = url;
      });
      downloadFile(blob, `${safeFileName(fileName, "Contour etch")}.jpg`, "image/jpeg");
      useStore.getState().showToast(`Saved a picture of the etch, ${size.w.toLocaleString()} × ${size.h.toLocaleString()} pixels.`);
    } catch (e) {
      useStore.getState().showToast(e instanceof Error ? e.message : "The picture couldn't be made.");
    } finally {
      setSaving(false);
    }
  };
  const vb = orbitViewBox(box, shown);
  const latest = useRef({ shown, box, vb });
  latest.current = { shown, box, vb };
  // A new island (or size) starts fitted.
  const sizeKey = `${Math.round(etch.width)}x${Math.round(etch.height)}:${etch.leftOut.length}`;
  useEffect(() => setView(null), [sizeKey]);

  const toDrawing = (x: number, y: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const [vx, vy, vw, vh] = latest.current.vb;
    const perPx = Math.max(vw / r.width, vh / r.height);
    const [ox, oy] = [vx + vw / 2 - (r.width / 2) * perPx, vy + vh / 2 - (r.height / 2) * perPx];
    return { at: [ox + (x - r.left) * perPx, oy + (y - r.top) * perPx] as [number, number], perPx };
  };
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toDrawing(e.clientX, e.clientY);
      if (p) setView(zoomedAt(latest.current.shown, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), p.at, latest.current.box));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !e.buttons) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
    d.moved = true;
    const p = toDrawing(e.clientX, e.clientY);
    if (p) setView(pannedBy(latest.current.shown, dx, dy, p.perPx));
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
  };
  const onUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };
  // An island under the pointer (not on a line or a name), to click it out or back in.
  const kept = etch.islands.filter((x) => x.kept).length;
  const islandUnder = (e: { clientX: number; clientY: number; target: EventTarget }) => {
    if (!onToggleIsland || (e.target as Element).closest?.("[data-hit]")) return null;
    const p = toDrawing(e.clientX, e.clientY);
    if (!p) return null;
    const key = islandAt(etch.islandGrid, etch.origin, etch.scale, p.at[0], -p.at[1], 6 * p.perPx);
    const info = key ? etch.islands.find((x) => x.key === key) : undefined;
    return key && info ? { key, info } : null;
  };
  const [overIsland, setOverIsland] = useState<{ key: string; label: string; out: boolean } | null>(null);
  const main = etch.islands.find((x) => x.main);
  const hoverIsland = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.buttons) return;
    const u = islandUnder(e);
    const next = u ? { key: u.key, label: islandLabel(u.info, main), out: !u.info.kept } : null;
    if (next?.key !== overIsland?.key || next?.out !== overIsland?.out) setOverIsland(next);
  };
  const clickIsland = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (drag.current?.moved) return;
    const u = islandUnder(e);
    if (u && u.info.why !== "small") onToggleIsland?.(u.key, kept);
  };

  // The surface's colours and line widths.
  const surface = SURFACES[surfaceOf(spec)];
  const BARE = surfaceOf(spec) === "aluminium" ? (spec.anodised ?? ANODISED[0][1]) : surface.bare;
  const BURN = surface.mark;
  const thin = surface.line / SURFACES.wood.line;
  const metal = surfaceOf(spec) === "aluminium";
  // Lines by kind (drawn once each), the map's own pickable on top.
  const paths = useMemo(() => {
    const out: { d: string; w: number; dash?: string; id?: string; name?: string; off?: true }[] = [];
    for (const l of [...etch.lines, ...etch.pickedOffLines.map((x) => ({ ...x, off: true as const }))]) {
      const pts = l.pts.map((p) => `${p[0].toFixed(2)},${(-p[1]).toFixed(2)}`).join("L");
      const w = (STROKE[l.layer] ?? 0.12) * thin + (l.weight - 1) * surface.gap;
      out.push({ d: `M${pts}${l.closed ? "Z" : ""}`, w, ...(l.dash ? { dash: `${l.dash[0]} ${l.dash[1]}` } : {}), ...(l.id ? { id: l.id, name: l.name } : {}), ...("off" in l ? { off: true as const } : {}) });
    }
    return out;
  }, [etch, thin, surface.gap]);
  // Filled summit triangles.
  const markFill = useMemo(() => (etch.markFill.length ? etch.markFill.map((r) => `M${r.map((p) => `${p[0].toFixed(2)},${(-p[1]).toFixed(2)}`).join("L")}Z`).join("") : null), [etch]);
  // Every name, shown or hidden (greyed), with a box round it to click.
  const words = useMemo(
    () =>
      [...etch.labels.map((t) => ({ t, off: false })), ...etch.hiddenLabels.map((t) => ({ t, off: true }))].map(({ t, off }, i) => {
        const r = (t.angle * Math.PI) / 180;
        const half = textWidth(t) / 2 + t.size * 0.2;
        const [lo, hi] = [-t.size * 0.3, t.size * 1.25];
        const corner = (x: number, y: number) => `${(t.at[0] + x * Math.cos(r) - y * Math.sin(r)).toFixed(2)},${(t.at[1] + x * Math.sin(r) + y * Math.cos(r)).toFixed(2)}`;
        return {
          d: itemPathData({ ...makeText(`t${i}`, t.at[0], t.at[1], t.text, t.size), align: "centre", font: t.font, angle: t.angle }),
          hit: `M${corner(-half, lo)}L${corner(half, lo)}L${corner(half, hi)}L${corner(-half, hi)}Z`,
          id: t.id,
          text: t.text,
          at: t.at,
          home: t.home ?? t.at,
          moved: !!t.moved,
          off,
          // Keyed by the name, so the box being dragged stays the same one when the etch is worked out again.
          key: t.id ?? `n${i}`,
        };
      }),
    [etch],
  );
  const frameItems = useMemo(() => {
    if (!frame) return [];
    let k = 0;
    return etchItems({ ...etch, lines: [], labels: [], markFill: [] }, spec, "x", () => `f${k++}`, [frame.x, frame.y]).map((it) => ({ d: itemPathData(it), text: it.kind === "text" }));
  }, [etch, frame, spec]);
  void lineOutlines;
  return (
    <div className="etch-preview-wrap">
      <svg
        ref={svgRef}
        viewBox={vb.join(" ")}
        preserveAspectRatio="xMidYMid meet"
        className="etch-preview"
        onPointerDown={onDown}
        onPointerMove={(e) => {
          onMove(e);
          hoverIsland(e);
        }}
        onPointerLeave={() => setOverIsland(null)}
        onClick={clickIsland}
        style={overIsland ? { cursor: "pointer" } : undefined}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => setView(null)}
      >
        <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill={BARE} />
        {metal && <MetalSheen box={box} />}
        {etch.leftOut.length > 0 && (
          <path data-picture="skip" d={etch.leftOut.map((l) => `M${l.map((p) => `${p[0].toFixed(2)},${(-p[1]).toFixed(2)}`).join("L")}Z`).join("")} fill={BURN} fillOpacity={0.12} stroke={BURN} strokeOpacity={0.5} strokeWidth={0.25} strokeDasharray="1 0.8" fillRule="evenodd" pointerEvents="none" />
        )}
        <g fill="none" stroke={BURN} strokeLinecap="round" strokeLinejoin="round">
          {paths.map((p, i) => (
            <path key={i} d={p.d} data-picture={p.off ? "skip" : undefined} strokeWidth={p.off ? 0.12 : p.w} stroke={p.off ? PICKED_OFF : undefined} strokeDasharray={p.off ? "0.6 0.6" : p.dash} opacity={hover && p.id === hover.id ? 0.5 : p.off ? 0.8 : 1} />
          ))}
        </g>
        {markFill && <path d={markFill} fill={BURN} fillRule="evenodd" />}
        <g transform="scale(1 -1)" fill={spec.labelStyle === "score" ? "none" : BURN} stroke={spec.labelStyle === "score" ? BURN : "none"} strokeWidth={0.06}>
          {words.map((w) => (
            <path key={w.key} d={w.d} data-picture={w.off ? "skip" : undefined} fillRule="evenodd" transform={nameDrag && nameDrag.id === w.id ? `translate(${nameDrag.dx} ${nameDrag.dy})` : undefined} {...(w.off ? { fill: spec.labelStyle === "score" ? "none" : HIDDEN_NAME, stroke: spec.labelStyle === "score" ? HIDDEN_NAME : "none" } : {})} opacity={hover && hover.id === w.id ? 0.5 : 1} />
          ))}
          {frameItems.map((f, i) => (
            <path key={i} d={f.d} fill={f.text ? BURN : "none"} stroke={f.text ? "none" : BURN} strokeWidth={0.15} fillRule="evenodd" />
          ))}
        </g>
        {/* Wide see-through strokes over the map's lines, to click. */}
        <g data-picture="skip" data-hit fill="none" stroke="transparent" style={{ cursor: "pointer" }}>
          {paths.map((p, i) =>
            p.id ? (
              <path
                key={i}
                d={p.d}
                strokeWidth={Math.max(1.2, 6 * (vb[2] / 800))}
                pointerEvents="stroke"
                onPointerEnter={() => setHover({ id: p.id!, name: p.name, off: p.off })}
                onPointerLeave={() => setHover(null)}
                onClick={() => !drag.current?.moved && onToggle(p.id!)}
              >
                <title>{`${p.name ?? "Unnamed"} — click to ${p.off ? "put it back" : "leave it off"}`}</title>
              </path>
            ) : null,
          )}
        </g>
        {/* A see-through box over each name, to drag it, or click it off or back on — on top of the lines, so a name over a path is still easy to grab. */}
        <g data-picture="skip" data-hit transform="scale(1 -1)" fill="transparent" style={{ cursor: "pointer" }}>
          {words.map((w) =>
            w.id ? (
              <path
                key={w.key}
                d={w.hit}
                pointerEvents="fill"
                transform={nameDrag && nameDrag.id === w.id ? `translate(${nameDrag.dx} ${nameDrag.dy})` : undefined}
                style={{ cursor: nameDrag ? "grabbing" : "grab" }}
                onPointerEnter={() => setHover({ id: w.id!, name: w.text, off: w.off, name2: true })}
                onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => {
                  // A name is dragged to move it, or clicked to hide it — never pans the view.
                  e.stopPropagation();
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setNameDrag({ id: w.id!, x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false, from: w.at, home: w.home });
                }}
                onPointerMove={(e) => {
                  const d = nameDragRef.current;
                  if (!d) return;
                  const p = toDrawing(e.clientX, e.clientY);
                  if (!p) return;
                  const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4;
                  setNameDrag({ ...d, moved, dx: moved ? (e.clientX - d.x) * p.perPx : 0, dy: moved ? -(e.clientY - d.y) * p.perPx : 0 });
                }}
                onPointerUp={() => {
                  const d = nameDragRef.current;
                  setNameDrag(null);
                  if (!d) return;
                  if (!d.moved) onToggleName(d.id);
                  else onMoveName(d.id, [d.from[0] + d.dx - d.home[0], d.from[1] + d.dy - d.home[1]]);
                }}
                onPointerCancel={() => setNameDrag(null)}
                onDoubleClick={(e) => {
                  // Double-click a moved name: back where it usually goes.
                  e.stopPropagation();
                  if (w.moved) onMoveName(w.id!, null);
                }}
              >
                <title>{`${w.text} — drag to move it, click to ${w.off ? "put it back" : "hide it"}${w.moved ? ", double-click to put it back where it was" : ""}`}</title>
              </path>
            ) : null,
          )}
        </g>
      </svg>
      <div className="etch-picture-row">
        <button type="button" className="text-button" disabled={saving} onClick={savePicture} title="A picture of the etch as it looks here — the metal (or wood), the lines, the summit marks and the names — without the names you've hidden or the lines you've left off.">
          {saving ? "Making the picture…" : "Save as picture (JPG)"}
        </button>
        <select aria-label="Picture detail" value={detail} onChange={(e) => setDetail(Number(e.target.value))}>
          {PICTURE_DETAIL.map((d) => (
            <option key={d.pxPerMm} value={d.pxPerMm}>
              {d.label}
            </option>
          ))}
        </select>
        <span className="small muted">{(() => {
          const pb = pictureBox(content);
          const ps = pictureSize(pb[2], pb[3], detail);
          return `${ps.w.toLocaleString()} × ${ps.h.toLocaleString()} pixels${ps.shrunk ? " (as big as a browser can draw)" : ""}`;
        })()}</span>
      </div>
      <div className="small muted etch-preview-help">
        {overIsland && !hover ? `${overIsland.label}: click to ${overIsland.out ? "put it back on the board" : "leave it off"} — the rest grows to fill the board.` : hover ? (hover.name2 ? `${hover.name}: drag to move it, click to ${hover.off ? "put it back" : "hide it"}.` : `${hover.name ?? "Unnamed"}: click to ${hover.off ? "put it back" : "leave it off"}.`) : `Scroll to zoom, drag to move, double-click to see it all. Click a road, path, river, loch or wood to leave it off (shown faint red), or a name to hide it (shown grey); click again to put it back. Drag a name to move it.${onToggleIsland ? " Click an island's land to leave it off (shown faint) — the rest grows to fill the board." : ""}`}
        {view && (
          <button type="button" className="text-button" onClick={() => setView(null)}>
            See it all
          </button>
        )}
      </div>
    </div>
  );
}
