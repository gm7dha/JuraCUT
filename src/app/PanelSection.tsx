import type { ReactNode } from "react";
import { create } from "zustand";
import { PANEL_KEY, readOpen, withToggled, type SectionId } from "../model/panelSections";

function kept() {
  try {
    return readOpen(localStorage.getItem(PANEL_KEY));
  } catch {
    return readOpen(null);
  }
}

/** Which of the side panel's sections are open (shared, so every section of one kind opens together). */
export const usePanelOpen = create<{ open: Record<SectionId, boolean>; toggle: (id: SectionId) => void }>((set, get) => ({
  open: kept(),
  toggle: (id) => {
    const open = withToggled(get().open, id);
    set({ open });
    try {
      localStorage.setItem(PANEL_KEY, JSON.stringify(open));
    } catch {
      // Not remembered; fine.
    }
  },
}));

/**
 * A folding part of the side panel: a heading that opens and closes it, with a short summary of what's inside shown on
 * the right while it's closed (so "2 per outline" is there at a glance).
 */
export function PanelSection({ id, title, summary, children }: { id: SectionId; title: string; summary?: string; children: ReactNode }) {
  const open = usePanelOpen((s) => s.open[id]);
  const toggle = usePanelOpen((s) => s.toggle);
  return (
    <div className={`panel-fold${open ? " open" : ""}`}>
      <button type="button" className="panel-fold-head" aria-expanded={open} onClick={() => toggle(id)}>
        <svg className="panel-fold-arrow" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3 1.5 6.5 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="panel-fold-title">{title}</span>
        {!open && summary && <span className="panel-fold-summary">{summary}</span>}
      </button>
      {open && <div className="panel-fold-body">{children}</div>}
    </div>
  );
}
