import { removedNode } from "../model/nodes";
import { startRecent } from "./recentApp";
import { useEffect } from "react";

import { startLink } from "./juraLinkApp";
import { listenForClipboard } from "./clipboardApp";

import { KEEP_PROBLEM, keepInBrowser, readKept } from "../model/keep";
import { holdToasts, useStore } from "../model/store";
import { noteNudge } from "./nudgeState";
import { BedView } from "./BedView";
import { ExportDialog } from "./ExportDialog";
import { HelpDialog } from "./HelpDialog";
import { MaterialsDialog } from "./MaterialsDialog";
import { LibraryDialog } from "./LibraryDialog";
import { TraceDialog } from "./TraceDialog";
import { IslandReliefDialog } from "./IslandReliefDialog";
import { IslandSlicesDialog } from "./IslandSlicesDialog";
import { ContourEtchDialog } from "./ContourEtchDialog";
import { LochDepthsDialog } from "./LochDepthsDialog";
import { PuzzleBaseDialog } from "./PuzzleBaseDialog";
import { usePuzzleLock } from "./puzzleLockState";
import { Icons } from "./icons";
import { openFile, saveToFile, openFromFile } from "./fileActions";
import { inPopup, inTextBox } from "./popupGuard";
import { SidePanel } from "./SidePanel";
import { Toolbar } from "./Toolbar";
import { TopBar } from "./TopBar";
import { WhatsNewDialog } from "./WhatsNewDialog";
import { CommandPalette } from "./CommandPalette";
import { SaveNameDialog } from "./SaveNameDialog";
import { OffsetDialog } from "./OffsetDialog";
import { BarcodeDialog } from "./BarcodeDialog";
import { ModifyDialog } from "./ModifyDialog";
import { CreationBar, ModifyBar } from "./ModifyBar";
import { Tooltips } from "./Tooltips";
import { useGrid } from "./gridState";
import { pasteInPlaceNext } from "./clipboardApp";

export function App() {
  const dialog = useStore((s) => s.dialog);
  // The map windows open only while the library's Maps section is unlocked.
  const mapsOpen = usePuzzleLock((s) => s.unlocked);
  useShortcuts();
  useKeepInBrowser();
  useFileDrop();
  // The link with JuraCAD (after the kept design is back, so a design sent here lands on it).
  useEffect(() => startLink(), []);
  // Copy, cut and paste (Ctrl/⌘ + C, X, V).
  useEffect(() => listenForClipboard(), []);

  return (
    <div className="app">
      <TopBar />
      <Toolbar />
      <ModifyBar />
      <div className="workspace">
        <SidePanel />
        <CreationBar />
        <BedView />
      </div>
      <ToastView />
      <Tooltips />
      {dialog === "export" && <ExportDialog />}
      {dialog === "help" && <HelpDialog />}
      {dialog === "material" && <MaterialsDialog />}
      {dialog === "library" && <LibraryDialog />}
      {dialog === "trace" && <TraceDialog />}
      {dialog === "island" && mapsOpen && <IslandReliefDialog />}
      {dialog === "slices" && mapsOpen && <IslandSlicesDialog />}
      {dialog === "etch" && mapsOpen && <ContourEtchDialog />}
      {dialog === "loch" && mapsOpen && <LochDepthsDialog />}
      {/* Also opened by JuraCAD's Island puzzle (its own window is behind JuraCAD's lock), so not behind this one. */}
      {dialog === "puzzleBase" && <PuzzleBaseDialog />}
      {dialog === "whatsNew" && <WhatsNewDialog />}
      {dialog === "commands" && <CommandPalette />}
      {dialog === "offset" && <OffsetDialog />}
      {dialog === "barcode" && <BarcodeDialog />}
      <ModifyDialog />
      <SaveNameDialog />
    </div>
  );
}

