/**
 * Which kind of computer JuraCUT is running on, so shortcuts can be shown
 * the way that computer's keyboard labels them (⌘ Cmd on a Mac, Ctrl on Windows).
 */
export type Platform = "mac" | "windows";

interface NavigatorLike {
  platform?: string;
  userAgent?: string;
  userAgentData?: { platform?: string };
}

/** Mac (including iPad) or Windows-style (Windows, Linux, ChromeOS…). */
export function detectPlatform(nav: NavigatorLike | undefined = globalThis.navigator as NavigatorLike | undefined): Platform {
  if (!nav) return "windows";
  const hint = nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(hint) ? "mac" : "windows";
}

export interface KeyNames {
  /** The main shortcut key: "⌘ Cmd" or "Ctrl". */
  mod: string;
  shift: string;
  /** The key that deletes things. */
  del: string;
}

export function keyNames(p: Platform): KeyNames {
  return p === "mac" ? { mod: "⌘ Cmd", shift: "⇧ Shift", del: "Delete ⌫" } : { mod: "Ctrl", shift: "Shift", del: "Delete" };
}

/** Short label for tooltips, e.g. "⌘Z" or "Ctrl+Z". */
export function shortcut(p: Platform, key: string, opts: { shift?: boolean } = {}): string {
  if (p === "mac") return `${opts.shift ? "⇧" : ""}⌘${key}`;
  return `Ctrl+${opts.shift ? "Shift+" : ""}${key}`;
}

/** A line-up shortcut's label: "⌥A" on a Mac, "Alt+A" elsewhere. */
export function altShortcut(p: Platform, key: string, opts: { shift?: boolean } = {}): string {
  if (p === "mac") return `${opts.shift ? "⇧" : ""}⌥${key}`;
  return `Alt+${opts.shift ? "Shift+" : ""}${key}`;
}

/** Mouse and keyboard help rows for the Help dialog, worded for this kind of computer. */
export function helpRows(p: Platform) {
  const k = keyNames(p);
  const mac = p === "mac";
  const alt = mac ? "⌥ Option" : "Alt";
  const mouse: [string, string][] = [
    ["Select a shape", "Click it (an outline, or anywhere inside a closed shape)"],
    ["Add to selection", `${k.shift}-click or ${k.mod}-click`],
    ["Select several", "Drag a box round them on an empty part of the bed"],
    ["Resize", "Drag a corner or edge handle of the selection (Shift keeps the proportions)"],
    ["Turn", "Drag the round handle above the selection (it snaps to 15°; Shift turns freely)"],
    ["Menu", mac ? "Right-click (or Control-click) on a shape or the bed" : "Right-click on a shape or the bed"],
    ["Move a shape", "Drag it (its corners snap onto other shapes' corners, ends and middles; Shift: no snapping)"],
    ["Exact size after drawing", "Straight after drawing a rectangle, circle, oval, polygon or line, type a number: Tab to the next size, Enter to set it"],
    ["Copy by dragging", mac ? "Hold ⌥ Option while you drag a shape: a copy comes with you and the original stays put" : "Hold Alt while you drag a shape: a copy comes with you and the original stays put"],
    ["Keep it straight", mac ? "Hold ⌘ while you move shapes to go only straight across or up; while drawing, lines go in 15° steps and rectangles and ovals come out square and round" : "Hold Ctrl while you move shapes to go only straight across or up; while drawing, lines go in 15° steps and rectangles and ovals come out square and round"],
    ["Edit points", "Double-click a shape; drag points and curve handles, double-click a line to add a point"],
    ["Pan the bed", mac ? "Middle-drag, right-drag, or hold Space and drag" : "Middle-drag, right-drag, or hold Space and drag"],
    ["Zoom (towards the pointer)", mac ? "Scroll wheel, or pinch on a trackpad" : "Scroll wheel, or Ctrl + scroll"],
    ["Touch screen", "One finger drags or draws, two fingers pan and pinch to zoom"],
  ];
  const keys: [string, string][] = [
    ["V", "Select tool"],
    ["R", "Rectangle: drag a box"],
    ["C", "Circle: drag from the centre"],
    ["E", "Oval: drag a box"],
    ["P", "Polygon or star: drag from the middle to a corner"],
    ["X", "Trim: click a stretch of line between crossings to take it away"],
    ["L", "Line: drag from one end to the other"],
    ["T", "Text: click where the words start, then type them in the panel"],
    ["Q", "QR code: click where it goes, then type the address in the panel"],
    ["M", "Measure: drag between two points"],
    ["Esc", "Back to the Select tool, then clear the selection"],
    ["F", "Zoom to fit the bed"],
    ["Arrow keys", "Nudge the selected shapes 1 mm (10 mm with Shift; change the step in Settings)"],
    [`${alt} + arrow keys`, "Nudge 0.1 mm (0.5 mm with Shift)"],
    [`${k.mod} + K`, "Find an action: type what you want to do (flip, dashes, same width…)"],
    [`${k.mod} + ${k.shift} + V`, "Paste in place (exactly where the shapes were copied from)"],
    [`${k.mod} + I`, "Select everything else"],
    [`${k.mod} + ] / [`, "Bring to front / send to back"],
    [k.del, "Delete the selected shapes (while editing points: the picked point)"],
    [`${k.mod} + C / X / V`, "Copy, cut and paste shapes (also between JuraCUT tabs; paste an SVG, a picture or words too)"],
    [`${k.mod} + D`, "Duplicate the selected shapes (move the copy, then again: each copy goes the same step on)"],
    [`${k.shift} + F`, "Zoom in on the selected shapes"],
    [`${alt} + A / D`, "Line up left edges / right edges"],
    [`${alt} + W / S`, "Line up tops / bottoms"],
    [`${alt} + H / V`, "Line up middles across / up and down"],
    [`${alt} + C`, "Centre the selected shapes on the bed"],
    [`${alt} + ${k.shift} + H / V`, "Space out evenly across / up and down"],
    [`${k.mod} + A`, "Select every shape"],
    [`${k.mod} + Z`, "Undo"],
    [mac ? `${k.mod} + ${k.shift} + Z  or  ${k.mod} + Y` : `${k.mod} + Y  or  ${k.mod} + ${k.shift} + Z`, "Redo"],
    [`${k.mod} + S`, "Save to a .juracut file: the Save window opens at the file you had, to save over it or choose a new name"],
    [`${k.mod} + O`, "Open a .juracut file, or an SVG or DXF drawing (or drag one onto the window)"],
    ["?", "Show this help"],
  ];
  return { mouse, keys };
}
