import { describe, expect, it } from "vitest";
import { fitsWrongly, keyTabs, SQUEEZE, slides, type KeyFin, type Tab } from "../src/terrain/finKeys";

/** Brute force, apart from the code under test: slide the fin along the row in small steps, both ways round. */
function goesIn(tabs: Tab[], length: number, row: { x: number; v: number }[], fit: number, home: number | null): boolean {
  if (!tabs.length) return true;
  const xs = row.map((m) => m.x);
  const lo = Math.min(...xs) - length - 20;
  const hi = Math.max(...xs) + 20;
  for (const turned of [false, true])
    for (let shift = lo; shift <= hi; shift += 0.05) {
      if (!turned && home !== null && Math.abs(shift - home) <= fit + SQUEEZE) continue;
      const inside = tabs.every((t) => {
        const c = shift + (turned ? length - t.c : t.c);
        return row.some((m) => c - t.w / 2 >= m.x - (m.v + fit + SQUEEZE) / 2 - 1e-9 && c + t.w / 2 <= m.x + (m.v + fit + SQUEEZE) / 2 + 1e-9);
      });
      if (inside) return true;
    }
  return false;
}

function fan(count: number, seed: number): KeyFin[] {
  let a = seed;
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: count }, (_, i) => {
    const length = 40 + Math.round(rnd() * 120);
    const many = Math.max(1, Math.round(length / 45));
    const room = length - 6 - 8;
    return {
      line: `0:${i}`,
      start: Math.round(rnd() * 60),
      length,
      tab: 8,
      wanted: Array.from({ length: many }, (_, j) => 3 + 4 + (many === 1 ? room / 2 : (room * j) / (many - 1))),
      free: (c: number, w: number) => c - w / 2 >= 3 && c + w / 2 <= length - 3,
    };
  });
}

describe("keyed tabs", () => {
  it("finds the slides at which tabs go into slots", () => {
    // One 8 mm tab, a 10 mm slot at 50: it goes in anywhere from 49 to 51 (give or take the squeeze).
    const s = slides([0], [8], [{ x: 50, v: 10 }], 0);
    expect(s.length).toBe(1);
    expect(s[0][0]).toBeCloseTo(49 - SQUEEZE / 2, 6);
    expect(s[0][1]).toBeCloseTo(51 + SQUEEZE / 2, 6);
    // Too wide for the slot: nowhere.
    expect(slides([0], [14], [{ x: 50, v: 10 }], 0)).toEqual([]);
  });
  it("tells a fin turned round from the right way", () => {
    const tabs = [
      { c: 10, w: 8 },
      { c: 40, w: 11 },
    ];
    const row = tabs.map((t) => ({ x: 100 + t.c, v: t.w }));
    expect(fitsWrongly(tabs, 60, row, 0.1, 100)).toBe(false);
    // The same sizes both ends: turned round, it goes in too.
    const even = [
      { c: 10, w: 8 },
      { c: 50, w: 8 },
    ];
    expect(fitsWrongly(even, 60, even.map((t) => ({ x: 100 + t.c, v: t.w })), 0.1, 100)).toBe(true);
  });
  for (const seed of [1, 7, 42]) {
    it(`keys a fan of 40 fins so each goes only in its own slots, the right way round (seed ${seed})`, () => {
      const fins = fan(40, seed);
      const fit = 0.1;
      const keyed = keyTabs(fins, fit);
      const rows = new Map<string, { x: number; v: number }[]>();
      fins.forEach((f, i) => rows.set(f.line, [...(rows.get(f.line) ?? []), ...keyed[i].tabs.map((t) => ({ x: f.start + t.c, v: t.w }))]));
      let unique = 0;
      fins.forEach((f, i) => {
        const k = keyed[i];
        // Tabs inside the fin, clear of the ends and of each other.
        for (const t of k.tabs) expect(f.free(t.c, t.w)).toBe(true);
        if (!k.unique) return;
        unique++;
        expect(k.tabs.length).toBeGreaterThanOrEqual(2);
        for (const [line, row] of rows) expect(goesIn(k.tabs, f.length, row, fit, line === f.line ? f.start : null), `fin ${i} in row ${line}`).toBe(false);
        // …but it does go into its own place.
        const own = rows.get(f.line)!;
        expect(k.tabs.every((t) => own.some((m) => Math.abs(m.x - (f.start + t.c)) < 1e-9 && m.v === t.w))).toBe(true);
      });
      expect(unique).toBe(fins.length);
    });
  }
  it("gives a short fin two small tabs of different sizes, and leaves one with room for one tab only to keep its number", () => {
    const fins = fan(10, 3);
    const short = (length: number, line: string): KeyFin => ({ line, start: 0, length, tab: 8, wanted: [length / 2], free: (c, w) => c - w / 2 >= 3 && c + w / 2 <= length - 3 });
    fins.push(short(16, "0:98"), short(10, "0:99"));
    const fit = 0.1;
    const keyed = keyTabs(fins, fit);
    const rows = new Map<string, { x: number; v: number }[]>();
    fins.forEach((f, i) => rows.set(f.line, [...(rows.get(f.line) ?? []), ...keyed[i].tabs.map((t) => ({ x: f.start + t.c, v: t.w }))]));
    // 16 mm: two tabs of different sizes, going nowhere else (brute force).
    expect(keyed[10].unique).toBe(true);
    expect(keyed[10].tabs.length).toBe(2);
    expect(keyed[10].tabs[0].w).not.toBe(keyed[10].tabs[1].w);
    for (const [line, row] of rows) expect(goesIn(keyed[10].tabs, 16, row, fit, line === "0:98" ? 0 : null)).toBe(false);
    // 10 mm: room for one tab only.
    expect(keyed[11].unique).toBe(false);
    expect(keyed[11].tabs.length).toBe(1);
  });
});
