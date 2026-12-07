/** The bed's grid settings, live and kept on this computer (see src/model/grid.ts). */
import { create } from "zustand";

import { GRID_KEY, readGrid, type GridSettings } from "../model/grid";

function kept(): GridSettings {
  try {
    return readGrid(localStorage.getItem(GRID_KEY));
  } catch {
    return readGrid(null);
  }
}

export const useGrid = create<GridSettings & { setGrid(patch: Partial<GridSettings>): void }>((set, get) => ({
  ...kept(),
  setGrid(patch) {
    set(patch);
    const { show, snap, step, nudge } = get();
    try {
      localStorage.setItem(GRID_KEY, JSON.stringify({ show, snap, step, nudge }));
    } catch {
      // Not kept; fine.
    }
  },
}));
