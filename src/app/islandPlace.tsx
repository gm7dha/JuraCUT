/**
 * What the island windows (Island relief, Island in slices) share: choosing an island from the list or any area of Great
 * Britain by grid reference, fetching its heights (kept for the session), and the number box they use.
 */
import { useEffect, useMemo, useState } from "react";
import type { PresetPlace } from "../model/presets";

import { coastBox, coastOnGrid, coastQuery, coastWaitMs } from "../terrain/coastline";
import { areaProblem, fullDetail, readHeights, zoomFor, type HeightGrid } from "../terrain/elevation";
import { ISLANDS } from "../terrain/islands";
import { latLonToGrid, parseGridRef } from "../terrain/osGrid";
import type { ReliefArea } from "../terrain/relief";
import { islandNamesQuery, readIslandNames } from "../terrain/coastOsm";
import type { NamedPoint } from "../terrain/islandList";
import { askOverpass, type OverpassAsk } from "../terrain/overpass";
import { coastTiles, coastTolerance, fetchCoastTiles, needsTiles, readCoastWays, TILE_ATTEMPTS, TILE_LANES, TILE_RETRY_MS, TILE_SERVERS, TILE_WAIT_MS, tileKeepBox, tileQuery } from "../terrain/coastTiles";
import { keepCoast, keptCoast } from "./coastKeep";
import { loadTerrainTile } from "./terrainTiles";

/** Heights already fetched this session, by area. */
const heightsKept = new Map<string, HeightGrid>();
/** For the smoke test: heights given straight in (`?smoke`), so it needs no network. */
export const pretendHeights = new Map<string, HeightGrid>();
/** …and, with them, a pretend coastline (OS grid m, land on the left), by island id. */
export const pretendCoasts = new Map<string, [number, number][][]>();

const CUSTOM = "custom";

type XY = [number, number];
/** Island and hill names fetched this session, by area. */
const namesKept = new Map<string, NamedPoint[]>();
const NO_NAMES: NamedPoint[] = [];

/** Coastlines fetched this session, by area ([] = none there). */
const coastsKept = new Map<string, XY[][]>();

/** The coastline of the area loaded: being fetched, fetched (null = none there), or not to be had. */
export type CoastState = { key: string; status: "fetching"; since: number; wait: number; attempt?: number; pieces?: [number, number] } | { key: string; status: "ready"; lines: XY[][] | null } | { key: string; status: "failed"; message: string };

/** Asking OpenStreetMap's map service from the browser (overpass.ts): every server at once, tried again when busy. */
export const browserAsk = (signal: AbortSignal, retrying: (attempt: number) => void): OverpassAsk => ({
  fetch: (url, init) => fetch(url, init),
  sleep: (ms) =>
    new Promise<void>((done) => {
      const t = setTimeout(done, ms);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(t);
          done();
        },
        { once: true },
      );
    }),
  signal,
  retrying,
});

