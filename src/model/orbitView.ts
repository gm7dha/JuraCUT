/**
 * Turning, zooming and moving a 3D preview with the mouse, as in a CAD program (pure): drag to turn it round and tip it,
 * scroll to zoom towards the pointer, right-drag (or Shift-drag) to move it. The drawing stays in one fixed frame however
 * it's turned, so zooming in on a spot keeps that spot under the pointer.
 */

export interface Orbit {
  /** Degrees round, −180…180 (as sliceView's turn). */
  turn: number;
  /** Degrees above the board, TILT_LEAST…TILT_MOST (as sliceView's tilt). */
  tilt: number;
  /** 1 = the whole island in view. */
  zoom: number;
  /** Where the middle of the view has moved to, in the drawing's units. */
  pan: [number, number];
}

export const ORBIT_START: Orbit = { turn: -20, tilt: 40, zoom: 1, pan: [0, 0] };
export const TILT_LEAST = 5;
export const TILT_MOST = 90;
export const ZOOM_LEAST = 0.5;
export const ZOOM_MOST = 20;
/** Degrees turned per pixel dragged. */
const TURN_PER_PX = 0.4;
const TILT_PER_PX = 0.3;

/** A drag of (dx, dy) pixels turns it round (across) and tips it (up and down: dragging down looks from higher). */
export function orbited(o: Orbit, dx: number, dy: number): Orbit {
  let turn = o.turn + dx * TURN_PER_PX;
  turn = ((((turn + 180) % 360) + 360) % 360) - 180;
  const tilt = Math.min(TILT_MOST, Math.max(TILT_LEAST, o.tilt + dy * TILT_PER_PX));
  return { ...o, turn, tilt };
}

/** The part of the drawing shown: the whole frame `box` [x, y, w, h], zoomed and moved. */
export function orbitViewBox(box: [number, number, number, number], o: Orbit): [number, number, number, number] {
  const [w, h] = [box[2] / o.zoom, box[3] / o.zoom];
  const [cx, cy] = [box[0] + box[2] / 2 + o.pan[0], box[1] + box[3] / 2 + o.pan[1]];
  return [cx - w / 2, cy - h / 2, w, h];
}

/** Zoomed by `factor` (> 1 = closer), keeping the drawing's point `at` where it is on the screen. */
export function zoomedAt(o: Orbit, factor: number, at: [number, number], box: [number, number, number, number]): Orbit {
  const zoom = Math.min(ZOOM_MOST, Math.max(ZOOM_LEAST, o.zoom * factor));
  const k = o.zoom / zoom;
  const c: [number, number] = [box[0] + box[2] / 2 + o.pan[0], box[1] + box[3] / 2 + o.pan[1]];
  const nc: [number, number] = [at[0] - (at[0] - c[0]) * k, at[1] - (at[1] - c[1]) * k];
  return { ...o, zoom, pan: [nc[0] - box[0] - box[2] / 2, nc[1] - box[1] - box[3] / 2] };
}

/** Moved with the pointer by (dx, dy) pixels, `perPx` drawing units to a pixel. */
export function pannedBy(o: Orbit, dx: number, dy: number, perPx: number): Orbit {
  return { ...o, pan: [o.pan[0] - dx * perPx, o.pan[1] - dy * perPx] };
}

/** Zoomed and moved so the drawing's `content` [x0, y0, x1, y1] fills the view, with a little room round it; turn and tilt kept. */
export function fitted(o: Orbit, content: [number, number, number, number], box: [number, number, number, number]): Orbit {
  const [cw, ch] = [Math.max(content[2] - content[0], 1e-6) * 1.06, Math.max(content[3] - content[1], 1e-6) * 1.06];
  const zoom = Math.min(ZOOM_MOST, Math.max(ZOOM_LEAST, Math.min(box[2] / cw, box[3] / ch)));
  const pan: [number, number] = [(content[0] + content[2]) / 2 - box[0] - box[2] / 2, (content[1] + content[3]) / 2 - box[1] - box[3] / 2];
  return { ...o, zoom, pan };
}
