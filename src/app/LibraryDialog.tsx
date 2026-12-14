/**
 * The design library window, laid out like JuraCAD's: a search box and the
 * designs as cards (a small drawing, name and description) under headings;
 * pick one to see its sizes beside a live preview, then put it on the bed.
 */
import { useEffect, useMemo, useState } from "react";

import { groupDesigns, searchDesigns } from "../library/browse";
import { defaultValues, designProblems, LIBRARY, makeDesign, type DesignInput, type LibraryDesign, type Values } from "../library/designs";
import { pathsBox } from "../geometry/segments";
import { itemOutlines } from "../model/shapes";
import { useDocument, useStore } from "../model/store";
import type { Item } from "../model/types";
import { itemPathData } from "./BedView";
import { Modal } from "./Modal";
import { lockMapPuzzles, syncPuzzleLock, unlockMapPuzzles, usePuzzleLock } from "./puzzleLockState";
import { useMyShapes } from "./myShapesState";
import type { MyShape } from "../model/myShapes";

/** A design's small drawing (fixed markup written in the code, never user data). */
function DesignIcon({ design, size = 44 }: { design: LibraryDesign; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: design.icon }}
    />
  );
}

function DesignCard({ design, onPick }: { design: LibraryDesign; onPick: (d: LibraryDesign) => void }) {
  return (
    <button type="button" className="library-card" onClick={() => onPick(design)} aria-label={`${design.name}: ${design.description}`}>
      <DesignIcon design={design} />
      <span className="library-card-text">
        <b>{design.name}</b>
        <span className="muted small">{design.description}</span>
      </span>
    </button>
  );
}