export function Num({ label, value, onChange, unit, min, max, step = 1, hint }: { label: string; value: number; onChange: (v: number) => void; unit?: string; min: number; max: number; step?: number; hint?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const apply = (t: string) => {
    const v = Number(t);
    if (t.trim() !== "" && Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
    else setText(String(value));
  };
  return (
    <label className="field" title={hint}>
      <span>{label}</span>
      <span className="field-input">
        <input type="number" min={min} max={max} step={step} value={text} aria-label={label} onChange={(e) => setText(e.target.value)} onBlur={(e) => apply(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply((e.target as HTMLInputElement).value)} />
        {unit && <span className="unit">{unit}</span>}
      </span>
    </label>
  );
}

/** The island chosen and its heights, fetched when it changes; `picker` is its part of the window. */
export function useIslandPlace() {
  const [placeId, setPlaceId] = useState("arran");
  const [ref, setRef] = useState("NR 950 400");
  const [kmWide, setKmWide] = useState(20);
  const [kmTall, setKmTall] = useState(20);
  const [grid, setGrid] = useState<HeightGrid | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const place = ISLANDS.find((p) => p.id === placeId);
  const area: ReliefArea | null = useMemo(() => {
    if (place) return { sw: place.sw, width: place.width, height: place.height, only: place.only };
    const c = parseGridRef(ref);
    if (!c) return null;
    const width = Math.round(kmWide * 1000);
    const height = Math.round(kmTall * 1000);
    return { sw: { e: Math.round(c.e - width / 2), n: Math.round(c.n - height / 2) }, width, height };
  }, [place, ref, kmWide, kmTall]);
  const areaKey = area ? `${area.sw.e},${area.sw.n},${area.width},${area.height}` : "";
  const zoom = area ? zoomFor(area.sw, area.width, area.height) : 0;
  const [heightsDone, setHeightsDone] = useState<[number, number]>([0, 0]);
  const problem = area ? areaProblem(area.sw, area.width, area.height, 1300000, zoom) : "That isn't a grid reference I can read — try one like NR 950 400.";
  const placeName = place?.name ?? "";

  // Fetch the heights when the area changes (kept for the session).
  useEffect(() => {
    setError(null);
    if (!area || problem) {
      setGrid(null);
      return;
    }
    const kept = pretendHeights.get(placeId) ?? heightsKept.get(areaKey);
    if (kept) {
      setGrid(kept);
      return;
    }
    let live = true;
    setGrid(null);
    setLoading(true);
    // Every height the data has (≈ 21 m apart, the finest the height tiles go in Britain), or for big areas as fine as
    // the area's size sensibly allows — fullDetail picks the spacing and the tiles' zoom to match.
    const full = fullDetail(area.sw, area.width, area.height);
    setHeightsDone([0, full.tiles]);
    readHeights(loadTerrainTile, area.sw, area.width, area.height, full.spacing, full.zoom, { atOnce: 8, progress: (d, t) => live && setHeightsDone([d, t]) })
      .then((g) => {
        heightsKept.set(areaKey, g);
        if (live) setGrid(g);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "The heights couldn't be read."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, problem]);

  // OpenStreetMap's coastline round the area (fetched once per area; kept in this browser for a month): it, not the
  // heights, says exactly where the sea is.
  const [coastState, setCoastState] = useState<CoastState | null>(null);
  const [coastTry, setCoastTry] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!area || problem) {
      setCoastState(null);
      return;
    }
    const key = areaKey;
    if (pretendHeights.has(placeId)) {
      setCoastState({ key, status: "ready", lines: pretendCoasts.get(placeId) ?? null });
      return;
    }
    const cached = coastsKept.get(key);
    if (cached) {
      setCoastState({ key, status: "ready", lines: cached.length ? cached : null });
      return;
    }
    const { sw, width, height } = area;
    // Too big for one request (all of Scotland): fetched in pieces, a few at a time, and stitched together (as JuraCAD's
    // Island puzzle does; the pieces are kept in this browser, so they're quick next time).
    if (needsTiles(width, height)) {
      const since = Date.now();
      const tol = coastTolerance(width, height);
      setCoastState({ key, status: "fetching", since, wait: 0, pieces: [0, coastTiles(sw, width, height).length] });
      let gone = false;
      const stop = new AbortController();
      (async () => {
        try {
          const lines = await fetchCoastTiles(sw, width, height, {
            kept: (t) => keptCoast(tileKeepBox(t, tol), stop.signal),
            keep: (t, l) => void keepCoast(tileKeepBox(t, tol), l),
            fetch: async (t) => {
              const one = new AbortController();
              const timer = setTimeout(() => one.abort(), TILE_WAIT_MS);
              const off = () => one.abort();
              stop.signal.addEventListener("abort", off);
              try {
                return await askOverpass(tileQuery(t), "coastline", { ...browserAsk(one.signal, () => {}), lanes: TILE_LANES, servers: TILE_SERVERS, attempts: TILE_ATTEMPTS, retryWait: TILE_RETRY_MS }, readCoastWays);
              } finally {
                clearTimeout(timer);
                stop.signal.removeEventListener("abort", off);
              }
            },
            progress: (done, all) => !gone && setCoastState({ key, status: "fetching", since, wait: 0, pieces: [done, all] }),
            signal: stop.signal,
            sleep: browserAsk(stop.signal, () => {}).sleep,
          });
          coastsKept.set(key, lines);
          if (!gone) setCoastState({ key, status: "ready", lines: lines.length ? lines : null });
        } catch (e) {
          if (!gone) setCoastState({ key, status: "failed", message: e instanceof Error ? e.message : String(e) });
        }
      })();
      return () => {
        gone = true;
        stop.abort();
      };
    }
    const query = coastQuery(sw, width, height);
    if (!query) {
      setCoastState({ key, status: "ready", lines: null });
      return;
    }
    const wait = coastWaitMs(width, height);
    const since = Date.now();
    setCoastState({ key, status: "fetching", since, wait });
    let gone = false;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), wait);
    const box = coastBox(sw, width, height) ?? key;
    (async () => {
      try {
        const kept = await keptCoast(box, stop.signal);
        if (gone) return;
        // An empty coastline kept by an older JuraCUT (a server's error page read as "none") is fetched again.
        if (kept && kept.length) {
          coastsKept.set(key, kept);
          setCoastState({ key, status: "ready", lines: kept.length ? kept : null });
          return;
        }
        const data = await askOverpass(query, "coastline", browserAsk(stop.signal, (attempt) => !gone && setCoastState({ key, status: "fetching", since, wait, attempt })));
        const lines = data.coastline?.length ? coastOnGrid(data.coastline) : [];
        coastsKept.set(key, lines);
        if (lines.length) void keepCoast(box, lines);
        if (!gone) setCoastState({ key, status: "ready", lines: lines.length ? lines : null });
      } catch (e) {
        if (!gone) setCoastState({ key, status: "failed", message: e instanceof Error ? e.message : String(e) });
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
      stop.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, problem, coastTry]);
  // The names of islands and hill tops round the area (small and quick; without them, islands are named by where they lie).
  const [names, setNames] = useState<{ key: string; list: NamedPoint[] } | null>(null);
  useEffect(() => {
    if (!area || problem || pretendHeights.has(placeId)) return;
    const key = areaKey;
    const kept = namesKept.get(key);
    if (kept) {
      setNames({ key, list: kept });
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 45000);
    askOverpass(islandNamesQuery(area.sw, area.width, area.height), "island names", browserAsk(stop.signal, () => {}), readIslandNames)
      .then((found) => {
        const list = found.map((p): NamedPoint => {
          const g = latLonToGrid(p.at);
          return { name: p.name, e: g.e, n: g.n, place: p.place, ...(p.ele !== undefined ? { ele: p.ele } : {}) };
        });
        namesKept.set(key, list);
        if (!stop.signal.aborted) setNames({ key, list });
      })
      .catch(() => {
        // Without names the islands are listed by where they lie: nothing to say.
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, problem]);
  const placeNames = names && names.key === areaKey ? names.list : NO_NAMES;

  const fetchingCoast = coastState?.status === "fetching";
  useEffect(() => {
    if (!fetchingCoast) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [fetchingCoast]);
  const current = coastState && coastState.key === areaKey ? coastState : null;
  const coast = current?.status === "ready" ? current.lines : null;
  /** A line under the preview saying where the coast comes from, given what the design used (`from`). */
  const coastNote = (from: "map" | "heights" | undefined) => {
    if (!current) return null;
    if (current.status === "fetching") {
      const s = Math.round((now - current.since) / 1000);
      if (current.pieces)
        return (
          <p className="small muted">
            Getting the real coastline from OpenStreetMap in pieces — {current.pieces[0]} of {current.pieces[1]} ({s} s)… A big area like this takes several minutes the first time (two pieces at a time, so the map service isn't swamped); this browser keeps each piece, so next time it's quick, and if it stops, Try again carries on where it left off. Until it's all here, the coast is traced from the heights.
          </p>
        );
      return <p className="small muted">Getting the real coastline from OpenStreetMap ({s} s)… Until it comes, the coast is traced from the heights, so it's rounder than the real thing.{s >= 10 ? ` A big island's coast can take a minute or two; once it's here this browser keeps it for next time.` : ""}</p>;
    }
    if (current.status === "failed")
      return (
        <p className="small muted">
          {current.message} The coast is traced from the heights for now, so it's rounder than the real thing.{" "}
          <button type="button" className="text-button" onClick={() => setCoastTry((n) => n + 1)}>
            Try again
          </button>
        </p>
      );
    if (!current.lines) return <p className="small muted">No coastline here on OpenStreetMap, so the heights decide where the sea is.</p>;
    if (from === "map") return <p className="small muted">Coastline from OpenStreetMap (© OpenStreetMap contributors).</p>;
    return null;
  };

  const picker = (
    <>
          <label className="field">
            <span>Island</span>
            <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} aria-label="Island">
              {ISLANDS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value={CUSTOM}>Another place (grid reference)…</option>
            </select>
          </label>
          {placeId === CUSTOM && (
            <>
              <label className="field">
                <span>Middle (OS grid reference)</span>
                <input type="text" value={ref} spellCheck={false} aria-label="Middle (OS grid reference)" onChange={(e) => setRef(e.target.value)} />
              </label>
              <div className="field-row">
                <Num label="Width" value={kmWide} onChange={setKmWide} unit="km" min={0.5} max={1300} step={0.5} />
                <Num label="Height" value={kmTall} onChange={setKmTall} unit="km" min={0.5} max={1300} step={0.5} />
              </div>
            </>
          )}
    </>
  );
  /** The place as a preset keeps it, and putting a preset's place back. */
  const placeSettings: PresetPlace = { placeId, ref, kmWide, kmTall };
  const setPlaceSettings = (p: PresetPlace) => {
    setPlaceId(p.placeId === CUSTOM || ISLANDS.some((q) => q.id === p.placeId) ? p.placeId : "arran");
    if (p.ref) setRef(p.ref);
    setKmWide(p.kmWide);
    setKmTall(p.kmTall);
  };
  // What the window says while the heights come in.
  const loadingNote = heightsDone[1] > 1 ? `Fetching the heights in full detail — ${heightsDone[0]} of ${heightsDone[1]} pieces…` : "Fetching the heights…";
  return { placeId, area, areaKey, problem, placeName, grid, loading, loadingNote, error, picker, coast, coastNote, names: placeNames, placeSettings, setPlaceSettings };
}
