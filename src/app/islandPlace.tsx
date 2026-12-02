/**
 * What the island windows (Island relief, Island in slices) share: choosing an island from the list or any area of Great
 * Britain by grid reference, fetching its heights (kept for the session), and the number box they use.
 */
import { useEffect, useMemo, useState } from "react";

import { areaProblem, readHeights, zoomFor, type HeightGrid } from "../terrain/elevation";
import { ISLANDS } from "../terrain/islands";
import { parseGridRef } from "../terrain/osGrid";
import type { ReliefArea } from "../terrain/relief";
import { loadTerrainTile } from "./terrainTiles";

/** Heights already fetched this session, by area. */
const heightsKept = new Map<string, HeightGrid>();
/** For the smoke test: heights given straight in (`?smoke`), so it needs no network. */
export const pretendHeights = new Map<string, HeightGrid>();

const CUSTOM = "custom";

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
    const spacing = Math.max(10, Math.max(area.width, area.height) / 1000);
    readHeights(loadTerrainTile, area.sw, area.width, area.height, spacing, zoom)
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
  return { placeId, area, areaKey, problem, placeName, grid, loading, error, picker };
}
