/**
 * A rough guess at how long a job takes on the laser, from the speeds the user runs in Bambu Studio for a material.
 * Only the burning is counted (cut line × passes ÷ speed, score line ÷ speed, engraved area ÷ line gap ÷ speed);
 * moving between shapes and turning round at the ends of engraving lines aren't, so the real job takes longer.
 * Pure.
 */

/** Speeds for one material, as set in Bambu Studio: mm/s, passes, and the engraving's line gap in mm. */
export interface Speeds {
  cut: number;
  passes: number;
  score: number;
  engrave: number;
  lineGap: number;
}

/** Starting values when speeds are first added: middling figures, to be changed to the user's own. */
export const STARTING_SPEEDS: Speeds = { cut: 10, passes: 1, score: 100, engrave: 200, lineGap: 0.1 };

const positive = (v: unknown, most: number): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= most ? v : null);

/** Speeds read back from a file or the material list; anything missing or odd = no speeds. */
export function readSpeeds(raw: unknown): Speeds | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const cut = positive(r.cut, 10000);
  const passes = positive(r.passes, 50);
  const score = positive(r.score, 10000);
  const engrave = positive(r.engrave, 10000);
  const lineGap = positive(r.lineGap, 10);
  if (cut === null || passes === null || score === null || engrave === null || lineGap === null) return undefined;
  return { cut, passes: Math.round(passes), score, engrave, lineGap };
}

export interface JobAmounts {
  /** Cut line, mm. */
  cut: number;
  /** Score line, mm. */
  score: number;
  /** Engraved area, mm². */
  engrave: number;
}

/** Seconds of burning for each kind of work, and all together. */
export function jobTime(a: JobAmounts, s: Speeds): { cut: number; score: number; engrave: number; total: number } {
  const cut = (a.cut * Math.max(1, s.passes)) / s.cut;
  const score = a.score / s.score;
  const engrave = a.engrave / s.lineGap / s.engrave;
  return { cut, score, engrave, total: cut + score + engrave };
}

/** "under a minute", "about 4 min", "about 1 h 25 min". */
export function timeText(seconds: number): string {
  if (!(seconds > 0)) return "no time at all";
  if (seconds < 60) return "under a minute";
  const min = Math.round(seconds / 60);
  if (min < 60) return `about ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `about ${h} h ${m} min` : `about ${h} h`;
}
