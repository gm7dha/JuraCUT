/**
 * Code 128 barcodes (the everyday kind on parcels and shop labels), as LightBurn's barcode tool makes them. Words go in
 * code set B (every printable ASCII character); words that are all digits, an even number of them, go in code set C (two
 * digits a symbol — a shorter code). `code128` gives the bars as runs of modules; `barcodeBars` lays them out in mm.
 */

/** The width pattern of each symbol value 0…106: bar, space, bar, space, bar, space (106, stop, has one bar more). */
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
export const CODE128_PATTERNS: readonly string[] = PATTERNS;

const START_B = 104;
const START_C = 105;
const STOP = 106;
/** Blank space each side, in modules (the standard's least). */
export const QUIET = 10;
export const MOST_BARCODE_TEXT = 60;

/** Why these words can't be a Code 128 barcode, or null. */
export function barcodeProblem(text: string): string | null {
  if (!text) return "Type the words or number for the barcode.";
  if (text.length > MOST_BARCODE_TEXT) return `A barcode holds up to ${MOST_BARCODE_TEXT} characters.`;
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) return `"${ch}" can't go in a barcode: use plain letters, numbers and punctuation.`;
  }
  return null;
}

/** The symbol values of the barcode, start to stop (with its check symbol); null when the words can't be coded. */
export function code128Values(text: string): number[] | null {
  if (barcodeProblem(text)) return null;
  const digits = /^\d+$/.test(text) && text.length % 2 === 0 && text.length >= 2;
  const values: number[] = [digits ? START_C : START_B];
  if (digits) for (let i = 0; i < text.length; i += 2) values.push(Number(text.slice(i, i + 2)));
  else for (const ch of text) values.push(ch.charCodeAt(0) - 32);
  let sum = values[0];
  for (let i = 1; i < values.length; i++) sum += i * values[i];
  values.push(sum % 103, STOP);
  return values;
}

/** The barcode as alternating runs, bar first: widths in modules (no quiet zones). */
export function code128(text: string): number[] | null {
  const values = code128Values(text);
  if (!values) return null;
  const runs: number[] = [];
  for (const v of values) for (const ch of PATTERNS[v]) runs.push(Number(ch));
  return runs;
}

/** Read the runs back into words (to check what was made); null if they don't read. */
export function readCode128(runs: number[]): string | null {
  const values: number[] = [];
  let i = 0;
  while (i < runs.length) {
    const take = runs.length - i === 7 ? 7 : 6;
    const code = runs.slice(i, i + take).join("");
    const v = PATTERNS.indexOf(code);
    if (v < 0) return null;
    values.push(v);
    i += take;
  }
  if (values.length < 3 || values[values.length - 1] !== STOP) return null;
  const check = values[values.length - 2];
  const body = values.slice(0, -2);
  let sum = body[0];
  for (let k = 1; k < body.length; k++) sum += k * body[k];
  if (sum % 103 !== check) return null;
  if (body[0] === START_C) return body.slice(1).map((v) => String(v).padStart(2, "0")).join("");
  if (body[0] !== START_B) return null;
  return String.fromCharCode(...body.slice(1).map((v) => v + 32));
}

export interface BarcodeBar {
  x: number;
  w: number;
}

/**
 * The bars of a barcode `width` mm wide (quiet zones included), from x = 0: each bar's left edge and width. The module
 * width is width / modules; null when the words can't be coded.
 */
export function barcodeBars(text: string, width: number): { bars: BarcodeBar[]; module: number } | null {
  const runs = code128(text);
  if (!runs) return null;
  const modules = runs.reduce((a, b) => a + b, 0) + 2 * QUIET;
  const module = width / modules;
  const bars: BarcodeBar[] = [];
  let at = QUIET;
  runs.forEach((r, k) => {
    if (k % 2 === 0) bars.push({ x: at * module, w: r * module });
    at += r;
  });
  return { bars, module };
}
