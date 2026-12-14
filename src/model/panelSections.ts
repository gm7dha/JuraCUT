/**
 * The side panel's folding sections: which are open, remembered between visits. The everyday settings (name, laser,
 * position, size) are always shown; the rest fold away so the panel stays short. Pure.
 */
export type SectionId = "turn" | "tabs" | "measures" | "lineup" | "each" | "more";

/** How they start: lining up and sizing each one (used most with several shapes picked) open. */
export const OPEN_AT_FIRST: Readonly<Record<SectionId, boolean>> = { turn: false, tabs: false, measures: false, lineup: true, each: true, more: false };

export const PANEL_KEY = "juracut.panelOpen";

/** What was kept (JSON), every value checked; anything missing or odd starts as at first. */
export function readOpen(text: string | null): Record<SectionId, boolean> {
  const open = { ...OPEN_AT_FIRST };
  if (!text) return open;
  try {
    const raw = JSON.parse(text) as unknown;
    if (raw && typeof raw === "object")
      for (const id of Object.keys(OPEN_AT_FIRST) as SectionId[]) {
        const v = (raw as Record<string, unknown>)[id];
        if (typeof v === "boolean") open[id] = v;
      }
  } catch {
    // Not readable: as at first.
  }
  return open;
}

/** The same, with one section opened or closed. */
export function withToggled(open: Readonly<Record<SectionId, boolean>>, id: SectionId): Record<SectionId, boolean> {
  return { ...open, [id]: !open[id] };
}