/** The keyboard: tools, nudging, undo, save… (not while typing in a box or a dialog is open). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (inTextBox(e.target)) return;
      // Save, open and undo work anywhere; the rest only on the bed.
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "s") {
          e.preventDefault();
          void saveToFile(e.shiftKey);
          return;
        }
        if (k === "o") {
          e.preventDefault();
          void openFromFile();
          return;
        }
        if (k === "z") {
          e.preventDefault();
          e.shiftKey ? s.redo() : s.undo();
          return;
        }
        if (k === "y") {
          e.preventDefault();
          s.redo();
          return;
        }
      }
      // Find an action: anywhere but a text box (it closes whatever window is open).
      if (mod && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        s.openDialog(s.dialog === "commands" ? null : "commands");
        return;
      }
      if (inPopup(e.target, document)) return;
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "v" && e.shiftKey) {
          // Paste in place: the browser's paste still happens; it just lands where it was copied from.
          pasteInPlaceNext();
        } else if (k === "i") {
          e.preventDefault();
          s.invertSelection();
        } else if (e.key === "]" || e.code === "BracketRight") {
          e.preventDefault();
          s.orderSelected("front");
        } else if (e.key === "[" || e.code === "BracketLeft") {
          e.preventDefault();
          s.orderSelected("back");
        } else if (k === "d") {
          e.preventDefault();
          s.duplicateSelected();
        } else if (k === "a") {
          e.preventDefault();
          s.selectAll();
        } else if (k === "g") {
          e.preventDefault();
          e.shiftKey ? s.ungroupSelected() : s.groupSelected();
        }
        return;
      }
      if (e.altKey && e.key.startsWith("Arrow")) {
        // Fine nudging: a tenth of a millimetre (Shift + Alt: half a millimetre).
        e.preventDefault();
        const fine = e.shiftKey ? 0.5 : 0.1;
        const d = ({ ArrowLeft: [-fine, 0], ArrowRight: [fine, 0], ArrowUp: [0, fine], ArrowDown: [0, -fine] } as Record<string, [number, number]>)[e.key];
        if (d) {
          s.moveSelected(d[0], d[1]);
          noteNudge();
        }
        return;
      }
      if (e.altKey) {
        // Line up (Alt, or Option on a Mac, which changes e.key — so go by the key's place).
        const k = e.code.replace(/^Key/, "");
        const to = ({ A: "left", D: "right", W: "top", S: "bottom", H: "centre", V: "middle" } as const)[k as "A"];
        if (e.shiftKey && (k === "H" || k === "V")) {
          e.preventDefault();
          s.distributeSelected(k === "H" ? "x" : "y");
        } else if (!e.shiftKey && to) {
          e.preventDefault();
          s.alignSelected(to);
        } else if (!e.shiftKey && k === "C") {
          e.preventDefault();
          s.centreSelected();
        }
        return;
      }
      const step = useGrid.getState().nudge * (e.shiftKey ? 10 : 1);
      switch (e.key) {
        case "Escape":
          if (s.pointsOf) s.stopEditingPoints();
          else if (s.tool !== "select") s.setTool("select");
          else s.clearSelection();
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          // Editing points: the picked point goes (not the shape).
          if (s.pointsOf && s.pickedNode) {
            const node = s.pickedNode;
            s.changePoints((o) => {
              const left = removedNode(o, node);
              if (!left) s.showToast("That's as few points as this outline can have.", "info");
              return left;
            });
            s.pickNode(null);
          } else if (!s.pointsOf) s.deleteSelected();
          break;
        case "ArrowLeft":
          e.preventDefault();
          s.moveSelected(-step, 0);
          noteNudge();
          break;
        case "ArrowRight":
          e.preventDefault();
          s.moveSelected(step, 0);
          noteNudge();
          break;
        case "ArrowUp":
          e.preventDefault();
          s.moveSelected(0, step);
          noteNudge();
          break;
        case "ArrowDown":
          e.preventDefault();
          s.moveSelected(0, -step);
          noteNudge();
          break;
        case "?":
          s.openDialog("help");
          break;
        default: {
          // Shift + F: zoom in on what's selected.
          if (e.shiftKey && e.key.toLowerCase() === "f") {
            s.requestFit("selection");
            break;
          }
          if (e.shiftKey) break;
          const k = e.key.toLowerCase();
          if (k === "v") s.setTool("select");
          else if (k === "r") s.setTool("rect");
          else if (k === "c") s.setTool("circle");
          else if (k === "l") s.setTool("line");
          else if (k === "p") s.setTool("polygon");
          else if (k === "e") s.setTool("ellipse");
          else if (k === "x") s.setTool("trim");
          else if (k === "k") s.setTool("knife");
          else if (k === "q") s.setTool("qr");
          else if (k === "m") s.setTool("measure");
          else if (k === "a") s.setTool("twoPoint");
          else if (k === "t") s.setTool("text");
          else if (k === "f") s.requestFit();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** The design kept in this browser: brought back on load, written after every change. */
function useKeepInBrowser() {
  useEffect(() => {
    const s = useStore.getState();
    try {
      const kept = readKept(localStorage);
      if (kept && (kept.items.length || kept.name !== s.history.present.name)) {
        // Straight in, with no undo step (there's nothing before it).
        useStore.setState({ history: { past: [], present: kept, future: [] } });
      }
    } catch {
      // No storage (private browsing): the design just isn't kept.
    }
    const stopRecent = startRecent();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (state.history.present === prev.history.present) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        let ok = false;
        try {
          ok = keepInBrowser(localStorage, useStore.getState().history.present);
        } catch {
          ok = false;
        }
        useStore.getState().setStorageProblem(ok ? null : KEEP_PROBLEM);
      }, 400);
    });
    return () => {
      unsubscribe();
      stopRecent();
      if (timer) clearTimeout(timer);
    };
  }, []);
}

/** Files dragged onto the window: .juracut designs open, SVG and DXF drawings come in as shapes. */
function useFileDrop() {
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }
    };
    const drop = (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void (async () => {
        for (const f of files) await openFile(f);
      })();
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);
}

function ToastView() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toasts" onPointerEnter={() => holdToasts(true)} onPointerLeave={() => holdToasts(false)}>
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
          {t.text}
          {t.action && (
            <button
              className="toast-action"
              onClick={() => {
                dismiss(t.id);
                t.action!.run();
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="icon-button small" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icons.Cross size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
