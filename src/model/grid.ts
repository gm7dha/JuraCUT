/**
 * The bed's grid (v0.64, as LightBurn's): whether it's shown, its spacing, and whether drawing and moving snap to it.
 * Kept on this computer (localStorage `juracut.grid`), not in the design. Pure: reading the kept settings and the
 * snapping maths; the app holds the live settings (`src/app/gridState.ts`).
 */
export interface GridSettings {
  show: boolean;
  /** Drawn points land on the grid, and moved shapes' bottom-left corners. */
  snap: boolean;
  /** Spacing in mm. */
  step: number;
  /** How far an arrow key moves the selection (mm; ten times as far with Shift). */
  nudge: number;
}

export const GRID_KEY = "juracut.grid";
export const GRID_STEPS = [0.5, 1, 2, 5, 10, 20, 25, 50] as const;
export const NUDGE_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10] as const;
export const GRID_DEFAULTS: GridSettings = { show: true, snap: false, step: 10, nudge: 1 };

/** Settings from what was kept (anything odd falls back to the usual). */
export function readGrid(text: string | null | undefined): GridSettings {
  try {
    const v = JSON.parse(text ?? "{}") as Partial<Record<keyof GridSettings, unknown>>;
    return {
      show: v.show !== false,
      snap: v.snap === true,
      step: (GRID_STEPS as readonly number[]).includes(v.step as number) ? (v.step as number) : GRID_DEFAULTS.step,
      nudge: (NUDGE_STEPS as readonly number[]).includes(v.nudge as number) ? (v.nudge as number) : GRID_DEFAULTS.nudge,
    };
  } catch {
    return { ...GRID_DEFAULTS };
  }
}

/** A value on the grid (the nearest grid line). */
export const onGrid = (v: number, step: number): number => (step > 0 ? Math.round(v / step) * step : v);

/** How far to move a box so its bottom-left corner lands on the grid point nearest where the raw move takes it. */
export function gridMove(box: readonly number[], dx: number, dy: number, step: number): [number, number] {
  return [onGrid(box[0] + dx, step) - box[0], onGrid(box[1] + dy, step) - box[1]];
}

/**
 * The grid lines to draw at this zoom: minor lines every `step` only while they're at least `MINOR_PX` apart on screen,
 * major lines every 5 steps (every 10 for half millimetres), at least `MAJOR_PX` apart, else none.
 */
export const MINOR_PX = 6;
export const MAJOR_PX = 14;
export function gridLines(step: number, scale: number): { minor: number | null; major: number | null } {
  const majorStep = step * (step < 1 ? 10 : 5);
  return { minor: step * scale >= MINOR_PX ? step : null, major: majorStep * scale >= MAJOR_PX ? majorStep : null };
}
