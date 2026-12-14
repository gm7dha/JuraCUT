/**
 * Arrow-key nudges: App says when the selection has been nudged, and the bed shows
 * the gaps round it for a moment (as it does while dragging).
 */
import { create } from "zustand";

export const useNudge = create<{ at: number }>(() => ({ at: 0 }));

/** The selection was just nudged with the keys. */
export function noteNudge(): void {
  useNudge.setState({ at: Date.now() });
}

/** How long the gaps stay after the last nudge. */
export const NUDGE_GAPS_MS = 1500;
