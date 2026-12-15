# JuraCUT versions

Each version is a safe point to go back to. To roll back, ask for "go back to vX.Y" — the change is made as a
pull request that undoes everything after that point (your `.juracut` files aren't touched, but designs that use
newer tools won't open in an older version until those tools are back).

The point in the history for each version is the commit shown (see https://github.com/gm7dha/JuraCUT/commits/main).

## v0.102 — Bug checks

- A new automatic "shake test" now runs every time JuraCUT is changed: it makes hundreds of random designs (every
  kind of shape, some grouped, locked, hidden, turned or tiny), picks random shapes and runs every tool on them, and
  checks nothing breaks, every shape still has a size, and the design saves and opens again the same. It found:
- **Offset** could stop with an error, or freeze the page for a long time, on shapes made of hundreds of short lines
  (a living hinge, dashed lines, lots of copies on top of each other). It now copes, and is 2–5 times quicker on them.
- **Joining shapes** (used by Offset, Join, welded words and more) could, rarely, fill in the whole inside of a shape
  where two shapes' edges lay almost exactly on top of each other. It now works this out a sturdier way.
- **Tidy up lines** could leave behind an empty shape (one that was nothing but bits with no length). It now takes such
  a shape away.

## v0.101 — Loch depths · commit `6d78b9b`

- New in the Library's Maps section: **Loch depths**. Open a picture of one of the Bathymetrical Survey's charts
  (Murray & Pullar, 1897–1909, from the National Library of Scotland's map site), drag a box round the loch, and
  JuraCUT finds the chart's blue depth shades by itself, palest first. Type the depth each shade stands for, as on the
  chart's key (feet or metres), and the depth bands are traced as smooth outlines — the sounding numbers, contour lines
  and names printed on the water are cleaned out first.
- "Put on the bed" gives the shore (etched or cut out), a scored contour line for each depth, and the loch's name.
- "Send to JuraCAD" passes the depth bands across for JuraCAD's new Loch depth model (a stepped 3D print, each depth
  its own colour).
- Missed a shade? "Add a shade from the chart" and click it. A slider sets how closely the shades must match, and
  "Only the loch" leaves out other lochs and lochans in the box.

## v0.100 — Roughly how long a job takes · commit `1c0ec45`

- Materials can now hold the speeds you use in Bambu Studio: cut speed and passes, line engrave speed, and fill
  engrave speed and line gap. Click a material's name in Materials and tick "I know the speeds I use…".
- With speeds given, Export for laser says roughly how long the burning takes ("About 12 min of burning (cut 8 min,
  fill 4 min)"). It's a guide: moving between shapes adds a little more. Without speeds, it offers a link to add them.
- Pop-up messages no longer get in the way of a window's buttons: while a window is open, clicks go straight through
  them (their own Undo button still works).

## v0.99 — Swap shapes · commit `60c3eb8`

- New "Swap shapes…" (in the Modify bar's More menu, the right-click menu and Ctrl+K): pick the new shape first, then
  the ones it should replace, and each of those becomes a copy of the first, sitting where it was. Handy for turning
  every round hole into a hexagon, or every star into a heart. Each copy can be fitted to the shape it replaces, or
  kept the first shape's size. The window shows a preview before you swap.

## v0.98 — Change many shapes at once · commit `dd93a1a`

- With several shapes picked, the side panel has a new "Each shape on its own" section: type a width or height and
  every piece becomes that size, each staying where it is. Tick "Keep their proportions" to have the other side follow.
  Where the shapes differ, the box says "mixed" until you type.
- The same section sets the corner radius of every picked rectangle in one go.

## v0.97 — Gaps when nudging, and your recent designs to hand · commit `3ff8803`

- Nudge a shape with the arrow keys and the gaps to its neighbours and the bed's edges show for a moment, just as
  they do while dragging — handy for setting an exact spacing a millimetre at a time.
- The "Start a design" card on an empty bed now has a "Carry on with" row: your last few designs, each with a small
  picture. Click one to open it again.

## v0.96 — A tidier Export window · commit `328a81d`

- Export for laser is now set out in three numbered steps: 1. What goes in the file, 2. How it's cut (kerf and
  doubled lines), 3. Before you cut — with a badge saying "All good" or how many things to look at.
- The window is wider, so the preview is bigger. Its size and what each colour does now sit right under the preview.
- Above the Save buttons it says what the file will be called.

## v0.95 — Keep it straight, and messages out of the way · commit `521b404`

- Hold Ctrl (⌘ on a Mac) while you move shapes and they go only straight across or straight up, whichever way you've
  moved further. The readout by the bed says which. (Press on the shape first, then hold the key.)
- Hold it while drawing too: lines go in 15° steps, and rectangles and ovals come out square and round. A line's size
  by the pointer now says its angle as well.
- Pop-up messages now sit in the bottom-right corner instead of the middle of the bed, at most three at a time. While
  you drag, draw or move something they fade and the pointer goes straight through them, and they wait while the
  pointer rests on one, so there's time to read it or press Undo.

## v0.94 — Type the size as you draw · commit `5b6e73f`

- While you drag out a rectangle, circle, oval, polygon or line, its size shows right by the pointer.
- Straight after drawing one, just type a number: a little box opens by the shape with it in. Tab to the next size,
  Enter to set it, Esc to leave it as drawn. For example, draw a rectangle, type 60, Tab, 25, Enter, and it's
  60 × 25 mm. It's one step to undo. Until you type, there's only a small hint, so it never gets in the way.

## v0.93 — Slicker on the bed · commit `62da78f`

- **Copy by dragging:** hold Alt (⌥ Option on a Mac) as you start dragging a shape and a copy comes with you, leaving
  the original where it was. It's one step to undo.
- **See what you'll pick:** with the Select tool, the shape under the pointer (and the rest of its group) gets a light
  outline, so you know what a click will pick before you click.
- **Gaps while you move:** dragging shapes shows how far they are from the nearest shape on each side (orange) and
  from the bed's edges (grey, dashed), and the readout along the bottom says how far you've moved.
- **Undo from the message:** deleting shapes now shows "Deleted 3 shapes" with an Undo button right there.

## v0.92 — A plain anodised colour in the contour etch preview · commit `2d357f6`

- The Contour etch preview, the saved JPG picture and the colour swatches now show the anodised colour plain, without
  the brushed-metal grain and sheen.

## v0.91 — Click an island to leave it off the contour etch · commit `534083b`

- In the Contour etch preview, click an island's land to leave it off; click it again to put it back. Pointing at an
  island says which one it is. Islands left off show faintly where they'd be, so they're easy to find again (they're
  never etched, and they're not in the saved picture). The tick list under "Land" does the same thing.
- When an island is left off, the rest are made bigger to fill the board again — so leaving off a far-away islet that
  was stretching the map makes the main island bigger.
- The last island on the board can't be left off.

## v0.90 — Save a contour etch as a picture · commit `a008ffa`

- Contour etch has a "Save as picture (JPG)" button under the preview. It saves the etch just as the preview shows
  it — the anodised colour (or wood) with its brushed sheen, the lines, the summit triangles and the names — with a
  little bare metal round the edge. Names you've hidden and lines you've left off aren't in it, and it's framed on the
  whole etch whatever you've zoomed into.
- Choose how much detail: for the screen (5 px/mm), good (10 px/mm, about 250 dpi — the usual) or finest (20 px/mm).
  The size in pixels is shown beside it; an A3 sheet at the finest is made as big as a browser can draw.

## v0.89 — A ready-made Scotland Munros preset · commit `4a38dc5`

- Contour etch's Presets now has a ready-made one, "Scotland — the 282 Munros (A3)": all of Scotland and every isle
  in view, from St Kilda to the Out Skerries and the Mull of Galloway to Out Stack, on black anodised aluminium, sized
  for an A3 sheet (about 286 × 416 mm with an 8 mm frame). Contours every 50 m (every 250 m thicker) traced as finely as
  the heights allow; the 282 Munros as filled triangles with clear space round them, named with their heights where
  there's room; no map details, no title, no scale bar. Use it as it is, or change it and save it under your own name.
- A new "Smallest island kept" setting (Contour etch): anodised aluminium shows tiny islets, so the preset keeps every
  island down to about 0.3 mm² on the plate (an islet about 1 km²) instead of the usual 6 mm².
- An etch too deep for the bed upright but fitting turned (an A3 plate on the R1) now goes on turned a quarter turn,
  north to the left, and the message says so.

## v0.88 — Contour etch on anodised aluminium · commit `88fdd76`

- Contour etch now asks what it's etched into: anodised aluminium (the usual now) or wood.
- On anodised aluminium the preview looks like the real plate: your anodising colour (black, blue, red, yellow, green,
  purple, gold, orange, pink, grey or silver) with a metal sheen and fine brushed grain, and the lines and words in
  thin silver, as the laser leaves them.
- Aluminium takes much finer detail than wood, so contours may come closer together (down to about 0.15 mm, where wood
  needs 0.35 mm) before the window warns, and thick lines are made of lines set closer so they still etch as one
  broad line.

## v0.87 — Clear space round summit triangles · commit `c836af2`

- Contour etch's summit triangles can have a ring of clear wood round them ("Clear space round them", up to 3 mm): the
  contours, coast and map lines stop short of each triangle, so the triangles stand out. Choosing "The Munros" starts it
  at 0.5 mm; 0 lets the lines run right up to them, as before.

## v0.86 — Typed names on a puzzle base look like the island cards · commit `83950c5`

- A name typed for a puzzle base (or sent from JuraCAD for a place without its own card) is set in the cards' own lettering, Montserrat Bold with the same spacing and dashes, so "— LOCH NESS —" matches "— ISLE OF ARRAN —".
- Details typed in JuraCAD are kept; both the name and the details stay editable in the base window.
- Montserrat Bold is in the text tool's fonts too.

## v0.85 — Contour etch: the Munros, filled triangles, finer contours, a real coastline for big areas

- **The Munros**: in Contour etch, "Which hills" can now be "The Munros (all 282)". Every Munro on the land gets a
  triangle, with its name and/or height beside it where there's room (tick or untick "Hill names" and "Hill heights").
  The list is built in, so it doesn't need the map download, and the map's other hills are left off.
- **Filled triangles**: summit triangles can be outlined (scored, as before) or filled in (engraved), at any size. Where
  filled triangles overlap, the higher hill's sits on top with a thin strip of bare wood round it, so you can still tell
  them apart ("Gap where they overlap"; 0 lets them run together).
- **Contour detail**: Usual, Fine, or As fine as the heights allow. The finer settings follow every knoll and gully but
  take a few seconds longer to work out for a big area.
- **A real coastline for big areas**: an area as big as Scotland is now fetched from OpenStreetMap in pieces and
  stitched together, so the coast is the real smooth one, not traced from the heights. The first time takes several
  minutes; this browser keeps the pieces, so it's quick after that.
- To leave the title off, clear the name box; to leave the scale bar off, untick it.

## v0.84 — Puzzle base: letters engraved whole, details as on the Arran base · commit `be235f1`

- The island names and details on puzzle bases (and Island in slices) no longer have notches cut into the letters where their strokes meet.
- Every isle's base now sets its details line like the Arran base: plain lettering in normal capitals and small letters, with single dots, e.g. "55.6° N · 5.3° W · Goat Fell 874 m".
- On narrower bases, the name and details no longer run over the Coast & Contour logo: they move into the room beside it, and the logo gets a little smaller if it needs to.

## v0.83 — The design at a glance

- With nothing selected, the side panel now sums your design up: the material, how much room it all takes, how many
  shapes are cut, scored and engraved, how much line the laser runs (or area it engraves), and whether anything is
  off the bed or hidden.

## v0.82 — A tidier side panel · commit `c64458b`

- The side panel keeps the everyday settings in view — name, cut, score or engrave, position and size — and folds the
  rest into sections that open with a click: **Scale, turn and flip**, **Holding tabs**, **Measurements**, **Line up
  and space out** (with several shapes picked) and **More tools**. A folded section shows what's in it on its
  heading — "2 per outline", "489.7 mm of line" — and the panel remembers which ones you keep open.

## v0.81 — Before you cut: a checklist in Export · commit `175ca57`

- The Export window now has a **Before you cut** checklist of the things that most often spoil a laser job:
  - cut lines that don't quite meet, or lines drawn twice — **Tidy them up** fixes them there and then;
  - details narrower than the beam can cut cleanly (allowing for the kerf);
  - pieces under 5 mm across that may drop through the honeycomb bed;
  - cut-out words whose letter middles will drop out — **Add bridges…** opens Stencil bridges for them;
  - hidden shapes that won't be in the file.
  Every item has **Show it**, which picks those shapes on the bed. When nothing's wrong, it says so.

## v0.80 — Bend a panel · commit `0b02e44`

- **Bend a panel** (More menu, right-click or Find an action): pick a panel and say how thick the sheet is (or use the
  material's), the inside radius of the bend and how far it bends (90° for a box's corner). A living hinge is cut into
  just the strip that has to bend — as wide as the curve through the middle of the sheet — with its rows spaced for
  the thickness. The window says how much of the panel the bend takes, and warns when the bend is tighter than
  plywood usually likes (an inside radius under 3 × the thickness) or has too few rows to curve smoothly.
- In every Modify window, the preview and what it says now stay in sight while you scroll through the settings.

## v0.79 — Pack pieces onto an offcut · commit `a6c5628`

- **Pack onto an offcut** (the Arrange menu, right-click or Find an action): draw round a leftover piece of material
  (or trace a photo of it), pick it together with the pieces you want, and they're fitted onto it by their real
  shapes — turned if you allow it, kept clear of its edges and of any holes in it (a knot, a part already cut out).
  The offcut's outline becomes the material's outline (drawn dashed, never cut), and you're told how much of it the
  pieces use. Anything that won't fit is put just beside it.
- **"It's the material's outline (not cut)"** — a new tick in a shape's settings, to mark any outline as your material
  by hand (or unmark it).
- **How much material is used**: when Export lays a file out on a sheet or offcut, it now says what share of it the
  pieces take.

## v0.78 — Fit words into a shape, move stencil bridges by hand · commit `1e43c39`

- **Fit words inside a shape** (More menu, right-click or Find an action): pick some words and a shape — a plaque, a
  tag, a heart — and the words are made as big as will fit inside it, in its roomiest part, as far from the edges as
  you choose and clear of any holes.
- **Move stencil bridges**: pick a stencil made with Stencil bridges and its bridges show as handles. Drag one along
  the letter to where you'd like it and the letter is cut again round it; double-click one to take it away. If a
  middle is no longer held by any bridge (it would fall out), you're told. Stencils keep their bridges in your files.

## v0.77 — Letter spacing, stencil bridges on anything, select shapes like this · commit `33dc952`

- **Letter spacing and line spacing** for words (in the panel, under Lines and Angle): spread letters apart for a sign,
  or close them up; put lines further apart or nearer. Kept in your files, and scaled with the words when you resize them.
- **Stencil bridges** (More menu, right-click or Find an action): pick any words or shapes with holes and add the thin
  strips that keep the middles of letters like O, A and B joined to the sheet — before, only the Library's stencil
  did this. One bridge to each middle, or two on opposite sides; you choose how wide.
- **Select shapes like this** (right-click or Find an action): click one shape — a 5 mm hole, say — and every shape of
  the same kind, size and laser setting is picked too, ready to change them all at once.

## v0.76 — The puzzle base's details match the island cards · commit `ac8c9d3`

- The base's engraved details are now the island card's own line — the named highest summit and its height, in the card's lettering — for all 14 isles with cards, Scotland included.
- Typed details are engraved in bold capitals like the card's; "Use the island card's line" puts the card's back.
- A long details line shrinks a little to fit between the logo and the north arrow.

## v0.75 — Puzzle base: window cut exactly to JuraCAD's outline

- "Room round the puzzle" is gone. A base sent from JuraCAD is cut exactly to the outline it sends, which JuraCAD now works out with its "Base fit gap" (0.13 mm at first). Change that in JuraCAD to make the window tighter or looser.
- Opened from the Library, the boxes are "Puzzle width" and "Puzzle height": the window is cut exactly that size.
- Strips of frame thinner than 2 mm poking into inlets (was 1 mm) are cut away, together with any bit of frame they held, so narrow sea lochs such as Loch Tarbert are left open rather than leaving a fragile strip.

## v0.74 — A knife, inlays and a shorter right-click menu

- **Knife** (K, on the tools down the left): drag a straight line right across shapes and each one it crosses is cut
  in two along it — every piece becomes a shape of its own, holes kept with their piece. Open lines are cut where they
  cross it. Words, QR codes, photos and locked shapes are left alone. When the pieces are cut out, the line they
  share is cut only once.
- **Inlay** (More menu, right-click or Find an action): makes a piece to fit into the hole the selected shapes cut, a
  little smaller all round (you choose by how much, 0.1 mm to start), placed beside them. It can be mirrored, for a
  veneer glued face down.
- The right-click menu is shorter: the shape tools that are also on the Modify bar are tucked under "More shape
  tools", one click away. A menu taller than the window now scrolls instead of running off the bottom.

## v0.73 — Jigsaws in any shape, tiles for big designs · commit `b3154cf`

- **Jigsaw cuts** (More menu, right-click or Find an action): turn any closed shape into a jigsaw — a heart, a circle,
  a traced outline. Classic or small knobs, wavy or straight, how many pieces, and a puzzle number to try another.
- **Split into tiles** (same places): a design bigger than the bed is cut into tiles that fit, each laid a little apart
  and grouped, to cut one at a time and fit back together. Export for laser offers it when something won't fit.
- The bottom-right corner now shows what's selected and its size (for example "2 selected · 120.0 × 70.0 mm").

## v0.72 — Patterns, quick tips and a friendlier start · commit `0bd4592`

- **Pattern** (new on the Modify bar): fills a shape with holes to cut — round, honeycomb or square, in neat staggered
  rows, kept clear of the edge (speaker grilles, lanterns, lighter panels) — or with a **living hinge** so stiff sheet
  bends, with the cut length, bridges and row spacing yours to choose. Previewed before it's added.
- **Quick tips**: resting the pointer on a drawing tool or a Modify button now shows its name, its key and what it does
  straight away — and, for a greyed-out button, what to select to use it.
- **Start a design**: an empty bed now offers the ways to begin — draw a shape, add words, pick a ready-made design or
  bring in a drawing or picture — one click each.
- The Modify bar's buttons are grouped (combining, shaping, copying, framing) with thin lines between. Wrap moved into
  More to make room.
- The bed has a soft shadow, so it stands out like a sheet on the table.

## v0.71 — More on the Modify bar · commit `e9f732e`

- **Mirror** (new on the Modify bar): a mirror image of the selection beside it — to the right, left, above or below,
  touching or with a gap. For symmetrical designs, left-and-right pairs, or words to read from the back.
- **Border** (new on the Modify bar): a cut rectangle, rounded rectangle, circle or oval round the selection, as far
  clear of it as you choose — the edge of a sign, tag or coaster, grouped with what's inside.
- **Apart** (new on the Modify bar): keep the shapes but take away where they overlap.
- **Hanging holes** (More menu): holes near the top, both top corners, or the sides, for a ribbon, cord or screw.
- **Holding tabs** (More menu): now in its own window too, with the gaps shown in the preview.
- **Copies in a grid** can now fill the bed: tick "As many as fit on the bed".
- Flipping a turned rectangle keeps it a rectangle (it used to become a free shape).
- The Modify bar's buttons sit a little closer, and its "MODIFY" label is left out on narrower screens, to make room.

## v0.70 — Turn by two points, warp and bend, resize slots · commit `92e95d1`

- **Turn by 2 points** (new tool down the left, key A): click a pivot that stays put, then a point on the selected shapes,
  then where that point should go — the shapes turn to line up, with a dashed preview as you move. Tick "Also scale" and
  they grow or shrink too, so the point lands exactly there. Snaps to corners and middles, so a slanted edge can be lined
  up with another in three clicks.
- **Warp and bend** (Modify bar › More, right-click, or Find an action): bend the selection into an arch (words round a
  badge), make it narrower at the top, lean it, or make it wavy — with a preview, adjustable by slider.
- **Resize slots and tabs** (same places): for cutting a design in material of another thickness — every slot, notch,
  finger and tab of the width you give is made the new width, staying centred where it was.

## v0.69 — Tools in plain sight (LightBurn-style) · commit `b345f7b`

- **Drawing tools down the left of the bed**, as in LightBurn: select, rectangle, circle, oval, polygon, line, words, QR code,
  trim, measure and the new barcode.
- **A Modify bar** under the toolbar, with every tool for changing shapes in view and labelled: Offset, Join, Cut out,
  Overlap, Break apart, Corners, Fill lines, Grid, Circle, Along path, Wrap and More (tidy up, simplify, dashed lines,
  remove small bits, convert to lines, words along a shape, photo inside a shape). Buttons are greyed out until the right
  shapes are picked, and their tips say what to pick.
- **Every tool with settings opens its own window with a preview** of what it will make, before anything changes:
  corners (rounded or cut straight, any size), fill with lines, copies in a grid (with separate gaps across and up),
  round a circle and along a path, tidy, simplify, dashes and removing small bits. They open as you last left them. The
  right-click menu and Find an action open the same windows instead of fixed sizes.
- **Wrap**: one outline round everything picked, as a rubber band would sit (LightBurn's rubber-band outline).
- **Barcodes**: ordinary Code 128 barcodes for labels and stock, engraved, with the words under them if you like.

## v0.68 — An Offset window, and offsets of detailed shapes · commit `123daaf`

- **Offset…** (right-click, the side panel or Find an action) replaces "Add an outline 3 mm out": one window where you
  choose **Out** or **In**, any distance (type it or slide it), how many outlines, and whether gaps are filled — with a
  preview of the new outlines in red before anything is added.
- **Offsets of coastlines and other detailed shapes now work.** The Arran cut-out from JuraCAD said "there's nothing to go
  round": a coastline has bays narrower than the offset, and the old way gave up on the whole shape. Such shapes are now
  offset another way, exact to within 0.01 mm.
- **Kerf on detailed shapes**: with the kerf allowance on, a coastline's outline could drop out of the exported file for
  the same reason. It's now kept, moved by half the kerf like every other outline.

## v0.67 — A puzzle base that fits snugly · commit `3ee2344`

- Every puzzle base now starts with the fit you found on your Arran base: the window is cut 0.7 mm inside the puzzle's outline as JuraCAD makes it, which comes out right once printed and cut. For coast-shaped windows that's 1 mm smaller all round than before; rectangles too.
- New **Room round the puzzle** setting (−1.5 to 2 mm), kept for next time: after a test cut, make it bigger if the puzzle is tight, or smaller (more minus) if it's loose.
- Coast-shaped windows are now cut exactly to the coast and follow it in and out of its bays; only inlets too narrow to leave a strip of frame at least 1 mm wide are filled in.

## v0.66 — A Save window every time · commit `9200884`

- **Save asks where and what to call it**, every time, as JuraPDF does. In Chrome and Edge the computer's own Save
  window opens at the file you last saved or opened, so saving over it is one click and saving a new copy is just a new
  name. Safari and Firefox now show JuraCUT's own Save window to type the name before it goes into your Downloads
  folder, so saving no longer quietly makes "Design (1)", "Design (2)"… Save and Save as are now the same thing.

## v0.65 — My shapes, duplicate again, several outlines, tidier traces · commit `c1edc0c`

- **My shapes**: keep shapes you use again and again — a logo, a hanging hole, a label — under a name. Select them and
  choose **Save to My shapes** (under their settings, in the right-click menu or in Find an action). They're at the top
  of the Library, with a small drawing of each: click one to put it on the bed, ✕ to delete it. Kept in this browser.
- **Duplicate again**: duplicate a shape (Ctrl+D), move the copy where you want it, then duplicate again — each new copy
  goes the same step on. A quick way to make an evenly spaced row.
- **Several outlines at once**: Outline has a **How many** box; each outline goes the same distance further out (or in).
- **Remove bits smaller than…**: takes the specks and crumbs out of traced pictures and imported drawings.
- **Arrow keys move** (Settings): choose how far the arrow keys move what's selected, from 0.1 to 10 mm (ten times as far
  with Shift).

## v0.64 — Basic shapes, a grid to snap to, words into lines, one file per process · commit `d64b166`

- **Basic shapes** — a new first section in the Library: a heart, an arrow, a speech bubble, a banner, a shield, a cloud
  and a gift tag (with its hole), each at the width and height you type. Also in Find an action ("add a heart").
- **The grid** (Settings, kept on this computer): show it or not, choose its spacing (0.5 to 50 mm), and **Snap to it** —
  drawn points land on the grid, and moved shapes' bottom-left corners do too. Shapes' corners and edges still win when
  they're close; hold Shift to place freely.
- **Convert to lines**: turn words (or a rectangle, circle, QR code…) into plain lines, then double-click to edit each
  letter point by point. Under the selection's settings, in the right-click menu and in Find an action.
- **One file per process** (Export → "One file per process (for Bambu Suite)"): save the engraving, the scoring and the
  cutting as separate SVGs. Bambu Suite asks what an imported file is for, so you choose the process once per file
  instead of picking colours. Every file is the same size, so they line up.

## v0.63 — Quicker to use: find any action, size and flip by numbers, simplify and dashed lines · commit `1ff5cde`

- **Find an action** (Ctrl+K, ⌘K on a Mac, or the magnifying glass at the top right): type a few letters of what you
  want — "flip", "dashes", "same width", "export" — and press Enter. Every action is in it, with its shortcut, and the
  ones that need something selected are greyed until you pick it.
- **Size, scale, turn and flip by typing**, for anything selected (one shape, several, a group): the overall width and
  height, with **Keep the proportions** (on by default); a **Scale** in percent; **Turn by** any angle either way;
  **Flip left to right** and now **Flip top to bottom** too. Several pieces: **Same width** / **Same height** makes them
  all match the first one you picked.
- **Simplify lines**: traced pictures and drawings from other programs often have thousands of tiny steps. Simplify takes
  out the points the line doesn't need (it stays within the distance you choose), optionally as smooth curves — cleaner,
  quicker cuts.
- **Dashed line**: break any shape's lines into dashes of the length and gap you choose. Cut, it's a perforated fold or
  tear-off line; scored, a dotted line.
- **Select everything else** (Ctrl+I) and **Select shapes with open lines** (handy for finding a drawing that won't cut
  out cleanly).
- More keys: **Alt + arrows** nudge 0.1 mm (Shift + Alt: 0.5 mm); **Ctrl+Shift+V** pastes exactly where the shapes were
  copied from; **Ctrl+]** / **Ctrl+[** bring to front / send to back. Help lists them all.

## v0.62 — A snugger window in a puzzle base · commit `c032167`

- From JuraCAD, a puzzle base's window is now cut to the puzzle with its pieces pushed together (as they settle on a stand), with 0.2 mm room each side, so no gap is left at the top.

## v0.61.2 — Rounded corners on the display stand

- The display stand's corners are now rounded: the top of each leg most, the heel and the brace's top corners less,
  the little lip at the toe just softened. A new **Round the corners** box sets how round (4 mm usually; 0 for square
  corners). The notch the board sits in and the slots that join the pieces always stay square, so everything still
  fits snugly.

## v0.61.1 — The display stand made plain · commit `53e5af4`

- The display stand's mountains are gone: the legs' backs are now a straight line and the brace is a plain strip
  with the Coast & Contour logo engraved on it. The "Mountain ridge and skyline" choice is gone with them.

## v0.61 — A display stand for island slices and contour etches · commit `ddef261`

- A new section in the Library, **Display stands**, with a **Display stand** for Coast & Contour's island slices and
  contour etches. Three pieces slot together, no glue: two legs and a brace, cut from your 6 mm sheet.
- It stands out of sight behind the board. The board leans back on the legs, its bottom edge sitting in a notch at
  their toes; from the front only two small lips (the sheet's thickness wide, about 13 mm tall) show under the board.
- Each leg's back is cut as a mountain ridge, rising to a summit where it meets the board. The brace across them has a
  skyline of peaks on top and the Coast & Contour logo engraved underneath, seen from behind and from the sides.
- It leans the board back at 70° from the table by default (20° back from upright), which suits a shelf or table; shop display easels are often 60°, and you can
  choose anything from 55° to 80°. Type the board's width, height and thickness and everything is sized from them. The mountains and the
  logo can each be turned off.

## v0.60 — Heights in full detail for every island · commit `20d3c66`

- Island in slices, Island relief and Contour etch now read the height data at its full detail: a height every ~21 m
  for every island in the list (Shetland, the biggest, every ~40 m). Before, bigger islands were read more coarsely —
  Skye, Lewis and Harris, Orkney and Shetland only every 80–125 m, Mull, Islay, Jura, Man and Anglesey every 45–60 m —
  so ridges, summits and steep slopes on the fins are now as sharp as the data allows.
- It's fetched a few pieces at a time and the window counts them in ("12 of 380 pieces…"). Big islands take a little
  longer the first time each session.
- The coastline already comes from OpenStreetMap in full for every island in the list (it's only traced from the
  heights for Scotland and Great Britain, too big to fetch, or when the map service can't be reached — then "Try
  again" asks once more).

## v0.59.1 — Contour etch: an island's key hills are always named · commit `21de0cb`

- Every island in the list now has its key hills — its highest, and the best known (Munros, Corbetts, Grahams,
  Marilyns, county tops) — checked against OpenStreetMap and published hill lists. Arran's are Goat Fell, Caisteal
  Abhail, Beinn Tarsuinn, Cìr Mhòr and Beinn Bharrain; Mull's Ben More, Dùn da Ghaoithe, Beinn Talaidh, Sgùrr Dearg and
  Ben Buie; Skye's Sgùrr Alasdair, the Inaccessible Pinnacle, Sgùrr nan Gillean, Bruach na Frìthe, Blà Bheinn, Glamaig
  and The Storr; and so on for every island.
- These are named first of all, before towns, so they always find room. Even a name dragged on top of one can't push
  it off. They're always kept by "Only the main hills and towns", and if the map ever lacks one it's added from the list.
- The highest hill on the land is always treated as a key hill too.

## v0.59 — Contour etch: move names by hand, and only the main ones · commit `5e5df62`

- Drag any name or height in the preview to move it. The lines underneath are drawn again: they stop round the name
  where it is now and run on through where it was. Other names make room round it.
- Double-click a moved name to put it back where it was, or use "Put them back where they were" for all of them.
  Presets remember where you've moved names to.
- A new tick, "Only the main hills and towns": the six highest hills and the well-known ones (Munros, Corbetts,
  Grahams, Marilyns and the like, or with their own Wikipedia page), every town, and the biggest villages. Hamlets,
  farms and huts are left off. The map is fetched once more to learn which places are well known.

## v0.58 — Contour etch: click a name to hide it · commit `93c3815`

- Click any name or height in the preview to hide it. It stays there greyed out, so you can click it again to bring it
  back, and nothing else moves. Hidden names aren't put on the bed, and the lines run through where they were.
- "Put them all back" brings back hidden names as well as lines you've picked off, and presets remember both.
- Names keep a clear gap round their letters, as the heights do, and now the coastline breaks round them too, so a
  village by the shore stays easy to read.

## v0.57.3 — Map details actually arrive · commit `fca3418`

- One of OpenStreetMap's map servers had started answering every question with an error page, and JuraCUT read that
  as "nothing here" — so Contour etch got no roads, paths or names at all, and the island windows could say there was
  no coastline. It's now treated as a busy server, and that server has been swapped for one that works.
- Empty maps and coastlines are no longer kept in your browser, and any kept by an older version are fetched afresh.

## v0.57.2 — Contour etch: more names · commit `81fe7e9`

- Woods and hamlets are now named unless you turn them off.
- Towns, villages, hamlets and hills that OpenStreetMap draws as an outline rather than a dot are named too (in the
  middle of the outline). The map is fetched again once to pick these up.
- Names now get their room first, and the heights along the contours fit in round them.
- If some names still don't fit without touching each other, the window says how many, so you know to make the words
  smaller or the island bigger.
- You can choose several map files at once, or add more later, and they're joined together.

## v0.57.1 — Contour etch: names sit naturally among the lines · commit `8ff072e`

- The lines now stop a little way short of each letter, following the shape of the words, instead of leaving a
  rectangular gap round them. A height reads as part of its contour line, and lines passing close by curve round it.

## v0.57 — Contour etch: a map of an island to etch onto wood · commit `89cf1da`

- A new Maps tool, "Contour etch", draws an island as lines to score onto wood with the laser: the coast, a contour every
  20 m (or 10, 25, 50…) with a thicker one every 100 m, and the heights written along the thick ones.
- From OpenStreetMap, each one ticked on or off: roads by kind (motorways down to service roads), tracks, footpaths (all
  of them, or only the paths up the hills), railways, rivers, canals and streams, lochs, reservoirs and ponds (outlined,
  or filled with lines), woods (dotted edge and little trees), buildings.
- Names: hills with their heights and a summit mark, towns, villages and hamlets, lochs, woods, bothies and huts — in
  your choice of font and size, engraved or scored, with the lines broken round the words so they stay readable.
- Click any road, path or river in the preview to leave it out; click again to put it back. Scroll to zoom, drag to move.
- A frame with the island's name and a scale bar, or no frame.
- The same islands as Island relief and Island in slices. The map is fetched in pieces at full detail and kept in your
  browser for a month, so it opens straight away next time. Or open a map file saved from openstreetmap.org (zoom to
  200 m or closer, then Export).
- Presets save every choice, including the lines you've picked off.
- Everything goes on the bed as one group: a scored shape per kind of line and the words as text.

## v0.56 — Puzzle bases shaped to the coast · commit `3c4f361`

- The base for a printed puzzle can have a window shaped like the island: JuraCAD sends the puzzle's outline and the window follows it, with the usual room all round.
- Islands too close together for a strip of board between them share a window; a far islet gets its own.
- Finger notches sit where the window comes nearest each side.
- Untick "Window shaped to the puzzle", or type a size, for the rectangle as before.

## v0.55 — Island in slices: slide the fins to choose where they start

- A "Shift the fins" slider under the fins' thickness moves every fin sideways together (up to a fin's thickness either
  way), so you can choose where the row starts: a fin right through a summit, say, or one more fitted in at the edge.
  The spacing stays the same. With crossed fins, the second set has its own slider. "Centre them" puts them back.
- Shifts are kept in presets.

## v0.54 — Island in slices: fins spaced by their own thickness · commit `ecffc5e`

- You no longer choose how many fins. The fins are now spaced with a gap as wide as a fin between each (a fin, a gap,
  a fin…), and there are as many as fit across the island. The fins' thickness still sets everything: 3 mm plywood
  gives a fin every 6 mm, 6 mm gives one every 12 mm. The window says how many that makes.
- Presets saved before this open with the new spacing too.

## v0.53 — Scotland in Coast & Contour's style · commit `0aac6bd`

- Island in slices (and the base for a printed puzzle) now have Coast & Contour's artwork for Scotland, as for the other isles: the
  name SCOTLAND in the box logos' capitals with a dash either side, the details line (56.8° N · 4.2° W · Ben Nevis
  1,345 m), the island outline from the insert card, and the logo.
- The name on the base now follows the island you choose. Before, after loading a preset (or typing a name) and
  then picking another island, the old island's name stayed on (Island in slices and Island relief).

## v0.52 — Island in slices: turn the preview with the mouse · commit `b449851`

- The Island in slices preview now handles like a CAD program, instead of two sliders: drag to turn it round and tip it,
  scroll to zoom in on the spot under the pointer, right-drag (or Shift-drag) to move it, and double-click (or "Fit the
  view") to see the whole island again. On a tablet, one finger turns it and two fingers pinch and move it. With the
  preview clicked, the arrow keys turn it, + and − zoom and 0 fits it.

## v0.51 — Scotland, and a build guide for numbered fins · commit `827fe79`

- **Scotland** in the island list (Island in slices and Island relief): the mainland and its islands, from St Kilda and
  the Mull of Galloway to Shetland. It stops at the English border (across the Solway, along the Cheviots and the Tweed
  to Lamberton), and the north of Ireland (with Rathlin) is left out. "Every island" keeps the mainland and the islands,
  each in the tick list; "Leave out islands smaller than" thins out the hundreds of small ones. Its coast is traced from
  the heights (OpenStreetMap's coastline is only fetched for areas up to 130 km).
- **A build guide instead of numbers on the base.** Island in slices, with numbered fins: tick "Keep the numbers off
  the base — use a build guide instead" and nothing is engraved on the base for them — the fins keep their numbers.
  "Save build guide" saves a picture of the base, north up, with each numbered fin's line and number where it stands, to
  print and build from.

## v0.50 — Island relief: tick the small islands, and mark on slate · commit `c66fc62`

- **Tick boxes for the small islands.** Island relief now lists every island besides the main one, as Island in slices
  does — Holy Isle and Pladda with Arran, Raasay and the rest with Skye, and so on for every island — each with a tick box.
  Untick one to leave it out; the rest then fill the board. Islands are named from the map when it names them.
- **Carve in 3D or Mark only.** A new choice at the top of Island relief. **Mark only (slate)** is for slate, stone or
  tiles, where the laser marks the surface pale rather than burning it away: the island's shades are engraved in dots
  (which slate shows better than smooth greys), with the hills palest (or the low ground, if you'd rather), the coast is a
  scored outline (a tick box turns it off), and any border is scored too — nothing is cut, and there's no jigsaw. The
  preview shows it pale on dark slate, and the test strip becomes a shade test strip of dots.
- Score lines on the bed and in the previews are blue now, to match the Score colour (some were still green).

## v0.49 — A base for a printed puzzle · commit `dbd1348`

- New "Base for a printed puzzle": a frame board with the puzzle's rectangle cut through it (with finger notches), engraved with the name, details, north arrow and Coast & Contour logo, on a backing board — 3 mm and 3 mm to start.
- JuraCAD's Island puzzle fills it in over the link, the frame as thick as the puzzle's sea is high.

## v0.48 — Laser files laid out for Bambu Suite · commit `418618f`

- **One cutting colour.** Bambu Suite has a single Laser cutting process, so every cut line — holes and outlines alike —
  is now red, in one layer called "Laser cutting" (holes are still listed before the outlines round them). Before, holes
  were blue, which looked like a different job.
- **Score lines are blue**, in a layer called "Laser line engraving"; **engraving stays black and filled**, in a layer
  called "Laser fill engraving" — Bambu Suite's own names. The app shows score lines in blue too.
- In Bambu Suite: use the **Color selection** tool to pick all the red lines and set them to Laser cutting (and blue to
  Laser line engraving), then set the processing order to follow the colour layers: engraving, scoring, then cutting.
  The Export window and Island in slices' "How to make it" say so.
- Opening an SVG in JuraCUT reads these layer names (and JuraCAD's) first; failing that, blue or green lines are scores.

## v0.47 — A base of a different thickness · commit `9db12a6`

- **Island in slices** now takes the **base's thickness** as well as the fins' — 3 mm plywood fins in a 6 mm walnut
  base, say. The fins' tabs are made just long enough to go through the base, and the slots stay the fins' width. Left
  alone, the base is the same thickness as the fins, as before. Presets keep it too.

## v0.46 — Scroll bars for the working area · commit `edb12f6`

- The working area has **scroll bars** along the bottom and down the right whenever there's more than fits in view:
  zoomed in, or with shapes put beside the bed. Drag a bar to move about, or click its track to move a view's worth
  that way. Everything in view (after Fit, say) means no bars.

## v0.45 — Numbers out of sight, or an alignment line instead · commit `47a048a`

- **Island in slices** now asks **how each fin finds its place**: *Own tabs* (each fin's tabs fit only its own slots,
  as in v0.43–0.44), *A line*, or *Numbers*.
- **A line** (new): one line is scored across the base, sweeping through every row of fins, and a small tick is scored
  at each fin's foot where the line crosses it. Stand the fin with its tick on the line and it's in its place, the
  right way round (the tick is always off the fin's middle). The tabs stay their usual size. Where a row is split into
  more than one fin, the shorter ones get a short dash of their own across their footprint.
- **Numbers kept out of sight**: a fin's number now goes on one of its tabs, which sits down inside the base, whenever a
  tab is big enough (else at its foot, near its middle, among the other fins). The number on the base goes on the
  fin's own line, well inside the island and small enough that the standing fin covers it — never out past the coast.

## v0.44 — Fewer numbered fins · commit `28d134e`

- **Short fins get two small tabs of different sizes** (3 or 4 mm, pushed out towards their ends), so they fit one
  way round only, in their own slots — no number needed. To make room for them, the short fins now choose their tabs
  first, and the longer fins (which can vary much more) keep clear of anything a short fin would also go into. The tabs
  are now at most 3 mm longer than the tab length set (they were up to 6), so a short fin's two tabs can't both drop into
  one wide slot.
- The whole sorting-out is tried a few times over, the fins left numbered going first each time, and the best kept.
- Only the tiniest slivers (with room for just one tab, under about 16 mm) keep a number now. With crossed fins, the
  second set's fins whose foot is all joints still keep theirs too.

## v0.43 — Every fin fits only its own slots · commit `27e54f9`

- **Island in slices** has a new tick box, on to start with: **Each fin fits only its own slots (no numbers needed)**.
  Each fin's tabs get their own sizes and places, worked out so the fin goes into its own row of slots only — not into
  another fin's, not slid along to another place, and not turned end for end. So the fins and the base carry no numbers.
- A few fins still get their number: very short ones with room for just one tab, and, with crossed fins, the ones
  whose foot is all joints (they're held where they cross instead). The window says how many.
- Untick it to have every tab the same size and the numbers back, as before.

## v0.42 — The base's lettering matches the Coast & Contour logos · commit `a280c9a`

- **Coast & Contour on the rectangular base** (Island in slices): the island's name now uses the logos' own bold
  capitals, with a dash either side as on the box ("— ISLE OF ARRAN —"), and the details under it are the "peak"
  insert card's line in the same capitals ("55.6° N · 5.3° W · GOAT FELL 874 m"), both centred. The island's outline
  from the card is back, in the bottom left corner. COAST & CONTOUR with its lines above and below stays top left, and
  the north arrow top right.
- **Fixed**: the app could keep using an old copy of the logo artwork it had saved, so the Coast & Contour layout
  didn't show (you got the plain name and details instead). Files like these are now always fetched fresh when you're
  online.

## v0.41 — Presets for the island windows · commit `1a744c3`

- **Presets** in Island in slices and Island relief: once a design is set up the way you like, press **Save…** at the top
  of the settings, give it a name, and it's kept in this browser. Pick it from the **Presets** list later and the island
  and every setting come back as they were (for Island in slices, your sheet sizes too). Saving under a name that's
  already there saves over it; **Delete** removes the one chosen.

## v0.40 — Centred name and details, a small logo top left · commit `6479979`

- **Coast & Contour on the rectangular base** (Island in slices), with no island outline any more: under the island,
  centred, the island's full name in the insert card's own lettering ("ISLE OF ARRAN") with the card's position and
  highest-point lines smaller below it. The Coast & Contour box logo is now small, in the top left corner, about as tall as
  the north arrow, which sits in the top right — just "COAST & CONTOUR" between its two lines, without the island's
  name under it. The tick box is now "Coast & Contour name, details and logo".

## v0.39 — Lay Island in slices out on your sheets of material · commit `6addb30`

- **Your material** (Island in slices): give the size of the board the base is cut from and of the sheets the fins are
  cut from. The base goes on a sheet of its own (turned a quarter turn if that's what fits) and the fins are packed
  tightly onto as many fin sheets as they need. The window says how many sheets it takes, and warns when the base or a
  fin is too big for its sheet, or a sheet too big for the laser. The sizes are remembered in this browser.
- Each sheet is drawn on the bed as a dashed outline (never cut) and its pieces are grouped with it, so one click picks a
  whole sheet. **Export › Selected** then offers "Lay it out as on sheet N": the file is the whole sheet, each piece where it
  sits on your material, and the file name says which sheet it is.

## v0.38 — Coast & Contour branding on the base · commit `89c87a0`

- **Coast & Contour logo and insert-card details** (Island in slices, rectangular base): for the 13 isles in the
  Coast & Contour range, the base now carries the BX4 box logo at its full 110 mm in the bottom right, and the island
  outline, name, position and highest point from the back of the insert card in the bottom left, so the model matches
  the box and the card. Both are engraved. The north arrow goes in whichever top corner is further from the coast.
  The base is made wide enough for them when the island is narrow. Untick "Coast & Contour logo and insert-card details"
  for the plain name and details instead; other places keep that layout.

## v0.37 — Choose the islands; every island gets a fin; details on the base · commit `46a2e64`

- **Which islands to include** (Island in slices, "Include them"): a list of the islands round the main one, named
  from OpenStreetMap where it names them (else by where they lie, "Island 3 km east"), with their size and how many
  fins each gets. Untick any to leave it out; "Include them all" and "Leave them all out" do just that.
- **Every island you keep gets a fin.** A small island the fin lines passed by (Arran's Holy Isle, say) used to show only
  as an outline on the base. It now gets a fin of its own along its longest line. If it's too small even for a short fin,
  the window says so.
- **Details on a rectangular base**: under the name, where the island is (degrees and minutes), its highest point —
  named from the map where it can be, with its height — and how much the heights are stretched, plus an engraved north
  arrow in the corner. Untick "Add the details and a north arrow" for just the name.

## v0.36 — The real coastline for island designs; the Maps section locked · commit `c2246a1`

- **Real coastlines** (Island relief, Island in slices): the coast now comes from OpenStreetMap's own coastline, so sea
  lochs, headlands, bays and skerries keep their true shape. Before, it was traced from the height data, which is
  only a dot every 50 m or so for a big island like Mull and blurs where land meets sea, so coasts came out rounded.
  The coastline is fetched once per island and kept in your browser for a month. A line under the island choice says
  where the coast came from; if the map service is busy, the heights are used until it answers ("Try again" asks
  once more).
- **The Maps section of the library is locked**, as JuraCAD's map puzzles are: type the password once and this browser
  remembers it. "Lock this section again" locks it.

## v0.35 — Turn the rectangular base; Skye without Raasay · commit `28bf52d`

- **Turn the base** (Island in slices, rectangular base): turn the board to any angle round the island. It stays just
  big enough for the coast and the margin, and the name turns with it. **Square to the fins** turns it so the fins run
  along its edges; **Level** puts it back. On the bed the turned board is laid square, so it takes no extra room.
- **Skye, main island only** now leaves out Raasay, Rona, Scalpay, Pabay and Soay. The height data joins them to Skye
  across the narrow sounds, so they used to stay on.
- **Include them** (nearby islands) now really keeps the islands round Skye, Mull, Arran and the others in the list,
  and leaves out only the mainland. Before, it gave the main island alone, the same as "Main island only".
- Fixed: turning a lopsided shape or group by an angle other than a quarter turn (the turn handle, or a group turned
  together) could shift it slightly off where it should be.

## v0.34 — Crossed fins for Island in slices · commit `54a9bb3`

- **Crossed**: a second set of fins at right angles to the first, slotted together where they cross like the dividers
  in an egg box. The island is outlined from both ways, so the coastline comes out much more clearly. At every crossing
  both fins are notched half way — the first set from the top, the second from below — so they slide together and fill
  the height exactly. Near the coast, a fin that would end right against another stops just short of it instead.
  Fins are labelled A1, A2… and B1, B2…; tabs keep clear of the joints, and the preview shows the grid with the second
  set a shade darker.

## v0.33 — Island in slices · commit `d58620f`

- **Island in slices** (in the Design library, under Maps, or search "slices"): a real island as a row of standing
  plywood fins slotted into a base board. Each fin is one slice of the land, its top edge following the hills along
  that line and its ends the coast, so together the fins show the island's own shape and its relief.
- **Nearby islands**: include them or keep only the main island, and leave out islands smaller than a size you choose.
- **Fins**: how many, and which way they run — west–east, south–north, south-west to north-east or north-west to
  south-east, any angle you type, or a quarter turn from how they run now. A row that crosses water becomes separate
  pieces (12a, 12b…); slivers too small to stand are left out.
- **Height**: a height multiplier, or just say how tall the tallest fin should be; the height where fins meet the sea,
  a Hills slider to lift the low ground or sharpen the peaks, and smoothing.
- **The base**: the island's own shape grown by a margin (nearby islands join it when close), a rectangle or a round
  board with the name engraved; the coastline scored onto it, and every fin numbered at its foot and beside its slots
  so it goes back in the right place. Tab length and slot room are adjustable.
- A preview from above at a slant, which you can turn and tilt, shows how it will look made up.

## v0.32 — Round island plaques, photo dot patterns, chamfered corners, and fixes · commit `3e27980`

- **Round frames for island reliefs**: a round plaque or coaster, the circle ringing the whole coast and the island's
  name curved along its bottom edge. Choose Rectangle or Round under the frame.
- **Dot patterns for photos**: engraving a photo as dots now offers three patterns — Even (as before), Crisp (Atkinson:
  cleaner lights and darks, good for faces and logos on wood) and Smooth (Jarvis: the softest shading). In the Picture
  window and in a photo's settings.
- **Cut corners off (chamfer)**: next to Round, corners can be cut off straight, the size you choose back along each
  side — a 45° bevel on a square corner. Also in the right-click menu.
- **Big designs are kept in the browser again**: an island carved in passes now uses one depth picture for all its
  passes, and the copy kept in the browser writes each picture and coastline only once and without spacing — about a
  seventh of the room. Two or three island reliefs on the bed used to be too big to keep ("Not kept in this browser").
- **Fixed**: a click or drag could crash the page while a shape's points were being edited, if Undo or Round corners had
  just changed that shape. Editing points now ends when the shape can't be edited any more.

## v0.31 — Island reliefs in passes, a scale bar, and a tidier screen · commit `543cf29`

- **Carve an island in passes**: as well as one engraving in greys, an island relief can now be carved in passes —
  terraced steps, one black-and-white engraving per step, all at the same power, each taking off an equal layer. The
  depths come out even and predictable without tuning Bambu Studio's Grayscale mode. The window says how many passes and
  how deep each is, and the depth test becomes a single square to engrave once.
- **A scale bar on the frame**: a scored bar of a round distance (1 km, 5 km…) with its distance engraved, in the
  frame's top corner. Turn it off if you'd rather not.
- **The shapes list keeps its room** when a shape is picked: it used to shrink to one row, hiding what you'd picked.
  It now scrolls to the picked shape too.
- **Narrow windows** (a tablet standing upright): the toolbar wraps onto a second row, so every button can be reached —
  Engrave, Delete, Align, Arrange and Fit used to run off the side.
- The bed **fits the window again when the window changes size**, unless you've zoomed in or moved the view yourself.
- "Not saved to a file" is now just "Not saved", so it isn't cut off on a laptop screen.

## v0.30.1 — Island reliefs export quickly · commit `bb65036`

- Exporting an island relief (or showing one on the bed) could take minutes and seem to do nothing, especially with
  several on the bed: keeping the carving inside the coastline checked every dot of the picture against every point
  of the coast. It now works a row at a time — the same result, in a fraction of a second. Photos masked to any shape
  are quicker too.

## v0.30 — Island relief: a real island carved by the laser · commit `6905b15`

- **Island relief** (in the Design library, under Maps): pick an island — Arran, Skye, Mull, Wight, Anglesey, the Isle
  of Man and more, or any area of Great Britain by its grid reference — and JuraCUT fetches its real heights and makes
  it a carving. Not layers: the R1 burns the land away in greys, deeper the lower it is, so the summits stay at the
  board's surface and the coast is the deepest — a 3D relief in one board.
- You set **how thick the board is** and **how deep to carve**; JuraCUT keeps at least 1 mm under the carving and says
  how much is left. Smooth or **terraced** (flat steps, like a contour model), a slider to lift the low ground or
  sharpen the peaks, and contour lines scored every so many metres if you like.
- It's cut out round its coast **in one piece**, or as a **jigsaw**: classic tabs, small tabs, wavy or straight, as many
  pieces across as you choose, and a pattern number for another arrangement. Cuts stop at the coast, and small pieces
  along the shore are pointed out.
- An optional **frame** (the sea) cut from the same board for the island to drop back into, with the island's name
  engraved along the bottom.
- A **depth test strip** — six squares from no burn to full depth, labelled — to find the power and passes on scrap
  first, and step-by-step notes for Bambu Studio's Grayscale mode.

## v0.29 — Guide lines, and copies along a path · commit `c901ce5`

- **Guide lines**: drag out of the top ruler for a level guide, or out of the left ruler for an upright one, as in
  Inkscape and LightBurn. Shapes snap to guides while you draw and move them, so lining things up across the bed is
  easy. Drag a guide to move it (it snaps to shapes' edges and middles; Shift for anywhere), or drop it back on a ruler
  to remove it; "Remove all guide lines" is in the right-click menu. Guides are saved with the design, can be undone,
  and are never cut.
- **Copies along a path** (in the selection's settings and the right-click menu), like LightBurn's Copy Along Path:
  pick a shape and the shape to follow (the biggest one picked is the path). Copies are spaced evenly all the way round
  a closed shape, or end to end along a line, and can turn to follow it — holes round a curved edge, a border of stars
  round a sign.

## v0.28 — Round corners, and hatch fill · commit `8ffb90e`

- **Round corners** (under a shape's settings, and in the right-click menu), like LightBurn's corner fillet: every sharp
  corner where two straight lines meet becomes a curve of the radius you choose — on polygons, stars, imported and
  traced outlines, and shapes you've edited point by point. Where the sides are too short for the whole radius, the
  corner gets the biggest curve that fits. A rectangle just gets a corner radius, so it stays a rectangle.
- **Hatch fill**: fills a closed shape with parallel lines, scored — it shades an area much faster than engraving it.
  Choose how far apart the lines are, their angle, and cross-hatch for a second set across the first. Holes are left
  empty, the lines go back and forth so the laser hardly travels, and they're grouped with their shape so the two move
  together.

## v0.27 — History you can click back through, and tidying imported drawings · commit `11b822d`

- **History** (the clock button beside Undo and Redo): every change you've made, newest at the top, each said in a few
  words — "Added "Rectangle 1"", "Moved 3 shapes", "Set "Logo" to be engraved". Click one to go straight back to it,
  as LightBurn's Undo list does. Later steps stay (greyed) until you change something, so you can go forward again.
- **Tidy up lines** (under a drawn or imported shape's settings, and in the right-click menu): drawings from other
  programs often have lines that nearly meet but don't, or the same line drawn twice. Tidy up joins ends closer than
  the distance you pick (0.05 to 1 mm), closing outlines up so they cut as an outside or a hole, keeps doubled lines
  once so the laser doesn't go round twice, and takes out lines of no length. It says what it did.
- When an imported SVG or DXF has such gaps or doubled lines, the message after Import says so.

## v0.26 — Recent designs, and a kerf and fit test card · commit `3183ff2`

- **Recent** (top bar): the designs you've worked on in this browser, newest first, each with a small picture. Every
  design is kept as you work, so pressing New or opening a file never loses the last one — pick it from Recent to carry
  on. The newest 12 are kept (× forgets one). They live in this browser only: Save still makes a file.
- **Kerf and fit test card** (Settings › Materials): puts a small card on the bed to cut from your sheet —
  - a **kerf test**: ten 10 mm squares in a window; push them to one end and the gap ÷ 10 is the kerf to put in
    Materials;
  - a **fit test**: a comb of slots from 0.3 mm narrower to 0.2 mm wider than the sheet, each labelled; the one an
    offcut fits snugly is the slot width for joints.

## v0.25 — Shared edges cut once · commit `5216218`

- **Cut lines lying on top of each other once** (in Export for laser, on unless you untick it), like LightBurn's
  Remove overlapping lines: pieces butted together — easy now that corners snap to corners — share an edge, and cut
  twice it burns and takes longer. The box says how much doubled line it found. With the kerf allowance on, the lines
  move apart by the kerf, so they're no longer on top of each other and both are cut.

## v0.24 — Cut order, and photos masked by any shape · commit `bd0b878`

- **Show the cut order** (in Export for laser), like LightBurn's Preview: press Play, or drag the slider, to watch the
  lines go in the order they're in the file — engraving, scoring, then holes before the outlines round them — with what
  each step is, how long, and dashed lines where the head moves with the laser off. It totals the line length and the
  travel too.
- **Engrave a photo only inside a shape** (like LightBurn's Apply Mask to Image): pick a photo and any closed shape — a
  heart, a star, words — and press the button (in the panel or the right-click menu). The mask moves, turns and flips
  with the photo; **Take the mask shape off** in the photo's panel undoes it. Keep the shape to cut round it.
- Fixed: the Export window's settings column could be pushed partly out of sight.

## v0.23 — Trim · commit `3da10ea`

- **Trim tool** (X), like LightBurn's Trim Shapes: click a stretch of line between two places where it crosses other
  lines (or itself) and it's taken away; a line nothing crosses goes altogether. Handy for tidying overlapping shapes
  into one cut line — two overlapping circles become a figure of eight with two clicks. Each click is one undo step.
  The trimmed line is followed as straight pieces (within 0.01 mm); the shape's other outlines keep their curves.
- Help lists the E (Oval) and X (Trim) keys.

## v0.22 — Ovals, and names from a spreadsheet · commit `759479f`

- **Oval tool** (E): drag a box and the oval fills it. Set its width, height and angle in the panel; it stays an oval
  when turned, flipped or stretched square to the bed.
- **Names from a spreadsheet** (like LightBurn's CSV merge): put **{Heading}** places in the words — say
  "{Name} – table {Table}" — then paste a spreadsheet (headings on the first line) into Copies with different words, or
  **Open a spreadsheet (.csv)** saved from Excel, Numbers or Google Sheets. Each row makes one copy with its own words;
  QR codes can have {Heading} places too. Plain lists of names work as before (commas in them are fine).
- On screens narrower than 1440 pixels the Turn, Flip, Group, Ungroup, Copy and Delete buttons show just their icons, so
  the toolbar has room to grow (hover for their names).

## v0.21 — Words along any shape, photo shapes and crops · commit `9d77879`

- **Words along a shape** (like LightBurn's Apply Path to Text): pick some words and one other shape — a curve, a
  wave, a circle, any outline — and press **Put the words along the shape** (in the panel or the right-click menu). The
  words centre on the shape's top (or a line's middle) and read left to right; **Slide along it** moves them, **Other
  side** puts them on the other side. They move, turn and resize with their path; the shape itself stays as it was
  (hide it or score it if it's only a guide). **Back to a straight line** undoes it.
- **Photo shapes**: a photo can be a **Rectangle**, **Rounded** or **Round** (an oval filling its frame) — only that
  part is engraved. **Crop off** trims a share from each side, keeping the photo's scale. **Add a cut line round it**
  adds a cut outline the same shape — a photo coaster in two clicks.
- Fixed: ellipses (from imported drawings, or the new round photos' cut lines) were written with one number too many
  in the SVG files and on the bed, so they could go missing. A test now checks every arc.

## v0.20 — Nine more fonts, and joined letters · commit `0f30881`

- **New fonts** for signs, gifts and weddings: **Great Vibes**, **Allura** and **Pacifico** (scripts), **Caveat**
  (handwriting), **Amatic SC** (hand-drawn capitals), **Bebas Neue** and **Anton** (tall, bold capitals), **DM Serif
  Display**, and **Saira Stencil One** — a stencil font whose letters already have their bridges, so the middles of
  A, O and R don't fall out.
- **Join the letters into one shape** (in a words' panel): letters that touch or overlap become one shape, so a script
  word engraves solid (with no gaps where letters overlap) and cuts out as one piece. It's ticked for you when you pick
  a script font.
- The font called Lora is now listed as **Book serif** (the same letters; its licence asks that converted copies use
  another name).
- Join in Combine is faster with many shapes.

## v0.19 — Snapping to corners, locking, measuring · commit `12d96d2`

- **Snap to points**: drawing, moving and editing points now snap onto other shapes' corners, line ends and middles,
  and circles' centres and edges (a small ring shows the point). Moving a shape snaps its corners onto others' —
  handy for butting pieces together. Shift: no snapping.
- **Lock**: the padlock in the shapes list locks a shape so it can't be picked or moved on the bed (a background, or a
  jig outline to line things up with). It stays editable from the list.
- **Measure tool** (M): drag between two points to see the distance, how far across and up, and the angle. It snaps
  to shapes' points too.
- Help lists the new keys (P, Q, M) and the double-click to edit points.

## v0.18 — Edit points · commit `43a904f`

- **Edit points** (like LightBurn's Edit Nodes): double-click a shape (or press **Edit points** in the panel) to
  reshape it point by point. Drag a point — its curve handles come with it — or pick a point and drag its curve's
  handles. **Double-click a line** to add a point there (the shape doesn't change until you move it); **Delete** takes
  the picked point out. "Make the next piece a curve / straight" changes the piece after the picked point. Points snap
  to the grid (Shift: no snapping). **Esc** or **Done** when finished; each change is one undo step.
- The shape becomes a free shape of lines and curves when you start (circles and arcs become curves, exactly enough to
  cut). Words and QR codes still open their text on double-click; Edit points is in their panel.

## v0.17 — QR codes · commit `5e551f2`

- **QR code tool** (Q): click on the bed, then type a web address or any words in the panel. Change its size and how
  sturdy it is (how much can be scratched or burnt and still read: more sturdy means more, smaller squares). The panel
  says how big each square comes out and warns when they're too small to engrave cleanly. Engraved by default; the dark
  squares are joined into clean outlines.
- QR codes work with **Copies with different words**: put **#** in the address and each copy gets its own
  (`https://example.org/table/#`).
- Made with Nayuki's QR Code generator (MIT licence), included in JuraCUT.

## v0.16 — Holding tabs and copies with different words · commit `252a646`

- **Holding tabs**: a cut shape can have small uncut gaps in its outline (set how many and how wide in the panel, for
  one shape or several). Pieces stay held in the sheet until you snap them out, so they can't drop through the
  honeycomb or tip up into the head. Tabs are spread evenly and kept off sharp corners, and show as small circles on
  the bed. With the kerf on, the gaps widen by the kerf so the bridge left is still the width you set.
- **Copies with different words** (like LightBurn's variable text): pick a name tag (the words and the tag), type a
  list of names — or fill it with numbers — and get one tag per name, laid out in a grid. Put **#** in the words to
  keep the rest ("Table #" → "Table 1", "Table 2"…). Long names can be made smaller so they still fit.

## v0.15 — Polygons and stars, break apart, more ways to repeat · commit `117b251`

- **Polygon tool** (P): drag from the middle out to a corner. In the panel choose how many sides, or make it a
  **star** (with how deep its points go), its size across the corners and its angle. The tool remembers your last
  choice.
- **Outline inside**: Outline now goes **round** the shapes or **inside** them, following their edges in (a frame's
  inner line, an inlay).
- **Step and repeat round a circle**: copies spaced evenly round a circle below the selection, each turned with the
  circle or not — petals, clock marks, a ring of tags.
- **Break apart**: splits a shape made of separate pieces (a traced picture, an imported drawing, words) into one
  shape per piece; letters keep their holes.
- **Measuring**: the panel shows a shape's line length (how far the laser travels) and its area; Export shows how much
  line each colour has.
- The toolbar closes up a little on narrower screens so everything fits; Undo and Redo are icons only.

## v0.14 — Outline, combine, words round a circle, step and repeat · commit `07dab0a`

New under the selected shapes' settings (**Make more**), and in the right-click menu:

- **Outline**: a new cut shape round the selection, a set distance out — a border round words, or a backing piece to
  glue them on. "Fill gaps inside" makes it one solid piece (the spaces between letters filled).
- **Combine** two or more shapes: **Join** them into one, **Cut out** the smaller ones from the biggest, or keep only
  where they **Overlap**. The result is one shape of straight lines (curves are followed to within 0.01 mm).
- **Step and repeat**: copies in a grid, so many across and so many up, a gap apart — handy for a sheet of coasters or
  tags.
- **Words round a circle**: a words shape can go **Over the top** of a circle (reading clockwise, like the top of a
  badge) or **Under** it (letters upright along the bottom), with the circle's size to set. Each letter keeps its
  exact curves.

## v0.13 — Handles, copy and paste, right-click menu · commit `b1d5348`

- **Resize by dragging**: a selected shape (or several) has small square handles round it. Drag a corner to make it
  bigger or smaller both ways, or an edge to stretch it one way. Hold **Shift** to keep its proportions. Circles and
  words always keep theirs (stretched, they'd stop being circles and words). A rectangle stays a rectangle; anything
  else stretched one way becomes an outline. The size shows by the pointer as you drag.
- **Turn by dragging**: the round handle above the selection turns it about its middle, in steps of 15° (Shift: any
  angle).
- **Copy, cut and paste** with Ctrl/⌘ + C, X and V. A paste lands a little beside the original (further each time).
  You can paste into another JuraCUT tab, and paste an SVG drawing, a picture (it opens the Picture window) or plain
  words from other programs.
- **Right-click menu** on the bed (Control-click on a Mac): copy, cut, paste, duplicate, delete, cut/score/engrave,
  turn, flip, group, bring to front or send to back, zoom to the selection, and select every shape of a colour.
- **By colour**: above the shapes list, a chip for each colour on the bed. Click it to select every cut, score or
  engrave shape; its eye hides or shows them all.
- **Zoom to selection**: Shift + F (F still fits the whole bed).

## v0.12 — Mountain puzzle taken out · commit `332f4e5`

- The **Mountain** tool has been taken out of JuraCUT. The mountain puzzle is now 3D printing only, in JuraCAD's
  Mountain tool. Nothing else changes.

## v0.11.1 — Mountain puzzle: map names on flat ground · commit `452d333`

- Map names now go on the flattest ground near their place, crossing at most 3 sheets. On a steep slope each sheet shows
  only a thin strip, so a name spread over many sheets was cut into slivers you couldn't read. A name with no flat
  enough spot within 30 mm is left off, and the window says how many.

## v0.11 — Mountain puzzle: OpenStreetMap files · commit `05ffa98`

- **Mountain puzzle:** a new way to choose the mountain, **An OpenStreetMap file**. On openstreetmap.org, zoom to the
  mountain, press Export and save the .osm file; the puzzle takes its area from the file. The heights still come from the
  height data (OpenStreetMap has none).
- **From the map** chooses how much of the map goes onto the sheets:
  - **Just the area**;
  - **Paths, rivers and lochs:** footpaths, tracks, rivers and streams are scored, each stretch on the sheet it crosses
    (so a path climbs the mountain sheet by sheet), and lochs are engraved on the sheet of their shore;
  - **Everything:** roads (scored), buildings (engraved) and names — summits with their heights, huts, lochs and places —
    engraved too. On a hillside a name crosses several sheets: it's engraved on each of them in the same place, so it
    reads whole from above. Pieces' own names keep clear of map names.
- The sheet preview shows the map's lines (green dashes), lochs and names.

## v0.10 — Bird box and seven more designs · commit `1cdfa48`

- Eight more designs in the **Library**, the same as JuraCAD's newest laser designs:
  - **Bird box** (under a new **Garden** heading): a nest box for blue tits, great tits or house sparrows, following the
    RSPB's and BTO's advice where a laser can — the right hole for the bird, at least 125 mm above the floor, drainage
    holes, a lift-off roof, and score lines inside the front so the young can climb out (put the scored side inward).
    They advise 15 mm timber walls, so thinner plywood is a compromise: use at least 6 mm exterior plywood and hang it
    out of full sun, facing north to east.
  - **Earring stand**: two plates that slot together into a cross, with holes for earrings.
  - **Box with drawers**: a finger-jointed case with shelves and 1–6 sliding drawers.
  - **Honeycomb desk pot** (under a new **Desk** heading): a pen pot with a pattern cut in its walls and optional dividers.
  - **Sunburst mirror frame**: a sun of rays round a round craft mirror, with a keyhole hanger hidden behind it.
  - **Tablet or book stand** (Desk): a slot-together stand that leans back at the angle you choose.
  - **Coaster holder**: holds a set of the library's coasters standing on edge.
  - **Tissue box cover**: drops over a box of tissues, with a rounded slot in the top.
- As with the other boxes, tick "Allow for the kerf" when you export so the joints fit snugly.

## v0.9 — Mountain puzzle sizes · commit `fafc153`

- **Mountain puzzle:** choose the finished **height** in mm (it works out the number of sheets and shows how much the
  heights are stretched), and **3 mm or 5 mm** sheet. Up to 100 sheets.
- Smaller pieces: 30 mm pieces now work in both 3 mm and 5 mm sheet (tab necks are kept at least 3 mm wide, whatever the
  thickness).
- Starts at 150 mm wide, 200 mm tall, with 30 mm pieces, over a 5 × 5 km area.

## v0.8 — Mountain puzzles · commit `247108b`

- **Mountain puzzle** (toolbar, next to Library): turn a real mountain into a layered laser-cut puzzle. Pick a famous
  peak, type an OS grid reference, or type the corners of your OS map, and the heights come free from open height data
  (the same as JuraCAD's Mountain puzzle). Each sheet is one band of height, and each sheet is cut into jigsaw pieces;
  every other sheet's joins are offset by half a piece, like brickwork, so the sheet above bridges the joins below.
- **Sturdy pieces:** tabs are only cut where they fit inside the sheet, joins that would meet the edge at a slant are
  left out, tiny pieces are joined to a neighbour, and piece sizes too small for the sheet's thickness are refused.
- **Easy to put together:** each sheet has the next sheet's outline scored on it, and every piece has its name
  engraved (sheet-piece, like 3-7), hidden under the sheet above wherever there's room.
- Choose the width, sheet thickness, height stretch (which sets the number of sheets) and piece size, look through the
  sheets one by one, then put each bed's worth of sheets on the bed in turn to export and cut.

## v0.7 — Send designs to and from JuraCAD

- **Send to JuraCAD** (Export for laser): the outlines open in JuraCAD as a new sketch on the Top plane, ready to
  extrude into a part — in JuraCAD's open tab, or a new one.
- **From JuraCAD:** its Export for laser panel has "Send to JuraCUT", which puts the outlines straight onto this bed,
  each colour as cut, score or engrave.
- Both apps are on the same website, so designs pass between their tabs inside your browser: nothing is uploaded.

## v0.6.1 — Eight more laser designs from JuraCAD · commit `62cf618`

- **Boxes and stands:** a **living-hinge box** (round corners; the four walls are one strip that bends round them), a
  **card deck box** sized from your cards (thumb notches, lift-off lid) and a **business card holder**.
- **Home:** a **spice or bottle rack** sized from your jars, a **tealight lantern** with circles, diamonds, a honeycomb
  or stars cut in its walls, and a **key rack** with engraved words and slot-in hooks.
- **Toys and gifts:** a **dice tower** and a child's **name puzzle** (each letter a piece that drops into its own hole).

## v0.6 — An Align menu · commit `a1d3167`

- **Align** (toolbar, beside Arrange): line the selected shapes up — left edges, middles, right edges, tops, middles
  or bottoms — against **each other**, a **key shape** (the one you picked first: it stays put and is outlined on the
  bed, and the others line up with it), or **the bed**. The choice is remembered, and the side panel has the same
  controls.
- **Centre on the bed** in one click: the selection moves, as it is, to the middle of the bed.
- **Shortcuts** (Alt, or ⌥ Option on a Mac): A / D left / right edges, W / S tops / bottoms, H / V middles across /
  up and down, C centre on the bed, and with Shift, H / V space out evenly.

## v0.5.1 — Eight more laser designs from JuraCAD · commit `f3cc590`

- **Boxes and stands:** a **sliding-lid box** (the lid runs in grooves made from slotted rails, as a laser can't cut
  a groove part-way), a **tray with dividers** that slot together into rows × columns of compartments, and a
  three-piece **bookend** that needs no glue.
- **Home:** a **clock face** for a quartz movement (numbers, and engraved or scored hour marks), **cord winders** and a
  layered **tealight holder**.
- **Toys and gifts** (a new heading): a **jigsaw puzzle** with round locking tabs (the pattern number picks the
  arrangement — the same number gives the same puzzle as in JuraCAD) and an **ornament or keyring** — star, heart,
  circle or snowflake with a name engraved on it.

## v0.5 — Photo engraving, every JuraCAD laser design, a new Library window · commit `16e25df`

- **Engrave a photo:** Import (or drop) a picture and choose **Engrave as a photo**. Dots (the usual way to laser a
  photo), black & white, or greys; lighter or darker, contrast, light parts for slate; size and detail (dots per mm).
  The photo shows on the bed as it'll engrave, and turns, flips, moves and packs like any shape. Export puts it in the
  SVG at true size, and **Save photos as PNG** saves each one at true size too, for Bambu Studio's own engraving.
- **The Library window now looks like JuraCAD's:** design cards with little drawings, under headings, a search box,
  and each design's sizes beside a preview.
- **Every one of JuraCAD's laser designs:** new are the **flat-pack phone stand**, **rubber stamp** (mirrored words,
  background engraved away), **living hinge panel**, **gear**, **picture frame** and **ruler**, and coasters can be
  six-sided. From now on, laser designs added to JuraCAD come to JuraCUT too.

## v0.4 — Trace pictures, pack tightly · commit `8e66cd1`

- **Trace a picture:** Import (or drop) a PNG, JPG, GIF, WebP or BMP and the Trace window turns it into outlines —
  a logo, a drawing, a scanned sketch. Slide between dark and light (or let it choose), trace the light parts
  instead, pick the detail, smooth curves with sharp corners kept, leave out specks, set the size in mm, and choose
  engrave, cut or score. A preview shows the outlines over the picture.
- **Pack tightly** (Arrange › Pack tightly): pieces are fitted together by their real shapes, not their boxes —
  into each other's corners and into big holes — and turned where that helps (or not, for wood grain). The gap
  between pieces is yours to set. **In rows** is the old Arrange.

## v0.3 — Design library, groups, line up and space out · commit `6745917`

- **Design library** (toolbar › Library): fill in the sizes, see a preview, put it on the bed.
  - **Finger-jointed box** — six panels (five without a lid) whose edges interlock; tick "Allow for the kerf" when you
    export and they fit snugly.
  - **Name or key tag** — rounded corners, a ring hole and engraved words (made smaller to fit if need be).
  - **Coasters** — round or square sets, with engraved words and a scored ring.
  - **Stencil** — words cut out of a sheet, with bridges added so the middles of O, A, R and friends don't fall out.
- **Groups:** select shapes and press Group (Ctrl/⌘ + G) to keep them together — clicking one picks them all, and they
  move, turn and flip as one. Ungroup with Ctrl/⌘ + Shift + G.
- **Line up and space out:** with several shapes selected, the panel lines up their left edges, middles, right
  edges, tops or bottoms, spaces them out evenly, or sets them a chosen gap apart in a row or column. A single shape
  lines up with the bed. Type a position for a whole selection at once.

## v0.2 — Kerf, materials, rulers and snapping · commit `18b9cc6`

- **Kerf compensation:** Export for laser can move cut lines out by half the material's kerf (and holes in), so
  pieces and holes come out the size you drew. Corners that open up get a round join; a circle stays a circle.
- **Materials:** a list of what you cut (thickness, kerf, notes), kept on this computer, with a starter list for
  plywood, MDF, acrylic, card and leather. Pick one in Settings, or open Materials… to add your own and keep notes
  (the power and speed that worked, say). The kerf you measure with a test cut goes here.
- **Rulers** in millimetres along the top and left of the bed, with the pointer marked.
- **Snapping to other shapes:** while drawing or moving, edges and middles line up with the other shapes and the
  bed when they come close — a guide line shows what you've lined up with. Hold Shift to move freely.

## v0.1 — First preview: draw, import, lay out and export for the laser · commit `ce7edde`

- **The bed:** the Bambu Lab R1's 600 × 300 mm work area to scale, with a millimetre grid. Zoom with the wheel or a
  pinch, pan with the middle button, right button, Space, or two fingers.
- **Draw:** rectangles (with rounded corners), circles, lines and **words** in five fonts (Inter, Inter Bold, Poppins,
  Poppins Bold, Lora), sized by the height of a capital letter.
- **Import** SVG and DXF drawings — from JuraCAD's Export for laser, Inkscape, or anywhere else — at true size, with
  their colours read as cut, score or engrave.
- **Cut, score or engrave:** choose what the laser does with each shape. Holes inside a shape are found for you and
  cut before the outside round them.
- **Move, turn, flip, copy, delete, hide**, nudge with the arrow keys, and **Arrange** every shape onto the bed.
- **Export for laser:** an SVG (or DXF) at true size with each colour as a layer, the way Bambu Studio's laser mode
  wants it, with a preview and a colour key. Mirror for engraving on the back.
- **Save** to a `.juracut` file and open it again; your work is also kept in the browser. Install as an app; works
  offline; light and dark.
