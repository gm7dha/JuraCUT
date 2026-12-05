/**
 * What JuraCAD sent for the "Base for a printed puzzle" window (juraLink.ts's puzzle-base parcel): held until the window
 * opens and takes it (session only, never in the design).
 */
import type { PuzzleBaseInfo } from "../link/juraLink";

let sent: PuzzleBaseInfo | null = null;

/** Keep what was sent for the window to take. */
export function sendToBaseWindow(b: PuzzleBaseInfo): void {
  sent = b;
}

/** What was sent (once: the window takes it). */
export function takeSentBase(): PuzzleBaseInfo | null {
  const b = sent;
  sent = null;
  return b;
}
