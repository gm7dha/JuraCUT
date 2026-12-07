/**
 * The "Base for a printed puzzle" window: a frame board with the puzzle's rectangle cut through it, engraved round the
 * window as Island in slices' base is, and a backing board under it (model/puzzleBase.ts). JuraCAD's Island puzzle opens
 * it filled in (its "Make a base in JuraCUT"); it also opens from the Library's Maps section.
 */
import { useEffect, useMemo, useState } from "react";

import type { Pt } from "../geometry/segments";
import { itemOutlines } from "../model/shapes";
import { newId } from "../model/document";
import { BRIDGE, TONGUE } from "../model/baseWindow";
import { BRAND_ISLANDS, LEAST_ROOM, MOST_ROOM, readRoom, ROOM_KEY, boardSize, windowShape, frameNote, puzzleBaseItems, sizeFromSent, puzzleBaseProblems, PUZZLE_BASE_DEFAULTS, windowSize, wordsFit, type BaseArt, type PuzzleBaseSpec } from "../model/puzzleBase";
import { useDocument, useStore } from "../model/store";
import { BRAND_VERSION, isBrandArt, type BrandArt } from "../terrain/slices";
import { Icons } from "./icons";
import { Num } from "./islandPlace";
import { Modal } from "./Modal";
import { takeSentBase } from "./puzzleBaseState";

