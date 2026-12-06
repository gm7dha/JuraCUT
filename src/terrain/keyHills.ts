/**
 * The key hills of each island in the list (islands.ts): its highest and its best known (Munros, Corbetts, Grahams,
 * Marilyns, county tops). Contour etch always names these, puts them down before anything else, and keeps them with
 * "Only the main hills and towns" — so, say, Goat Fell can never go missing from Arran.
 *
 * Checked in December 2026 against OpenStreetMap (each hill's summit node: where it is, its name) and against
 * published hill lists (Wikipedia, walkhighlands, the Database of British and Irish Hills via hill-bagging, OS county
 * tops, shetland.org's Marilyns). Where OpenStreetMap's summit was to hand its place is given as latitude/longitude,
 * otherwise as the OS grid reference the lists give. Heights are the lists' (the map's own name and height are used
 * when the map has the hill).
 */
import { latLonToGrid, parseGridRef } from "./osGrid";

export interface KeyHill {
  name: string;
  /** Height (m). */
  ele: number;
  /** Where its summit is: [lat, lon] (WGS84), or an OS grid reference. */
  at: [number, number] | string;
}

export const KEY_HILLS: Record<string, KeyHill[]> = {
  "great-britain": [
    { name: "Ben Nevis", ele: 1345, at: "NN166712" },
    { name: "Yr Wyddfa (Snowdon)", ele: 1085, at: "SH609543" },
    { name: "Scafell Pike", ele: 978, at: "NY215072" },
  ],
  arran: [
    { name: "Goat Fell", ele: 874, at: [55.62583, -5.19199] },
    { name: "Caisteal Abhail", ele: 859, at: [55.64989, -5.22931] },
    { name: "Beinn Tarsuinn", ele: 826, at: [55.62216, -5.24126] },
    { name: "Cìr Mhòr", ele: 799, at: [55.6392, -5.22237] },
    { name: "Beinn Bharrain", ele: 721, at: [55.62786, -5.34361] },
  ],
  "ailsa-craig": [{ name: "Ailsa Craig", ele: 338, at: [55.25274, -5.11817] }],
  wight: [
    { name: "St Boniface Down", ele: 241, at: "SZ568785" },
    { name: "St Catherine's Hill", ele: 239, at: "SZ493772" },
    { name: "Brighstone Down", ele: 214, at: "SZ432847" },
  ],
  man: [
    { name: "Snaefell", ele: 621, at: [54.26324, -4.46167] },
    { name: "North Barrule", ele: 565, at: [54.29066, -4.39343] },
    { name: "Slieau Freoaghane", ele: 488, at: [54.26394, -4.54906] },
    { name: "South Barrule", ele: 483, at: [54.14947, -4.66933] },
    { name: "Cronk ny Arrey Laa", ele: 437, at: [54.13692, -4.7188] },
    { name: "Bradda Hill", ele: 230, at: "SC193711" },
  ],
  anglesey: [
    { name: "Holyhead Mountain", ele: 220, at: "SH218829" },
    { name: "Mynydd Bodafon", ele: 178, at: "SH472854" },
    { name: "Parys Mountain", ele: 147, at: "SH442905" },
  ],
  mull: [
    { name: "Ben More", ele: 966, at: [56.42483, -6.01404] },
    { name: "Dùn da Ghaoithe", ele: 766, at: [56.46045, -5.7795] },
    { name: "Beinn Talaidh", ele: 761, at: [56.44433, -5.85538] },
    { name: "Sgùrr Dearg", ele: 741, at: [56.44024, -5.78997] },
    { name: "Ben Buie", ele: 717, at: [56.37533, -5.88163] },
  ],
  islay: [
    { name: "Beinn Bheigeir", ele: 491, at: [55.73304, -6.09606] },
    { name: "Glas Bheinn", ele: 472, at: [55.75855, -6.09692] },
    { name: "Sgorr nam Faoileann", ele: 429, at: [55.77097, -6.09455] },
    { name: "Sgarbh Breac", ele: 364, at: [55.91292, -6.15343] },
  ],
  jura: [
    { name: "Beinn an Òir", ele: 785, at: [55.90241, -6.00413] },
    { name: "Beinn Shiantaidh", ele: 757, at: [55.90192, -5.97856] },
    { name: "Beinn a' Chaolais", ele: 733, at: [55.88825, -6.0183] },
    { name: "Corra Bheinn", ele: 573, at: [55.90889, -5.95944] },
    { name: "Glas Bheinn", ele: 562, at: [55.85758, -5.99547] },
  ],
  skye: [
    { name: "Sgùrr Alasdair", ele: 992, at: [57.2067, -6.22374] },
    { name: "Inaccessible Pinnacle", ele: 986, at: [57.21328, -6.2347] },
    { name: "Sgùrr nan Gillean", ele: 964, at: [57.24825, -6.19305] },
    { name: "Bruach na Frìthe", ele: 958, at: [57.24687, -6.21071] },
    { name: "Blà Bheinn", ele: 928, at: "NG529217" },
    { name: "Glamaig", ele: 775, at: "NG513300" },
    { name: "The Storr", ele: 719, at: "NG495540" },
  ],
  "lewis-harris": [
    { name: "An Cliseam", ele: 799, at: [57.96373, -6.81255] },
    { name: "Uisgneabhal Mòr", ele: 729, at: [57.97299, -6.87124] },
    { name: "Tiorga Mòr", ele: 679, at: [57.99468, -6.9855] },
    { name: "Oireabhal", ele: 662, at: [57.98335, -6.93512] },
    { name: "Mealaisbhal", ele: 574, at: [58.13166, -7.06119] },
  ],
  orkney: [
    { name: "Ward Hill", ele: 481, at: [58.90042, -3.34057] },
    { name: "Cuilags", ele: 435, at: [58.91039, -3.37336] },
    { name: "Knap of Trowieglen", ele: 399, at: [58.86688, -3.31989] },
    { name: "Mid Hill", ele: 275, at: [58.96047, -3.15733] },
    { name: "Wideford Hill", ele: 225, at: [58.98769, -3.02585] },
  ],
  scotland: [
    { name: "Ben Nevis", ele: 1345, at: "NN166712" },
    { name: "Ben Macdui", ele: 1309, at: "NN988989" },
    { name: "Ben Lawers", ele: 1214, at: "NN636414" },
    { name: "Ben Lomond", ele: 974, at: "NN367028" },
    { name: "Sgùrr Alasdair", ele: 992, at: [57.2067, -6.22374] },
  ],
  shetland: [
    { name: "Ronas Hill", ele: 450, at: [60.53393, -1.44605] },
    { name: "The Sneug", ele: 418, at: "HT9478039508" },
    { name: "Royl Field", ele: 293, at: "HU3959428518" },
    { name: "Saxa Vord", ele: 285, at: "HP6312116623" },
    { name: "Fitful Head", ele: 283, at: "HU3463313547" },
  ],
};

/** An island's key hills on the OS grid (metres), for Contour etch. None for places not in the list. */
export function keyHillsOf(placeId: string | null | undefined): { name: string; ele: number; at: [number, number] }[] {
  const out: { name: string; ele: number; at: [number, number] }[] = [];
  for (const h of (placeId && KEY_HILLS[placeId]) || []) {
    const g = typeof h.at === "string" ? parseGridRef(h.at) : latLonToGrid({ lat: h.at[0], lon: h.at[1] });
    if (g) out.push({ name: h.name, ele: h.ele, at: [g.e, g.n] });
  }
  return out;
}