/** What the design will put on the bed, drawn to fit. */
function Preview({ items, name }: { items: Item[] | null; name: string }) {
  if (!items || !items.length) return <div className="library-preview empty muted small">The preview shows once the sizes work.</div>;
  const box = pathsBox(items.flatMap((it) => itemOutlines(it).map((o) => ({ layer: "outer" as const, ...o }))));
  if (!box) return <div className="library-preview empty muted small">Nothing to show yet.</div>;
  const pad = Math.max(box[2] - box[0], box[3] - box[1]) * 0.05 + 1;
  const vb = `${box[0] - pad} ${-(box[3] + pad)} ${box[2] - box[0] + 2 * pad} ${box[3] - box[1] + 2 * pad}`;
  return (
    <svg className="library-preview" viewBox={vb} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Preview of the ${name.toLowerCase()}`}>
      <g transform="scale(1 -1)">
        {items.map((it) => (
          <path key={it.id} d={itemPathData(it)} className={`preview-${it.op}`} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}

/** A small drawing of saved shapes (their own outlines, fitted). */
function ShapesThumb({ items }: { items: Item[] }) {
  const box = pathsBox(items.flatMap((it) => itemOutlines(it).map((o) => ({ layer: "outer" as const, ...o }))));
  if (!box) return <span className="my-shape-thumb" />;
  const pad = Math.max(box[2] - box[0], box[3] - box[1]) * 0.06 + 0.5;
  const vb = `${box[0] - pad} ${-(box[3] + pad)} ${box[2] - box[0] + 2 * pad} ${box[3] - box[1] + 2 * pad}`;
  return (
    <svg className="my-shape-thumb" viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g transform="scale(1 -1)">
        {items.map((it) => (
          <path key={it.id} d={itemPathData(it)} className={`preview-${it.op}`} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}

/** My shapes: saved shapes, put on the bed with a click; ✕ deletes one (asking first). */
function MyShapesCards({ shapes, onPut }: { shapes: MyShape[]; onPut: (m: MyShape) => void }) {
  const remove = useMyShapes((m) => m.remove);
  return (
    <div className="library-grid">
      {shapes.map((m) => (
        <div key={m.name} className="my-shape-card">
          <button type="button" className="library-card" onClick={() => onPut(m)} aria-label={`Put ${m.name} on the bed`} title="Put it on the bed">
            <ShapesThumb items={m.items} />
            <span className="library-card-text">
              <b>{m.name}</b>
              <span className="muted small">
                {m.items.length} {m.items.length === 1 ? "shape" : "shapes"}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="icon-button small my-shape-delete"
            aria-label={`Delete ${m.name} from My shapes`}
            title="Delete it from My shapes"
            onClick={() => window.confirm(`Delete "${m.name}" from My shapes? This can't be undone.`) && remove(m.name)}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

function InputRow({ input, value, onChange }: { input: DesignInput; value: Values[string]; onChange: (v: Values[string]) => void }) {
  const id = `lib-${input.key}`;
  return (
    <div className="library-input">
      {input.kind === "toggle" ? (
        <label className="library-toggle">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {input.label}
        </label>
      ) : (
        <>
          <label htmlFor={id}>{input.label}</label>
          {input.kind === "text" ? (
            input.multiline ? (
              <textarea id={id} className="library-words" rows={Math.min(4, Math.max(2, String(value ?? "").split("\n").length))} value={String(value ?? "")} maxLength={200} onChange={(e) => onChange(e.target.value)} />
            ) : (
              <input id={id} className="library-words" value={String(value ?? "")} maxLength={200} onChange={(e) => onChange(e.target.value)} />
            )
          ) : input.kind === "choice" || input.kind === "font" ? (
            <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)}>
              {input.choices?.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="library-number">
              <input id={id} inputMode="decimal" value={String(value ?? "")} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
              {input.unit && <span className="muted">{input.unit}</span>}
            </span>
          )}
        </>
      )}
      {input.help && <p className="muted small">{input.help}</p>}
    </div>
  );
}

/** The map designs: each opens a window of its own rather than a design's sizes. */
const MAP_CARDS: { dialog: "island" | "slices" | "puzzleBase" | "etch" | "loch"; name: string; text: string; icon: string; words: string[] }[] = [
  {
    dialog: "island",
    name: "Island relief",
    text: "A real island carved into a board — the hills stand up from the sea — cut out in one piece or as a jigsaw, with a frame if you like.",
    icon: '<path d="M9 31c3-9 8-15 14-17 4-1 6 3 10 2 5-1 8 4 6 9-2 6-8 11-16 12-8 1-15-1-14-6z"/><path d="M17 27c3-4 6-7 9-7 3 0 4 3 7 3" stroke-dasharray="2 2"/><path d="M22 22l3-4 3 4" />',
    words: ["island", "map", "relief", "terrain", "carve", "carved", "contour", "contours", "jigsaw", "puzzle", "hill", "mountain", "3d", "topographic", "topo"],
  },
  {
    dialog: "slices",
    name: "Island in slices",
    text: "A real island as standing plywood fins slotted into a base — each fin a slice of the land, its top edge the hills — the island's own shape, with nearby islands if you like.",
    icon: '<path d="M8 38h32"/><path d="M11 38v-6c3-2 5-6 8-6s5 3 8 2 4-4 7-4 3 4 4 8v6"/><path d="M14 33v-4c3-2 5-6 8-5s4 2 7 1 4-2 6 0"/><path d="M18 28v-3c2-1 4-4 6-3s3 1 5 0"/>',
    words: ["island", "map", "slice", "slices", "sliced", "fins", "fin", "layered", "relief", "terrain", "contour", "contours", "hill", "mountain", "3d", "topographic", "topo", "wall", "art", "profile", "ridge"],
  },
  {
    dialog: "etch",
    name: "Contour etch",
    text: "A real island etched into wood as a map: coast, contour lines (the hundreds thicker), and whichever roads, paths up the hills, rivers, lochs, woods and names you choose.",
    icon: '<path d="M9 31c3-9 8-15 14-17 4-1 6 3 10 2 5-1 8 4 6 9-2 6-8 11-16 12-8 1-15-1-14-6z"/><path d="M16 29c2-6 6-10 10-10 3 0 4 2 7 2 3 0 4 3 3 6-1 3-5 6-10 6-5 0-11-1-10-4z"/><path d="M22 27c1-3 3-5 5-4s3 2 2 4-4 2-7 0z"/><path d="M12 36l6-4 5 1" stroke-dasharray="1.5 1.5"/>',
    words: ["contour", "contours", "etch", "etching", "engrave", "map", "island", "topographic", "topo", "ordnance", "survey", "os", "roads", "paths", "hills", "lines", "wood"],
  },
  {
    dialog: "loch",
    name: "Loch depths",
    text: "A loch's depths traced from the Bathymetrical Survey's charts (1897–1909): the shore and depth contours to etch, or sent to JuraCAD for a stepped 3D model.",
    icon: '<path d="M7 26c4-8 10-12 18-12 8 0 15 4 16 10 1 6-6 10-17 10S5 32 7 26z"/><path d="M13 26c3-5 7-7 12-7s10 3 10 6-4 5-11 5-12-1-11-4z"/><path d="M20 25c2-2 4-3 6-3s4 1 4 2-2 2-5 2-6 0-5-1z"/>',
    words: ["loch", "lochs", "lake", "lakes", "depth", "depths", "bathymetry", "bathymetric", "survey", "murray", "pullar", "water", "contour", "contours", "chart", "ness", "lomond", "morar"],
  },
  {
    dialog: "puzzleBase",
    name: "Base for a printed puzzle",
    text: "A frame board with a 3D printed puzzle's rectangle cut through it, engraved round the edge, on a backing board — JuraCAD's Island puzzle fills it in.",
    icon: '<rect x="6" y="8" width="36" height="32" rx="3"/><rect x="12" y="12" width="24" height="18"/><path d="M14 27c3-6 6-9 9-8s4 4 7 3 3-3 4-3"/><path d="M16 35h16"/>',
    words: ["base", "frame", "board", "stand", "puzzle", "printed", "island", "map", "tray"],
  },
];

function MapCard({ card }: { card: (typeof MAP_CARDS)[number] }) {
  const openDialog = useStore((s) => s.openDialog);
  return (
    <button type="button" className="library-card" onClick={() => openDialog(card.dialog)} aria-label={`${card.name}: ${card.text}`}>
      <svg width={44} height={44} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: card.icon }} />
      <span className="library-card-text">
        <b>{card.name}</b>
        <span className="muted small">{card.text}</span>
      </span>
    </button>
  );
}

