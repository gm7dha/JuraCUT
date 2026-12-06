/**
 * Contour etch's map tiles kept in this browser (IndexedDB) for a month, so an island's roads, paths and names are
 * fetched from OpenStreetMap only once and load at once next time. Everything here may fail (private windows, storage
 * off or full): it then quietly keeps nothing. Packing is in src/terrain/etchMap.ts.
 */
import { MAP_KEEP_DAYS, packMap, unpackMap, type EtchMap } from "../terrain/etchMap";

const DB = "juracut.etchMaps";
const STORE = "tiles";
const LOOK_MS = 2500;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      if (typeof indexedDB === "undefined") return done(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        try {
          req.result.createObjectStore(STORE);
        } catch {
          // Already there.
        }
      };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
}

/** The tiles kept for these keys (missing ones left out), looked for at most LOOK_MS. */
export function keptTiles(keys: string[]): Promise<Map<string, EtchMap>> {
  return new Promise((done) => {
    let over = false;
    const finish = (v: Map<string, EtchMap>) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      done(v);
    };
    const timer = setTimeout(() => finish(new Map()), LOOK_MS);
    lookUp(keys).then(finish, () => finish(new Map()));
  });
}

async function lookUp(keys: string[]): Promise<Map<string, EtchMap>> {
  const out = new Map<string, EtchMap>();
  const db = await openDb();
  if (!db) return out;
  try {
    await new Promise<void>((done) => {
      try {
        const store = db.transaction(STORE, "readonly").objectStore(STORE);
        let left = keys.length;
        if (!left) return done();
        const now = Date.now();
        for (const k of keys) {
          const req = store.get(k);
          req.onsuccess = () => {
            const v = req.result as { text?: unknown } | undefined;
            const m = v && typeof v === "object" ? unpackMap(v.text, now) : null;
            if (m) out.set(k, m);
            if (--left === 0) done();
          };
          req.onerror = () => {
            if (--left === 0) done();
          };
        }
      } catch {
        done();
      }
    });
  } finally {
    db.close();
  }
  return out;
}

/** Keeps a tile; tiles past their month are cleared out at the same time. Never throws. */
export async function keepTile(key: string, map: EtchMap): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((done) => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const now = Date.now();
        const all = store.openCursor();
        all.onsuccess = () => {
          const c = all.result;
          if (!c) return;
          const at = (c.value as { at?: unknown } | undefined)?.at;
          if (typeof at !== "number" || now - at > MAP_KEEP_DAYS * 86400000) c.delete();
          c.continue();
        };
        store.put({ at: now, text: packMap(map, now) }, key);
        tx.oncomplete = () => done();
        tx.onerror = () => done();
        tx.onabort = () => done();
      } catch {
        done();
      }
    });
  } finally {
    db.close();
  }
}

export const KEEP_DAYS = MAP_KEEP_DAYS;
