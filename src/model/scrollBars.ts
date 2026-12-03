/**
 * Scroll bars for the bed view (pure). Along each way, what can be scrolled to is everything there is (the bed and every
 * shape, with some room round them) together with what's in view now; the thumb shows the share in view, and where.
 */

/** How the bed is shown: a mm is `scale` px; bed (0, 0) is at screen (x, y), y up. */
export interface ScrollView {
  scale: number;
  x: number;
  y: number;
}

export interface ScrollBar {
  /** Where the thumb starts and how long it is, as shares of the track (0…1). */
  start: number;
  size: number;
  /** Screen px of everything there is to scroll over, start and end, along this way. */
  from: number;
  to: number;
}

/** Room left round the bed and shapes (mm), so the last one can be scrolled a little clear of the edge. */
export const SCROLL_ROOM = 20;

/**
 * The two bars for a view of `area` (screen px: left, top, right, bottom of what shows the bed) over `extent` (mm:
 * x0, y0, x1, y1 — the bed and every shape). A bar is null when everything already fits in view that way.
 */
export function scrollBars(view: ScrollView, area: [number, number, number, number], extent: [number, number, number, number]): { across: ScrollBar | null; up: ScrollBar | null } {
  const [l, t, r, b] = area;
  const [x0, y0, x1, y1] = [extent[0] - SCROLL_ROOM, extent[1] - SCROLL_ROOM, extent[2] + SCROLL_ROOM, extent[3] + SCROLL_ROOM];
  const bar = (c0: number, c1: number, v0: number, v1: number): ScrollBar | null => {
    const [from, to] = [Math.min(c0, v0), Math.max(c1, v1)];
    const total = to - from;
    if (!(total > 0) || v1 - v0 >= total - 0.5) return null;
    return { start: (v0 - from) / total, size: (v1 - v0) / total, from, to };
  };
  return {
    across: bar(view.x + x0 * view.scale, view.x + x1 * view.scale, l, r),
    // y is up on the bed and down on the screen: the bed's top (y1) is nearest the screen's top.
    up: bar(view.y - y1 * view.scale, view.y - y0 * view.scale, t, b),
  };
}

/** How far to move the view (screen px, along the bar's way) when its thumb is dragged `px` along a track `track` long. */
export function scrolledBy(bar: ScrollBar, px: number, track: number): number {
  return track > 0 ? (-px * (bar.to - bar.from)) / track : 0;
}
