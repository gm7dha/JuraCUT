/**
 * The "Find an action" window (Ctrl/⌘ + K, v0.62): every action the app has, found by typing a few letters of what you
 * want. This is the pure part — what a command is and how typed words find them; the app lists the commands and what
 * they do (`src/app/CommandPalette.tsx`).
 */
export interface Command {
  id: string;
  label: string;
  /** Where it lives, shown beside it ("Shapes", "Arrange", "File"…). */
  group: string;
  /** Other words people might type for it ("rotate" for Turn). */
  words?: string;
  /** Its shortcut, as shown ("Ctrl+D"). */
  keys?: string;
  /** Can't be used just now (nothing selected…): listed greyed, with this reason. */
  disabled?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const wordsOf = (s: string) => norm(s).split(/[^a-z0-9%]+/).filter(Boolean);

/**
 * The commands matching what's typed: every typed word must start a word of the label, group or other words (or, for
 * longer words, appear inside one). Best first: label matches over others, then usable ones, then the label's start,
 * then the list's own order. Nothing typed = everything, in the list's order (usable first).
 */
export function searchCommands(all: readonly Command[], typed: string): Command[] {
  const want = wordsOf(typed);
  const scored: { c: Command; score: number; i: number }[] = [];
  all.forEach((c, i) => {
    const label = wordsOf(c.label);
    const rest = wordsOf(`${c.group} ${c.words ?? ""}`);
    let score = 0;
    for (const w of want) {
      if (label.some((x) => x.startsWith(w))) score += 3;
      else if (rest.some((x) => x.startsWith(w))) score += 2;
      else if (w.length >= 3 && [...label, ...rest].some((x) => x.includes(w))) score += 1;
      else return;
    }
    if (want.length && norm(c.label).startsWith(norm(typed.trim()))) score += 2;
    if (c.disabled) score -= 0.5;
    scored.push({ c, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((s) => s.c);
}
