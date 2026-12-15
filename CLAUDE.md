# Notes for Claude working on JuraCUT

- The owner is a hobbyist with no coding background who directs the work. Explain changes in plain English
  in pull requests, and keep the app's wording friendly and jargon-free.
- The owner has said to merge PRs without asking once CI passes (squash merge), then tell them what changed so
  they can try it on the live site.
- JuraCUT is the sister app of JuraCAD (github.com/gm7dha/JuraCAD): the same stack, look, install flow and ways of
  working. When something exists in JuraCAD (a dialog, a helper, a test pattern), copy how it's done there.
  Design and roadmap: `docs/DESIGN.md`. The look follows JuraCAD, which follows Onshape.
- Stack: TypeScript, React 18, Vite 5, Zustand 5. No geometry kernel: everything is 2D maths of its own.
- Coordinates: millimetres on the bed, x right, y up, (0, 0) the bed's front-left corner — the same way round as the
  files JuraCUT writes. The bed view (`src/app/BedView.tsx`, an SVG) flips y in one `<g>` so paths are written in
  bed millimetres as they are (`svgPathData(path, null)`); files flip y with the sheet height (`svgPathData(path, H)`).
- The design (`src/model/types.ts`): `JuraCUTDocument` = name, `bed` [w, h], `material`, `items`. Each `Item` is a
  rectangle, circle, line, text or free `shape` (outlines brought in from SVG/DXF, or a shape that was turned or flipped
  when it couldn't keep its settings) with an `op`: cut, score or engrave. `src/model/shapes.ts` (pure) turns items into
  outlines (`itemOutlines`), measures (`itemBox`), moves/turns/flips (`movedItem`, `rotatedItem`, `rotatedItemAbout`,
  `mirroredItem`, `transformedItem`), finds what's under a click (`itemAt`, `itemsInBox`) and which shapes sit inside
  another (`pieceOf`, used by Arrange so a hole travels with its plate). `src/model/document.ts` reads files carefully
  (every value checked, odd ones fall back) and writes them; `src/model/keep.ts` keeps the design in localStorage
  (`juracut.document.v1`); `src/model/importFile.ts` brings SVG/DXF in as one shape per op, placed 10 mm in from the
  bed's corner.
- Geometry, all pure, in `src/geometry/`: `segments.ts` is JuraCAD's `src/laser/laser.ts` plus `arrangeOnBed` from its
  printCheck.ts — `Segment` (line, 3-point arc, circle, cubic Bézier, ellipse, ellipse arc), `chainEdges`, `sortLoops`
  (holes before the outline round them, deepest first), `pathsBox`, `movePaths`, `layoutPieces`, `LASER_LAYERS`. Keep
  it in step with JuraCAD's so files from either look the same to Bambu Studio. `text.ts` makes letters from the fonts
  in `fonts/*.json` (compact outlines made by `scripts/make-fonts.py` from OFL fonts — Inter, Poppins, Lora; see
  `fonts/LICENSE.md`), sized by capital height, curves kept as Béziers. `svgImport.ts` has its own small XML reader
  (so tests need no browser), path data (arcs → Béziers), transforms, units (viewBox + mm/in width; else 96 px/in),
  and reads named laser layers, else colours, as ops (blue or green stroke = score, filled with no stroke = engrave, else cut). `dxfImport.ts` is
  JuraCAD's DXF reader plus `dxfOutlines` (layer names SCORE/ENGRAVE → ops; bulges → arcs; splines sampled).
- Kerf: `src/geometry/offset.ts` (`offsetLoop`: a loop moved out or in — a circle stays a circle, otherwise the loop
  is walked as straight pieces with exact round joins where corners open and intersections where they close; null when
  it's moved in past its own middle; `nestingDepths`). `sheet.ts` `withKerf` moves outsides and islands (even depth)
  out and holes (odd) in by kerf/2; the Export dialog's checkbox is on when the material's kerf is > 0.
- Materials: `src/model/materials.ts` (pure: `DEFAULT_MATERIALS`, read/write of the list in localStorage
  `juracut.materials.v1`, `freeName`, `findMaterial`), `src/app/materialsState.ts` (the list, shared with
  useSyncExternalStore), `src/app/MaterialsDialog.tsx` (table: use, change, remove, add, starter list). The design
  keeps a copy of its material (`doc.material`); Settings' drop-down picks from the list.
- Snapping and rulers: `src/model/snap.ts` (pure: `snapLines` — other shapes' box edges and middles plus the bed;
  `snapPoint` for drawing, `snapBoxMove` for moving the selection's box; `rulerStep`). BedView keeps the lines in
  `linesRef` from pointer-down, draws `.snap-guide` lines while snapped, and `Rulers` along the top and left (`RULER`
  px, screen coordinates, pointer marked); Fit leaves room for them. Shift = no snapping.
- Groups, line up, space out: `src/model/arrange.ts` (pure). `Item.group` (an id; saved in files): `withGroups` widens
  ids to whole groups (the store's `select` always does, so a click picks the group), `grouped`/`ungrouped`/`tidyGroups`
  (a group of one isn't a group; delete tidies), `piecesOf` (a group is one piece), `aligned` (`AlignAgainst`: "each" — their combined box —,
  "key" — `keyPiece`, the piece holding the first selected id, which stays put — or "bed"; a single piece always the
  bed), `centredOnBed` (the selection moved as it is), `distributed` (equal gaps, outside two fixed — or a set gap),
  `turnedPieces`/`mirroredPieces` (groups turn/flip about their middle). Arrange treats groups (and shapes inside a
  grouped shape) as one piece. Duplicating a group makes a new group.
- The link with JuraCAD (send a flat design either way): `src/link/juraLink.ts` (pure, the SAME file in JuraCAD — keep them
  identical): both apps are pages of gm7dha.github.io, so their tabs talk over a BroadcastChannel ("jura-link.v1"); each
  tab's `LinkEnd` says here/who/bye, `send` posts a `Parcel` to the other app's newest tab or opens it (`siblingUrl`,
  `?link=<id>`, within the click) and hands it over when that tab says "ready"; the receiver answers "got" with what it did.
  App side `src/app/juraLinkApp.ts` (`startLink` in App, after the kept design is back; `receiveParcel` → `importDrawing` of
  JuraCAD's SVG → addItems, selected, fitted; `sendToJuraCAD` — Export's "Send to JuraCAD", a DXF of the chosen shapes, no
  kerf, not mirrored; JuraCAD makes it a sketch on Top). Tests: tests/juraLink; the smoke test plays a JuraCAD tab both ways.
- **The laser library must stay in step with JuraCAD's** (the owner's standing wish): every laser design in JuraCAD
  (`src/library/designs/` with `category: "laser"`, and its finger-joint box and flat-pack stand) has a JuraCUT twin
  with the same id (`name-tag` is `tag`, `coaster` is `coasters`), name, heading, icon, inputs and maths. When JuraCAD
  gains or changes a laser design, port it here in the same way (numbers instead of `Ex`, Items instead of sketches),
  and add its id to the list in tests/library.test.ts ("has every laser design JuraCAD has"). At the start of a session,
  compare the two libraries and say if JuraCUT is behind.
- Design library: `src/library/` (pure). `kit.ts` — what designs share (`LibraryDesign`: id, name, description,
  `group` heading, `icon` 48×48 SVG markup, `inputs(material)`, `problems`, `make(values, ids)` → ordinary Items (+
  notes), placed 10 mm in from the bed's corner; helpers `n`, `str`, `font`, `fontChoice`, `take`, `loopOf`, `placed`, `inRows` — pieces laid out flat in rows —
  `wordsAt`, `mm`, `r6`).
  `designs.ts` — finger-joint box, name tag, coasters (round, square, six-sided), stencil, and `LIBRARY` (with
  `stands.ts`: flat-pack phone stand, rubber stamp; `workshop.ts`: living hinge, gear, picture frame, ruler;
  `boxes3.ts`: sliding-lid box, tray with dividers, bookend; `laserHome3.ts`: clock face, cord winders, tealight holder;
  `toys3.ts`: jigsaw — `puzzle.ts` is JuraCAD's unchanged, cuts between pieces one open run each — and ornament;
  `laserSet4.ts`: living-hinge box, card deck box, business card holder, spice rack, tealight lantern, key rack, dice
  tower, name puzzle — over JuraCAD's pure `outlines.ts` and `patterns.ts` (copied unchanged) and `sidePanels.ts`
  (JuraCAD's maths for pieces held between two slotted sides; `assemblyItems` lays them out flat);
  `laserSet5.ts`: bird box (Garden; RSPB/BTO sizes — the inside climbing lines are a score shape grouped with the front),
  earring stand, box with drawers, honeycomb desk pot (Desk), sunburst mirror frame, tablet/book stand (Desk), coaster
  holder, tissue box cover — over `boxPanels.ts` (JuraCAD's: a finger box as separate panels standing `upright`,
  `upsideDown` or `onBack` — `panelPlace`; `boxItems` lays each panel out as JuraCAD's sketch draws it, with its holes —
  circles, polygons, slots (`holeOutline`: two half circles) — and score `lines`; `plateItem`, `panelAreas`, `panelsFit`).
  JuraCAD's "Kerf allowance" inputs are left out here, as if 0: pieces and holes are true size (no `drawnHole`), and
  Export's kerf does what JuraCAD's allowance does; thickness defaults come from the material (the bird box's at least 6);
  values are kept inside their limits (`cleanValues`) rather than refused as JuraCAD does);
  `cleanValues`, `makeDesign`. `browse.ts` — `groupDesigns` (headings in `GROUP_ORDER`: Boxes and stands, Signs and
  stamps, Home, Workshop, Toys and gifts, Garden, Desk — JuraCAD's laser tab's order) and `searchDesigns` (as JuraCAD's). `fingers.ts` is JuraCAD's
  finger maths unchanged, over a numbers-only `ex.ts` (JuraCUT's boxes have no kerf allowance of their own — Export's
  kerf does it). `bridges.ts` is JuraCAD's stencil bridge planner unchanged; `stencilCut.ts` turns letters + bridges
  into cut lines (outlines minus what lies in a bridge, plus the bridges' long sides where they cross a stroke — the
  even–odd parity of the outlines), chained into loops. UI `src/app/LibraryDialog.tsx`, laid out as JuraCAD's: search
  + cards under headings, then a design's inputs beside a preview (Usual sizes, Back, Put on the bed); library styles
  are JuraCAD's `.library-*` rules.
- Tracing: `src/geometry/trace.ts` (pure, RGBA in): `greyscale` (see-through = white), `otsuThreshold`, `binarize`,
  `traceBitmap` (pixel-edge loops, dark on the right, turn right at saddles so corner-touching pixels stay apart),
  `simplifyLoop` (corners of the staircase, then Douglas–Peucker split at the first and furthest points),
  `smoothLoop` (Catmull–Rom Béziers; turns over 60° stay corners), `tracePicture` (mm, y up, specks by area). UI
  `src/app/TraceDialog.tsx`: pictures from Import/drop (`isPictureFile` in importFile.ts → `store.openTrace(name,
  dataURL)` → dialog "trace"), read into a canvas at ≤ 1000 px a side; threshold slider (Otsu by default), invert,
  detail (tolerance 0.4/0.8/1.6 px), smooth, width mm, specks in mm², op; one `shape` item placed 10 mm in.
- Photos: `PictureItem` (kind "picture": `src` data URL — kept ≤ 1600 px as JPEG on white, `keepableSource` — centre
  cx/cy, unturned size w × h mm, `turns` quarter turns anticlockwise then `flip` left-right outermost, `mode`
  dots/black/greys, `brightness`, `contrast`, `invert`, `dpm` dots per mm; always engraved, `setOp` skips it). Its
  outline is its frame (picking, boxes, Arrange, Pack); turning by other than quarter turns leaves it; `transformedItem`
  maps its centre and works out turns/flip from the matrix. Pure processing `src/geometry/photo.ts`: `adjustGreys`,
  `ditherFloydSteinberg`, `processPhoto`, `withPngDpi`/`pngDotsPerMm` (pHYs). Browser side `src/app/pictures.ts`:
  `renderPicture(item, dpm, mirrored)` (canvas, turned/flipped, ≤ 6000 px a side, PNG with its dpm),
  `usePicturePreview` (≈4 dots/mm, cached). BedView draws it (`PictureOnBed`, flipped back inside the y-up group).
  `laserPaths` leaves pictures out; `makeSheet` returns `pictures` (box on the sheet, mirrored); `laserSvg({ images })`
  writes them as `<image>` in an "Engrave (photos)" layer; Export also has Save photos as PNG. The Picture window
  (`TraceDialog.tsx`) has two tabs, Trace into outlines / Engrave as a photo (`PhotoTab.tsx`; last tab in
  localStorage `juracut.pictureHow`); SidePanel has `PictureFields`.
- Tight packing: `src/geometry/pack.ts` (pure). Pieces drawn on a grid (1 mm cells; `rasterize`: cells the outlines
  pass through plus cells whose middle is inside, even–odd, so big holes stay free; grown by ceil(gap/2) cells),
  biggest first, each allowed quarter turn tried at every place, the one reaching least far back (then leftmost) wins.
  `Bed` keeps, per row, the last taken cell at or before each cell, so a clash jumps straight past what's in the way.
  `store.packAll(gap, turns)` builds pieces like Arrange (`bedPieces`: groups and shapes inside others together),
  turns them with `rotatedItemAbout`, and puts what doesn't fit beside the bed. UI: `src/app/ArrangeMenu.tsx` (the
  toolbar's Arrange opens Pack tightly / In rows, gap and "may be turned", kept in localStorage `juracut.arrange`).
- Island relief (v0.30, the owner's wish: carved, not layered): `src/terrain/` — osGrid.ts, elevation.ts (JuraCAD's,
  unchanged), islands.ts (JuraCAD's ISLANDS), islandLand.ts (JuraCAD's keepLand/onlyCells/fillEnclosed/stretches/
  distanceTransform, taken out of its islandPuzzle.ts) and relief.ts (pure: `ReliefSpec` size/thickness/depth/style
  smooth|terraced/steps/curve/sea/land/contours/puzzle/pieces/seed/frame/name; `makeRelief(grid, area, spec)` — land on
  a `GRID_CELLS` grid, kept, enclosed patches filled, scale from the land's box, coast traced (trace.ts), `greys` (255 =
  surface, 0 = `depth` deep, `depthShare`) ≤ `MOST_PIXELS`, contours, jigsaw `patternLines` (classic/small over
  puzzle.ts's makePuzzle, wavy/straight its own; each row's/column's edges one line, carried 3 mm past the board) clipped
  to the coast (`RingIndex`, `clipToRings`), pieces counted, frame; `testStripGreys`). `src/model/reliefItems.ts`
  (pure: `reliefItems` → one group — a greys PictureItem clipped to the coast, coast cut, cuts, contours scored, frame
  rect + name; `testStripItems`). UI `src/app/IslandReliefDialog.tsx` (dialog "island"; Library card under "Maps" and
  in search via `ISLAND_WORDS`; heights by `readHeights(loadTerrainTile, …, zoomFor)` — `src/app/terrainTiles.ts` —
  kept per area for the session; `pretendHeights` + `window.juracutRelief` for the smoke test). Tests: tests/relief.
  v0.60 full detail (all three island windows, via useIslandPlace): elevation.ts `fullDetail` (spacing = max(z12's pixel ≈ 21 m,
  longer side / FULL_CELLS 3000); the coarsest zoom whose pixel ≤ spacing, ≤ FULL_ZOOM 12, ≤ MOST_FULL_TILES 900) →
  `readHeights(…, opts: FullReadOptions)` (atOnce 8 at a time, tiles kept as Int16 decimetres, `progress`; grid points
  placed exactly every FULL_STRIDE 16 and by straight lines between; no opts = exactly as before). `loadingNote`
  ("n of N pieces"). Tests: tests/fullHeights. elevation.ts is no longer byte-identical to JuraCAD's (readHeights' opts).
  v0.50: `ReliefSpec.leaveOut` (keys, as Island in slices: `listIslands` right after keepLand, before the scale, so leaving
  one out makes the rest bigger) and `Relief.islands` (`ReliefIsland`: kept, or `why` chosen/small — under LEAST_ISLET);
  makeRelief's 5th argument `names`. The tick list is the shared `src/app/IslandChoice.tsx` (both windows; `state` says what
  an island that's in does). `ReliefSpec.finish` "mark" (missing = carve; the window's "What the laser does": Carve in 3D /
  Mark only (slate)): no board/depth checks, no jigsaw (patternLines "none"), reliefItems puts the picture down as "dots"
  (Jarvis) with `invert` = `paleHills` (missing = yes: on slate the laser marks pale, so the hills get the most), the coast
  scored (`scoreCoast`, missing = yes; off = no coast line) and the frame scored; the preview shows pale marks on dark slate
  (SLATE/MARKED); testStripItems(…, mark) = a shade test strip of dots in percent with a scored outline. The smoke test adds
  a pretend Holy Isle (a second coast ring at Arran's first apart point), checks it's listed, ticked and on the board (two
  clip loops), unticks it (one), then marks Arran (dots, coast scored, nothing cut).
- Contour etch (v0.57, the owner's wish: an island map scored onto wood): pure `src/terrain/etchMap.ts` (`readEtchMap` —
  OSM XML → `EtchMap` lines (roads by `ROAD_CLASSES`, track/path/rail/river/canal/stream; ids "w<id>", `hike` from walking
  route relations or sac_scale), areas (water loch/reservoir/pond/river, wood, building; multipolygons "r<id>[.k]"), points
  (peaks with ele, places, huts) in OS grid m; `etchQuery` (buildings only when asked); `mapTiles` fixed 20 km tiles, ≤
  `MOST_TILES` 42 (more = "use a map file"); `mergeMaps` by id; `packMap`/`unpackMap` JSON v1, every value checked, 30 days)
  and `src/terrain/contourEtch.ts` (`EtchSpec` flat for presets, `ETCH_DEFAULTS`; `etchGround` = makeRelief (finish mark) +
  marching squares on a lattice (step max(W,H)/700 within 0.2…1 mm) over `ringsMask` land, simplified + Chaikin; `makeEtch`
  — coast, contours (`index` ones `indexWeight`), steepness warning (`TIGHTEST` 0.35 mm), map lines styled (`lineStyle`:
  weights, dashes; `isHillPath` hike / climb ≥ `hillClimb` / high ground) and clipped to land, water outlines + hatch, woods
  dotted + trees, buildings, labels (`mapLabels`, contour heights along index lines, `placeLabels` greedy no overlap),
  names first (contour heights rank 5), `Etch.namesLeftOut`; places/peaks drawn as ways or relations named at their
  middle (a relation's label node first; skipped near a dot of the same name; tile keys "v2:"); several map files merged
  (`readFiles`, "Add more files…"); woodNames/hamlets on by default (v0.57.2); summit marks, `knockOut` (lines broken within `haloOf` of the letters — `labelHalo`: a mask in the label's turned
  frame, letters filled + the gaps between them across the capitals' middle, grown by EDT; `inHalo` — never a box; v0.57.1;
  every layer but summit marks and the frame, the coast too, v0.58); names hidden by hand (v0.58): every label has an `id`
  (points `p:kind:name:e/100:n/100`, area names `a:<area id>`, heights `h:text:x:y` in board mm), `EtchSpec.hiddenNames`
  (preset optional key, reset with `dropped` on a new area) → placed as usual (nothing moves) but returned as
  `Etch.hiddenLabels` (not etched, not knocked out, counted in `pickedOff`); the preview draws them `HIDDEN_NAME` grey with
  a see-through box over every name to click (on top of the lines' click strokes); names moved by hand (v0.59): `EtchSpec.movedNames`
  ("id|dx|dy" from the label's `home`, its first choice; `movedOffsets`/`movedName`) → `moved` labels placed first exactly
  there, others round them, knockOut at the new place; preview drags with pointer capture (a press without moving =
  hide), double-click = back; `mainOnly` → `mainPoints` (towns, MAIN_HILLS highest + `notable` hills ≤ MOST_NOTABLE_HILLS,
  villages ≥ BIG_VILLAGE then biggest/notable up to MAIN_VILLAGES); readEtchMap keeps `notable` (wikipedia/wikidata or
  munro/corbett/graham/donald/marilyn… = yes) and `population`; tile keys "v4:"; key hills (v0.59.1): pure
  `src/terrain/keyHills.ts` `KEY_HILLS` (every ISLANDS id; highest first; lat/lon from OSM summit nodes or OS grid refs
  from the hill lists — checked Dec 2026) → `keyHillsOf(placeId)` → makeEtch's 5th argument → `withKeyHills` (the map's
  peak within KEY_HILL_REACH 800 m, else added; the land's highest peak always key) → rank 1000+, 4 corner tries, `must`
  (placed at its first choice when nowhere is free), always in `mainPoints`; `dropped` way ids → `pickedOffLines`). `Relief.origin` maps OS m to
  board mm. `src/model/etchItems.ts` (`lineOutlines`: weight → parallel lines `LINE_GAP` apart, dashes, rail ticks;
  `etchItems` → one group: a scored shape per layer named "<island> — roads" etc., TextItems engraved or scored, frame +
  scale bar + name). App: `src/app/mapKeep.ts` (IndexedDB "juracut.etchMaps"), `src/app/etchMapFetch.ts` (`useEtchMap`:
  session cache → browser keep → Overpass two tiles at a time; `pretendMaps` for the smoke test),
  v0.85: `EtchSpec.hills` "munros" (missing = the map's) — pure `src/terrain/munros.ts` `MUNROS` (282: name, m, WGS84
  lat/lon, from alastairrmcneill/282's munros.csv, MIT; `munrosOnGrid`) — every Munro on the land gets a mark whether or not
  its words fit (the marks are in placeLabels' way from the start), `hillLabel` (shared with the map's hills), key hills
  within KEY_HILL_REACH `must`; the map's peaks skipped. `markStyle` "filled" → `Etch.markFill` (`filledMarks`: lower hills
  first, each higher one cut out of them grown by `markGap` (MARK_GAP 0.3), bits under SLIVER / thinner than THINNEST_BIT
  dropped; gap 0 = unioned) → etchItems' engraved "— summits (filled)"; `markSize` (MARK_SIZE 1.3, `summitMark(p, size)`).
  v0.87 `markHalo` (mm; missing/0 = none, byte for byte as before; ≤ MOST_MARK_HALO 3; choosing the Munros in the window
  starts it at USUAL_MARK_HALO 0.5): knockOut's zones (`ClearZone` {box, inside}: label halos + `triangleZone`, `fromTriangle`
  distance) break every line but marks/frame within it of each triangle — on its own when "Lines stop round names" is off.
  v0.88 `EtchSpec.surface` (`Surface` "aluminium" — ETCH_DEFAULTS', the owner etches contours only on anodised
  aluminium — | "wood"; `surfaceOf` = anything odd is aluminium): `SURFACES` {line (preview width), gap (thick lines'
  spacing: etchItems' `lineOutlines(l, gap)`; LINE_GAP = wood's), tightest (the close-contours warning), mark, bare};
  `anodised` (preview colour, preset optional key; `ANODISED` swatches `.anodised-swatch`). EtchPreview: BARE/BURN from
  the surface, strokes × line/wood.line (v0.92: the owner had the brushed `MetalSheen` taken out — the anodised colour is plain, swatches too).
  v0.89 ready-made presets: pure `src/model/etchPresets.ts` `READY_ETCH_PRESETS` (`SCOTLAND_MUNROS`: placeId scotland,
  land all, `smallestIsland` 0.3, size 400 + frame 8 = A3, 50/250 m contours finest, munros filled + halo, map off, no
  title/scale bar) → PresetBar's `ready` (an optgroup, values "ready:<name>", never stored or deleted; Save offers
  "<name> (mine)"). `ETCH_OPTIONAL` now lives in contourEtch.ts. `EtchSpec.smallestIsland` (mm²; missing = relief's
  LEAST_ISLET) → ReliefSpec `leastIslet` (coast specks, keptRings, the islands list's "small"; missing = as before; in
  groundKey). etchItems `etchOnBed` (turned 90° when only that fits the bed). Tests: tests/etchPresets.
  `detail` usual/fine/finest → `latticeStep` (DETAIL_STEPS, ≥ half the heights' spacing on the board; in groundKey);
  marchingSquares takes `cellBlocks` (16-cell min/max, levels skip blocks) and joins pieces through a typed-array hash.
  Big areas' coastline (> COAST_MOST: Scotland): `src/terrain/coastTiles.ts` = JuraCAD's, `readCoastWays(text)` for
  JuraCUT's askOverpass (which checks answers first); useIslandPlace fetches tiles (kept per tile in coastKeep,
  `CoastState.pieces`). Tests: tests/munroEtch, tests/coastTiles.
  v0.90 picture: pure `src/model/etchPicture.ts` (`PICTURE_DETAIL` 5/10/20 px/mm, `pictureSize` ≤ MOST_PICTURE_SIDE 8000 /
  MOST_PICTURE_PIXELS, `pictureBox` = content + PICTURE_MARGIN) → EtchPreview's `savePicture`: the preview svg cloned,
  `[data-picture="skip"]` (click overlays, hidden names, picked-off lines) and opacity removed, viewBox = pictureBox,
  drawn on a canvas → JPEG 0.92 → downloadFile "<name>.jpg". Tests: tests/etchPicture; smoke saves one.
  v0.91 islands clicked: relief.ts `IslandGrid` (`Relief.islandGrid`: listIslands' ids before leaveOut, blocks ≤
  ISLAND_GRID_MOST a side by majority; `islandAt(g, origin, scale, x, y, reach)`) and `Relief.leftOut` (chosen-out islands
  traced, board mm) → Etch `islandGrid`/`origin`/`leftOut`; EtchPreview: a click (not on `[data-hit]` overlays, not a pan)
  on land → `toggleIsland` (leaveOut; never the last kept island; not with land "biggest"), hover names it, left-out
  islands drawn faint (data-picture skip) and taken into the view's fit. Leaving one out already rescales (its land goes
  before the box). Tests: tests/etchIslandClick.
  `src/app/ContourEtchDialog.tsx` (dialog "etch"; useIslandPlace; PresetBar `juracut.etchPresets`; a map file instead;
  `EtchPreview` zoom/pan, click a line to pick it off). Maps card "Contour etch". Tests: tests/contourEtch; smoke puts a
  pretend-map etch on the bed with one road picked off.
- v0.55: `SliceSpec.shift`/`shift2` (mm across, evenGaps only; missing/0 = byte for byte as before): the centred row moved
  by it, then walked back/forward by whole pitches so every line inside the island's extent is used (one more may fit).
  Dialog: range sliders ±thickness (second only when crossed) + "Centre them"; preset optional keys. Tests: tests/slices
  "moves the fins sideways"; smoke slides it and centres it again.
- v0.54: `SliceSpec.evenGaps` (missing = `fins` lines spread evenly, byte for byte as before): a fin every 2 × thickness
  (gap = fin), `floor(across / pitch)` of them centred, both sets when crossed; `fins` ignored; `MOST_EVEN_FINS` 400. The
  dialog always sets it (no "How many" box; presets load with it on) and says the pitch and count. Tests: tests/slices
  "fins with even gaps".
- v0.53: `public/brand/scotland.json` (14 brand files now; BRAND_VERSION 4), made with `scripts/brand/` (see its README:
  Shetland's pack files with the name/outline/details swapped; fonts Montserrat/Lora fitted from the pack; the outline
  from Natural Earth, Shetland left out). The owner also got the Scotland box logos and cards (not in the repo). Both
  windows' base name follows the island (`nameFor` = the placeId it was typed or loaded for; a new island = its name).
- v0.52: the Island in slices preview turns with the mouse (no sliders): pure `src/model/orbitView.ts` (`Orbit` turn/tilt/
  zoom/pan, `orbited` — drag px → degrees, tilt TILT_LEAST…TILT_MOST —, `orbitViewBox` of one fixed frame round the board's
  middle (as tall as the tallest fin, so it doesn't jump as it turns), `zoomedAt` keeps the point under the pointer,
  `pannedBy`, `fitted`). `SlicesPreview`: view null = fitted to the island; pointer capture (left = turn, right/middle/Shift =
  move, two fingers = pinch + move), a non-passive wheel listener, double-click / "Fit the view", keys. Tests: tests/orbitView;
  smoke drags, scrolls and right-drags it.
- v0.51: `IslandOnly.leaveOut` (OS grid outlines; `OnlyCells.leaveOut` in cells): `keepLand` takes the land whose cell
  middles lie inside any of them away first (`leaveOutLand`, even–odd by rows), whatever the Land choice. ISLANDS'
  "scotland" (sw 0, 526000; 476 × 700 km; no keep points) leaves out England below the border (Solway between
  Bowness-on-Solway and Annan, Sark, Kershope, Carter Bar, the Cheviot ridge, the Tweed from Carham, Lamberton) and
  Ireland with Rathlin and Inishtrahull (through the North Channel, south of Islay); tests/slices "Scotland" checks towns
  on both sides. Too big for the coastline fetch (COAST_MOST), so traced from the heights. Island in slices'
  `SliceSpec.guide` (missing = no): sliceItems leaves the base numbers off (fins keep theirs); `baseItems` (split out of
  slicePieces: the base's shapes, north up, before it's laid square) feeds pure `src/model/sliceGuide.ts` `buildGuide`
  (an SVG in mm: base, slots, score lines and words, each numbered fin's line and its number ≥ `GUIDE_NUMBER` 5 mm in a
  white box, never upside down; null when no fin is numbered — keyed fins left unkeyed count, an alignment line none);
  the window's "Save build guide" draws it to a PNG (`GUIDE_PX_PER_MM` 8, ≤ 6000 px). Smoke: Numbers + guide → a PNG
  saved, no base numbers on the bed, fin numbers kept.
  v0.31: `ReliefSpec.carve` "greys" | "passes" (missing = greys; passes needs terraced): `passMasks(relief, steps)` —
  steps − 1 black-and-white pictures, pass k burns ground ≥ k layers deep — → `reliefItems(…, src: string[])` (one
  "black" PictureItem per pass, all clipped to the coast); `scaleBar` (missing = on): `frame.scale` (a round distance
  ≤ a quarter of the width, top right of the frame) → a scored bar with end ticks + its label. photo.ts `clipped` works
  row by row (crossings sorted, binary search) — v0.30.1; the old per-pixel loop froze exports of reliefs.
  v0.32: passes share ONE depth picture (PNG), each pass a "black" picture with `passBrightness(k, passes)` putting the
  split mid-step (tests check it equals passMasks); `frameShape` "round" → `frame.round` {cx, cy, r, nameCurve} (circle
  `frame` past the furthest coast point, name a curved TextItem, no scale bar). keep.ts `keptText`/`fromKeptText`: the
  browser's copy (and recent designs') is compact JSON with picture `src`s and `clip`s written once
  ("juracut-kept-1"; plain old copies still read); saved files unchanged. photo.ts `DotPattern`/`DOT_PATTERNS`/
  `ditherWith` (floyd/atkinson/jarvis; `PictureItem.dither`, missing = floyd). corners.ts `roundOutline(…, chamfer)` →
  store `roundCornersSelected(r, chamfer)` (rects become shapes when chamfered). Point editing: BedView's `editing` and a
  store subscription drop `pointsOf` when the shape isn't all lines/Béziers; `nearestOn` gives Infinity for other pieces.
- Island in slices (v0.33, the owner's wish: standing plywood fins showing an island's shape and relief):
  pure `src/terrain/slices.ts` (`SliceSpec`: size, thickness, fins, angle — 0 W–E, 90 S–N, 45 SW–NE, 135 NW–SE —,
  exaggeration, lift, curve, smooth, sea, land, smallest (mm across), base coast|rect|round, margin, tab, fit, coastOnBase,
  numbers, name; `makeSlices(grid, area, spec)` — land as relief.ts does it (keepLand, fillEnclosed), small islands dropped
  by area, coast traced with relief's exported `traceMask`, lines `spacing` apart across the land clipped to the coast by
  relief's `RingIndex`/`clipToRings`, each run ≥ `SHORTEST_FIN` a `Fin` (flat outline with tabs down to −thickness, about one
  per `TAB_EVERY`, `TAB_END` clear of the ends; profile smoothed then `simplifyLine`d), a slot per tab, numbers beside the
  first slot; base = the land grown by the margin (distanceTransform, holes filled, traced) / rectangle (+ a name band) /
  circle (name curved); `exaggerationFor`; `sliceView` — the oblique preview, fins far to near). `src/model/sliceItems.ts`
  (base group + one group per fin, `inRows` from library/kit). UI `src/app/IslandSlicesDialog.tsx` (dialog "slices"; until the
  height is typed, `USUAL_TALLEST` 35 mm sets the multiplier) over `src/app/islandPlace.tsx` (`useIslandPlace` — the
  island chooser and height fetching, shared with Island relief; `pretendHeights`, `Num`). LibraryDialog `MAP_CARDS`.
  Tests: tests/slices; the smoke test makes crossed NW–SE slices on pretend heights.
  v0.34 `SliceSpec.crossed` (missing = false): a second set at angle + 90°, the same spacing (`lines(1)`); `Fin.set`/
  `crossings`; crossings within T/2 + 1.5 of a fin's end trim that end back clear of the other fin (`start`/`end`), the
  rest are halving joints at m = min(both tops)/2 — set 0 notched from the top down to m, set 1 from the bottom up to m,
  notch T + fit wide; set 1's tabs avoid its notches (`free`, may have none — warned); labels A…/B…; sliceView splits
  fins at crossings so the grid draws far to near; sliceItems places a fin's number clear of its joints.
  v0.35 `SliceSpec.baseAngle` (missing = 0, byte for byte as before): a turned rect base — the coast's bounds in the
  turned frame + margin (+ name band at its turned bottom), `base.angle`, `name.angle`; `baseTurn` (−180…180), `squareTo`
  (least turn putting edges along the fins), `rectCorners`; sliceItems lays a turned base square on the bed. islandLand's
  `keepLand` with `only`: "biggest" = keepOnly as before, "islands" = keepOnly(…, others) (land cut free only parted from
  the island, then just land on the area's edge dropped), "all" = no keepOnly. `rotatedItemAbout` moves by where the box
  middle goes (rotatedItem turns about it), not by the turned box's middle.
- Real coastlines (v0.36): JuraCAD's `src/terrain/coastline.ts` and `coastStore.ts` unchanged, `src/app/coastKeep.ts`
  (IndexedDB "juracut.coastlines"), `src/terrain/overpass.ts` (JuraCAD's, reading only the coastline via the small
  `coastOsm.ts` `readCoastline`). `useIslandPlace` fetches the coast once per area (`coastsKept`, kept in the browser a
  month; `pretendCoasts` with `pretendHeights` for the smoke test) and gives `coast` + `coastNote(from)`. Pure
  `src/terrain/coastShape.ts`: `landFromCoast` (coastMask + coastAgrees, else null → heights, `COAST_NOT_USED` warned)
  replaces isLand before keepLand, enclosed sea is then only filled below 4 mm²; `keptRings` = the map's rings whose
  left side (sampled ¾ cell in at 64 places) is mostly kept land, on the board, `simplifyRing` at `COAST_TOLERANCE`
  0.05 mm, small ones dropped — used as the coast (cut, clip, fins) in makeRelief/makeSlices (`coast` 4th argument;
  `coastFrom` "map" | "heights"). Tests: tests/coastShape, tests/overpass. v0.57.3: `overpassAnswer` throws (ask again) on a 200
  answer with no `<osm` (kumi's error page was read as empty and kept); OVERPASS_SERVERS = overpass-api.de + maps.mail.ru
  (kumi dropped); empty coastlines/etch tiles are neither kept nor used from the keep (etch tile keys "v3:").
- Base for a printed puzzle (the owner's wish, for JuraCAD's Island puzzle): pure `src/model/puzzleBase.ts` (`PuzzleBaseSpec`:
  puzzle width/height, clearance 0.4, margin 12, frame 3 mm, backing 3 mm (0 = none), radius 4, notches, engrave, name,
  details; `puzzleBaseItems` → a frame group (board rect cut; `windowOutline` = the puzzle + clearance cut right through, a
  half-round `NOTCH_R` finger notch out of each side; a `STRIP` along the bottom engraved: the name in capitals with a dash
  either side — the isle's own brand `name` art when there is some —, the details line, the north arrow, the Coast & Contour
  logo (brand art, else great-britain.json's logo)) and a backing group (same size, above it); `frameNote` warns when the frame
  isn't the puzzle's sea height; `puzzleBaseProblems`, `wordsFit`). A laser can't cut a part-depth pocket, hence the two boards:
  printed with JuraCAD's "Sit in a base" at the frame's thickness, the sea is flush with the frame. UI `src/app/PuzzleBaseDialog.tsx`
  (dialog "puzzleBase"; a Maps card). JuraCAD sends a "puzzle-base" parcel (juraLink.ts `PuzzleBaseInfo`; `receiveParcel` →
  `src/app/puzzleBaseState.ts` → the window opens filled in, frame = the sea's height). Decision: a JuraCUT-only tool, not a
  laser-library design (no JuraCAD twin): it belongs beside the printed puzzle and uses Coast & Contour's artwork. Its card is in
  the locked Maps section, but the window itself isn't behind the lock (JuraCAD's sender is behind JuraCAD's). Tests:
  tests/puzzleBase; the smoke test sends a parcel from its pretend JuraCAD tab and puts the base on the bed.
  Details = the island card's line, in the owner's chosen style (their Arran base): pure `src/model/cardDetails.ts`
  `CARD_DETAILS` (by island id — JuraCAD's list ids = public/brand's names; 14 isles, Scotland in `BRAND_ISLANDS`) worded as
  the cards ("Beinn an Òir 785 m") but MIXED CASE with single " · " (`DETAILS_SEP`); the window starts with it whatever
  JuraCAD sent (`cardDetailsFor`), other areas get JuraCAD's line through `baseDetails` (the cards' wide dots and capitals
  from older JuraCADs → " · " and `ordinaryCase`: a known card peak's own spelling, else Title case with Gaelic/English
  small words — an, na, of… — kept small; "HIGHEST POINT" → "Highest point"). Engraved ALWAYS as a TextItem in Inter
  regular (makeText's default; `detailsItem`) — v0.76's card-artwork capitals (`placeLine`/`usesCardLine`/`BaseArt.info`)
  are gone. The name: the isle's brand `name` art + dashes while `isleLettering` (the name reads as `BRAND_NAMES[id]`, with
  or without "Isle of", or is the name JuraCAD sent for that isle and didn't mark `edited`), else — any other place, or a
  name typed — Montserrat Bold (`NAME_FONT` "montserrat-bold": the artwork's own font, fitted letter by letter to 0.015 mm;
  `src/geometry/fonts/montserrat-bold.json` from JulietaUla/Montserrat's static Montserrat-Bold.ttf, overlap-free — a
  variable font cut to a weight keeps overlapping strokes the even–odd fill would hole) at the artwork's size
  (`NAME_LETTER_CAPS` = NAME_CAPS × 700/724, O's dip `NAME_DIP` below the line), spacing `NAME_TRACKING` 0.2308 × caps,
  centred by its letters' box — so "LOCH NESS" looks exactly like "ISLE OF ARRAN" (tests/puzzleBase: every isle's letters
  within 0.08 mm of its artwork). JuraCAD's `PuzzleBaseInfo.edited` "details" = keep its typed line over the card's
  (`wordsFromSent`). The window's Name and Details boxes are both editable. `stripLayout`: logo `LOGO_H` 14 tall at the left, shrunk to `LEAST_LOGO_H` 8 when the words
  need the room; the words centred on the board when they fit clear of logo and arrow, else in the middle of the room
  between them (centred whatever, they ran over the 76 mm logo on boards under ~300 mm); `wordsFit` measures the real name
  art / text widths against that room. `detailsCaps` shrinks to `LEAST_DETAILS_CAPS` 1.8. Tests: tests/puzzleBase; smoke (Scotland).
  Overlapping strokes (the owner's Isle of Man report: notches in "4.5° W · SNAEFELL"): the brand files' letters are
  font/PDF strokes laid over each other (an E's bars over its upright, a 4's stem over its triangle; some cross themselves),
  meant to be filled nonzero — engraving is filled even–odd, so every overlap became a hole. `src/geometry/artFill.ts`
  `filledLoops`/`filledArt` (cached per loops array) = boolean.ts `nonzeroFill` (`positiveFill` with a fill rule; pieces level
  but for rounding are now judged above/below, which fixed a crossing piece being dropped); used by puzzleBase's `placeArt`
  and slices' `placedArt`, so every consumer of brand art gets clean outlines. Only the `info` lines had overlaps (names, logos,
  outlines were clean). Tests: tests/brandFill (all 14 isles × 4 parts on a 0.01 mm grid: even–odd of the result = nonzero of
  the artwork; a whole base through makeSheet; true holes kept), `tests/support/fillRaster.ts` `fillMismatch`, slices.
  Pushed together: newer JuraCADs send `pushed` {width, height, windows?} (the puzzle with its pieces' gaps closed, as on a
  stand) worked out at JuraCAD's "Base fit gap" (`PuzzleBaseInfo.baseFit`, 0.13 mm at first: the room the window needs is
  in the outline); `sizeFromSent(sent, shaped)` takes that size (and shape), else (older parcels, or a shape it couldn't
  push) the size as built. The window is cut EXACTLY to it — no "Room round the puzzle" any more (the owner's decision,
  after v0.67's −0.7 room made Jura's base too tight; `USUAL_ROOM`/`juracut.baseRoom` gone): the room is changed in JuraCAD.
  Opened from the Library with nothing sent: "Puzzle width/height" typed = the window's size, exactly. Exported without the
  kerf allowance. Tests: tests/puzzleBase.
  Shaped window (the owner's wish: for puzzles that follow the coast): the parcel's `windows` (outside loops, box at 0, 0) →
  `PuzzleBaseSpec.windows` (missing = the rectangle; typing a width/height drops it, the "Window shaped to the puzzle" tick
  puts it back) → pure `src/model/baseWindow.ts` `shapedWindow(rings, clearance, notch)` on a distance grid (≤ 2.5M cells,
  ≥ 0.05 mm): each ring filled on its own; each sample's signed distance to the outline EXACT within the band the cut can reach
  (its sides through 1 mm buckets; the grid's distance transforms only further off), window = clearance − distance > 0 (so
  the cut sits exactly the room off the puzzle — it used to be grown on the grid + half a cell's diagonal and closed on the
  grid: ~0.3 mm for 0.2, the owner's Arran base too loose); tongues of frame narrower than `TONGUE` 2 mm in inlets cut away
  (closing by TONGUE/2 from the grid, taken a cell short so it never moves an ordinary edge) together with any frame only
  they held (`outerFrame` before/after: a bay's bulb beyond a narrow mouth — Jura's Loch Tarbert, ~1.7 mm across — goes too,
  never left loose); TONGUE was 1 until the owner worried about Loch Tarbert's tongue (< 2 mm of 3 mm board snaps); windows nearer than `BRIDGE` 2 mm
  joined (closing by BRIDGE/2, kept only where it joins two windows — it used to fill every inlet narrower than 2 mm), finger
  notches (radius NOTCH_R) at the window's leftmost and rightmost points, traced (`traceField`, JuraCAD's footprint.ts) and
  simplified (`WINDOW_TOL` 0.02); a negative clearance works too; holes = loose frame bits
  (glued back). `windowShape(spec)` caches the last one; the board = the outline's box + room + margins + strip as before.
  Tests: tests/baseWindow, baseWindowFit (pushed outlines from JuraCAD — a 32 × 19 km Arran-like island and the real Isle of
  Man, with and without a border of sea, tests/support/pushedOutlines.json.gz — the gap measured both ways: median = the room;
  cut exactly (room 0) the window lies ~0.3 mm a side inside v0.62's, frozen in tests/support/windowV062.ts; a bay with a
  narrow mouth and a bulb); the
  smoke test sends a coast-shaped parcel (island + islet = 2 windows).
- Display stand (v0.61, the owner's wish: island slices and contour etches — boards finished 6 mm thick — shown leaning
  back, the stand as invisible as possible from the front): pure `src/library/displayStand.ts`, heading "Display stands"
  (last in `GROUP_ORDER`). JuraCUT-only, no JuraCAD twin (like the puzzle base: it engraves Coast & Contour's logo, built in
  as `src/library/brandLogo.ts` — great-britain.json's `logo`, as library designs are made without fetching). Two legs
  (side profile: front edge = the board's back face at `angle` from the table, a notch `board + clearance` wide square to
  the board at the toe with a `LIP` in front reaching `SEAT` up it, the board's bottom `LIFT` above the table; summit at
  `SUPPORT` × height; the back straight down to the shoulder; an arch underneath) and a brace (halving joints:
  its slots up from the bottom, the legs' down from their shoulders, each half the `shoulder` height, `thickness − kerf`
  wide; straight-topped, logo between the legs, `logoPlace`; v0.61.1 took the mountain ridge/skyline out at the owner's
  request — keep it plain; v0.61.2 rounds corners — `outlineOf(pts, arcs, radii)`, `legRadii`/`braceRadii` by
  index, input `round` (0 = square), the notch and slots always square); legs `SPREAD` × width apart, brace
  ≤ width − 10. `standPlan` has the numbers. Angle 55–80 (steeper, tall fins tip it forward). Tests: tests/displayStand
  (notch square and the board's thickness wide, nothing but the lip in front of the board, hidden below/between it,
  joints line up, stands with fins); smoke puts one on the bed.
- Maps section lock (v0.36, the owner's wish, as JuraCAD's): `src/library/puzzleLock.ts` (JuraCAD's with salt
  "juracut-puzzles:", key `juracut.puzzlesUnlocked`; never write the password anywhere), `src/app/puzzleLockState.ts`;
  LibraryDialog shows `UnlockBox` in place of the Maps cards and search skips them while locked; App opens the
  "island"/"slices" dialogs only when unlocked. The smoke test unlocks by setting the kept hash.
- v0.37 (Island in slices): pure `src/terrain/islandList.ts` (`listIslands` — every piece of land after keepLand/fill,
  key = its highest cell to 100 m (`islandKey`), km², named by the nearest island/islet name within 400 m —,
  `leaveOutIslands`, `islandLabel`). `SliceSpec.leaveOut` (keys), `Slices.islands` (`SliceIsland`: kept/why/fins);
  makeSlices' 5th argument `names` (`NamedPoint`, from coastOsm's `islandNamesQuery`/`readIslandNames` — islands, islets
  and named peaks with `ele` — fetched by useIslandPlace, session only; askOverpass/overpassAnswer take a `read`). An
  outer coast ring with no fin gets one (`Run.island`): its longest line the fins' way, else square to it, ≥ `ISLAND_FIN`
  9 mm. `SliceSpec.details` (missing = off; the dialog starts it on) on a rect base: a wider band, `Slices.info` (the
  `detailsText` line: `latLonText` of the land's middle, highest point named by a peak within 800 m, heights ×) and
  `Slices.compass` (a kite pointing +y = north and an N, engraved, at the band's right end). UI `IslandChoice`.
- v0.38 Coast & Contour branding (the owner's business; continuity with its box and insert cards): `public/brand/<island
  id>.json` (13 isles) = `BrandArt` {logo, card} — even–odd loops in mm, y up — made from the owner's pack
  (coast-contour-final-all-isles-v3.zip: each isle's `box-logos-110mm/*BX4-ruled-name.svg` at 110 mm, and the island
  block on the left of page 2 of `insert-cards/*card-rules-A6.pdf`, via pdftocairo -svg; Béziers flattened, simplified
  0.012 mm). To redo or add an isle, convert the same way. `SliceSpec.brand` (missing = off; the dialog starts it on) +
  makeSlices' 6th argument `art` (`isBrandArt`; the dialog's `useBrandArt` fetches it by island id): rect base gets a
  bottom strip max(logo, card × `CARD_SCALE` 0.75) + 2·pad, logo bottom right, card bottom left (base widened to fit),
  no name/details text, the compass in the top corner further from the coast (`COMPASS_R` 7; top raised if both are
  near it); `Slices.brand` → sliceItems' engraved "Coast & Contour logo" and "island card" shapes.
- v0.40: `BrandArt` is now {logo, name, info} — the card's island outline is left out; `name` = the card's name line, `info` =
  its two lines below (convert.py drops the tallest path of the card block and sorts the rest top first). The branded rect
  base: name (× `NAME_SCALE` 3) over info (× `INFO_SCALE` 2), centred under the island; the logo top left, `LOGO_HIGH` × `COMPASS_R`
  tall (convert.py keeps only what lies above its lower full-width rule — no island name), the north arrow always top right; the top raised until the coast is 2 mm clear under both. `Slices.brand`
  {name, info, logo} → items "— island name", "— island details", "— Coast & Contour logo".
- v0.43 keyed tabs: `SliceSpec.keyed` (missing = off, tabs as before; the dialog starts it on and hides the numbers
  tick). Pure `src/terrain/finKeys.ts`: 1D per line — `slides` (where every tab lies in a slot, `SQUEEZE` 0.4 mm of
  forgiveness), `fitsWrongly` (another row, own row slid, or turned end for end), `keyTabs` (usual
  layout, then up to `TRIES` seeded random sizes `tab + WIDTH_STEPS` and places; each must fit nowhere else and no keyed
  fin may then fit its row; a final pass un-keys any that still do). makeSlices works out every fin's usual tabs
  (`KeyFin`: line = set:row, start along it, `free`) before building; `Fin.tabWidths`/`keyed`; slots per tab width;
  `labels` only for unkeyed fins, and sliceItems numbers only those. v0.44: `keyTabs` runs `keyPass` up to `ROUNDS` times
  (shortest first; then the fins left numbered first, a fresh seed), keeping the fewest numbered; fins under `SHORT` ×
  tab may use `SMALL_TABS` (3, 4) and get an end-spread pair; `WIDTH_STEPS` [0, 3, −3] (no +6: a short fin's pair must be
  wider than any slot). Slivers with room for one tab and crossed set-1 fins with no room for tabs stay numbered (warned). Tests: tests/finKeys (brute force on fans), tests/slices "keyed tabs on a real board".
- v0.48 (the owner's report: Bambu Suite has one cutting process): LASER_LAYERS inner and outer are both red `CUT`
  ("Laser cutting"), score blue `SCORE` ("Laser line engraving"), engrave black `ENGRAVE` ("Laser fill engraving");
  `FILE_LAYERS` [[engrave], [score], [inner, outer]] = the files' groups/DXF layers in order (holes listed first in CUT).
  OP_INFO score is blue. svgImport: `layerOp` — a `<g>` whose inkscape:label or id names a laser layer (ours, JuraCAD's
  cut-inner/cut-outer, Suite's names) wins (`Style.layer`), else blue or green stroke = score. JuraCAD made the same
  change in its v0.139. The bed, the Picture window and Island relief draw score lines in OP_INFO's blue too (v0.50).
- v0.47: `SliceSpec.baseThickness` (missing = `thickness`; `baseThicknessOf`): tabs reach to −B (makeSlices' `B`),
  slots/notches stay the fins' T; a fin's number on a tab sits within B; the bed check counts tallest + B; dialog fields
  "Thickness" (fins) and "Base thickness"; a preset optional key.
- v0.46 scroll bars: pure `src/model/scrollBars.ts` (`scrollBars(view, area, extent)` — per way, everything there is =
  the bed and every shape + `SCROLL_ROOM` mm, together with what's in view; null when it all fits; `scrolledBy`).
  BedView's `extent` (memo over bed + items' boxes) → `ScrollBars` (HTML `.bed-scroll` tracks `BAR` px, thumb dragged
  with pointer capture, a track click pages 90% of the view; sets `wholeBed` false). Smoke: zoom in, drag, page.
- v0.45: the dialog's "How each fin finds its place" (keyed / `SliceSpec.alignLine` / numbers; missing alignLine = off).
  Base numbers (`labels`, now with `size` ≤ T − 0.4) are centred ON the fin's line in the gap between its slots nearest
  its middle (hidden by the fin), else just beside it on the side inside the coast; sliceItems puts a fin's number on its
  widest tab (y −T + 0.4, below the base's top) when it fits, else at its foot nearest its middle. Alignment line:
  `Fin.mark` (share 0.25→0.4 across rows, set 1 0.6→0.75, clear of slots/crossings), `Slices.alignLines` = a polyline
  through each row's longest fin clipped to the coast + a `DASH_REACH` dash across other parts; sliceItems scores it on
  the base and a tick up from each fin's foot. Tests: tests/slices "numbers out of sight", "the alignment line".
- v0.42: `BrandArt` {logo, name, info, outline}: `name` = the BX3 logo's bottom line (the full isle name in the logos'
  bold capitals, at the box's 6.5 mm), `info` = the "peak" insert card's details line, `outline` = that card's island
  outline (convert.py). On the base: name (× `NAME_SCALE` 1) with `withDashes` (`DASH` shares of its height), info
  (× `INFO_SCALE` 1.7) below, centred; outline (× `OUTLINE_SCALE` 1) bottom left, logo top left, arrow top right. Brand
  files are fetched as `?v=BRAND_VERSION` (bump it when they change). sw.js (`juracut-v2`): only `assets/` (hashed) is
  cache-first; everything else network-first, the saved copy offline — v0.38's cached brand files hid the layout.
- v0.41 presets (Island in slices / Island relief): pure `src/model/presets.ts` (`Preset` {name, place: `PresetPlace`
  {placeId, ref, kmWide, kmTall}, spec, extra?}; `readPresets` checks everything — `cleanSpec` keeps saved values of the
  defaults' kind plus listed optional keys —, `withPreset` (same name replaced in place), `withoutPreset`, `freePresetName`,
  ≤ `MOST_PRESETS`; keys `juracut.slicesPresets`, `juracut.reliefPresets`). `src/app/PresetBar.tsx` at the top of each
  window's settings; `useIslandPlace` gives `placeSettings`/`setPlaceSettings`. Loading marks the name (and the slices'
  height) as typed, so they aren't redone; the slices' `extra.sheets` goes through `sheetsFrom`. Smoke: saves, changes, reloads.
- v0.39 sheets of material: `Item.sheet` (base field, parsed; a material outline — BedView draws it dashed, `laserPaths`
  and `offBed` skip it, OpChips don't count it); `SheetOptions.sheetBox` (makeSheet's box = the sheet). sliceItems.ts
  `slicePieces` (the pieces, base first), `sliceOnSheets(sl, s, name, freshId, {base, fins})` → base on sheet 1 (turned 90°
  if only that fits), fins by `packPieces` (gap `SHEET_GAP` 3, margin `SHEET_EDGE` 5, quarter turns) sheet after sheet; each
  sheet one group with its `sheet` rect (named "<island> — sheet N: …"), sheet 1 at (0, 0), the rest above it; `problems`
  (too big base / too long fins — put beside). Dialog "Your material" (localStorage `juracut.slicesSheets`, on by
  default, sizes default to the bed). ExportDialog: exactly one sheet among the shapes exported → "Lay it out as on …"
  (sheetBox; name "— sheet N"); several sheets with Everything → a note to export one at a time.
- Mountain puzzle: there is none here. A layered laser version lived here in v0.8–v0.11.1 and was taken out at the
  owner's request (v0.12); the mountain puzzle is JuraCAD's, 3D printed only. Don't bring it back unless asked.
- Handles, clipboard, menu (v0.13): `src/model/resize.ts` (pure: `scaledItem` — rects stay rects when square to the bed
  or scaled evenly, circles/text/pictures when even, else the outline stretched, curves → Béziers by `asBeziers`;
  `dragScale`/`anchorOf`/`handlePoint`, `canStretch`, `MIN_SIZE`). BedView draws `.handles` round the selection box
  (corners, edges when > 40 px, a round turn handle `TURN_PX` above), hit-tested in screen px before `itemAt`; gestures
  "resize" (1 mm grid, Shift or all circles/words = even) and "turn" (`rotatedItemAbout` the box middle, 15° steps, Shift
  free), both one undo step via dragStart/Update/End. `src/model/clipboard.ts` (pure: `clipText` JSON "juracut-shapes" v1,
  `whatIsPasted` → shapes checked by `parseDocument` / svg / words; `copiesOf` — new ids and groups) and
  `src/app/clipboardApp.ts` (document copy/cut/paste events, not in text boxes or popups; menu Paste reads the clipboard or
  this tab's last copy). `src/app/BedMenu.tsx`: right-click (no menu after a right-drag pan). Store `pasteItems`,
  `selectOp`, `setOpHidden`, `orderSelected`, `requestFit("selection")` (`fitTarget`; Shift+F). SidePanel `OpChips`.
- Outline / combine / repeat / curved words (v0.14): `src/geometry/boolean.ts` (pure, own maths — no library: even–odd
  rings, edges split where they cross or run along each other on a grid, each piece kept when the wanted area is on one
  side only, oriented inside-left, chained taking the leftmost turn so shapes touching at a corner stay apart;
  `booleanRings`, `loopsToRings`/`ringsToLoops`, `outsidesOnly`). `src/model/combine.ts` (`outlineRings` — outsides
  offset by `offsetLoop`, lines as round-ended strips, unioned, gaps filled; `combinedRings` join/cutOut (biggest minus
  the rest)/overlap; `ringsShape`, `canCombine`); `src/model/repeat.ts` (`repeatedItems`, `MOST_COPIES`). Store
  `combineSelected`, `outlineSelected`, `repeatSelected`. UI `src/app/MakeMore.tsx` under the selection's settings
  (sizes in localStorage `juracut.makeMore`, shared with BedMenu). `TextItem.curve` (radius; + over the top, − under;
  missing = straight): `textOutline(…, curve)` turns each glyph rigidly onto the circle (centre `curve` below the anchor);
  resize scales it; SidePanel's "Round a circle".
- v0.15: `PolygonItem` (kind "polygon": cx, cy, r to a corner, sides 3–100, angle of the first corner, `star` = inner
  corners' share of r; `polygonPoints`, `makePolygon`, `polygonName`; turns keep it, flips set angle 180 − a, only even
  resizes keep it). Tool "polygon" (P; drag centre → corner, 15° steps; last sides/star in localStorage `juracut.polygon`,
  `src/app/polygonStyle.ts`), SidePanel `PolygonFields`. `src/model/breakApart.ts` (`piecesOfOutlines`: outsides with
  their direct holes, open lines alone; `brokenApart`), store `breakApartSelected`. `combine.ts` `insetRings` (outsides in,
  holes out, ∩ the shape) → `outlineSelected(d, fill, inside)`. `repeat.ts` `roundItems` (clockwise from the top round a
  centre `radius` below, turned or moved) → `repeatRoundSelected`. `src/model/measure.ts` (`pathLength`, `itemLength`,
  `itemArea`, text helpers): SidePanel `Measures`, Export's line length per layer. Undo/Redo `.icon-only`; under 1440 px
  the toolbar's buttons close up — the smoke test checks it fits at 1280 px.
- v0.16: holding tabs — `Item.tabs`/`tabWidth` (base fields, saved, kept by `baseOf` in shapes.ts whenever a shape
  becomes an outline), `src/laser/tabs.ts` (pure: `tabPlaces` — evenly spaced, slid off corners turning > 20°;
  `withTabs` → the open runs between them, flattened). `laserPaths` keeps a Map by segments array through `sortLoops`,
  kerf one-for-one (`kerfEach`), and swaps a tabbed loop for its runs (same layer, same place in the order; gap = width +
  kerf). BedView draws `.tab-mark` circles; SidePanel `TabFields` (one or several). Copies with different words —
  `src/model/names.ts` (`namesFrom`, `numberNames`, `namedText` — "#" replaced else the whole words, shrunk to the
  original's width keeping its middle — `namedCopies` in Step and repeat's grid); store `nameCopiesSelected`; MakeMore's
  `NamedCopies` (list kept in localStorage `juracut.names`).
- v0.17 QR codes: `src/geometry/qrcodegen.ts` is Nayuki's MIT generator unchanged but for `export namespace` (keep it
  so); `src/geometry/qr.ts` (`qrModules` cached, null when it doesn't fit or > `MOST_QR_TEXT`; `qrLoops` — traceBitmap of
  the squares, straight runs merged, mm y up). `QrItem` (kind "qr": x, y bottom-left, size, text, ecc L/M/Q/H; engraved;
  turned or flipped it becomes a shape; only even resizes, `canStretch` false). Tool "qr" (Q, click to place, panel focused),
  SidePanel `QrFields`; `namedCopies` replaces "#" in a QR's text too. The smoke test places one, exports it alone and
  checks the rendered SVG's three corner squares.
- v0.18 Edit points: `src/model/nodes.ts` (pure: `editable` — curves → Béziers via `asBeziers`; `NodeRef` {outline, index}
  — index = the piece it starts, or segments.length for an open line's end; `nodesOf`, `handlesOf`, `movedNode` (handles
  go along), `movedHandle`, `nearestOn`, `pieceAt`, `addedNode` (de Casteljau, shape unchanged), `removedNode` (null when
  too few), `curved`/`straightened`). Store `pointsOf`/`pickedNode`, `editPoints` (converts to a shape: one undo step),
  `stopEditingPoints` (also when the selection drops it), `pickNode`, `changePoints`. BedView: `editing`, `pointAt` (handles
  of the picked point first, then points, screen px), gestures "node"/"handle" (one drag = one step, grid snap unless
  Shift), double-click adds a point (else, off editing: words/QR focus their text, others start editing), `.nodes`
  drawing, no resize handles or dashed boxes meanwhile. App: Esc stops, Delete removes the picked point. SidePanel
  `PointsBar`.
- v0.19: snap.ts `shapePoints` (corners/ends/line middles, circle centre + quadrants, polygon centre; none for words/QR),
  `SnapLines.points` (≤ `MOST_SNAP_POINTS`), `snapPoint` (points win over lines → `point`), `snapPointsMove` (the moving
  shapes' points, ≤ 300 in BedView's `ownPoints`, onto others'; before the box-edge snap). Node drags snap too (other
  shapes + the shape's other points). `.snap-point` ring. `Item.locked` (base field, `baseOf`): BedView picks from
  `pickable` (not locked) for clicks, box select and double-click; `selectAll` and `moveSelected` skip them; padlock in
  the shapes list. Tool "measure" (M): gesture "measure", `measured` stays until the next click/tool change, readout
  `measureText`. Smoke steps that need exact positions start from `newDocument()` and add with `{ select: false }`.
- v0.20 fonts: nine more OFL fonts from github.com/google/fonts (`ofl/…`), made with scripts/make-fonts.py (`python3 -I`):
  great-vibes, allura, pacifico, caveat, amatic-sc (Bold), bebas-neue, anton, dm-serif-display, saira-stencil. Never add
  one under a Reserved Font Name (its OFL.txt): Dancing Script, Lobster, Playfair, Stardos, Sacramento… were left out
  for that reason, and lora-regular's label is "Book serif". `JOINED_FONTS` (scripts) tick `TextItem.weld` when picked.
  `textOutline` returns `letterLoops` (loops per letter); `weldedText` (shapes.ts, cached) = `unionOfSets` of each
  letter's even–odd rings. boolean.ts `combineSets` is the general maths (`booleanRings` and `unionOfSets` over it);
  combine.ts's `unionAll` uses `unionOfSets`. Script capitals may reach below the baseline (tests/text allows it).
- v0.21: words on a path — `TextItem.path` (an Outline copy on the bed), `pathAt` (mm along it), `pathFlip`; `textOutline(…,
  along: AlongPath)` (`pathWalker`: each letter's middle at its distance, turned to the direction there; open paths carry
  straight on past their ends) — such words' outlines are already on the bed (no x/y/angle). movedItem/rotatedItem/
  scaledItem move the path; `weldedText` caches per path object (WeakMap). `src/model/textPath.ts` (`pathOf` — the longest
  outline; `placedOnPath` — top of a closed shape / middle of an open one, flipped to read left to right; `offPath`);
  store `putTextOnPath`; MakeMore/BedMenu "Put the words along the shape"; SidePanel "Along a path". Photos —
  `PictureItem.crop` [x0, y0, x1, y1] shares of the source from its top-left, `mask` "round" | "rounded" (photo.ts
  `insideMask`, `masked` after processing, `ROUNDED_SHARE`); pictures.ts draws only the crop; the panel's `PhotoShape`
  (crop keeps the scale), store `addCutRoundPicture`. files.ts ellipse arcs: `A rx ry turn 0 sweep x y` (tests/svgArcs).
- v0.22: `EllipseItem` (kind "ellipse": cx, cy, rx, ry, angle°; an "ellipse" segment; keeps its kind when turned, flipped
  — angle −a — or stretched at quarter turns, `keepsKindStretched`), tool "ellipse" (E, drag a box), SidePanel width/height/
  angle. names.ts: `NameEntry` {name, fields by lower-case heading}, `csvCells`, `entriesFrom(text, table)` (a CSV only
  when the words have {Heading} places — `table` — and the first line has , ; or tab), `filledWords` ({Heading}, then
  "#", else the whole words), `hasPlace`; `namedCopies` takes strings or entries. MakeMore's `NamedCopies` opens .csv files.
  Toolbar `.squeeze` buttons (Turn…Delete) are icon-only under 1440 px (aria-labels).
- v0.23 Trim: `src/model/trim.ts` (pure: outlines flattened at 0.01; `crossings` with other shapes' and the shape's own
  lines — itself too, not at neighbouring pieces —; `trimmed(item, outline, point, others)` takes out the stretch between
  the nearest crossings either side (closed: needs ≥ 2, else the same item back; open: back to the ends), null when
  nothing's left; `outlineNear`). Store `trimAt`; tool "trim" (X): the topmost shape with a line within reach.
- v0.24: `src/laser/order.ts` (pure: `orderSteps` — each path's words, length, start/end and travel; `orderTotals`) →
  `src/app/CutOrder.tsx` (Export's "Show the cut order": play/scrub, `pathLength={1}` dash for the path being cut, step
  time by length, `PLAY_SECONDS`). Export layout `minmax(0, 1fr) 240px`. `PictureItem.clip` (closed outlines, mm from the
  photo's middle, bed orientation; turned/flipped/scaled with it in shapes.ts/resize.ts; wins over `mask`): photo.ts
  `clipped` (even–odd, mirrored sheets), pictures.ts after processing; store `maskPictureWithShape` (photo + one closed
  shape), MakeMore/BedMenu buttons, the photo panel's "Take the mask shape off".
- v0.25: `src/laser/shared.ts` (pure `withoutShared`: cut paths in order, flattened; each piece's stretches lying along
  pieces already cut — within 0.01 mm, either way — left out, the rest cut as open runs; untouched paths kept exactly; grid
  of done pieces). `SheetOptions.once` (makeSheet, after kerf); Export's box (on by default) says how much is doubled.
- v0.26: `src/model/recent.ts` (pure, over an async `RecentStore`: `keepRecent` — newest `MOST_RECENT`, empty designs not
  kept —, `recentList`, `openRecent`, `thumbnail` SVG, `memoryStore`); `src/app/recentApp.ts` (IndexedDB "juracut":
  stores recentMeta/recentDocs; current id in localStorage `juracut.recentId`; `startRecent` (App) keeps 2 s after
  changes; `beforeOtherDesign` (New in TopBar, openFile) keeps then starts a new id; `openRecentDesign` replaces the
  history so undo can't carry the old design in); `src/app/RecentMenu.tsx` (top bar). `src/model/testCard.ts` (kerf
  window of ten squares + a one-outline comb of `SLOT_STEPS` slots, labelled, one group) → store `addTestCard` →
  MaterialsDialog's "Kerf and fit test card".
- v0.27: `src/model/historyLabel.ts` (pure: `changeLabel(before, after)` — added/deleted/moved/resized/op/hidden/
  locked/grouped/renamed by diffing items, unchanged items being the same objects; order, name, bed, material;
  `historySteps(past, present, future)` with `offset`s) → `src/app/HistoryMenu.tsx` (toolbar, icon-only, after Redo) →
  store `jumpHistory(offset)`. `src/model/tidy.ts` (pure `tidyOutlines(outlines, gap)`: `withoutDoubles`, no-length lines
  out, `chainEdges` at JOIN_TOLERANCE, then open runs' ends within `gap` paired nearest first (grid, union–find; a run's
  own ends only when it spans > 3·gap), straight ends met halfway else a bridging line; `TidyReport`, `tidyText`,
  `canTidy` = shape items, `TIDY_GAPS`), store `tidySelected(gap)`, MakeMore "Tidy up lines" (`tidyGap` in
  `juracut.makeMore`), BedMenu; importFile's summary notes gaps/doubles (`tidyNote`).
- v0.28: `src/model/corners.ts` (pure `roundedOutlines(outlines, r)`: line–line corners turning > 1° become 3-point
  arcs, d = r·tan(turn/2), each line shared between its two rounded ends — r shrunk to fit), store `roundCornersSelected`
  (rects get `radius`; words/circles/ovals/QR/photos left; others → shapes). `src/model/hatch.ts` (pure `hatchLines(outlines,
  {spacing, angle, cross})`: scanlines in turned coordinates on a fixed grid, even–odd, back and forth; null past
  `MOST_HATCH_LINES`), store `hatchSelected` (a scored "Hatch of …" shape after each, grouped with it). MakeMore sections
  (`cornerRadius`, `hatchSpacing`/`hatchAngle`/`hatchCross` in `juracut.makeMore`), BedMenu entries.
- v0.29: guide lines — `JuraCUTDocument.guides` ({xs, ys}; missing = none; `parseGuides`), pure `src/model/guides.ts`
  (`guidesOf`, `withGuideAt`, `withoutGuide`, `withGuides` — none left = field removed, `guideNear`, `MOST_GUIDES`);
  `snapLines(…, guides)` adds them. BedView gesture "guide" (pointer down on the top ruler = new level guide, left ruler =
  upright; on a guide within `GUIDE_PX` with Select = move it — before items; snaps to shapes/bed lines, else the mm grid,
  Shift free; let go over a ruler = removed; one undo step via dragStart/Update/End), drawn as `.guide-line`, cursor
  ew/ns-resize; store `clearGuides` (BedMenu "Remove all guide lines"); historyLabel names guide changes. Copy along a
  path — `repeat.ts` `pathSpots` (closed: L·k/n; open: end to end, one = the middle) and `alongPathItems` (copies'
  box middles on the path's points, turned by the direction there with `turn`); `textPath.ts` `pathFor` (the biggest
  picked shape with an outline is the path); store `copyAlongPathSelected`; MakeMore (`pathCount`/`pathTurn`) and BedMenu.
  Bambu's laser software has its own power/speed grid (Material Calibration Array), so JuraCUT doesn't make one.
- v0.63 ease of use: `src/model/commands.ts` (pure `Command`, `searchCommands` — every typed word starts a word of the
  label/group/`words`, label matches first, disabled last) → `src/app/CommandPalette.tsx` (`actionsNow()` lists every action
  with its keys and a `disabled` reason; dialog "commands", Ctrl/⌘+K anywhere but a text box, the top bar's magnifier, the
  bed menu). `src/model/transform.ts` (pure: `sizedSelection` — overall W×H about the box's bottom-left, `keep` led by the
  side changed —, `scaledSelection` %, `mirrorY`/`flippedUpDown`, `sameSize` (pieces scaled evenly to the key piece's
  width/height), `invertedSelection`, `openShapes`) → store `sizeSelected`, `scaleSelected`, `flipSelectedUpDown`,
  `sameSizeSelected`, `invertSelection`, `selectOpenShapes`; SidePanel `SizeAndTurn` (size boxes for free shapes, lines and
  several; keep-proportions in localStorage `juracut.keepProportions`). `src/model/lineTools.ts` (pure:
  `simplifiedOutlines` — walked at tol/4, `simplifyLoop`/exported `douglasPeucker` from trace.ts, optional `smoothLoop`;
  never more points than before — and `dashedOutlines` — dashes along the flattened line, a closed loop's step stretched
  to whole steps, ≤ `MOST_DASHES`) → store `simplifySelected`, `perforateSelected`; MakeMore "Simplify lines" (`SIMPLIFY_TOLS`)
  and "Dashed line" (`simplifyTol`/`simplifySmooth`/`dash`/`dashGap` in `juracut.makeMore`). Keys: Alt+arrows 0.1 mm
  (Shift 0.5), Ctrl+Shift+V paste in place (`pasteInPlaceNext` in clipboardApp — the browser's paste event still comes),
  Ctrl+I, Ctrl+] / [. The toolbar has no room left at 1280 px (the smoke test checks): new buttons go in menus or the top
  bar. Tests: tests/polishTools; smoke: palette, Width box, dashes.
- v0.64: `src/library/basicShapes.ts` (JuraCUT-only "Basic shapes", first in `GROUP_ORDER`: heart — the 16 sin³t curve
  through `smoothLoop` —, arrow, speech bubble, banner, shield, cloud — arcs along an oval —, gift tag + hole; each made
  then `fitTo` exactly W × H via `scaledOutlines`; palette "Add a …"). Grid: pure `src/model/grid.ts` (`GridSettings`
  show/snap/step, `readGrid`, `onGrid`, `gridMove` — the moved box's bottom-left onto the grid —, `gridLines` — minor only
  ≥ `MINOR_PX`, major every 5 steps ≥ `MAJOR_PX`) + `src/app/gridState.ts` (zustand, localStorage `juracut.grid`);
  BedView draws `gridMinor`/`gridMajor` patterns from it and snaps drawn points / moves to it when `snap` (shape snaps
  still win; Shift free); Settings' Grid section. Store `convertToLinesSelected` (any kind but shapes/pictures → a shape of
  its `itemOutlines`; MakeMore, BedMenu, palette). sheet.ts `sheetsByProcess(sheet)` (engraving with photos / scoring /
  cutting, same `size`, empty ones left out) → Export's "One file per process" buttons ("<name> — 1 engraving.svg"…).
  Tests: tests/moreTools; smoke: a heart from the palette, words converted to lines.
- v0.65: pure `src/model/myShapes.ts` (`MyShape` {name, items at the origin — `atOrigin`}, `readMyShapes` through
  `parseDocument`, `withMyShape` — same name (any case) replaced in place, new first, ≤ `MOST_MY_SHAPES`, ≤ `MOST_MY_SHAPES_TEXT`
  —, `withoutMyShape`, `freeMyShapeName`) + `src/app/myShapesState.ts` (zustand, localStorage `juracut.myShapes`) → Library's
  "My shapes" section first (`MyShapesCards`, `ShapesThumb`; found by search), MakeMore `SaveToMyShapes`, BedMenu, palette
  ("Add <name>"); store `addSavedShapes` (copies 10 mm in). Duplicate again: store's module `lastDuplicate` {from, to} +
  transform.ts `repeatStep` (selection = the last copies, originals still there → their box step, else 10, −10). Store
  `outlineSelected(…, count)` (≤ 20 rings at k·distance, one shape each, grouped). lineTools `withoutSpecks(outlines, size)`
  (closed < size², open < size) → store `removeSpecksSelected` (shapes left empty go), MakeMore `SPECK_SIZES`. grid.ts
  `nudge` (`NUDGE_STEPS`, default 1) → App's arrow keys, Settings. Tests: tests/batch3; smoke saves words to My shapes and
  puts them back from the Library.
- Saving (v0.66, the owner's wish, as JuraPDF): `saveToFile` (fileActions.ts) always asks — Chrome/Edge's
  showSaveFilePicker with `suggestedName`/`startIn` = the last file saved or opened (`currentHandle`), so saving over it is
  one click; other browsers `askFileName` → `src/app/SaveNameDialog.tsx` (own window, `withExtension` in download.ts),
  then a download. Save as is the same thing. JuraCAD got the same change.
- Offset (v0.68, the owner's wish: one adjustable offset, not fixed menu entries): `src/app/OffsetDialog.tsx` (dialog
  "offset": Out/In, distance box + slider, how many, fill gaps, preview worked out 150 ms after changes; settings in
  `juracut.makeMore`) from BedMenu, MakeMore and the palette → `outlineSelected` over pure `offsetRings` (combine.ts).
  Detailed loops (a coastline whose bays are narrower than the move) make `offsetLoop` give up (null); `outlineRings`,
  `insetRings` and the kerf (`detailedOffset` in sheet.ts) then use `src/geometry/offsetArea.ts` `offsetArea`: the shape
  plus (out) / minus (in) a rounded strip along every side, joined by boolean.ts `positiveFill` (winding > 0, judged at
  each piece's own middle — never a probe step to the side). boolean.ts `splitEdges` gives both edges at a crossing the
  same point (`Cut`), so rings always chain. Tests: tests/offsetCoast (every corner |d| from a pretend coast with 0.6 mm
  lochs, to 0.03).
- Tools in plain sight (v0.69, the owner's wish: LightBurn's features, obvious and easy): `src/app/ModifyBar.tsx` —
  `CreationBar` (the drawing tools, `DRAW_TOOLS`, down the left of the bed: `.workspace` is 280px auto 1fr; + Barcode) and
  `ModifyBar` (a second row under the toolbar, labelled buttons greyed with a reason until the right shapes are picked;
  `MoreMenu`). Tools with settings open a window with a preview: `src/app/ModifyDialog.tsx` (`MODIFY` defs: fields over
  `MakeMoreSettings` + `run`; `openModify(kind)`; own zustand `useModify`), previewed by the store's `dryRun(run)` — the
  store's actions are `storeInit(set, get)`, run on a throwaway state with `showToast` caught as `message`, so nothing
  reaches the real store. BedMenu and the palette open these windows (no fixed sizes in labels). Store `hullSelected`
  (convexHull of every outline point → "Wrap outline"), `addBarcode` (pure `src/geometry/barcode.ts`: Code 128 set B, set C
  for even digit runs, `readCode128`, `barcodeBars` with 10-module quiet zones → an engraved shape of bars + optional
  centred words, grouped) via `src/app/BarcodeDialog.tsx` (dialog "barcode", `juracut.barcode`). Tests: tests/dryRun,
  barcode (table: 11 modules, even bars/odd spaces, unique; reads back); smoke: Grid window, Wrap, a barcode.
- v0.70 (more LightBurn): pure `src/model/twoPoint.ts` (`twoPointMove(pivot, from, to, scale)` → Affine/angle/factor, null
  on the pivot; `twoPointItems` — `scaledItem` evenly about the pivot then `rotatedItemAbout`, so kinds are kept; preview and
  store `twoPointSelected` share it). Tool "twoPoint" (A; CreationBar, palette): BedView `twoPts`/`twoHover` (snapped with
  `twoLines` = snapLines of every item), three clicks, dashed ghost of the selection, `.two-point-panel` with the steps and
  "Also scale" (localStorage `juracut.twoPointScale`), reset on tool/selection change. `src/model/warp.ts` (`warpPoint` over
  the selection's box: bend — the bottom edge keeps its length round an arc of `bend`°, radial above —, taper (top %),
  skew (°), wave; `warpedOutlines` flattens and cuts pieces ≤ step so lines bend) → store `warpSelected` (pictures left) →
  ModifyDialog "warp" (`warpMode` index into WARP_MODES; fields with `when`). `src/model/slots.ts` `resizedSlots(outlines,
  from, to, tol)`: a line B ≈ from wide with both neighbours square to it and the lines beyond running along it (a notch,
  finger, tab or rectangular hole = one) — the sides moved ±(to − from)/2 along B; the lines beyond may be shared by two
  slots, the three middle lines not → store `resizeSlotsSelected` → ModifyDialog "slots". MakeMore settings warp*/wave*/
  slot*. Tests: tests/lightburnMore; smoke: warp from the palette, a quarter turn by 2 points, a notch 3 → 5.
- v0.71 (more on the Modify bar): pure `src/model/modifyMore.ts` — `mirroredCopies(existing, picked, side, gap)` (each item
  flipped about its own middle — `mirroredItem`, + `rotatedItem` 180 for above/below — and moved across the line at the
  selection's edge ± gap/2; `copiesOf` for new ids), `borderAround` (rect/rounded — radius held to half the short side —
  /circle through the corners/oval = half sizes × √2, + margin), `hangingHoles` (top/corners/left/sides, edge `from` in),
  `fillCounts` (across/up that fit the bed from the selection's corner). Store `mirrorCopySelected`, `borderSelected` and
  `holesSelected` (both via `withNewInGroup`: the picked ones' shared group, else a new one round them all),
  `tabsSelected`; combine.ts `CombineHow` "apart" (xor in turn). ModifyDialog kinds mirror/border/holes/tabs (indices into
  SIDES/BORDER_SHAPES/HOLE_PLACES), grid's `fillBed`; the preview draws tabbed outlines with `withTabs`. Bar: Apart,
  Mirror, Border (More: Hanging holes, Holding tabs). `mirroredItem` keeps rects (angle −a). The bar fits 1280 px with
  ~100 px spare (`.modify-title` hidden ≤ 1440 px, buttons 6 px padding). Tests: tests/modifyMore; smoke: Border, Mirror,
  Holding tabs from the bar.
- v0.72: pure `src/model/pattern.ts` `patternFill(outlines, PatternSpec)` — holes (circles/hexagons flat to flat/squares)
  staggered (squares in a plain grid), centred on the shape's box, kept where the middle is inside (even–odd) and
  `edgeDistance` ≥ reach + margin; hinge = cut lines `gap` apart (upright, or across by swapping x/y), each line's inside
  stretches (`stretchesAt`) shrunk by the margin, cuts `cut` long every `cut + bridge` anchored to the box's bottom,
  odd rows half a step on; null past `MOST_PATTERN` → store `patternSelected` (a cut "Holes in …"/"Living hinge in …"
  shape per closed item, `withNewInGroup`) → ModifyDialog "pattern" (MakeMore pattern*/hinge*), bar button Pattern.
  `src/app/Tooltips.tsx` (mounted in App): any `data-tip` element (+ `data-tip-title`/`-key`/`-off`/`-side="right"`) gets a
  styled tip after 350 ms — found by `elementFromPoint` on window pointermove, as disabled buttons send no events of
  their own; the creation and Modify bars use it instead of `title`. BedView `StartCard` on an empty bed with the Select
  tool (picking a tool hides it — the smoke test checks). Modify bar groups (`Btn.group` → `.modify-divider`); Wrap is in
  More; the bar fits 1280 px with ~60 px spare. Tests: tests/pattern; smoke: start card, a Pattern of holes.
- v0.73: pure `src/model/tilesJigsaw.ts` — `splitIntoTiles(picked, w, h, gap, freshId, groupId)` (tiles from the
  selection's bottom-left; closed outlines `booleanRings` ∩ the tile, open lines clipped Liang–Barsky; tile (c, r) moved
  gap·(c, r); a group per tile unless it has one piece; pictures skipped; ≤ `MOST_TILES`) → store `tilesSelected` (the
  originals replaced, the tiles selected); `jigsawInside(outlines, JigsawSpec)` (relief.ts `patternLines` over the shape's
  box, clipped with `RingIndex`/`clipToRings`, 0.3 mm overrun) → store `jigsawSelected` (`withNewInGroup`). ModifyDialog
  kinds tiles (`tileBed` = the bed less `TILE_MARGIN` 5 a side) and jigsaw; More menu, BedMenu, palette. ExportDialog
  `tooBig` (off the bed and too big either way round) → "Split into tiles…" (selects them, opens the window). BedView's
  readout `.bed-selected` (count and size). Tests: tests/tilesJigsaw; smoke: a jigsaw in a disc, a 900 mm sign in tiles.
- v0.74: pure `src/model/knife.ts` — `knifeCrosses` (the stroke meets the outline), `knifePieces(item, a, b)` (closed
  outlines: `itemRings` ∩ each side's half-plane — a big rectangle clipped by the line through a and b — then
  `piecesOfOutlines`, so holes stay with their piece; open outlines cut at crossings; null when not divided),
  `knifeCut(items, a, b, freshId)` (pieces "<name> piece k" in place, base fields kept; words/QR/photos, hidden and
  locked left). Tool "knife" (K): BedView gesture "knife" (snapped like measure, `.knife-line` red dashed; a stroke
  under 6 px isn't a cut) → store `knifeCut` (every crossed shape, never just the selection: after one cut the pieces
  are selected). modifyMore `inlayPiece(picked, gap, flip, apart, id)` (`insetRings` by gap, else union of
  `itemRings`; moved past the selection's box, mirrored about its middle when `flip`; one cut shape) → store
  `inlaySelected` → ModifyDialog "inlay" (`inlayGap`, `inlayFlip`). BedMenu: shape tools in `shapeTools`, shown only
  after "More shape tools (n)" (`keepOpen` entries don't close it); `.bed-menu` scrolls when taller than the window.
  Tests: tests/knifeInlay; smoke: K, a cut plate, an inlay from More.
- v0.77: `TextItem.letterSpacing` (mm extra between letters, may be < 0) / `lineSpacing` (× the font's line height;
  missing = 1) → `textOutline(…, along, spacing: TextSpacing)` (7th argument: each advance + letters, line width counts
  it, line height × lines; nothing passed = exactly as before) via shapes.ts `spacingOf` (weldedText's key has them);
  document.ts reads them (−50…500, 0.3…5), resize scales letterSpacing; SidePanel's TextFields boxes. transform.ts
  `similarItems(items, ids)` (kind, op, box sides either way round to 0.05, area to 1%, words, loop count; groups not
  widened; locked/hidden/sheets out) → store `selectSimilar` (BedMenu, palette). Pure `src/model/stencilBridges.ts`
  `stencilled(item, width, two)` (the Library stencil's `planBridges` + `stencilCuts` on any item's closed outlines →
  a shape "<name> (stencil)", null when no middles) → store `stencilSelected` → ModifyDialog "stencil"
  (`stencilBridge`, `stencilTwo`), More menu, BedMenu, palette. Tests: tests/textStencil; smoke: an O bridged from More,
  letter spacing typed in the panel.
- v0.78: pure `src/model/fitText.ts` `wordsFittedInto(words, shape, margin)` (the shape's closed outlines flattened;
  centres tried = its box middle and the grid point furthest from its edges; per centre a binary search on the scale of
  the words' box — `boxFits`: samples along its sides inside (pattern.ts' now-exported `inside`) and ≥ margin from every
  edge (`edgeDistance`), no outline point within it — then `scaledItem` about the anchor + moved to the centre) → store
  `fitWordsSelected` (every picked words item into the biggest picked shape) → ModifyDialog "fitWords" (`fitMargin`),
  More, BedMenu, palette. Movable bridges: `ShapeItem.stencil` (`StencilRecord` {from, bridges: `StencilBridge` {box, dir},
  sig}; document.ts `parseStencil`, anything odd = dropped); `stencilSig` fingerprints the outlines (count, pieces, size,
  offset from `from`) so any change but a move (movedItem shifts from + bridges) makes `liveStencil` null — no handles,
  a plain shape. stencilBridges.ts: `stencilOutlines(from, bridges)` (stencilCuts only reads box/dir), `bridgeAt`,
  `bridgeMoved`, `bridgeRemoved`, `looseMiddles` (each bridge's two ends looked up with `stencilAt`; middles held through
  bridges to the sheet or held middles); `stencilled` starts again from `from` on a live stencil. BedView: `bridgeItem`
  (one picked live stencil, not editing points) → `.bridge-handles` rects; a Select press within `BRIDGE_PX` before guides
  and shapes → gesture "bridge" (0.1 mm steps, Shift free, one undo step; a toast when middles come loose); double-click
  = bridgeRemoved; grab cursor (`overBridge`). Tests: tests/fitBridges; smoke: an O's bridge dragged and double-clicked
  away, words fitted into a plaque from More.
- v0.79: pack.ts `PackOptions.region` (closed loops, even–odd): the bed becomes the region's box, moved there
  (`origin`; `margin` ignored), and `Bed.blockAllBut` takes every cell not wholly inside it first (`regionGrid.free`:
  middle inside — crossings per row cached, binary search — and no edge through the square, edges bucketed by 1 mm rows,
  Liang–Barsky); pieces' grown masks keep half the gap from its edges and holes. Store `packIntoSelected(gap, turns)`:
  the biggest picked closed shape is the offcut (a sheet one too, so it can be packed again), the rest `bedPieces`d and
  packed (cell 0.5), what doesn't fit in a row right of it, the offcut set `sheet: true`; the toast says the share used.
  measure.ts `piecesArea` (cut closed loops of non-sheet items together, even–odd) and `materialUse(items, sheet)` (pieces
  wholly on the sheet's box ÷ its area, whole %) — also under Export's "Lay it out as on …". ArrangeMenu "Pack onto an
  offcut" (`offcutReady`; `.menu-choice:disabled`), BedMenu, palette; SidePanel's "It's the material's outline (not cut)"
  tick sets `sheet` on closed shapes. Tests: tests/offcutPack; smoke: two plates onto an L-shaped offcut from Arrange.
- v0.80: pure `src/model/hingeBend.ts` — `bendZone(t, r, angle)` = (r + t/2)·θ (the neutral line), `autoRowGap`
  (min(0.6 t, zone / MIN_ROWS), ≥ 0.5, tenths), `bendHinge(outlines, BendSpec)` (the panel ∩ a strip zone + 2·margin
  wide centred at `at` of the way across — slid back onto the panel —, then pattern.ts' hinge on it; `problem` when
  the zone is wider than the panel; warnings from laserSet4's `BEND_RATIO`/`MIN_ROWS`, the same rules as the
  living-hinge box) → store `bendSelected` ("Bend in <name>", `withNewInGroup`; the toast = zone, rows, gap +
  warnings) → ModifyDialog "bend" (`bendThickness` 0 = the design's material, `bendRadius`, `bendAngle`, `bendAt` %,
  `bendAutoGap`, `bendMargin`; shares hingeCut/hingeBridge/hingeGap/hingeUpright with Pattern). ModifyDialog: the
  preview + its message in `.offset-shown` (sticky). Tests: tests/hingeBend; smoke: a panel bent from More.
- v0.81: pure `src/model/preflight.ts` `preflight(items, kerf)` → `Check[]` {id gaps|small|tiny|middles|hidden, level
  warn|note, text, ids, fix tidy|stencil|show}: gaps = tidy.ts' report (joins, doubles at DEFAULT_TIDY_GAP) on cut
  shapes; small = a closed cut loop's narrower side < max(`LEAST_DETAIL` 0.5, 2 × kerf); tiny = pieces (even depth)
  whose longer side < `SMALL_PIECE` 5; middles = cut words with odd-depth loops; hidden = hidden, non-sheet items;
  pictures/sheets left out; shapes over `MOST_PIECES` segments skipped. ExportDialog `.preflight` ("Before you cut")
  under the colour key: Tidy them up (select → tidySelected → the old selection back; the window stays), Add bridges…
  (select → closes → openModify("stencil")), Show it/them (select, close, fit). Tests: tests/preflight; smoke: a gappy
  square tidied from the checklist.
- v0.82 (the owner's wish: ease of use, a clean interface): pure `src/model/panelSections.ts` (`SectionId` turn | tabs |
  measures | lineup | more, `OPEN_AT_FIRST` — only lineup open —, `readOpen` (localStorage `juracut.panelOpen`, every
  value checked), `withToggled`) + `src/app/PanelSection.tsx` (`usePanelOpen` zustand, shared by every section of one id;
  `PanelSection` {id, title, summary shown while closed}: `.panel-fold-head` button with aria-expanded, `.panel-folds`).
  SidePanel: always shown = name, OpPicker, material tick, kind fields, position, `SizeBoxes` (split from the old
  SizeAndTurn), Edit points; folded = "Scale, turn and flip" (`TurnFlip`), "Holding tabs" (`tabsApply`/`tabsSummary`),
  "Measurements" (`MeasuresSection`, line length as summary); several shapes: "Line up and space out" (AlignControls +
  set a gap); MakeMore = "More tools". New panel content: put it in a section unless it's everyday. Smoke: the folds
  start closed, open with a click and are remembered (they then stay open for the rest of the test).
- v0.83: pure `src/model/overview.ts` `designOverview(doc)` (per op: shapes + line length — or, engraving, area; the
  size of everything together; offBed/hidden/sheet counts; material outlines left out) → SidePanel `DesignOverview`
  (with nothing picked and shapes on the bed: material — its thickness added only when the name doesn't say it —,
  the size, a row per op used, notes). Tests: tests/overview; smoke: the panel sums the design up.
- v0.93 (the owner's wish: slick to use): BedView — Alt/Option held when a move starts drags out copies (`copiesOf` +
  `copyName`, the copies selected; gesture "move" `copies`; one undo step); the move readout ("moved/copy +dx, +dy mm");
  `hoverId` (Select tool, no gesture: `itemAt` on pointer move, throttled by how long it takes — `hoverWait`) drawn as
  `.hover-outline` with its group; pure `src/model/gaps.ts` `gapsAround(box, others, bed)` (nearest box lined up across
  on each side within MOST_GAP, else the bed's edge) → `.gap-measure` lines + labels while moving (boxes of the others
  taken at the press, `otherBoxes`). Toasts: `Toast.action` (a button) and `tag` (same tag replaces), store `undoToast`
  (Undo only while the design is still as left) — deleteSelected uses it. Help: "Copy by dragging". Tests: tests/gaps.
- v0.94: `.draw-size` (draftSize by the pointer while drawing); pure `src/model/drawnSize.ts` (`sizeFields` — rect/oval W×H,
  circle/polygon across, line length —, `readSize`, `withSize`: rect keeps its corner, others their middle, a line its start)
  → BedView `offer` (set when a drawn shape is added, cleared on any press) → `SizeOffer`: a pointer-events-none
  `.size-offer-tip` until a digit is typed outside a text box (capture listener), then the `.size-offer` form (Tab, Enter =
  one updateItem, Esc). Tests: tests/drawnSize; smoke types an oval's sizes.
- v0.95: pure `src/model/straight.ts` (`straightMove`/`straightAxis`, `steppedEnd` — `LINE_STEP` 15°, length kept —,
  `squareEnd`, `straightDraw(tool, …)`): Ctrl/⌘ held DURING a move (a Ctrl press itself still adds to the selection) keeps
  it to one axis — applied before snapping and again after, readout "(straight across)"; while drawing, lines step,
  rect/ellipse square. Toasts: bottom right (`.toasts` fixed right 18 bottom 44, narrow screens centred), ≤ `MOST_TOASTS`
  3, `holdToasts` (pointer over them: their timers wait), `body.bed-busy` (set by BedView's setGestureBoth) fades them and
  lets the pointer through. Tests: tests/straight; smoke Ctrl-moves the oval, draws a Ctrl square, checks the toast's side.
- v0.96: ExportDialog (width 880, layout 1fr | 300px): `.export-main` = preview + `.export-size` + colour key; `.export-side`
  = three `section.export-step`s (number badge `.export-step-number`; 1 what goes in, 2 kerf/once, 3 before you cut with
  `.export-step-badge` ok/note/warn and the `.preflight` list, off-bed and tiles hints); `.export-file-name` above the
  buttons (`fileName`, shared with `save`). Smoke checks three steps and the file name.
- v0.97: `src/app/nudgeState.ts` (`useNudge`/`noteNudge`, called by App after every arrow-key `moveSelected`) → BedView
  sets `gaps` from the selection's box for `NUDGE_GAPS_MS` (drawn whenever no gesture is on and gaps are set). StartCard's
  `RecentRow` ("Carry on with": `listRecent` less the current and empty ones, ≤ 4, `ago` from RecentMenu, `openRecentDesign`).
  Smoke: an arrow press shows `.gap-measure`, which then goes. (Shot scripts: New asks `confirm` — accept the dialog.)
- v0.98: transform.ts `eachSized(items, ids, dim, value, keep)` (each piece about its own middle, `resizedItems`),
  `sharedSize`, `cornerRadii` (rects, held to half the short side), `sharedRadius` (undefined = no rects) → store
  `eachSizeSelected`/`cornerRadiusSelected` → SidePanel ManyProperties' `EachFields` in PanelSection "each" (open at first;
  `eachSummary`). NumberBox `mixed` (empty with a "mixed" placeholder; anything typed commits). Tests: tests/eachSize; smoke
  types a width and a corner radius for two plates.
- v0.99: modifyMore `swappedShapes(items, ids, "fit" | "keep")` (keyPiece = the model; every other piece — a group whole
  — replaced by `copiesOf` it, middle on the old middle, "fit" scaled evenly into the old box; copies spliced in at the old
  piece's list place) → store `swapSelected(fit)` (copies selected, toast) → ModifyDialog "swap" (`swapFit`), More menu,
  BedMenu, palette. Tests: tests/swapShapes; smoke swaps two holes for a hexagon from More.
- v0.100: pure `src/laser/estimate.ts` (`Speeds` cut/passes/score/engrave mm/s + lineGap mm, `STARTING_SPEEDS`,
  `readSpeeds` — all positive and in range or none —, `jobTime` = cut × passes ÷ speed + score ÷ speed + area ÷ gap ÷ speed,
  moves not counted; `timeText`). `Material.speeds` (optional; parsed by document.ts and materials.ts' `parseMaterial`,
  copied by `materialForDesign`). MaterialsDialog: an edited row gets a `.speeds-row` with `SpeedFields` (tick = speeds on).
  ExportDialog step 2 `.export-time`: speeds from the list's material of that name first, else the design's copy; engraved
  area = |itemArea| of engrave items; breakdown only past 2 min, parts ≥ 1 min. Toasts with a `.modal` open: pointer-events
  none (`.toast-action` still clickable) — they covered Export's buttons. Tests: tests/estimate; smoke checks `.export-time`.
- v0.101 Loch depths (the owner's wish: depth etches and stepped models of lochs from the Murray & Pullar Bathymetrical
  Survey, NLS, CC-BY — credit it): pure `src/terrain/lochChart.ts` — `labOf` (box → Lab after a 3 × 3 average, `flat` =
  no neighbour past `FLAT` ΔE; `paperShift` — a yellowed scan's paper, the median b* of the light pixels on the box's edge, brought back down to `PAPER_B`, never warmed — added to every b* and kept as `shift`, so tints show in the chart's own colours and `tintFromRgb(rgb, shift)` matches; kept per rgba + box in a WeakMap, so findTints then classifyChart read it once; `LIN`
  table), `findTints` (flat bluish pixels — b* < `BLUE_B`, chroma ≥ `LEAST_CHROMA` — sampled, seeded k-means++ in Lab,
  nearer than `SAME_SHADE` merged, under `LEAST_SHARE` dropped, palest first), `classifyChart` (shade within
  `tolerance`, else land when `isLand` — warm b* > `WARM_B` or L ≥ `PAPER_L` — else unknown: ink, greys where ink meets
  a shade, unmatched blue; `fillUnknown` = breadth-first from known cells), `traceDepths` (per distinct depth a mask
  of water at least that deep, `cleaned` of specks/pinholes under `specks` px — pinholes only away from the box's edge —,
  nested in the one before, biggest stretch only unless `biggestOnly` false; traceBitmap → simplifyLoop → smoothLoop,
  mm y up, rings reversed so outsides go anticlockwise; warns when water reaches the box's edge), `usualDepths`.
  `src/model/lochItems.ts` (`lochItems`: shore cut|score, deeper bands one scored shape, name engraved under; placed by
  the shore item's own box). juraLink.ts (both apps, identical): parcel kind "depth-bands", `DepthBandsInfo`,
  `depthBandsText`/`readDepthBands` (format jura-depth-bands v1; depths rising; ≤ `MOST_DEPTH_BANDS`,
  `MOST_DEPTH_POINTS`); receiveParcel refuses it; `sendDepthsToJuraCAD`. UI `src/app/LochDepthsDialog.tsx` (dialog
  "loch", Maps card, behind the lock): open/drop a chart, drag a box on it, read at ≤ `WORK_SIDE` 2400 px, shades list
  (depth per shade, ft/m, remove, "Add a shade from the chart" picks a pixel), tolerance slider, detail, longest side,
  name (from the file, brackets dropped), shore etched/cut. Tests: tests/lochChart (a pretend chart: four shades, ink
  lines, numbers, a name, an island, a lochan); smoke: a three-shade chart → shore + two contours + name.
- v0.102 bug checks: `tests/fuzzActions.test.ts` (the shake test: seeded random designs × random selections × ~65 store
  actions; checks no throw, finite numbers, every item has a box, unique ids, save/open round trip, makeSheet +
  preflight; ~25 s; FUZZ_SEED / FUZZ_ROUNDS / FUZZ_TRACE / FUZZ_DUMP to hunt further — run a few seeds after big
  changes). boolean.ts: `unionOfSets` = each set even–odd-tidied by `positiveFill(set, oddWinding)`, then `unionTidy`
  (positiveFill of all, in halves by middle past `IN_HALVES_FROM` 16) — the old combineSets union probed 1e-4 either side
  of each piece and flipped whole regions where sets' edges nearly coincided; combineSets (now only booleanRings) checks
  each pair of edges in its first shared cell (no pair Set — it overflowed), indexes sets by box, rings over `ROWS_FROM`
  points keep row lists for `inside`; `windingIndex` splits crowded rows into columns (edges crossing the whole row two
  columns right counted at once; same answers). offsetArea fills strips in runs of `RUN` 32 (+2 overlapping) then joins
  them. Known: positiveFill still misjudges two outlines 1e-8…1e-5 mm apart (never seen in real designs). store
  `tidySelected` removes shapes left with no outlines.
- Laser files: `src/laser/sheet.ts` (`laserPaths`: engrave, score, open cuts, then holes before outlines via
  `sortLoops`; `makeSheet` with `mirror`, `wholeBed` and `kerf`) and `src/laser/files.ts` (JuraCAD's `laserFiles.ts`:
  `laserSvg` — mm width/height + viewBox, one `<g>` per layer with Inkscape labels, engraving as one even–odd fill;
  `laserDxf` — R12 POLYLINEs with bulges).
- State: `src/model/store.ts`. Every design change goes through `commit` (an undo step, up to 100); drags use
  `dragStart`/`dragUpdate`/`dragEnd` so a whole drag is one step. Zustand selectors must not return a fresh
  array/object each call (use a shared constant), or React loops. Keep pure logic out of React and covered by Vitest.
- UI (`src/app/`): `TopBar.tsx` (name, save state, version badge, Install, New/Open/Import/Save, Export for laser,
  Settings — bed, material, appearance — Help), `Toolbar.tsx` (tools, undo/redo, Cut/Score/Engrave, turn/flip/copy/
  delete, Group/Ungroup, Library, Align menu — `AlignMenu.tsx` over `AlignControls.tsx`, shared with the side panel: against each other / key shape / bed,
  `store.alignAgainst` kept in localStorage `juracut.alignAgainst`, the key piece outlined on the bed (`.key-box`),
  centre on the bed, space out; Alt/⌥ + A D W S H V (line up), C (centre), Shift+H/V (space out), read by `e.code` —
  Arrange menu, Fit), `SidePanel.tsx` (shapes list with eye and order buttons; the selected
  shape's settings, or for several: op, position, line up and space out;
  `NumberBox` applies on blur/Enter), `BedView.tsx` (gestures: click/drag select and move, rubber band, drawing tools
  with 1 mm snapping — 0.5 mm zoomed in, Shift = no snap — wheel zoom to pointer, middle/right/Space pan, two-finger
  pan and pinch; `fitRequest` in the store asks it to zoom to fit), `ExportDialog.tsx` (preview, colour key, Save
  SVG/DXF), `HelpDialog.tsx`, `WhatsNewDialog.tsx` (reads CHANGELOG.md), `App.tsx` (shortcuts via `popupGuard.ts`,
  keeping in the browser, file drop, toasts). Light/dark: `theme.ts` sets `data-theme` (CSS variables in styles.css;
  use variables, never fixed colours).
- Help's surprise (the same in JuraCAD, JuraCUT and JuraDAW — keep them alike, and don't list it in CHANGELOG.md or
  the README: it's a secret): the Windows / Mac buttons clicked 10 times within 5 seconds show `public/easter-egg.jpg`
  (`src/app/easterEgg.ts` pure `eggClick`, tests/easterEgg; `.easter-egg` in styles.css; a smoke-test step).
- Offline/installable: `public/manifest.webmanifest` + `public/sw.js` (registered in main.tsx, production only);
  bump `CACHE` in sw.js if its caching rules change.
- Every change: `npm run typecheck && npm test && npm run build && npm run smoke`. CI runs the same and publishes
  `main` to GitHub Pages at https://gm7dha.github.io/JuraCUT/ (deploy-pages has a 30-minute timeout: Pages has been
  slow; if a publish still fails with "Timeout reached" or "Deployment cancelled", re-run the failed job). The base path comes from the repository's name
  (`BASE_PATH` in the workflow, read by vite.config.ts and the smoke test).
- `npm run smoke` (`scripts/smoke-test.mjs`) drives the built app in headless Chromium (`?smoke` exposes
  `window.juracutStore`): draws a rectangle, a circle, a scored line and words → Arrange → exports SVG and DXF →
  imports the SVG → saves and opens a .juracut → puts a stencil and a box on the bed from the Library (and a bird box found by searching: 7 pieces + score lines, undone) → groups,
  ungroups, lines up and spaces the panels, lines them up against the key shape from the Align menu (it stays put) and
  centres them with Alt+C → takes a design from a pretend JuraCAD tab and sends one back → traces a PNG it makes itself (a ring and a bar) → engraves it as a photo (bed, SVG image, PNG with pHYs, style
  changed in the panel) → packs tightly → picks a material and exports with the kerf → undo/redo, dark mode, help. The browser's own file pickers are turned off
  for it. `SMOKE_DIST` points it at a build somewhere else; `SMOKE_SCREENSHOT=1` saves smoke.png.
- If the npm registry is unreachable from your environment: the pure code can be typechecked and tested with
  `tsc` and `tsx` and a tiny vitest/zustand stand-in, and the app bundled with esbuild (React from any local copy)
  and smoke-tested with a local Playwright + Chromium — then push to a branch with an open PR and let CI do the real
  install, test and build. CI failures are reported as check-run annotations.
- Versions: bump `version` in package.json and add a CHANGELOG.md entry (with the merge commit) at the end of each
  phase. This session type can't create GitHub releases or push tags, so CHANGELOG.md is the record.
- No `package-lock.json` is committed yet (it couldn't be generated in the first session); add one when a session can
  run `npm install`.
