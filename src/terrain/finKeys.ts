/**
 * Keyed tabs for Island in slices (pure): each fin's tabs are given their own sizes and places so that it goes into its
 * own row of slots only — not into another fin's row, not further along its own, and not turned end for end. Then the
 * fins need no numbers.
 *
 * Every row of slots lies along one straight line, so it's worked in one dimension: a fin "fits" a row when there is
 * some distance it can be slid along it at which every tab lies wholly inside a slot (a narrow tab in a wide slot counts:
 * it would go in). Each tab, for each slot, allows an interval of slides; the fin fits where every tab has one.
 */

export interface KeyFin {
  /** Which line of the board it stands on: fins on the same line share a row of slots. */
  line: string;
  /** Where it starts along that line (mm), so fins on one line can be compared. */
  start: number;
  length: number;
  /** The usual tab size along the fin (mm). */
  tab: number;
  /** The usual tab middles (mm along the fin). */
  wanted: number[];
  /** Whether a tab of this size may go here (clear of the ends, of crossings…). */
  free: (c: number, w: number) => boolean;
}

export interface Tab {
  /** Its middle, mm along the fin. */
  c: number;
  /** Its size along the fin (mm). */
  w: number;
}

export interface KeyedFin {
  tabs: Tab[];
  /** True when it fits only its own slots, the right way round. */
  unique: boolean;
}

/** Tabs at least this far apart (mm of board between their slots). */
export const TAB_GAP = 2;
/** The sizes tried, added to the usual tab size (mm): more than the fit apart, so a size tells. */
export const WIDTH_STEPS = [0, 3, -3];
/** A tab this much bigger than a slot (mm) is still taken to go in: plywood squashes, kerf varies. */
export const SQUEEZE = 0.4;
/** Small tab sizes (mm) a short fin may use, so it has room for two tabs of different sizes. */
export const SMALL_TABS = [3, 4];
/** How far a short fin's end tabs stay from its ends (mm) — the same as the usual tabs do. */
const TAB_ENDS = 3;
/** A fin shorter than this many usual tabs is short: it may use the small sizes. */
const SHORT = 4;
/** Tries per fin before it's left with its number. */
const TRIES = 400;

type Span = [number, number];
type Slot = { x: number; v: number };

/** Every slide (along the row) at which all the tabs (at `ps`, sizes `ws`) lie inside slots of the row. */
export function slides(ps: number[], ws: number[], row: Slot[], fit: number): Span[] {
  let out: Span[] | null = null;
  for (let k = 0; k < ps.length; k++) {
    const own: Span[] = [];
    for (const m of row) {
      const half = (m.v + fit + SQUEEZE) / 2;
      const lo = m.x - half - (ps[k] - ws[k] / 2);
      const hi = m.x + half - (ps[k] + ws[k] / 2);
      if (hi >= lo) own.push([lo, hi]);
    }
    if (out === null) out = own;
    else {
      const next: Span[] = [];
      for (const a of out) for (const b of own) if (Math.min(a[1], b[1]) >= Math.max(a[0], b[0])) next.push([Math.max(a[0], b[0]), Math.min(a[1], b[1])]);
      out = next;
    }
    if (!out.length) return [];
  }
  return out ?? [];
}

/** Whether a fin's tabs go into a row anywhere other than its own place (`home`: its slide there, or null). */
export function fitsWrongly(tabs: Tab[], length: number, row: Slot[], fit: number, home: number | null): boolean {
  if (!tabs.length) return true;
  const ws = tabs.map((t) => t.w);
  for (const turned of [false, true]) {
    const ps = tabs.map((t) => (turned ? length - t.c : t.c));
    for (const [lo, hi] of slides(ps, ws, row, fit)) {
      // The right way round at its own place (give or take the play) is where it belongs.
      if (!turned && home !== null && lo <= home + 1e-6 && hi >= home - 1e-6) {
        if (hi - lo <= 2 * (fit + SQUEEZE) + 1e-6) continue;
        // A wide span through home means it can also slide along to somewhere else that holds it.
        return true;
      }
      return true;
    }
  }
  return false;
}

function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The tabs laid out: sizes and places that are allowed, or null. */
function laid(f: KeyFin, cs: number[], ws: number[]): Tab[] | null {
  const tabs = cs.map((c, k) => ({ c, w: ws[k] })).sort((p, q) => p.c - q.c);
  for (let k = 0; k < tabs.length; k++) {
    if (!(tabs[k].w >= 3) || !f.free(tabs[k].c, tabs[k].w)) return null;
    if (k && tabs[k].c - tabs[k - 1].c < (tabs[k].w + tabs[k - 1].w) / 2 + TAB_GAP) return null;
  }
  return tabs;
}

/**
 * Tabs for every fin, each fin keyed to its own slots where that can be done (`unique`). A fin with room for only one tab
 * can't be told from itself turned round, so it keeps its number.
 */
