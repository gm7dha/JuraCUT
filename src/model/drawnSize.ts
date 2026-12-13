/**
 * Typing a shape's size straight after drawing it: which sizes a freshly drawn shape offers, and the shape with
 * typed sizes put in. Pure.
 */
import type { Item } from "./types";

export interface SizeField {
  key: "w" | "h" | "d" | "len";
  label: string;
  value: number;
}

const r1 = (v: number) => Math.round(v * 100) / 100;

/** The sizes offered for a shape just drawn (none for shapes that aren't drawn by dragging). */
export function sizeFields(item: Item): SizeField[] {
  switch (item.kind) {
    case "rect":
      return [
        { key: "w", label: "Width", value: r1(item.w) },
        { key: "h", label: "Height", value: r1(item.h) },
      ];
    case "ellipse":
      return [
        { key: "w", label: "Width", value: r1(2 * item.rx) },
        { key: "h", label: "Height", value: r1(2 * item.ry) },
      ];
    case "circle":
      return [{ key: "d", label: "Diameter", value: r1(2 * item.r) }];
    case "polygon":
      return [{ key: "d", label: "Across the corners", value: r1(2 * item.r) }];
    case "line":
      return [{ key: "len", label: "Length", value: r1(Math.hypot(item.x2 - item.x1, item.y2 - item.y1)) }];
    default:
      return [];
  }
}

/** Reads a typed size: a number (a comma as the decimal point too) greater than 0, else null. */
export function readSize(text: string): number | null {
  const v = Number(text.trim().replace(",", "."));
  return Number.isFinite(v) && v > 0 && v <= 100000 ? v : null;
}

/**
 * The shape with the typed sizes: a rectangle keeps its bottom-left corner, an oval, circle and polygon their middle,
 * a line its start and direction. Sizes left out or unreadable are kept. Null when nothing changes.
 */
export function withSize(item: Item, typed: Partial<Record<SizeField["key"], number>>): Item | null {
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  switch (item.kind) {
    case "rect": {
      const w = typed.w ?? item.w;
      const h = typed.h ?? item.h;
      return same(w, item.w) && same(h, item.h) ? null : { ...item, w, h };
    }
    case "ellipse": {
      const rx = (typed.w ?? 2 * item.rx) / 2;
      const ry = (typed.h ?? 2 * item.ry) / 2;
      return same(rx, item.rx) && same(ry, item.ry) ? null : { ...item, rx, ry };
    }
    case "circle":
    case "polygon": {
      const r = (typed.d ?? 2 * item.r) / 2;
      return same(r, item.r) ? null : { ...item, r };
    }
    case "line": {
      const len = Math.hypot(item.x2 - item.x1, item.y2 - item.y1);
      const want = typed.len ?? len;
      if (len < 1e-9 || same(want, len)) return null;
      const k = want / len;
      return { ...item, x2: item.x1 + (item.x2 - item.x1) * k, y2: item.y1 + (item.y2 - item.y1) * k };
    }
    default:
      return null;
  }
}
