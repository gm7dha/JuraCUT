/**
 * Saved settings ("presets") for the Island in slices and Island relief windows (pure): a name, the place chosen and the
 * window's settings, kept as a list in this browser's localStorage. Everything read back is checked: a setting of the
 * wrong kind, or one this version doesn't know, is left out (the window's usual value is used instead).
 */

/** The island chosen (an `ISLANDS` id, or "custom" with a grid reference and size). */
export interface PresetPlace {
  placeId: string;
  ref: string;
  kmWide: number;
  kmTall: number;
}

export interface Preset<T> {
  name: string;
  place: PresetPlace;
  spec: T;
  /** Anything else the window keeps with it (Island in slices: the sheets of material). */
  extra?: Record<string, unknown>;
}

export const SLICES_PRESETS_KEY = "juracut.slicesPresets";
export const RELIEF_PRESETS_KEY = "juracut.reliefPresets";
export const ETCH_PRESETS_KEY = "juracut.etchPresets";
/** At most this many presets per window; names at most this long. */
export const MOST_PRESETS = 50;
export const LONGEST_NAME = 60;

const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const sameKind = (a: unknown, b: unknown) => typeof a === typeof b && (typeof a !== "number" || Number.isFinite(b as number));

/**
 * A spec read back: the defaults, with each saved value of the same kind put over them; `optional` settings (missing from
 * the defaults) are taken when they're a finite number, a true/false, a string, or a list of strings.
 */
export function cleanSpec<T extends object>(raw: unknown, defaults: T, optional: readonly string[]): T {
  const out = { ...defaults } as Record<string, unknown>;
  if (!isPlain(raw)) return out as T;
  for (const [k, v] of Object.entries(raw)) {
    if (k in defaults) {
      if (sameKind((defaults as Record<string, unknown>)[k], v)) out[k] = v;
    } else if (optional.includes(k)) {
      const ok =
        (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean" || typeof v === "string" || (Array.isArray(v) && v.every((x) => typeof x === "string"));
      if (ok) out[k] = v;
    }
  }
  return out as T;
}

function cleanPlace(raw: unknown): PresetPlace | null {
  if (!isPlain(raw) || typeof raw.placeId !== "string" || !raw.placeId) return null;
  const km = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : d);
  return { placeId: raw.placeId, ref: typeof raw.ref === "string" ? raw.ref : "", kmWide: km(raw.kmWide, 20), kmTall: km(raw.kmTall, 20) };
}

/** The presets kept (text from localStorage, or null), each checked; broken ones left out, names unique. */
export function readPresets<T extends object>(text: string | null, defaults: T, optional: readonly string[]): Preset<T>[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: Preset<T>[] = [];
  for (const p of raw) {
    if (!isPlain(p) || typeof p.name !== "string") continue;
    const name = presetName(p.name);
    const place = cleanPlace(p.place);
    if (!name || !place || out.some((q) => q.name === name)) continue;
    out.push({ name, place, spec: cleanSpec(p.spec, defaults, optional), ...(isPlain(p.extra) ? { extra: p.extra } : {}) });
    if (out.length >= MOST_PRESETS) break;
  }
  return out;
}

/** A name tidied: spaces trimmed and run together, at most `LONGEST_NAME` long. */
export function presetName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, LONGEST_NAME);
}

/** The list with this preset saved: one with the same name is replaced where it was, else it's added at the end. */
export function withPreset<T>(list: Preset<T>[], p: Preset<T>): Preset<T>[] {
  const name = presetName(p.name);
  if (!name) return list;
  const saved = { ...p, name };
  const at = list.findIndex((q) => q.name === name);
  if (at >= 0) return list.map((q, i) => (i === at ? saved : q));
  return [...list, saved].slice(-MOST_PRESETS);
}

export function withoutPreset<T>(list: Preset<T>[], name: string): Preset<T>[] {
  return list.filter((q) => q.name !== name);
}

/** A name not used yet, for a new preset: "Isle of Arran", then "Isle of Arran 2"… */
export function freePresetName<T>(list: Preset<T>[], base: string): string {
  const b = presetName(base) || "My settings";
  if (!list.some((q) => q.name === b)) return b;
  for (let k = 2; ; k++) if (!list.some((q) => q.name === `${b} ${k}`)) return `${b} ${k}`;
}
