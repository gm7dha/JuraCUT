/**
 * Ready-made Contour etch presets (pure), listed in the window's Presets above the ones saved in the browser. They can be
 * used and saved under another name, but not changed or deleted.
 */
import { ETCH_DEFAULTS, type EtchSpec } from "../terrain/contourEtch";
import type { Preset } from "./presets";

/**
 * Scotland and all its isles (St Kilda to the Out Skerries, the Mull of Galloway to Out Stack) on an A3 sheet of black
 * anodised aluminium: the real coastline, contours every 50 m (every 250 m thicker) traced as finely as the heights
 * allow, and the 282 Munros — a filled triangle with clear space round it, and the name and height where they fit.
 * No map details (roads, towns, lochs), no title and no scale bar.
 */
export const SCOTLAND_MUNROS: Preset<EtchSpec> = {
  name: "Scotland — the 282 Munros (A3)",
  place: { placeId: "scotland", ref: "", kmWide: 476, kmTall: 700 },
  spec: {
    ...ETCH_DEFAULTS,
    surface: "aluminium",
    anodised: "#202326",
    // 400 mm for the land's longer side and an 8 mm frame: about 286 × 416 mm, inside A3 (297 × 420).
    size: 400,
    frame: 8,
    name: "",
    scaleBar: false,
    // Every island in the area (England and Ireland are left out by the area itself), down to about 0.3 mm² on the plate
    // (an islet about 1 km² — St Kilda, Fair Isle, the Out Skerries, Ailsa Craig all in).
    land: "all",
    smallestIsland: 0.3,
    coast: true,
    coastWeight: 2,
    interval: 50,
    index: 250,
    indexWeight: 2,
    contourLabels: false,
    detail: "finest",
    // Nothing from the map: it isn't needed, and Scotland is too big to fetch it.
    roadMotorway: false,
    roadTrunk: false,
    roadPrimary: false,
    roadSecondary: false,
    roadTertiary: false,
    roadMinor: false,
    roadResidential: false,
    roadService: false,
    tracks: false,
    paths: "none",
    rail: false,
    rivers: false,
    canals: false,
    streams: false,
    lochs: false,
    reservoirs: false,
    ponds: false,
    woods: false,
    trees: false,
    buildings: false,
    towns: false,
    villages: false,
    hamlets: false,
    mainOnly: false,
    waterNames: false,
    woodNames: false,
    huts: false,
    // The Munros.
    hills: "munros",
    peakNames: true,
    peakHeights: true,
    summitMarks: true,
    markStyle: "filled",
    markSize: 1.3,
    markGap: 0.3,
    markHalo: 0.5,
    labelSize: 1.2,
    labelStyle: "engrave",
    knockout: true,
  },
};

export const READY_ETCH_PRESETS: Preset<EtchSpec>[] = [SCOTLAND_MUNROS];
