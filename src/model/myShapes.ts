/**
 * My shapes (v0.65, as LightBurn's art library): shapes you've made — a logo, a hanging hole, a label — saved under a
 * name on this computer and put on the bed again from the Library. Pure: the list, read back carefully (every shape
 * through the same checks as a pasted or opened design), and the edits; the app keeps it in localStorage
 * (`juracut.myShapes`, `src/app/myShapesState.ts`).
 */
import { boxOf } from "./arrange";
import { parseDocument } from "./document";
import { movedItem } from "./shapes";
import type { Item } from "./types";

export interface MyShape {
  name: string;
  /** The shapes, moved so the box round them starts at (0, 0). */
  items: Item[];
}

export const MY_SHAPES_KEY = "juracut.myShapes";
export const MOST_MY_SHAPES = 100;
/** About how much browser storage the list may take (characters): photos are big. */
export const MOST_MY_SHAPES_TEXT = 3_000_000;

const tidyName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 60);

/** Shapes moved so the box round them starts at (0, 0) (null when there's nothing to save). */
export function atOrigin(items: readonly Item[]): Item[] | null {
  const box = boxOf(items, items.map((it) => it.id));
  if (!box) return null;
  return items.map((it) => movedItem(it, -box[0], -box[1]));
}

/** The list from what was kept: anything odd left out. */
export function readMyShapes(text: string | null | undefined): MyShape[] {
  try {
    const raw = JSON.parse(text ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    const out: MyShape[] = [];
    for (const e of raw.slice(0, MOST_MY_SHAPES)) {
      if (!e || typeof e !== "object") continue;
      const { name, items } = e as { name?: unknown; items?: unknown };
      if (typeof name !== "string" || !tidyName(name)) continue;
      const doc = parseDocument({ format: "juracut", items });
      if (!doc || !doc.items.length) continue;
      out.push({ name: tidyName(name), items: doc.items });
    }
    return out;
  } catch {
    return [];
  }
}

export const myShapesText = (list: readonly MyShape[]): string => JSON.stringify(list);

/**
 * The list with these shapes saved under `name` (a name already there is replaced, in its place; else added first).
 * Refused (a reason) when there's nothing to save, no name, too many, or it would take too much room.
 */
export function withMyShape(list: readonly MyShape[], name: string, items: readonly Item[]): MyShape[] | string {
  const n = tidyName(name);
  if (!n) return "Give it a name first.";
  const placed = atOrigin(items);
  if (!placed) return "Select some shapes to save first.";
  const entry: MyShape = { name: n, items: placed };
  const at = list.findIndex((m) => m.name.toLowerCase() === n.toLowerCase());
  const next = at >= 0 ? list.map((m, i) => (i === at ? entry : m)) : [entry, ...list];
  if (next.length > MOST_MY_SHAPES) return `My shapes holds up to ${MOST_MY_SHAPES}: delete one you don't need first.`;
  if (myShapesText(next).length > MOST_MY_SHAPES_TEXT) return "That's too big to keep in the browser (photos take a lot of room): save it as a .juracut file instead.";
  return next;
}

export const withoutMyShape = (list: readonly MyShape[], name: string): MyShape[] => list.filter((m) => m.name !== name);

/** A name not used yet: "Logo", "Logo 2"… */
export function freeMyShapeName(list: readonly MyShape[], wanted: string): string {
  const base = tidyName(wanted) || "My shape";
  const taken = new Set(list.map((m) => m.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let k = 2; ; k++) if (!taken.has(`${base} ${k}`.toLowerCase())) return `${base} ${k}`;
}
