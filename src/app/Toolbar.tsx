/**
 * The toolbar: the library, undo, Cut/Score/Engrave, then what can be done with the selected shapes, then the bed. The
 * drawing tools are down the left of the bed and the Modify tools in the bar under this (ModifyBar.tsx).
 */

import { canRedo, canUndo, useSelection, useStore } from "../model/store";
import { OP_INFO } from "../model/types";
import type { State } from "../model/store";

const NONE: string[] = [];
let lastKey = "";
let lastGroups: string[] = NONE;
/** The group of each selected shape ("" = none), cached so the selector returns the same array while nothing changes. */
function groupsOf(s: State): string[] {
  const groups = s.history.present.items.filter((it) => s.selection.includes(it.id)).map((it) => it.group ?? "");
  const key = groups.join("|");
  if (key !== lastKey) {
    lastKey = key;
    lastGroups = groups.length ? groups : NONE;
  }
  return lastGroups;
}
import { AlignMenu } from "./AlignMenu";
import { ArrangeMenu } from "./ArrangeMenu";
import { HistoryMenu } from "./HistoryMenu";
import { Icons } from "./icons";
import { detectPlatform, shortcut } from "./platform";


export function Toolbar() {
  const selection = useSelection();
  const undoable = useStore(canUndo);
  const redoable = useStore(canRedo);
  const count = useStore((s) => s.history.present.items.length);
  const platform = detectPlatform();
  const s = useStore.getState;
  const any = selection.length > 0;
  const word = selection.length === 1 ? "the selected shape" : "the selected shapes";
  const groups = useStore((st) => groupsOf(st));
  const inGroup = groups.some((g) => g !== "");
  // Already exactly one group: nothing to group.
  const grouped = groups.length > 0 && groups.every((g) => g !== "" && g === groups[0]);

  return (
    <div className="toolbar" role="toolbar" aria-label="Tools">
      <div className="tool-group">
        <button type="button" className="tool-button" onClick={() => s().openDialog("library")} title="Ready-made designs: a finger-jointed box, tags, coasters, stencils">
          <Icons.Library size={20} />
          <span>Library</span>
        </button>
      </div>
      <div className="tool-divider" />
      <div className="tool-group">
        <button type="button" className="tool-button icon-only" aria-label="Undo" onClick={() => s().undo()} disabled={!undoable} title={`Undo (${shortcut(platform, "Z")})`}>
          <Icons.Undo size={20} />
          <span>Undo</span>
        </button>
        <button type="button" className="tool-button icon-only" aria-label="Redo" onClick={() => s().redo()} disabled={!redoable} title={`Redo (${shortcut(platform, "Y")})`}>
          <Icons.Redo size={20} />
          <span>Redo</span>
        </button>
        <HistoryMenu />
      </div>
      <div className="tool-divider" />
      <div className="tool-group">
        {(["cut", "score", "engrave"] as const).map((op) => (
          <button key={op} type="button" className="tool-button op-button" disabled={!any} onClick={() => s().setOp(selection, op)} title={`${OP_INFO[op].label}: ${OP_INFO[op].hint}`}>
            <span className="op-dot big" style={{ background: OP_INFO[op].colour }} />
            <span>{OP_INFO[op].label}</span>
          </button>
        ))}
      </div>
      <div className="tool-divider" />
      <div className="tool-group">
        <button type="button" className="tool-button squeeze" aria-label="Turn 90°" disabled={!any} onClick={() => s().rotateSelected(90)} title={`Turn ${word} a quarter turn anticlockwise`}>
          <Icons.Rotate size={20} />
          <span>Turn 90°</span>
        </button>
        <button type="button" className="tool-button squeeze" aria-label="Flip" disabled={!any} onClick={() => s().mirrorSelected()} title={`Flip ${word} left to right (for engraving on the back)`}>
          <Icons.Mirror size={20} />
          <span>Flip</span>
        </button>
        <button type="button" className="tool-button squeeze" aria-label="Group" disabled={selection.length < 2 || grouped} onClick={() => s().groupSelected()} title={`Group the selected shapes, so they're picked, moved and turned together (${shortcut(platform, "G")})`}>
          <Icons.Group size={20} />
          <span>Group</span>
        </button>
        <button type="button" className="tool-button squeeze" aria-label="Ungroup" disabled={!inGroup} onClick={() => s().ungroupSelected()} title={`Ungroup, so each shape can be picked on its own (${shortcut(platform, "G", { shift: true })})`}>
          <Icons.Ungroup size={20} />
          <span>Ungroup</span>
        </button>
        <button type="button" className="tool-button squeeze" aria-label="Copy" disabled={!any} onClick={() => s().duplicateSelected()} title={`Make a copy of ${word} (${shortcut(platform, "D")})`}>
          <Icons.Duplicate size={20} />
          <span>Copy</span>
        </button>
        <button type="button" className="tool-button squeeze" aria-label="Delete" disabled={!any} onClick={() => s().deleteSelected()} title={`Delete ${word} (Delete)`}>
          <Icons.Trash size={20} />
          <span>Delete</span>
        </button>
      </div>
      <div className="tool-divider" />
      <div className="tool-group">
        <AlignMenu disabled={!any} />
        <ArrangeMenu disabled={count === 0} />
        <button type="button" className="tool-button" onClick={() => s().requestFit()} title="Zoom to fit the whole bed (F)">
          <Icons.Fit size={20} />
          <span>Fit</span>
        </button>
      </div>
    </div>
  );
}