export function keyTabs(fins: KeyFin[], fit: number, seed = 1): KeyedFin[] {
  // Which fins choose first changes what's left for the rest, so it's done a few times: each time the fins left
  // numbered go first (shortest first, then the rest shortest first), from a fresh random start. The best is kept.
  const byLength = (list: number[]) => [...list].sort((p, q) => fins[p].length - fins[q].length || p - q);
  let order = byLength(fins.map((_, i) => i));
  let best: KeyedFin[] | null = null;
  const numbered = (r: KeyedFin[]) => r.filter((k) => !k.unique).length;
  for (let round = 0; round < ROUNDS; round++) {
    const result = keyPass(fins, fit, seed + round * 7919, order);
    if (!best || numbered(result) < numbered(best)) best = result;
    if (!numbered(best)) break;
    const left = result.map((k, i) => (k.unique ? -1 : i)).filter((i) => i >= 0);
    order = [...byLength(left), ...byLength(order.filter((i) => result[i].unique))];
  }
  return best!;
}

/** Rounds of keying tried (each about as quick as the islands' other maths). */
const ROUNDS = 6;

function keyPass(fins: KeyFin[], fit: number, seed: number, order: number[]): KeyedFin[] {
  const rnd = random(seed);
  const out: KeyedFin[] = fins.map(() => ({ tabs: [], unique: false }));
  const rows = new Map<string, Slot[]>();
  const rowOf = (line: string) => rows.get(line) ?? [];
  const slotsOf = (i: number, tabs: Tab[]): Slot[] => tabs.map((t) => ({ x: fins[i].start + t.c, v: t.w }));
  const done: number[] = [];
  // A fin's place in a row, as a slide: where its own start is.
  const wrong = (i: number, tabs: Tab[], line: string, row: Slot[]) => fitsWrongly(tabs, fins[i].length, row, fit, fins[i].line === line ? fins[i].start : null);

  // In the order given: the fins that choose first are kept clear of the others' slots by those that come later.
  for (const i of order) {
    const f = fins[i];
    const usualSizes = WIDTH_STEPS.map((d) => f.tab + d).filter((w) => w >= 3);
    const short = f.length < SHORT * f.tab;
    const sizes = short ? [...new Set([...SMALL_TABS, ...usualSizes])].sort((a, b) => a - b) : usualSizes;
    const n = Math.max(f.wanted.length, 2);
    const candidates = function* (): Generator<Tab[]> {
      // First the usual places, with the end tabs' sizes told apart.
      const usual = laid(f, f.wanted, f.wanted.map((_, k) => (k === f.wanted.length - 1 && k > 0 ? f.tab + WIDTH_STEPS[1] : f.tab)));
      if (usual) yield usual;
      for (let t = 0; t < TRIES; t++) {
        const count = t < TRIES / 2 ? n : Math.max(1, n + (t % 3) - 1);
        const ws = Array.from({ length: count }, () => sizes[Math.floor(rnd() * sizes.length)]);
        const span = f.length - 6 - ws.reduce((a, b) => a + b, 0);
        if (span < 0 && count > 1) continue;
        // Spread along the fin, each nudged a little at random.
        const cs: number[] = [];
        let x = 3;
        for (let k = 0; k < count; k++) {
          const share = count === 1 ? span / 2 : span / (count - 1);
          const jitter = (rnd() - 0.5) * Math.min(12, Math.max(0, share * 0.8));
          cs.push(x + ws[k] / 2 + (count === 1 ? span / 2 : 0) + jitter);
          x += ws[k] + (count === 1 ? 0 : share);
        }
        const tabs = laid(f, cs, ws);
        if (tabs) yield tabs;
        // A short fin's two tabs pushed out to its ends: as far apart as they go, so together they're wider than a slot.
        if (count === 2 && short) {
          const ends = laid(f, [TAB_ENDS + ws[0] / 2, f.length - TAB_ENDS - ws[1] / 2], ws);
          if (ends) yield ends;
        }
      }
    };
    let chosen: Tab[] | null = null;
    let fallback: Tab[] | null = null;
    for (const tabs of candidates()) {
      fallback ??= tabs;
      if (tabs.length < 2) continue;
      const row = [...rowOf(f.line), ...slotsOf(i, tabs)];
      // It must go nowhere but its own place: not into another row, nor its own another way…
      let ok = !wrong(i, tabs, f.line, row);
      for (const [line, other] of rows) if (ok && line !== f.line && wrong(i, tabs, line, other)) ok = false;
      // …and no fin already keyed may now go into its row.
      for (const j of done) if (ok && out[j].unique && wrong(j, out[j].tabs, f.line, row)) ok = false;
      if (ok) {
        chosen = tabs;
        break;
      }
    }
    const tabs = chosen ?? fallback ?? [];
    out[i] = { tabs, unique: !!chosen };
    rows.set(f.line, [...rowOf(f.line), ...slotsOf(i, tabs)]);
    done.push(i);
  }
  // A last check: a keyed fin that goes into any row but its own place (a fin that couldn't be keyed may have put its
  // slots where it does) keeps its number after all.
  for (let i = 0; i < fins.length; i++) {
    if (!out[i].unique) continue;
    for (const [line, row] of rows)
      if (wrong(i, out[i].tabs, line, row)) {
        out[i] = { ...out[i], unique: false };
        break;
      }
  }
  return out;
}
