/**
 * The islands besides the main one, each with a tick box: unticked ones are left out. Shared by Island relief and Island
 * in slices; each window says what it does with an island that's in (`state`).
 */
import { islandLabel, type IslandInfo } from "../terrain/islandList";

/** How many islands are listed before the rest are folded away. */
const LISTED = 12;
const NONE: string[] = [];

export interface ChoosableIsland extends IslandInfo {
  kept: boolean;
  why?: "chosen" | "small";
}

export function IslandChoice<T extends ChoosableIsland>({
  islands,
  leaveOut,
  onChange,
  state,
}: {
  islands: T[];
  leaveOut: string[];
  onChange: (v: string[]) => void;
  /** What happens to an island that isn't left out by hand (on the board, too small…). */
  state: (x: T) => string;
}) {
  const main = islands.find((x) => x.main);
  const others = islands.filter((x) => !x.main);
  if (!others.length) return <p className="small muted">There are no other islands in this area.</p>;
  const row = (x: T) => {
    const out = leaveOut.includes(x.key);
    const size = x.km2 >= 1 ? `${Math.round(x.km2 * 10) / 10} km²` : `${Math.round(x.km2 * 100) || "<1"} ha`.replace("<1 ha", "under 1 ha");
    const small = !out && x.why === "small";
    return (
      <label key={x.key} className="check-row island-row" title={`Highest point ${x.high} m`}>
        <input type="checkbox" checked={!out && !small} disabled={small} onChange={(e) => onChange(e.target.checked ? leaveOut.filter((k) => k !== x.key) : [...leaveOut, x.key])} />
        <span>
          {islandLabel(x, main)} <span className="muted">· {size} · {out ? (x.why === "chosen" ? "left out" : "leaving it out…") : x.why === "chosen" ? "putting it back…" : state(x)}</span>
        </span>
      </label>
    );
  };
  return (
    <div className="island-choice">
      <div className="small">Which islands to include:</div>
      {others.slice(0, LISTED).map(row)}
      {others.length > LISTED && (
        <details>
          <summary className="small">{others.length - LISTED} smaller ones</summary>
          {others.slice(LISTED).map(row)}
        </details>
      )}
      <div className="small">
        <button type="button" className="text-button" onClick={() => onChange(NONE)}>
          Include them all
        </button>{" "}
        ·{" "}
        <button type="button" className="text-button" onClick={() => onChange(others.map((x) => x.key))}>
          Leave them all out
        </button>
      </div>
    </div>
  );
}
