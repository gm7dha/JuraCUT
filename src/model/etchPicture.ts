/** Saving the contour etch's preview as a picture: how big it comes out. Pure. */

/** Picture detail choices: pixels per millimetre of the etch (and roughly dots per inch). */
export const PICTURE_DETAIL: { label: string; pxPerMm: number }[] = [
  { label: "For the screen (5 px/mm, ~130 dpi)", pxPerMm: 5 },
  { label: "Good (10 px/mm, ~250 dpi)", pxPerMm: 10 },
  { label: "Finest (20 px/mm, ~500 dpi)", pxPerMm: 20 },
];
export const USUAL_PICTURE_DETAIL = 10;
/** Browsers refuse bigger canvases (iOS Safari: 16,777,216 pixels; most: ~16,000 a side). */
export const MOST_PICTURE_SIDE = 8000;
export const MOST_PICTURE_PIXELS = 16_777_216;
/** Bare metal (or wood) round the etch in the picture, as a share of its longer side. */
export const PICTURE_MARGIN = 0.02;

export interface PictureSize {
  /** Pixels across and down. */
  w: number;
  h: number;
  /** Pixels per mm used — less than asked for when it had to be made smaller. */
  pxPerMm: number;
  shrunk: boolean;
}

/** The picture's size in pixels for an etch wMm × hMm at pxPerMm, made smaller (never cropped) to stay within what browsers can draw. */
export function pictureSize(wMm: number, hMm: number, pxPerMm: number): PictureSize {
  const w = Math.max(wMm, 1e-6);
  const h = Math.max(hMm, 1e-6);
  let k = pxPerMm;
  k = Math.min(k, MOST_PICTURE_SIDE / Math.max(w, h), Math.sqrt(MOST_PICTURE_PIXELS / (w * h)));
  // Rounding up a side must not take it past the limits.
  let [pw, ph] = [Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(h * k))];
  if (pw * ph > MOST_PICTURE_PIXELS) [pw, ph] = [Math.floor(pw * 0.999), Math.floor(ph * 0.999)];
  return { w: pw, h: ph, pxPerMm: k, shrunk: k < pxPerMm - 1e-9 };
}

/** The box (x, y, w, h in the preview's own units — mm, y down) the picture shows: the etch's box with a little bare surface round it. */
export function pictureBox(content: [number, number, number, number]): [number, number, number, number] {
  const [x0, y0, x1, y1] = content;
  const m = Math.max(x1 - x0, y1 - y0) * PICTURE_MARGIN;
  return [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
}
