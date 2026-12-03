# JuraCUT

**Free, open-source, browser-based design and layout for laser cutting — made for the Bambu Lab R1 and Bambu Studio's laser mode.** Sister program to [JuraCAD](https://github.com/gm7dha/JuraCAD).

▶ **Use it:** https://gm7dha.github.io/JuraCUT/ (Chrome or Edge recommended)

JuraCUT runs entirely in your browser. Your designs never leave your computer, there's no account, and it's free.

> **Status: v0.7 preview.** Draw shapes and words, bring in SVG or DXF drawings, say what the laser does with each
> (cut, score or engrave), lay everything out on the bed and export an SVG for Bambu Studio. See the
> [roadmap](docs/DESIGN.md#roadmap).

## What you can do today

- **The bed**: the R1's 600 × 300 mm work area to scale, with a millimetre grid. Zoom with the wheel or a pinch;
  pan with the middle button, right button, Space, or two fingers.
- **Draw** rectangles (with rounded corners), circles, ovals, polygons and stars, lines and **words** in fourteen fonts
  (scripts, handwriting, bold capitals, serifs and a stencil font; script letters joined into one shape), sized by the height of a
  capital letter — straight, or bent **round a circle** for badges. Everything snaps to the millimetre (hold Shift not to).
- **Import** SVG and DXF drawings at true size — from JuraCAD's *Export for laser*, Inkscape, or anywhere else. Their
  colours are read as cut, score or engrave.
- **Cut, score or engrave**: pick what the laser does with each shape. Holes inside a shape are found for you and cut
  before the outside round them, so pieces don't move before their holes are done.
- **Move, turn, flip, copy, delete, hide** shapes; nudge with the arrow keys; **resize and turn by dragging** the
  handles round the selection; **copy and paste** (also between tabs, and SVG drawings or words from elsewhere); a
  **right-click menu**; pick or hide **every shape of one colour**; **zoom to the selection** (Shift + F); **Arrange** lays every piece out on the
  bed (a hole stays with its plate).
- **Export for laser**: an SVG (or DXF) at true size with each colour as a layer, the way Bambu Studio's laser mode
  wants it — with a preview and a colour key. Mirror for engraving on the back. **Kerf compensation** moves cut lines
  out by half your material's kerf (holes in), so pieces come out the size you drew.
- **Design library** (the same laser designs as JuraCAD): finger-joint box, sliding-lid box, living-hinge box, card
  deck box, tray with dividers, bookend, phone stand, business card holder, name tags, stencils (with bridges), rubber
  stamps, coasters, clock face, cord winders, tealight holder and lantern, spice rack, key rack, picture frame, living
  hinge, gear, ruler, jigsaw puzzle, name puzzle, dice tower and ornaments.
- **Engrave photos**: dots, black & white or greys, at true size; round, rounded or any shape, cropped, with a cut line round them.
- **Words along any shape**: round a circle, along a wave or any outline.
- **Send designs to and from JuraCAD**: JuraCAD's outlines straight onto the bed, and back as a sketch to extrude.
- **Trace pictures** (PNG, JPG…) into outlines to engrave, cut or score.
- **Pack tightly**: pieces fitted together by their real shapes to save material.
- **Trim** lines back to where they cross others.
- **Edit points**: reshape any shape by dragging its points and curve handles, adding and taking out points.
- **QR codes** for web addresses or words, to engrave on signs, tags and labels.
- **Holding tabs** on cut pieces, and **copies with different words** — a name tag for everyone on a list (or a row of
  a spreadsheet), or numbered keyrings.
- **Outline** shapes (a border round words), **combine** them (join, cut one out of another, keep the overlap) and
  **step and repeat** them in a grid or round a circle; **break apart** shapes made of separate pieces; see each
  shape's line length and area.
- **Groups**, and **Align**: line shapes up with each other, a key shape or the bed, centre them on the bed, or
  space them out evenly (with shortcuts).
- **Materials**: a list of what you cut, with thickness, kerf and your notes, kept on your computer — and a kerf and
  fit **test card** to find them.
- **Recent designs**: every design you work on is kept in the browser, so New never loses the last one.
- **Rulers** and **snapping**: edges and middles line up with other shapes and the bed as you draw or move, and points
  snap onto other shapes' corners, ends and centres. **Lock** shapes, and **measure** between any two points.
- **Save** to a `.juracut` file and open it later (or drag it onto the window). Your latest work is also kept in the
  browser. **Install it as an app** (Chrome/Edge) so it opens in its own window and works offline. Light and dark.

## In Bambu Studio

1. Laser mode › choose your material › Import the SVG. It comes in at true size.
2. Each colour is a layer, one per Bambu Suite process: red lines **Laser cutting**, blue lines **Laser line engraving** (score), black areas **Laser fill engraving**.
3. Holes are listed before the outlines round them, so set the processing order to follow the colour layers.

## How it's built

- **TypeScript + React + Vite**, state in **Zustand**. The bed is an SVG; the geometry (curves kept exact — lines,
  arcs, circles, Béziers — joined into loops, holes told from outlines, pieces laid out) is JuraCAD's laser code.
- Every change runs automated tests and a browser smoke test on GitHub Actions and, once merged to `main`, publishes
  to GitHub Pages.

See [docs/DESIGN.md](docs/DESIGN.md) for the design, decisions and roadmap.

### Developing

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests
npm run build      # production build into dist/
npm run smoke      # drives the build in headless Chromium
```

## Licence

JuraCUT is MIT licensed (see [LICENSE](LICENSE)). It ships outline data made from the Inter, Poppins and Lora fonts
(SIL Open Font License, see [src/geometry/fonts/LICENSE.md](src/geometry/fonts/LICENSE.md)), and uses
[React](https://react.dev) (MIT) and [Zustand](https://github.com/pmndrs/zustand) (MIT).