function Padlock({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" className="library-padlock">
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

/** The password box shown in place of the Maps section while it's locked (JuraCAD's). */
function UnlockBox() {
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const tryIt = async () => {
    if (busy || !typed) return;
    setBusy(true);
    let ok = false;
    try {
      ok = await unlockMapPuzzles(typed);
    } catch {
      ok = false;
    }
    setBusy(false);
    if (!ok) setWrong(true);
  };
  return (
    <form
      className="library-lock"
      onSubmit={(e) => {
        e.preventDefault();
        void tryIt();
      }}
    >
      <p className="small">
        <Padlock /> This section is locked. Type the password to open it.
      </p>
      <div className="library-lock-row">
        <input type="password" aria-label="Password" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => (setTyped(e.target.value), setWrong(false))} />
        <button type="submit" className="primary-button" disabled={busy || !typed}>
          Unlock
        </button>
      </div>
      {wrong && (
        <p className="error-text small" role="alert">
          That's not the password.
        </p>
      )}
    </form>
  );
}

export function LibraryDialog() {
  const mapsOpen = usePuzzleLock((s) => s.unlocked);
  useEffect(() => syncPuzzleLock(), []);
  const doc = useDocument();
  const openDialog = useStore((s) => s.openDialog);
  const [search, setSearch] = useState("");
  const [design, setDesign] = useState<LibraryDesign | null>(null);
  const [values, setValues] = useState<Values>({});
  const found = useMemo(() => searchDesigns(search), [search]);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const myShapes = useMyShapes((m) => m.list);
  const myFound = words.length ? myShapes.filter((m) => words.every((w) => m.name.toLowerCase().includes(w))) : [];
  const mapsFound = words.length > 0 && mapsOpen ? MAP_CARDS.filter((c) => words.every((w) => c.words.some((k) => k.startsWith(w)))) : [];
  const foundCount = found.length + mapsFound.length + myFound.length;
  const groups = useMemo(() => groupDesigns(LIBRARY), []);

  const problems = design ? designProblems(design, doc.material, values) : [];
  // Numbers are kept as typed ("1." on the way to "1.5"); a box left empty or not a number is a problem, not a 0.
  const isNumber = (i: DesignInput) => i.kind === "number" || i.kind === "count";
  const unfinished = design ? design.inputs(doc.material).filter((i) => isNumber(i) && (String(values[i.key] ?? "").trim() === "" || !Number.isFinite(Number(values[i.key])))) : [];
  const ok = !!design && !problems.length && !unfinished.length;
  const made = useMemo(() => (design && ok ? makeDesign(design, doc.material, values, doc.items.map((it) => it.id)) : null), [design, ok, values, doc.material, doc.items]);

  const close = () => openDialog(null);
  const pick = (d: LibraryDesign) => {
    setDesign(d);
    setValues(defaultValues(d, doc.material));
  };
  const putSaved = (m: MyShape) => {
    const s = useStore.getState();
    s.addSavedShapes(m.items);
    close();
    s.requestFit("selection");
    s.showToast(`Put "${m.name}" on the bed.`, "success");
  };
  const insert = () => {
    if (!design || !made || !made.items.length) return;
    const s = useStore.getState();
    s.addItems(made.items);
    close();
    s.requestFit();
    s.showToast(`Put ${design.name.toLowerCase()} on the bed (${made.items.length} ${made.items.length === 1 ? "shape" : "shapes"}).${made.notes.length ? ` ${made.notes.join(" ")}` : ""}`, "success");
  };

  if (!design) {
    return (
      <Modal title="Design library" onClose={close} width={720}>
        <p className="small">Ready-made designs you can size to suit. Each is put on the bed as ordinary shapes, so you can move, change or export them like anything you'd drawn yourself.</p>
        <input className="library-search" type="search" placeholder="Search the library (box, gear, stencil…)" aria-label="Search the library" value={search} spellCheck={false} onChange={(e) => setSearch(e.target.value)} />
        {search.trim() ? (
          <section aria-live="polite">
            <h3 className="library-heading">{foundCount === 0 ? "Nothing found" : `Found ${foundCount} design${foundCount > 1 ? "s" : ""}`}</h3>
            {myFound.length > 0 && <MyShapesCards shapes={myFound} onPut={putSaved} />}
            {mapsFound.length > 0 && (
              <div className="library-grid">
                {mapsFound.map((c) => (
                  <MapCard key={c.dialog} card={c} />
                ))}
              </div>
            )}
            {foundCount === 0 ? (
              <p className="muted small">Try another word, or clear the search to see every design.</p>
            ) : found.length === 0 ? null : (
              <div className="library-grid">
                {found.map((d) => (
                  <DesignCard key={d.id} design={d} onPick={pick} />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
          <h4 className="library-group">My shapes</h4>
          {myShapes.length ? (
            <MyShapesCards shapes={myShapes} onPut={putSaved} />
          ) : (
            <p className="muted small">Shapes you save are kept here, ready to use again: select some on the bed, then "Save to My shapes" under their settings (or right-click).</p>
          )}
          <h4 className="library-group">
            {!mapsOpen && <Padlock />}Maps
          </h4>
          {mapsOpen ? (
            <>
              <div className="library-grid">
                {MAP_CARDS.map((c) => (
                  <MapCard key={c.dialog} card={c} />
                ))}
              </div>
              <p className="small">
                <button type="button" className="text-button" onClick={lockMapPuzzles}>
                  Lock this section again
                </button>
              </p>
            </>
          ) : (
            <UnlockBox />
          )}
          {groups.map((g) => (
            <div key={g.group}>
              <h4 className="library-group">{g.group}</h4>
              <div className="library-grid">
                {g.designs.map((d) => (
                  <DesignCard key={d.id} design={d} onPick={pick} />
                ))}
              </div>
            </div>
          ))}
          </>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      title={design.name}
      onClose={close}
      width={760}
      footer={
        <>
          <button type="button" className="text-button" onClick={() => setValues(defaultValues(design, doc.material))} style={{ marginRight: "auto" }}>
            Usual sizes
          </button>
          <button type="button" className="text-button" onClick={() => setDesign(null)}>
            Back
          </button>
          <button type="button" className="primary-button" onClick={insert} disabled={!made || !made.items.length} title={ok ? undefined : "Fix the sizes shown in red first"}>
            Put on the bed
          </button>
        </>
      }
    >
      <p className="small">{design.description}</p>
      <div className="library-form">
        <div className="library-inputs">
          {design.inputs(doc.material).map((i) => (
            <InputRow key={`${design.id}-${i.key}`} input={i} value={values[i.key]} onChange={(v) => setValues({ ...values, [i.key]: v })} />
          ))}
        </div>
        <div className="library-side">
          <Preview items={made?.items ?? null} name={design.name} />
          {made?.notes.map((note) => (
            <p key={note} className="small">
              {note}
            </p>
          ))}
          {unfinished.map((i) => (
            <p key={i.key} className="error-text small">
              {i.label}: type a number.
            </p>
          ))}
          {problems.map((p) => (
            <p key={p} className="error-text small">
              {p}
            </p>
          ))}
        </div>
      </div>
    </Modal>
  );
}
