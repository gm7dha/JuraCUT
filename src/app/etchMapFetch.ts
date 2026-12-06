/**
 * Contour etch's map from OpenStreetMap: the tiles covering the land (etchMap.ts `mapTiles`), each taken from this
 * browser's keep (mapKeep.ts) or fetched — two at a time — and kept, then put together. Or a map file chosen by hand.
 */
import { useEffect, useState } from "react";
import { EtchMapError, etchQuery, mapTiles, mergeMaps, NO_MAP, readEtchMap, type EtchMap } from "../terrain/etchMap";
import type { GridPoint } from "../terrain/osGrid";
import { askOverpass } from "../terrain/overpass";
import { browserAsk } from "./islandPlace";
import { keepTile, keptTiles } from "./mapKeep";

/** Maps for the smoke test (any area gets the first). */
export const pretendMaps = new Map<string, EtchMap>();

/** Tiles fetched this session (also kept in the browser for a month). */
const tilesNow = new Map<string, EtchMap>();

export type EtchMapState =
  | { status: "none"; message: string }
  | { status: "fetching"; done: number; total: number; kept: number }
  | { status: "ready"; map: EtchMap; tiles: number; kept: number; failed: number; message?: string }
  | { status: "failed"; message: string };

const readMaybe = (text: string): EtchMap => (text ? readEtchMap(text) : NO_MAP);

/** The map for a box of the OS grid (null: nothing to fetch yet). `again` (a number) asks for failed tiles once more. */
export function useEtchMap(box: { sw: GridPoint; width: number; height: number } | null, buildings: boolean, again: number): EtchMapState {
  const [state, setState] = useState<EtchMapState>({ status: "none", message: "" });
  const key = box ? `${Math.round(box.sw.e)},${Math.round(box.sw.n)},${Math.round(box.width)},${Math.round(box.height)}|${buildings}` : "";
  useEffect(() => {
    if (!box) {
      setState({ status: "none", message: "" });
      return;
    }
    const pretend = [...pretendMaps.values()][0];
    if (pretend) {
      setState({ status: "ready", map: pretend, tiles: 1, kept: 0, failed: 0 });
      return;
    }
    const tiles = mapTiles(box.sw, box.width, box.height);
    if (!tiles) {
      setState({ status: "none", message: "This area is too big to fetch every road, path and name for (it would take too long) — choose an island, or a smaller area, or use a map file." });
      return;
    }
    const stop = new AbortController();
    let live = true;
    (async () => {
      // "v4": tiles kept by older versions (some empty, or without what makes a hill or town well known) are fetched again.
      const tileKey = (k: string) => `v4:${k}${buildings ? "|b" : ""}`;
      const have = new Map<string, EtchMap>();
      for (const t of tiles) {
        const m = tilesNow.get(tileKey(t.key));
        if (m) have.set(t.key, m);
      }
      const kept = await keptTiles(tiles.filter((t) => !have.has(t.key)).map((t) => tileKey(t.key)));
      for (const t of tiles) {
        const m = kept.get(tileKey(t.key));
        if (m) {
          have.set(t.key, m);
          tilesNow.set(tileKey(t.key), m);
        }
      }
      const keptCount = have.size;
      const todo = tiles.filter((t) => !have.has(t.key));
      let failed = 0;
      let lastError = "";
      if (live) setState({ status: "fetching", done: have.size, total: tiles.length, kept: keptCount });
      // Two at a time: the map service turns away more.
      let next = 0;
      const worker = async () => {
        while (next < todo.length && live) {
          const t = todo[next++];
          try {
            const m = await askOverpass(etchQuery(t.sw, t.width, t.height, buildings), "map details", browserAsk(stop.signal, () => {}), readMaybe);
            have.set(t.key, m);
            tilesNow.set(tileKey(t.key), m);
            // Only tiles with something in them are kept: an empty one (open sea) is quick to ask for again.
            if (m.nodes > 0) void keepTile(tileKey(t.key), m);
          } catch (e) {
            failed++;
            lastError = e instanceof EtchMapError || e instanceof Error ? e.message : "The map couldn't be fetched.";
          }
          if (live) setState({ status: "fetching", done: have.size + failed, total: tiles.length, kept: keptCount });
        }
      };
      await Promise.all([worker(), worker()]);
      if (!live) return;
      if (!have.size) setState({ status: "failed", message: lastError || "The map couldn't be fetched." });
      else setState({ status: "ready", map: mergeMaps(tiles.map((t) => have.get(t.key)).filter((m): m is EtchMap => !!m)), tiles: tiles.length, kept: keptCount, failed, ...(failed ? { message: lastError } : {}) });
    })();
    return () => {
      live = false;
      stop.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again]);
  return state;
}
