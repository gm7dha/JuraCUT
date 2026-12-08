/**
 * The details line of Coast & Contour's island cards (pure): where the isle is and its highest summit, worded and
 * spaced exactly as the cards set them (scripts/brand/build_cards.py's separators). public/brand/<id>.json's `info` is
 * this line drawn in the cards' own lettering; the puzzle base engraves that artwork when its details are these words.
 */

/** The cards' separators: two spaces either side of the first dot, three of the second. */
export const CARD_SEP1 = "  ·  ";
export const CARD_SEP2 = "   ·   ";

const line = (lat: string, lon: string, peak: string) => `${lat}${CARD_SEP1}${lon}${CARD_SEP2}${peak}`;

/** Each isle's card line, by the island id JuraCAD sends (its island list's ids, the same as public/brand's names). */
export const CARD_DETAILS: Record<string, string> = {
  "ailsa-craig": line("55.3° N", "5.1° W", "THE CAIRN 338 m"),
  anglesey: line("53.3° N", "4.4° W", "MYNYDD BODAFON 178 m"),
  arran: line("55.6° N", "5.3° W", "GOAT FELL 874 m"),
  "great-britain": line("54.0° N", "2.5° W", "BEN NEVIS 1,345 m"),
  islay: line("55.8° N", "6.3° W", "BEINN BHEIGEIR 491 m"),
  jura: line("55.9° N", "5.9° W", "BEINN AN ÒIR 785 m"),
  "lewis-harris": line("58.1° N", "6.7° W", "CLISHAM 799 m"),
  man: line("54.2° N", "4.5° W", "SNAEFELL 621 m"),
  mull: line("56.5° N", "5.9° W", "BEN MORE 966 m"),
  orkney: line("59.1° N", "2.9° W", "WARD HILL, HOY 481 m"),
  scotland: line("56.8° N", "4.2° W", "BEN NEVIS 1,345 m"),
  shetland: line("60.4° N", "1.4° W", "RONAS HILL 450 m"),
  skye: line("57.3° N", "6.2° W", "SGÙRR ALASDAIR 992 m"),
  wight: line("50.7° N", "1.3° W", "ST BONIFACE DOWN 241 m"),
};

/** The card's line for an island id, or null when Coast & Contour has no card for it. */
export function cardDetailsFor(islandId: string | undefined): string | null {
  return islandId && Object.prototype.hasOwnProperty.call(CARD_DETAILS, islandId) ? CARD_DETAILS[islandId] : null;
}

/** The same words, whatever the spacing (a details line typed or sent with single spaces still matches the card). */
export function sameWords(a: string, b: string): boolean {
  const w = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleUpperCase("en-GB");
  return w(a) === w(b);
}
