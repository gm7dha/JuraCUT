/**
 * The puzzle base's details line (pure): where the isle is and its highest summit, worded as Coast & Contour's island
 * cards word it ("Goat Fell 874 m"), but set as the owner chose for the base (the Arran base they liked): plain words in
 * mixed case with a single dot between the parts — "55.6° N · 5.3° W · Goat Fell 874 m" — engraved in Inter.
 */

/** Between the parts of the line. */
export const DETAILS_SEP = " · ";

const line = (lat: string, lon: string, peak: string) => [lat, lon, peak].join(DETAILS_SEP);

/** Each isle's line, by the island id JuraCAD sends (its island list's ids, the same as public/brand's names). */
export const CARD_DETAILS: Record<string, string> = {
  "ailsa-craig": line("55.3° N", "5.1° W", "The Cairn 338 m"),
  anglesey: line("53.3° N", "4.4° W", "Mynydd Bodafon 178 m"),
  arran: line("55.6° N", "5.3° W", "Goat Fell 874 m"),
  "great-britain": line("54.0° N", "2.5° W", "Ben Nevis 1,345 m"),
  islay: line("55.8° N", "6.3° W", "Beinn Bheigeir 491 m"),
  jura: line("55.9° N", "5.9° W", "Beinn an Òir 785 m"),
  "lewis-harris": line("58.1° N", "6.7° W", "Clisham 799 m"),
  man: line("54.2° N", "4.5° W", "Snaefell 621 m"),
  mull: line("56.5° N", "5.9° W", "Ben More 966 m"),
  orkney: line("59.1° N", "2.9° W", "Ward Hill, Hoy 481 m"),
  scotland: line("56.8° N", "4.2° W", "Ben Nevis 1,345 m"),
  shetland: line("60.4° N", "1.4° W", "Ronas Hill 450 m"),
  skye: line("57.3° N", "6.2° W", "Sgùrr Alasdair 992 m"),
  wight: line("50.7° N", "1.3° W", "St Boniface Down 241 m"),
};

/** The isle's line for an island id, or null when Coast & Contour has no card for it. */
export function cardDetailsFor(islandId: string | undefined): string | null {
  return islandId && Object.prototype.hasOwnProperty.call(CARD_DETAILS, islandId) ? CARD_DETAILS[islandId] : null;
}

/** The same words, whatever the spacing or capitals (a line sent or typed differently still matches). */
export function sameWords(a: string, b: string): boolean {
  const w = (s: string) => s.trim().replace(/\s*·\s*/g, " · ").replace(/\s+/g, " ").toLocaleUpperCase("en-GB");
  return w(a) === w(b);
}

/** Small words left in small letters inside a hill's name (Gaelic and English): "Beinn an Òir", "Hill of the Wards". */
const SMALL_WORDS = new Set(["an", "am", "na", "nan", "nam", "a'", "of", "the", "and", "on", "y", "yr", "h"]);

/** A name in capitals ("BEINN AN ÒIR") in ordinary capitals and small letters ("Beinn an Òir"). */
export function ordinaryCase(name: string): string {
  if (/\p{Ll}/u.test(name)) return name; // already has small letters: as written
  const known = Object.values(CARD_DETAILS)
    .map((l) => l.split(DETAILS_SEP).pop()!.replace(/\s+[\d,]+\s*m$/, ""))
    .find((n) => n.toLocaleUpperCase("en-GB") === name.trim().replace(/\s+/g, " "));
  if (known) return known;
  if (/^HIGHEST POINT$/u.test(name.trim())) return "Highest point";
  let first = true;
  return name.toLocaleLowerCase("en-GB").replace(/[\p{L}']+/gu, (w) => {
    const keep = !first && SMALL_WORDS.has(w);
    first = false;
    return keep ? w : w.charAt(0).toLocaleUpperCase("en-GB") + w.slice(1);
  });
}

/**
 * A details line as the base sets it: the parts separated by a single " · ", and a summit's name sent in capitals (older
 * JuraCADs send the cards' "56.8° N  ·  4.2° W   ·   BEN NEVIS 1,345 m") in ordinary case — "56.8° N · 4.2° W · Ben Nevis
 * 1,345 m". Anything else (words typed by hand) is left as it is but for the spacing round the dots.
 */
export function baseDetails(text: string): string {
  const parts = text.trim().split(/\s*·\s*/);
  if (parts.length < 2) return text.trim();
  const last = parts[parts.length - 1];
  const m = /^(.*?)(\s+[\d,]+\s*m)$/.exec(last);
  if (m && /^[\p{Lu}\s,'.-]+$/u.test(m[1]) && /\p{Lu}/u.test(m[1])) parts[parts.length - 1] = `${ordinaryCase(m[1])}${m[2]}`;
  return parts.join(DETAILS_SEP);
}

/**
 * The name and details line the base window starts with from what JuraCAD sent: the details as typed there when they were
 * (`edited`), else a list isle's card line, else JuraCAD's line tidied (`baseDetails`); the name as sent.
 */
export function wordsFromSent(sent: { name: string; details?: string; islandId?: string; edited?: string[] }): { name: string; details: string } {
  const typed = !!sent.edited?.includes("details");
  return { name: sent.name, details: (typed ? null : cardDetailsFor(sent.islandId)) ?? baseDetails(sent.details ?? "") };
}