/** Coast & Contour's artwork: the island's own when there is some, else (for the logo) Britain's, which has the same logo. */
function useArt(islandId: string | undefined): BaseArt | null {
  const [art, setArt] = useState<BaseArt | null>(null);
  useEffect(() => {
    let live = true;
    const get = (id: string) =>
      fetch(`${import.meta.env.BASE_URL}brand/${encodeURIComponent(id)}.json?v=${BRAND_VERSION}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((v: unknown) => (isBrandArt(v) ? (v as BrandArt) : null))
        .catch(() => null);
    void (async () => {
      const own = islandId && BRAND_ISLANDS.includes(islandId) ? await get(islandId) : null;
      const logoFrom = own ?? (await get("great-britain"));
      if (live) setArt(logoFrom ? { logo: logoFrom.logo, ...(own ? { name: own.name } : {}) } : null);
    })();
    return () => {
      live = false;
    };
  }, [islandId]);
  return art;
}

/** The room round the puzzle chose last (kept in this browser), else the usual. */
function keptRoom(): number {
  try {
    return readRoom(localStorage.getItem(ROOM_KEY));
  } catch {
    return readRoom(null);
  }
}
function keepRoom(v: number) {
  try {
    localStorage.setItem(ROOM_KEY, String(v));
  } catch {
    // Not kept (private browsing): the usual next time.
  }
}

export function PuzzleBaseDialog() {
  const doc = useDocument();
  const close = () => useStore.getState().openDialog(null);
  // What JuraCAD sent, taken once when the window opens.
  const [sent] = useState(() => takeSentBase());
  // The room round the puzzle, for every base: what was chosen last time (after a test cut), else the usual (USUAL_ROOM).
  const [room] = useState(keptRoom);
  const [spec, setSpec] = useState<PuzzleBaseSpec>(() => ({
    ...PUZZLE_BASE_DEFAULTS,
    clearance: room,
    ...(sent ? { ...sizeFromSent(sent, true, room), name: sent.name, details: sent.details ?? "" } : {}),
    ...(sent?.seaTop !== undefined ? { frame: Math.round(sent.seaTop * 10) / 10 } : doc.material.thickness > 0 ? { frame: doc.material.thickness } : {}),
  }));
  const set = <K extends keyof PuzzleBaseSpec>(k: K, v: PuzzleBaseSpec[K]) => setSpec((s) => ({ ...s, [k]: v }));
  // Typing a size by hand makes a rectangle (the outline sent is for one size only); the tick puts the shape back.
  const setSize = (k: "width" | "height", v: number) => setSpec((s) => ({ ...s, [k]: v, windows: undefined }));
  const shapeTo = (on: boolean) =>
    setSpec((s) => {
      if (!sent?.windows) return { ...s, windows: undefined };
      const { clearance: _room, ...size } = sizeFromSent(sent, on, room);
      void _room;
      return { ...s, ...size, windows: on ? size.windows : undefined };
    });
  const shaped = windowShape(spec);
  const art = useArt(sent?.islandId);
  const shapeFailed = !!spec.windows && !shaped ? ["The puzzle's outline couldn't be made into a window — untick “Window shaped to the puzzle” for a rectangle."] : [];
  const problems = [...puzzleBaseProblems(spec), ...shapeFailed, ...wordsFit(spec, !!art?.logo)];
  const note = sent ? frameNote(spec.frame, sent.seaTop) : null;
  const [W, H] = boardSize(spec);
  const [ww, wh] = windowSize(spec);
  const tooBig = W > doc.bed[0] || H > doc.bed[1];

  // The preview: the frame from above (the window, the engraving), from the same shapes that go on the bed.
  const items = useMemo(() => {
    let n = 0;
    return puzzleBaseItems(spec, art, () => `p${n++}`);
  }, [spec, art]);
  const frameItems = items.filter((it) => it.group === items[0].group);
  const d = (pts: Pt[]) => "M" + pts.map((p) => `${p[0].toFixed(2)},${(H - p[1]).toFixed(2)}`).join("L") + "Z";
  const paths = frameItems.map((it) => {
    const outlines = itemOutlines(it);
    const pts = outlines.map((o) =>
      d(
        o.segments.flatMap((s): Pt[] =>
          s.kind === "line" ? [s.from] : s.kind === "arc" ? [s.from, s.mid] : s.kind === "bezier" ? [s.from, s.c1, s.c2] : s.kind === "circle" ? [[s.center[0] + s.radius, s.center[1]]] : "from" in s ? [s.from] : [],
        ),
      ),
    );
    return { d: pts.join(" "), op: it.op, kind: it.kind };
  });

  const insert = () => {
    const s = useStore.getState();
    const taken = new Set(doc.items.map((it) => it.id));
    const freshId = () => {
      const id = newId(taken);
      taken.add(id);
      return id;
    };
    const made = puzzleBaseItems(spec, art, freshId);
    s.addItems(made);
    close();
    s.requestFit();
    s.showToast(`Put the frame${spec.backing > 0 ? " and the backing" : ""} on the bed (${Math.round(W * 10) / 10} × ${Math.round(H * 10) / 10} mm). Cut the frame from ${spec.frame} mm board${spec.backing > 0 ? `, the backing from ${spec.backing} mm` : ""}.`, "success");
  };
  const fmt = (v: number) => Math.round(v * 10) / 10;

  return (
    <Modal title="Base for a printed puzzle" onClose={close} width={900}>
      <p className="small" style={{ marginTop: 0 }}>
        Two boards for a 3D printed puzzle to sit in: a frame with the puzzle's rectangle (or, from JuraCAD, its own outline) cut right through it, engraved round the edge, glued onto a backing board. The puzzle drops into the window; printed with its sea as high as the frame is thick (JuraCAD's “Sit in a base”), its sea is level with the frame.
      </p>
      {sent && (
        <p className="small">
          From JuraCAD: a puzzle of {fmt(sent.width)} × {fmt(sent.height)} mm{sent.windows ? " across, following its coast" : ""}
          {sent.seaTop !== undefined ? `, its ${sent.windows ? "sea (or coast)" : "sea"} ${fmt(sent.seaTop)} mm above its underside` : ""}.
          {sent.pushed
            ? ` With its pieces pushed together (as they close up when the base stands on a stand) it's ${fmt(sent.pushed.width)} × ${fmt(sent.pushed.height)} mm, so the window is cut to that, with a little room.`
            : ""}
        </p>
      )}
      <div className="trace-layout">
        <div className="trace-preview">
          <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} preserveAspectRatio="xMidYMid meet" className="slices-preview" role="img" aria-label="Preview of the frame">
            {paths.map((p, i) => (
              <path key={i} d={p.d} fillRule="evenodd" fill={i === 0 ? "#c9a172" : p.op === "engrave" ? "#3e2714" : i === 1 ? "#f4efe6" : "none"} stroke={p.op === "engrave" ? "none" : "#5a3a1c"} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <p className="muted small">
            Frame and backing {fmt(W)} × {fmt(H)} mm;{" "}
            {shaped
              ? `the window shaped to the puzzle (${shaped.windows === 1 ? "one window" : `${shaped.windows} windows`}), ${fmt(ww)} × ${fmt(wh)} mm across.`
              : `the window ${fmt(ww)} × ${fmt(wh)} mm.`}{" "}
            Words show on the bed once they're put there.
          </p>
        </div>
        <div className="trace-side">
          <div className="field-label">The puzzle</div>
          <div className="field-row">
            <Num label="Width" value={spec.width} onChange={(v) => setSize("width", v)} unit="mm" min={20} max={1000} step={0.1} hint="The finished puzzle's outside width, put together with its pieces pushed together (JuraCAD shows it as “Pushed together”)." />
            <Num label="Height" value={spec.height} onChange={(v) => setSize("height", v)} unit="mm" min={20} max={1000} step={0.1} hint="The finished puzzle's outside height (north to south), put together." />
            <Num
              label="Room round the puzzle"
              value={spec.clearance}
              onChange={(v) => {
                set("clearance", v);
                if (v >= LEAST_ROOM && v <= MOST_ROOM) keepRoom(v);
              }}
              unit="mm"
              min={LEAST_ROOM}
              max={MOST_ROOM}
              step={0.05}
              hint="How far the window's edge is from the puzzle's outline as JuraCAD makes it, all round. Usually −0.7 mm: the window is drawn a little inside the outline, because the printed puzzle and the laser's cut make the real gap bigger (from a test cut of the Arran base). After a test cut: bigger if the puzzle is too tight, smaller (more minus) if it's loose. Kept for next time. Export without the kerf allowance."
            />
          </div>
          {sent?.windows && (
            <label className="check-row" title="The window follows the puzzle's own outline (the coast, or its border of sea), the room bigger all round. Unticked, or with a size typed by hand, it's a rectangle.">
              <input type="checkbox" checked={!!spec.windows} onChange={(e) => shapeTo(e.target.checked)} /> Window shaped to the puzzle
            </label>
          )}
          {shaped && (
            <p className="muted small">
              Shaped to the puzzle's outline ({shaped.windows === 1 ? "one window" : `${shaped.windows} windows`}). Tongues of frame narrower than {TONGUE} mm poking into inlets of the coast are cut away with the window, and windows nearer each other than {BRIDGE} mm are joined, so no strip of the frame is too thin to keep.
              {shaped.loose ? ` ${shaped.loose === 1 ? "One bit" : `${shaped.loose} bits`} of the frame inside the window come${shaped.loose === 1 ? "s" : ""} out loose: glue ${shaped.loose === 1 ? "it" : "them"} onto the backing where ${shaped.loose === 1 ? "it was" : "they were"} cut.` : ""}
            </p>
          )}
          <div className="field-label">The boards</div>
          <div className="field-row">
            <Num label="Frame" value={spec.frame} onChange={(v) => set("frame", v)} unit="mm" min={1} max={25} step={0.5} hint="The top board's thickness: the puzzle's sea is level with it when the sea is printed this high." />
            <Num label="Backing" value={spec.backing} onChange={(v) => set("backing", v)} unit="mm" min={0} max={25} step={0.5} hint="The board under it, the same size (0: none — it goes on something else)." />
            <Num label="Frame round it" value={spec.margin} onChange={(v) => set("margin", v)} unit="mm" min={5} max={100} hint="How wide the frame is beside and above the window (the strip below has the engraving too)." />
            <Num label="Corners" value={spec.radius} onChange={(v) => set("radius", v)} unit="mm" min={0} max={30} hint="The boards' corners rounded." />
          </div>
          {note && <p className="error-text small">{note}</p>}
          <label className="check-row" title="A half-round notch out of each side of the window, to get a finger under the puzzle and lift it out.">
            <input type="checkbox" checked={spec.notches} onChange={(e) => set("notches", e.target.checked)} /> Finger notches to lift the puzzle out{shaped ? " (where the window comes nearest each side)" : ""}
          </label>
          <label className="check-row" title="The name, a details line, the north arrow and Coast & Contour's logo, engraved in a strip under the window.">
            <input type="checkbox" checked={spec.engrave} onChange={(e) => set("engrave", e.target.checked)} /> Coast & Contour engraving under the window
          </label>
          {spec.engrave && (
            <>
              <label className="field">
                <span>Name</span>
                <input value={spec.name} onChange={(e) => set("name", e.target.value.slice(0, 60))} aria-label="Name" />
              </label>
              <label className="field">
                <span>Details</span>
                <input value={spec.details} onChange={(e) => set("details", e.target.value.slice(0, 160))} aria-label="Details" />
              </label>
              {!art?.name && <p className="muted small">{art?.logo ? "The name is engraved in Inter bold capitals (Coast & Contour's own lettering is only to hand for its 13 isles)." : "Coast & Contour's logo isn't to hand (offline?): the name, details and north arrow are engraved."}</p>}
            </>
          )}
          {tooBig && <p className="error-text small">The boards ({fmt(W)} × {fmt(H)} mm) are bigger than the laser's {doc.bed[0]} × {doc.bed[1]} mm bed.</p>}
          {problems.map((p) => (
            <p key={p} className="error-text small">
              {p}
            </p>
          ))}
        </div>
      </div>
      <details className="relief-how">
        <summary>How to make it</summary>
        <ol className="small">
          <li>Cut the frame from a board as thick as the puzzle's sea is high, and the backing from any board. Export without the kerf allowance (the room round the puzzle was worked out from a cut made that way). If the puzzle is too tight or loose after a test cut, change the room round the puzzle (it's kept for next time).</li>
          <li>In Bambu Suite, set the red lines to Laser cutting and the black areas (the name, details, arrow and logo) to Laser fill engraving; engrave first, then cut.</li>
          <li>Glue the frame onto the backing, edges level, and drop the puzzle into the window.</li>
        </ol>
      </details>
      <div className="modal-actions">
        <button type="button" className="text-button" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary-button" disabled={puzzleBaseProblems(spec).length > 0} onClick={insert}>
          <Icons.Plus size={18} /> Put on the bed
        </button>
      </div>
    </Modal>
  );
}
