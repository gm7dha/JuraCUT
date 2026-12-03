/**
 * Saved settings for the island windows: pick one to put it all back (the island and every setting), save the window's
 * settings under a name, or delete one. Kept in this browser (localStorage), one list per window.
 */
import { useState } from "react";
import { freePresetName, presetName, readPresets, withoutPreset, withPreset, type Preset } from "../model/presets";

function readKept<T extends object>(key: string, defaults: T, optional: readonly string[]): Preset<T>[] {
  try {
    return readPresets(localStorage.getItem(key), defaults, optional);
  } catch {
    return [];
  }
}

export function PresetBar<T extends object>({
  storageKey,
  defaults,
  optional,
  current,
  suggested,
  onLoad,
  onToast,
}: {
  storageKey: string;
  defaults: T;
  optional: readonly string[];
  /** The window's settings now, as a preset would keep them (without its name). */
  current: () => Omit<Preset<T>, "name">;
  /** A name to offer when saving (the island's). */
  suggested: string;
  onLoad: (p: Preset<T>) => void;
  onToast: (text: string) => void;
}) {
  const [list, setList] = useState(() => readKept(storageKey, defaults, optional));
  const [chosen, setChosen] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const keep = (next: Preset<T>[]) => {
    setList(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      return true;
    } catch {
      onToast("This browser wouldn't keep the presets (its storage may be full or turned off).");
      return false;
    }
  };
  const save = () => {
    const name = presetName(naming ?? "");
    if (!name) return;
    const replaced = list.some((p) => p.name === name);
    if (keep(withPreset(list, { name, ...current() }))) onToast(replaced ? `Saved over the preset “${name}”.` : `Saved the preset “${name}”.`);
    setChosen(name);
    setNaming(null);
  };
  const use = (name: string) => {
    setChosen(name);
    const p = list.find((q) => q.name === name);
    if (p) onLoad(p);
  };
  return (
    <div className="preset-bar">
      <div className="field-label">Presets</div>
      {naming === null ? (
        <div className="preset-row">
          <select value={chosen} onChange={(e) => use(e.target.value)} aria-label="Presets" disabled={!list.length}>
            <option value="">{list.length ? "Use a saved preset…" : "No presets saved yet"}</option>
            {list.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="text-button" onClick={() => setNaming(chosen || freePresetName(list, suggested))} title="Keep the island and all of these settings under a name, to use again later.">
            Save…
          </button>
          <button
            type="button"
            className="text-button"
            disabled={!chosen}
            onClick={() => {
              keep(withoutPreset(list, chosen));
              onToast(`Deleted the preset “${chosen}”.`);
              setChosen("");
            }}
            title="Delete the chosen preset."
          >
            Delete
          </button>
        </div>
      ) : (
        <div className="preset-row">
          <input
            type="text"
            value={naming}
            autoFocus
            maxLength={60}
            aria-label="Preset name"
            placeholder="Name for these settings"
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <button type="button" className="primary-button" disabled={!presetName(naming)} onClick={save}>
            {list.some((p) => p.name === presetName(naming)) ? "Save over it" : "Save"}
          </button>
          <button type="button" className="text-button" onClick={() => setNaming(null)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
