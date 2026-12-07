/** My shapes, live and kept in this browser (see src/model/myShapes.ts). */
import { create } from "zustand";

import { MY_SHAPES_KEY, myShapesText, readMyShapes, withMyShape, withoutMyShape, type MyShape } from "../model/myShapes";
import type { Item } from "../model/types";

function kept(): MyShape[] {
  try {
    return readMyShapes(localStorage.getItem(MY_SHAPES_KEY));
  } catch {
    return [];
  }
}

interface MyShapesState {
  list: MyShape[];
  /** Saves (or replaces) shapes under a name: null when done, else why not. */
  save(name: string, items: readonly Item[]): string | null;
  remove(name: string): void;
}

const keep = (list: MyShape[]): string | null => {
  try {
    localStorage.setItem(MY_SHAPES_KEY, myShapesText(list));
    return null;
  } catch {
    return "The browser wouldn't keep it (it may be full, or in private browsing).";
  }
};

export const useMyShapes = create<MyShapesState>((set, get) => ({
  list: kept(),
  save(name, items) {
    const next = withMyShape(get().list, name, items);
    if (typeof next === "string") return next;
    const problem = keep(next);
    if (problem) return problem;
    set({ list: next });
    return null;
  },
  remove(name) {
    const next = withoutMyShape(get().list, name);
    keep(next);
    set({ list: next });
  },
}));
