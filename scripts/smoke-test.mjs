/**
 * Browser smoke test: serves the production build, opens it in headless
 * Chromium and does what a person would: draw a rectangle, a circle, a line
 * and some words → set what the laser does → arrange → export an SVG and a
 * DXF → import an SVG → save and open a .juracut file → undo. Fails on any
 * console error. Run after `npm run build`.
 *
 * In GitHub Actions, problems are reported as annotations. SMOKE_SCREENSHOT=1
 * also saves smoke.png beside the build.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";

const inCI = process.env.GITHUB_ACTIONS === "true";
const annotate = (level, title, message) => {
  if (inCI) console.log(`::${level} title=${title}::${String(message).replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
  else console.log(`[${level}] ${title}: ${message}`);
};

// The site's base path, as vite.config.ts builds it (CI passes BASE_PATH; default /JuraCUT/).
const wanted = process.env.BASE_PATH || "/JuraCUT/";
const basePath = `/${wanted.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/$/, "/");
const dist = process.env.SMOKE_DIST || "dist";
if (!existsSync(join(dist, "index.html"))) {
  annotate("error", "Smoke test", `No build at ${dist}/index.html — run npm run build first.`);
  process.exit(1);
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  let path = new URL(req.url, "http://x").pathname;
  if (path.startsWith(basePath)) path = path.slice(basePath.length - 1);
  if (path === "/" || path === "") path = "/index.html";
  try {
    const data = await readFile(join(dist, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((r) => server.listen(4173, "127.0.0.1", r));

/** A small PNG (black shapes on white) made here, for the Trace window: a ring and a bar. */
function testPng(w = 120, h = 80) {
  return pngOf(w, h, (x, y) => {
    const r = Math.hypot(x - 40, y - 40);
    const dark = (r < 30 && r > 18) || (x > 80 && x < 110 && y > 20 && y < 60);
    return dark ? [0, 0, 0] : [255, 255, 255];
  });
}

/** A pretend survey chart for Loch depths: a loch of three blue shades in nested ovals on cream paper, a contour line and
 * a sounding number in ink. */
function chartPng(w = 400, h = 200) {
  const shades = [[208, 228, 242], [150, 192, 228], [70, 120, 196]];
  return pngOf(w, h, (x, y) => {
    let c = [244, 237, 214];
    for (let k = 0; k < 3; k++) if (((x - 200) / (170 * (1 - k * 0.3))) ** 2 + ((y - 100) / (60 * (1 - k * 0.3))) ** 2 <= 1) c = shades[k];
    if (Math.abs(Math.hypot((x - 200) / 119, (y - 100) / 42) - 1) < 0.012) c = [25, 25, 30];
    if (x >= 150 && x < 156 && y >= 95 && y < 103) c = [20, 20, 20];
    return c;
  });
}

/** A PNG from a colour per pixel. */
function pngOf(w, h, colour) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = colour(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

let step = "starting";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

const store = (fn) => page.evaluate(fn);
const items = () => store(() => window.juracutStore.getState().history.present.items.map((i) => ({ kind: i.kind, op: i.op, name: i.name })));
const bedPoint = async (mm) => page.evaluate(([x, y]) => {
  // The bed view's transform: find it from the SVG's group.
  const g = document.querySelector(".bed-svg > g");
  const m = /matrix\(([-\d.e]+) 0 0 ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)\)/.exec(g.getAttribute("transform"));
  const r = document.querySelector(".bed-svg").getBoundingClientRect();
  return [r.left + Number(m[3]) + x * Number(m[1]), r.top + Number(m[4]) + y * Number(m[2])];
}, mm);
const drag = async (from, to) => {
  const a = await bedPoint(from);
  const b = await bedPoint(to);
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  await page.mouse.move(b[0], b[1]);
  await page.mouse.up();
};
const expect = (ok, what) => {
  if (!ok) throw new Error(`Expected ${what}`);
};

try {
  step = "open the app";
  await page.goto(`http://127.0.0.1:4173${basePath}?smoke`);
  await page.waitForSelector(".bed-svg");
  await page.waitForFunction(() => !!window.juracutStore);
  await page.evaluate(() => localStorage.clear());
  // The browser's own Save / Open windows can't be driven from a test: the ordinary download and file picker are used instead.
  await page.addInitScript(() => {
    window.showOpenFilePicker = undefined;
    window.showSaveFilePicker = undefined;
  });
  await page.reload();
  await page.waitForFunction(() => !!window.juracutStore);
  await page.waitForTimeout(200);

  step = "draw a rectangle";
  // An empty bed offers the ways to start; picking a drawing tool puts it away.
  expect((await page.locator(".start-card").count()) === 1, "an empty bed shows Start a design");
  await page.keyboard.press("r");
  expect((await page.locator(".start-card").count()) === 0, "the start card goes once a tool is picked");
  await drag([20, 20], [80, 60]);
  let list = await items();
  expect(list.length === 1 && list[0].kind === "rect", "one rectangle");

  step = "the design at a glance";
  // With nothing picked, the panel sums the design up.
  await store(() => window.juracutStore.getState().select([]));
  const glance = await page.locator(".design-overview").innerText();
  expect(/This design/i.test(glance) && /Cut\s+1 shape/.test(glance), `the panel sums up the design (${glance})`);

  step = "fold the side panel";
  // The everyday settings show; the rest start folded, open with a click, and stay open (remembered).
  await store(() => window.juracutStore.getState().select([window.juracutStore.getState().history.present.items[0].id]));
  for (const title of ["Scale, turn and flip", "Holding tabs", "Measurements", "More tools"]) {
    const head = page.locator(`.properties .panel-fold-head:has-text('${title}')`);
    expect((await head.getAttribute("aria-expanded")) === "false", `${title} starts folded`);
    await head.click();
    expect((await head.getAttribute("aria-expanded")) === "true", `${title} opens with a click`);
  }
  const keptOpen = await page.evaluate(() => JSON.parse(localStorage.getItem("juracut.panelOpen") ?? "{}"));
  expect(keptOpen.more === true && keptOpen.turn === true, `the open sections are remembered (${JSON.stringify(keptOpen)})`);

  step = "draw a circle inside it";
  await page.keyboard.press("c");
  await drag([30, 40], [35, 40]);
  list = await items();
  expect(list.length === 2 && list[1].kind === "circle", "a circle");

  step = "draw a line and score it";
  await page.keyboard.press("l");
  await drag([100, 20], [160, 20]);
  await page.click(".op-button:has-text('Score')");
  list = await items();
  expect(list[2].kind === "line" && list[2].op === "score", "a scored line");

  step = "add words";
  await page.keyboard.press("t");
  const p = await bedPoint([100, 60]);
  await page.mouse.click(p[0], p[1]);
  await page.waitForSelector(".text-box");
  await page.fill(".text-box", "JuraCUT");
  list = await items();
  expect(list[3].kind === "text" && list[3].op === "engrave", "engraved words");
  const words = await store(() => window.juracutStore.getState().history.present.items[3].text);
  expect(words === "JuraCUT", "the words typed");

  step = "select all and arrange";
  await page.click(".bed-svg", { position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+a");
  const selected = await store(() => window.juracutStore.getState().selection.length);
  expect(selected === 4, "4 selected");
  await page.click(".arrange-button");
  await page.click(".menu-choice:has-text('In rows')");

  step = "export an SVG";
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  await page.click(".check-row:has-text('Everything'), .segmented button:has-text('Everything')").catch(() => {});
  const [download] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save SVG')")]);
  const svgText = await readFile(await download.path(), "utf8");
  expect(svgText.includes('stroke="#FF0000"') && svgText.includes('stroke="#0000FF"') && !svgText.includes("#00FF00") && svgText.includes('fill="#000000"'), "the three layers in the SVG: red cut, blue score, black engrave");
  expect(svgText.includes('inkscape:label="Laser cutting"') && svgText.includes('inkscape:label="Laser line engraving"') && svgText.includes('inkscape:label="Laser fill engraving"'), "layers named as Bambu Suite's processes");
  expect(/width="[\d.]+mm"/.test(svgText), "a millimetre width");

  step = "export a DXF";
  const [dxf] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save DXF')")]);
  const dxfText = await readFile(await dxf.path(), "utf8");
  expect(dxfText.includes("\nCUT\n") && dxfText.includes("SCORE") && dxfText.includes("ENGRAVE") && !dxfText.includes("CUT_OUTER"), "DXF layers");
  await page.keyboard.press("Escape");

  step = "import the SVG back in";
  await page.evaluate(() => window.juracutStore.getState().clearSelection());
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("button:has-text('Import')")]);
  await chooser.setFiles({ name: "back.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svgText) });
  await page.waitForFunction(() => window.juracutStore.getState().history.present.items.length === 7);
  list = await items();
  expect(list.slice(4).map((i) => i.op).sort().join() === "cut,engrave,score", "cut, score and engrave shapes came back");

  step = "save a .juracut file and open it";
  // Saving asks for the file's name first (this browser has no Save window of its own here).
  await page.keyboard.press("Control+s");
  await page.waitForSelector(".modal[aria-label='Save'] input[aria-label='File name']");
  await page.fill(".modal[aria-label='Save'] input[aria-label='File name']", "Smoke test design");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.click(".modal[aria-label='Save'] button:has-text('Save')")]);
  expect(saved.suggestedFilename() === "Smoke test design.juracut", `saved under the name typed (${saved.suggestedFilename()})`);
  const savedText = await readFile(await saved.path(), "utf8");
  expect(JSON.parse(savedText).items.length === 7, "7 shapes in the saved file");
  page.once("dialog", (d) => d.accept());
  await page.click("button:has-text('New')");
  await page.waitForFunction(() => window.juracutStore.getState().history.present.items.length === 0);
  const [chooser2] = await Promise.all([page.waitForEvent("filechooser"), page.click("button:has-text('Open')")]);
  await chooser2.setFiles({ name: "Test.juracut", mimeType: "application/json", buffer: Buffer.from(savedText) });
  await page.waitForFunction(() => window.juracutStore.getState().history.present.items.length === 7);

  step = "design library: a stencil and a box";
  await page.evaluate(() => window.juracutStore.getState().newDocument());
  await page.click(".tool-button:has-text('Library')");
  await page.waitForSelector(".library-card");
  await page.click(".library-card:has-text('Stencil')");
  await page.fill("#lib-text", "HELLO");
  await page.waitForSelector(".library-preview path");
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  expect(list.length === 2 && list.some((i) => i.name === "Stencil letters"), "a stencil sheet and its letters");
  await page.click(".tool-button:has-text('Library')");
  // The search finds it too.
  await page.fill(".library-search", "finger");
  await page.click(".library-card:has-text('Finger-joint box')");
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  expect(list.length === 8, "6 box panels added");
  await page.click(".tool-button:has-text('Library')");
  await page.click(".library-card:has-text('Gear')");
  await page.waitForSelector(".library-preview path");
  await page.click("button:has-text('Back')");
  await page.waitForSelector(".library-card");
  await page.keyboard.press("Escape");
  // A bird box found by searching: 7 pieces cut, and the front's climbing lines scored; then undone.
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "bird box");
  await page.click(".library-card:has-text('Bird box')");
  await page.waitForSelector(".library-preview path");
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  const bird = list.filter((i) => i.name.startsWith("Bird box"));
  expect(bird.filter((i) => i.op === "cut").length === 7 && bird.filter((i) => i.op === "score").length === 1, `a bird box: 7 pieces and its score lines (got ${bird.length})`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  list = await items();
  expect(list.length === 8, "the bird box undone");
  // The display stand (its own section): two legs and a brace cut, the logo engraved; then undone.
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "display stand");
  await page.click(".library-card:has-text('Display stand')");
  await page.waitForSelector(".library-preview path");
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  const stand = list.filter((i) => i.name.startsWith("Stand "));
  expect(stand.filter((i) => i.op === "cut").length === 3 && stand.filter((i) => i.op === "engrave").length === 1, `a display stand: 3 pieces and the logo (got ${stand.length})`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  list = await items();
  expect(list.length === 8, "the display stand undone");

  step = "the library's Maps section is locked until the password is given";
  await page.click(".tool-button:has-text('Library')");
  await page.waitForSelector("text=This section is locked. Type the password to open it.");
  expect(!(await page.locator(".library-card:has-text('Island relief')").count()), "the locked Maps section hides its cards");
  await page.fill(".library-search", "island");
  expect(!(await page.locator(".library-card:has-text('Island relief')").count()), "searching doesn't find the locked map designs");
  await page.fill(".library-search", "");
  await page.fill("input[aria-label='Password']", "not the password");
  await page.press("input[aria-label='Password']", "Enter");
  await page.waitForSelector("text=That's not the password.");
  await page.keyboard.press("Escape");
  // Unlocked the test's way (the kept hash, never the password itself).
  await page.evaluate(() => localStorage.setItem("juracut.puzzlesUnlocked", "f77f87d35ba726ecdabafb9e391fb143f3da34e2867829bff9935bf51bcc9d49"));

  step = "island relief from the library (pretend heights, no network)";
  await page.evaluate(() => {
    const R = window.juracutRelief;
    const a = R.islands.find((i) => i.id === "arran");
    const [cx, cy] = [a.sw.e + a.width / 2, a.sw.n + a.height / 2];
    R.pretendHeights.set("arran", R.gridFrom(a.sw, a.width, a.height, 80, (e, n) => Math.max(-5, 700 * (1 - Math.hypot((e - cx) / 9000, (n - cy) / 14000)))));
    // And a pretend coastline (land on its left), with a sea loch the heights don't show.
    const ring = [];
    for (let i = 0; i <= 200; i++) {
      const t = (i / 200) * 2 * Math.PI;
      const loch = Math.abs(Math.sin((t - Math.PI) / 2)) < 0.03 ? 0.6 : 1;
      ring.push([cx + 9000 * loch * Math.cos(t), cy + 14000 * loch * Math.sin(t)]);
    }
    // And a small island off its east coast, where Holy Isle is (Arran's first "apart" point).
    const [hx, hy] = [a.only.apart[0].e, a.only.apart[0].n];
    const holy = [];
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * 2 * Math.PI;
      holy.push([hx + 700 * Math.cos(t), hy + 1600 * Math.sin(t)]);
    }
    R.pretendCoasts.set("arran", [ring, holy]);
  });
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "island");
  await page.click(".library-card:has-text('Island relief')");
  await page.waitForSelector(".relief-preview image");
  await page.waitForSelector("text=Coastline from OpenStreetMap");
  // The small island is listed with a tick box, ticked: on the board.
  await page.waitForSelector(".island-row");
  expect((await page.locator(".island-row").count()) === 1 && (await page.isChecked(".island-row input")) && /on the board/.test(await page.innerText(".island-row")), `the small island listed, ticked (got ${await page.locator(".island-choice").innerText()})`);
  await page.selectOption("select[aria-label='Pattern']", "classic");
  await page.fill("input[aria-label='Frame']", "12");
  await page.press("input[aria-label='Frame']", "Enter");
  await page.waitForSelector("input[aria-label='Name on the frame']");
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  const island = list.filter((i) => i.name.startsWith("Isle of Arran"));
  const depthPic = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "picture" && i.name.startsWith("Isle of Arran")));
  expect(island.length === 7 && island.some((i) => i.name.endsWith("scale bar") && i.op === "score") && depthPic?.mode === "greys" && depthPic?.clip?.length === 2 && island.some((i) => i.name.endsWith("jigsaw cuts")), `an island relief: picture clipped to both islands' coasts, coast, jigsaw, frame, name (got ${island.map((i) => i.name)}, ${depthPic?.clip?.length} coast loops)`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  // Unticked, the small island is left out.
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "island");
  await page.click(".library-card:has-text('Island relief')");
  await page.waitForSelector(".island-row");
  await page.click(".island-row input");
  await page.waitForFunction(() => /left out/.test(document.querySelector(".island-row")?.textContent ?? ""));
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  await page.click("button:has-text('Put on the bed')");
  const leftOut = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "picture" && i.name.startsWith("Isle of Arran")));
  expect(leftOut?.clip?.length === 1, `the small island unticked is left out (got ${leftOut?.clip?.length} coast loops)`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  // Marking only (slate): dots, the coast scored, nothing cut, no board thickness asked.
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "island");
  await page.click(".library-card:has-text('Island relief')");
  await page.waitForSelector(".island-row");
  await page.click("button[role=radio]:has-text('Mark only (slate)')");
  await page.waitForFunction(() => !document.querySelector("input[aria-label='Thickness']"));
  if (process.env.SMOKE_SHOTS_DIR) await page.screenshot({ path: `${process.env.SMOKE_SHOTS_DIR}/relief-mark.png` });
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  await page.click("button:has-text('Put on the bed')");
  const marked = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Isle of Arran")));
  expect(marked.some((i) => i.kind === "picture" && i.mode === "dots") && !marked.some((i) => i.op === "cut") && marked.find((i) => i.name.endsWith("— coast"))?.op === "score", `marked on slate: dots, the coast scored, nothing cut (got ${marked.map((i) => `${i.name}:${i.op}`)})`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "island");
  await page.click(".library-card:has-text('Island relief')");
  await page.click("button:has-text('Depth test strip')");
  list = await items();
  expect(list.filter((i) => i.name.startsWith("Depth test")).length === 8, "a depth test strip: squares, six labels and a cut line");
  await page.evaluate(() => window.juracutStore.getState().undo());
  list = await items();
  expect(list.length === 8, "the island and the strip undone");

  step = "island in slices: crossed NW–SE fins on an island-shaped base";
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "slices");
  await page.click(".library-card:has-text('Island in slices')");
  await page.waitForSelector(".slices-preview path");
  // The preview turns, zooms and moves with the mouse, as in a CAD program.
  {
    const view = () => page.getAttribute(".slices-preview", "viewBox");
    const fins = () => page.$eval(".slices-preview g path", (p) => p.getAttribute("d"));
    const box = await page.locator(".slices-preview").boundingBox();
    const [mx, my] = [box.x + box.width / 2, box.y + box.height / 2];
    const before = await fins();
    await page.mouse.move(mx, my);
    await page.mouse.down();
    await page.mouse.move(mx + 80, my + 30, { steps: 5 });
    await page.mouse.up();
    expect((await fins()) !== before, "dragging turns the preview");
    const v0 = await view();
    await page.mouse.wheel(0, -400);
    const v1 = (await view()).split(" ").map(Number);
    expect(v1[2] < Number(v0.split(" ")[2]), "scrolling zooms in");
    await page.mouse.move(mx, my);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(mx + 60, my, { steps: 4 });
    await page.mouse.up({ button: "right" });
    expect(Number((await view()).split(" ")[0]) < v1[0], "right-dragging moves it");
    await page.click("button:has-text('Fit the view')");
    expect(!(await page.$("button:has-text('Fit the view')")), "fitted again");
  }
  // The fins can be slid sideways to choose where they start.
  {
    const fins = () => page.$$eval(".slices-preview g path", (ps) => ps.map((p) => p.getAttribute("d")).join("|"));
    const before = await fins();
    await page.locator("input[aria-label='Shift the fins']").fill("1.5");
    await page.waitForFunction((b) => [...document.querySelectorAll(".slices-preview g path")].map((p) => p.getAttribute("d")).join("|") !== b, before, { timeout: 30000 });
    await page.click("button:has-text('Centre them')");
    await page.waitForFunction((b) => [...document.querySelectorAll(".slices-preview g path")].map((p) => p.getAttribute("d")).join("|") === b, before, { timeout: 30000 });
  }
  await page.click("button[role=radio]:has-text('NW–SE')");
  await page.click("label.check-row:has-text('Crossed')");
  // Saved as a preset, changed, then put back from it.
  await page.click(".preset-bar button:has-text('Save…')");
  await page.fill("input[aria-label='Preset name']", "Smoke crossed");
  await page.press("input[aria-label='Preset name']", "Enter");
  await page.click("button[role=radio]:has-text('W–E')");
  await page.click("label.check-row:has-text('Crossed')");
  await page.selectOption("select[aria-label=Presets]", "Smoke crossed");
  expect(
    (await page.getAttribute("button[role=radio]:has-text('NW–SE')", "aria-checked")) === "true" && (await page.isChecked("label.check-row:has-text('Crossed') input")),
    "a preset puts the settings back",
  );
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  const fins = list.filter((i) => / — fin [AB]?\d+[a-z]?$/.test(i.name));
  expect(fins.length > 30 && fins.some((i) => / — fin B\d/.test(i.name)) && list.some((i) => i.name.endsWith("— slots")) && list.some((i) => i.name.endsWith("— base")), `two crossed sets of fins and a slotted base (got ${fins.length} fins)`);
  await page.evaluate(() => window.juracutStore.getState().undo());
  list = await items();
  expect(list.length === 8, "the slices undone");

  step = "island in slices: numbered fins with a build guide instead of numbers on the base";
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "slices");
  await page.click(".library-card:has-text('Island in slices')");
  await page.waitForSelector(".slices-preview path");
  await page.click("button[role=radio]:has-text('Numbers')");
  await page.waitForSelector("label.check-row:has-text('use a build guide instead')");
  await page.click("label.check-row:has-text('use a build guide instead')");
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  const [guideFile] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Save build guide')")]);
  const guideBytes = readFileSync(await guideFile.path());
  expect(guideFile.suggestedFilename().endsWith("build guide.png") && guideBytes.subarray(1, 4).toString() === "PNG" && guideBytes.length > 5000, `a build guide picture (got ${guideFile.suggestedFilename()}, ${guideBytes.length} bytes)`);
  if (process.env.SMOKE_SHOTS_DIR) writeFileSync(`${process.env.SMOKE_SHOTS_DIR}/guide.png`, guideBytes);
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  expect(!list.some((i) => / — number /.test(i.name)) && list.some((i) => / — fin \d+ number$/.test(i.name)), "numbers on the fins, none on the base");
  await page.evaluate(() => window.juracutStore.getState().undo());

  step = "contour etch: coast, contours, a pretend map's roads, paths and names, one road picked off";
  await page.evaluate(() => {
    const R = window.juracutRelief;
    const a = R.islands.find((i) => i.id === "arran");
    const [cx, cy] = [a.sw.e + a.width / 2, a.sw.n + a.height / 2];
    R.pretendMaps.set("smoke", {
      nodes: 1,
      lines: [
        { id: "w1", kind: "primary", ref: "A841", pts: Array.from({ length: 60 }, (_, i) => [cx + 8000 * Math.cos((i / 59) * 2 * Math.PI), cy + 12500 * Math.sin((i / 59) * 2 * Math.PI)]) },
        { id: "w2", kind: "minor", name: "The String", pts: [[cx - 8000, cy - 2000], [cx, cy - 1500], [cx + 8000, cy - 3000]] },
        { id: "w3", kind: "path", hike: true, pts: [[cx + 6000, cy - 1000], [cx + 2000, cy + 2000], [cx, cy]] },
      ],
      areas: [{ id: "w10", kind: "water", water: "loch", name: "Loch Tanna", rings: [[[cx - 4000, cy + 500], [cx - 2500, cy + 500], [cx - 2500, cy + 2000], [cx - 4000, cy + 2000]]] }],
      points: [
        { kind: "peak", name: "Goat Fell", ele: 874, at: [cx, cy] },
        { kind: "place", place: "town", name: "Brodick", at: [cx + 7000, cy] },
      ],
    });
  });
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "contour etch");
  await page.click(".library-card:has-text('Contour etch')");
  await page.waitForSelector(".etch-preview path");
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  // The minor road picked off in the preview (its click target), then counted.
  // The preview is drawn again whenever a choice changes (and as the pretend map comes in), so each click or drag is tried
  // again — only while its count hasn't shown — in case it landed on a drawing about to be replaced.
  const untilShown = async (text, act) => {
    for (let k = 0; k < 4; k++) {
      if (await page.locator(`text=${text}`).count()) return;
      await act();
      try {
        await page.waitForSelector(`text=${text}`, { timeout: 8000 });
        return;
      } catch {}
    }
    await page.waitForSelector(`text=${text}`, { timeout: 5000 });
  };
  const middleOf = async (title) => {
    const r = await page.locator(`.etch-preview path:has(title:text-matches('${title}'))`).first().boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  await untilShown("1 picked off by hand", () => page.locator(".etch-preview path:has(title:text-matches('The String'))").first().dispatchEvent("click"));
  // A name clicked off: greyed in the preview, not put on the bed.
  await untilShown("2 picked off by hand", async () => {
    const [x, y] = await middleOf("Brodick");
    await page.mouse.click(x, y);
  });
  // A name dragged to a new place (once the hidden one has settled as greyed).
  await page.waitForSelector(".etch-preview path:has(title:text-matches('Brodick.*put it back'))", { state: "attached" });
  await untilShown("1 name moved by hand", async () => {
    const [x, y] = await middleOf("Goat Fell");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y + 10, { steps: 5 });
    await page.mouse.move(x + 40, y + 25, { steps: 5 });
    await page.mouse.up();
  });
  // The ready-made Scotland preset is offered (not loaded: it would fetch real heights).
  expect((await page.locator("select[aria-label='Presets'] option", { hasText: "Scotland — the 282 Munros" }).count()) === 1, "the ready-made Scotland Munros preset is offered");
  // Anodised aluminium is the usual material; a colour picked for the preview.
  expect((await page.inputValue("select[aria-label='Material']")) === "aluminium", "contour etches start on anodised aluminium");
  await page.click(".anodised-swatch[aria-label='Blue']");
  await page.waitForSelector(".anodised-swatch[aria-label='Blue'][aria-checked='true']");
  // A picture of the etch as a JPG (the least detail, to be quick).
  await page.selectOption("select[aria-label='Picture detail']", "5");
  const [etchJpg] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Save as picture (JPG)')")]);
  const jpgBytes = await readFile(await etchJpg.path());
  expect(etchJpg.suggestedFilename().endsWith(".jpg") && jpgBytes[0] === 0xff && jpgBytes[1] === 0xd8 && jpgBytes.length > 5000, "the contour etch is saved as a JPG picture");
  // Filled summit triangles (engraved).
  await page.selectOption("select[aria-label='Triangles']", "filled");
  await page.waitForSelector("text=Gap where they overlap");
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled);
  await page.click("button:has-text('Put on the bed')");
  list = await items();
  expect(list.some((i) => i.name === "Isle of Arran — summits (filled)" && i.op === "engrave"), "the summit triangles filled in, engraved");
  for (const want of ["coast", "contours", "thick contours", "roads", "paths", "lochs and reservoirs", "frame", "Goat Fell 874", "Loch Tanna"])
    expect(list.some((i) => i.name === `Isle of Arran — ${want}`), `the etch has its ${want}`);
  expect(!list.some((i) => i.name === "Isle of Arran — Brodick"), "the hidden name isn't on the bed");
  expect(list.some((i) => / — height \d+ m$/.test(i.name)), "heights along the thick contours");
  {
    const roads = await page.evaluate(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "Isle of Arran — roads"));
    // The coast road (A road: 2 lines side by side, in one or more pieces) is there; the picked-off minor road isn't.
    expect(roads.outlines.length >= 2 && roads.outlines.length % 2 === 0, `only the A road's double lines (got ${roads.outlines.length})`);
  }
  await page.evaluate(() => window.juracutStore.getState().undo());

  step = "group, line up and space out";
  await page.evaluate(() => {
    const s = window.juracutStore.getState();
    const ids = s.history.present.items.filter((i) => i.name.startsWith("Box")).map((i) => i.id);
    s.select(ids);
  });
  await page.click(".tool-button:has-text('Group')");
  const groupCount = await store(() => new Set(window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Box")).map((i) => i.group)).size);
  expect(groupCount === 1, "the box panels in one group");
  await page.click(".tool-button:has-text('Ungroup')");
  await page.click("button[aria-label='Line up left edges']");
  const lefts = await store(() => {
    const st = window.juracutStore.getState();
    return st.history.present.items.filter((i) => st.selection.includes(i.id)).length;
  });
  expect(lefts === 6, "six panels still selected after lining up");
  await page.click("button:has-text('Column')");
  // The toolbar's Align menu: line up against the key shape (the first one picked stays put), then centre on the bed.
  const keyBefore = await store(() => {
    const st = window.juracutStore.getState();
    return JSON.stringify(st.history.present.items.find((i) => i.id === st.selection[0]));
  });
  await page.click(".align-button");
  await page.click(".align-menu button[role='radio']:has-text('Key shape')");
  await page.click(".align-menu button[aria-label='Line up right edges']");
  const keyAfter = await store(() => {
    const st = window.juracutStore.getState();
    return JSON.stringify(st.history.present.items.find((i) => i.id === st.selection[0]));
  });
  expect(keyBefore === keyAfter, "the key shape stays put when the others line up with it");
  await page.keyboard.press("Escape");
  await page.mouse.move(5, 5);
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("Alt+KeyC");
  const centred = await store(() => {
    const st = window.juracutStore.getState();
    const boxes = st.history.present.items.filter((i) => st.selection.includes(i.id)).map((i) => window.juracutBox(i));
    const x0 = Math.min(...boxes.map((b) => b[0]));
    const x1 = Math.max(...boxes.map((b) => b[2]));
    return Math.abs((x0 + x1) / 2 - st.history.present.bed[0] / 2) < 1e-6;
  });
  expect(centred, "Alt+C centres the selection on the bed");
  await page.evaluate(() => window.juracutStore.getState().setAlignAgainst("each"));
  await page.click(".arrange-button");
  await page.click(".menu-choice:has-text('In rows')");

  step = "loch depths from a chart";
  await page.click(".tool-button:has-text('Library')");
  await page.fill(".library-search", "loch depths");
  await page.click(".library-card:has-text('Loch depths')");
  await page.setInputFiles(".modal input[type=file]", { name: "Loch Smoke (Vol. 9, Plate 1).png", mimeType: "image/png", buffer: chartPng() });
  await page.waitForSelector(".loch-preview svg image");
  {
    const r = await page.locator(".loch-preview svg").boundingBox();
    // The chart fills the preview's width (400 × 200 px): a box from (10, 20) to (390, 180) on it.
    const k = r.width / 400;
    const top = r.y + (r.height - 200 * k) / 2;
    await page.mouse.move(r.x + 10 * k, top + 20 * k);
    await page.mouse.down();
    await page.mouse.move(r.x + 200 * k, top + 100 * k);
    await page.mouse.move(r.x + 390 * k, top + 180 * k);
    await page.mouse.up();
  }
  await page.waitForFunction(() => document.querySelectorAll(".loch-tints li").length === 3, null, { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector(".modal .primary-button")?.disabled, null, { timeout: 30000 });
  const lochName = await page.inputValue(".modal input[type=text]");
  expect(lochName === "Loch Smoke", `the loch's name taken from the file (got ${lochName})`);
  await page.click(".modal button:has-text('Put on the bed')");
  const loch = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Loch Smoke")).map((i) => ({ name: i.name, op: i.op, n: i.outlines?.length })));
  expect(
    loch.length === 3 && loch[0].op === "score" && loch[0].n === 1 && loch[1].op === "score" && loch[1].n === 2 && loch[2].op === "engrave",
    `the shore, two depth contours and the name on the bed (got ${JSON.stringify(loch)})`,
  );
  await page.keyboard.press("Control+z");

  step = "trace a picture";
  const [pic] = await Promise.all([page.waitForEvent("filechooser"), page.click("button:has-text('Import')")]);
  await pic.setFiles({ name: "logo.png", mimeType: "image/png", buffer: testPng() });
  await page.waitForSelector(".trace-preview path");
  await page.waitForFunction(() => (document.querySelector(".trace-preview path")?.getAttribute("d") ?? "").length > 20);
  await page.click(".modal button:has-text('Put on the bed')");
  const traced = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "logo"));
  expect(traced && traced.kind === "shape" && traced.op === "engrave" && traced.outlines.length === 3, "the ring (outside and hole) and the bar traced");

  step = "engrave a photo";
  const [pic2] = await Promise.all([page.waitForEvent("filechooser"), page.click("button:has-text('Import')")]);
  await pic2.setFiles({ name: "photo.png", mimeType: "image/png", buffer: testPng() });
  await page.click(".library-tabs button:has-text('Engrave as a photo')");
  await page.waitForSelector("img.photo-preview");
  await page.click(".modal button:has-text('Put on the bed')");
  await page.waitForFunction(() => window.juracutStore.getState().history.present.items.some((i) => i.kind === "picture"));
  const photo = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "picture"));
  expect(photo.op === "engrave" && photo.mode === "dots" && photo.src.startsWith("data:image/jpeg"), "a photo to engrave as dots");
  await page.waitForSelector(".bed-svg .picture image");
  await page.evaluate((id) => window.juracutStore.getState().select([id]), photo.id);
  await page.click(".primary-button:has-text('Export for laser')");
  await page.click(".segmented button:has-text('Selected')");
  await page.waitForSelector(".export-preview svg image");
  const [photoSvg] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save SVG')")]);
  const photoText = await readFile(await photoSvg.path(), "utf8");
  expect(photoText.includes("<image ") && photoText.includes("data:image/png;base64,"), "the photo inside the SVG");
  const [photoPng] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('as PNG')")]);
  const pngBytes = await readFile(await photoPng.path());
  expect(pngBytes.subarray(1, 4).toString() === "PNG" && pngBytes.includes(Buffer.from("pHYs")), "a PNG with its size in dots per mm");
  await page.keyboard.press("Escape");
  // Its setting in the side panel: Black and white.
  await page.evaluate((id) => window.juracutStore.getState().select([id]), photo.id);
  await page.click(".properties .segmented button:has-text('Black & white')");
  expect((await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "picture").mode)) === "black", "the photo's style changed");

  step = "pack tightly";
  await page.click(".arrange-button");
  await page.click(".menu-choice:has-text('Pack tightly')");
  const outside = await store(() => {
    const s = window.juracutStore.getState();
    return s.history.present.items.length;
  });
  expect(outside > 0, "shapes still there after packing");

  step = "the link with JuraCAD";
  // A pretend JuraCAD tab on the same site's channel: it finds JuraCUT's tab, sends it a design, and answers
  // what JuraCUT sends back.
  await page.evaluate(() => {
    const cad = { inbox: [], cutTab: null, channel: new BroadcastChannel("jura-link.v1") };
    window.fakeJuraCAD = cad;
    cad.channel.onmessage = (e) => {
      const m = e.data;
      cad.inbox.push(m);
      if (m.type === "here" && m.app === "juracut") cad.cutTab = m.tab;
      if (m.type === "who") cad.channel.postMessage({ type: "here", app: "juracad", tab: "cad-tab" });
      if (m.type === "parcel" && m.tab === "cad-tab") cad.channel.postMessage({ type: "got", tab: "cad-tab", id: m.parcel.id, ok: true, message: "It's a new sketch in JuraCAD." });
    };
    cad.channel.postMessage({ type: "who", from: "juracad", tab: "cad-tab" });
  });
  await page.waitForFunction(() => window.fakeJuraCAD.cutTab);
  const beforeLink = await store(() => window.juracutStore.getState().history.present.items.length);
  await page.evaluate(() => {
    const cad = window.fakeJuraCAD;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="30mm" viewBox="0 0 40 30"><g id="cut-outer"><path d="M0 0H40V30H0Z" fill="none" stroke="#ff0000"/></g><g id="cut-inner"><circle cx="20" cy="15" r="4" fill="none" stroke="#0000ff"/></g></svg>';
    cad.channel.postMessage({ type: "parcel", tab: cad.cutTab, parcel: { id: "from-cad-1", from: "juracad", to: "juracut", name: "Bracket", kind: "svg", content: svg } });
  });
  await page.waitForFunction(() => window.fakeJuraCAD.inbox.some((m) => m.type === "got" && m.id === "from-cad-1"));
  const got = await store(() => window.fakeJuraCAD.inbox.find((m) => m.type === "got"));
  const linked = await store(() => {
    const st = window.juracutStore.getState();
    return st.history.present.items.filter((i) => st.selection.includes(i.id)).map((i) => i.name);
  });
  expect(got.ok && linked.length === 1 && linked[0] === "Bracket", `JuraCAD's design is on the bed (${JSON.stringify(got)} ${JSON.stringify(linked)})`);
  expect((await store(() => window.juracutStore.getState().history.present.items.length)) === beforeLink + 1, "one shape came in");
  // And back: Export › Send to JuraCAD goes to the open JuraCAD tab, as a DXF.
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  await page.click(".modal button:has-text('Send to JuraCAD')");
  await page.waitForFunction(() => window.fakeJuraCAD.inbox.some((m) => m.type === "parcel" && m.parcel.to === "juracad"));
  const parcel = await store(() => window.fakeJuraCAD.inbox.find((m) => m.type === "parcel" && m.parcel.to === "juracad").parcel);
  expect(parcel.kind === "dxf" && parcel.content.includes("ENTITIES") && parcel.from === "juracut", "a DXF went to JuraCAD");
  await page.waitForSelector(".toast:has-text('Sent to JuraCAD')");
  // Sent: the Export window closes by itself.
  await page.waitForSelector(".modal", { state: "detached" });
  await page.evaluate(() => window.fakeJuraCAD.channel.close());

  step = "resize and turn with the handles";
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "h1", name: "Handle test", op: "cut", kind: "rect", x: 100, y: 100, w: 40, h: 20, radius: 0, angle: 0 }], { select: true });
    s.setTool("select");
  });
  const rectOf = () => store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "h1"));
  // The top-right corner dragged 20 mm right and 10 up: 60 × 30, the bottom-left corner stays put.
  await drag([140, 120], [160, 130]);
  let r = await rectOf();
  expect(r.kind === "rect" && Math.abs(r.w - 60) < 0.01 && Math.abs(r.h - 30) < 0.01 && Math.abs(r.x - 100) < 0.01 && Math.abs(r.y - 100) < 0.01, `the corner handle made it 60 × 30 (got ${r.w} × ${r.h} at ${r.x}, ${r.y})`);
  // The right-hand edge with Shift: proportions kept, 90 × 45.
  const e1 = await bedPoint([160, 115]);
  const e2 = await bedPoint([190, 115]);
  await page.mouse.move(e1[0], e1[1]);
  await page.mouse.down();
  await page.keyboard.down("Shift");
  await page.mouse.move((e1[0] + e2[0]) / 2, e1[1]);
  await page.mouse.move(e2[0], e2[1]);
  await page.mouse.up();
  await page.keyboard.up("Shift");
  r = await rectOf();
  expect(Math.abs(r.w - 90) < 0.01 && Math.abs(r.h - 45) < 0.01, `Shift kept the proportions (got ${r.w} × ${r.h})`);
  // One undo step per drag.
  await page.keyboard.press("Control+z");
  r = await rectOf();
  expect(Math.abs(r.w - 60) < 0.01, "undo took back one resize");
  // The turning handle: from above the middle round to the left = a quarter turn.
  const top = await bedPoint([130, 130]);
  const centre = await bedPoint([130, 115]);
  const above = [top[0], top[1] - 26];
  await page.mouse.move(above[0], above[1]);
  await page.mouse.down();
  await page.mouse.move(centre[0] - 40, centre[1] - 40);
  await page.mouse.move(centre[0] - 80, centre[1] + 1);
  await page.mouse.up();
  r = await rectOf();
  expect(r.kind === "rect" && Math.abs(Math.abs(r.angle) - 90) < 0.01, `the turning handle gave a quarter turn (got ${r.angle}°)`);

  step = "copy and paste, the right-click menu";
  const count = () => store(() => window.juracutStore.getState().history.present.items.length);
  const n0 = await count();
  await store(() => window.juracutStore.getState().select(["h1"]));
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  expect((await count()) === n0 + 1, "Ctrl+V pasted a copy");
  const pasted = await store(() => {
    const s = window.juracutStore.getState();
    return s.history.present.items.find((i) => i.id === s.selection[0]);
  });
  expect(pasted.id !== "h1" && pasted.name === "Handle test", "the copy is selected, with its own id");
  // Right-click on it: the menu, then Delete.
  const pc = await bedPoint([pasted.x + pasted.w / 2, pasted.y + pasted.h / 2]);
  await page.mouse.click(pc[0], pc[1], { button: "right" });
  await page.waitForSelector(".bed-menu");
  await page.click(".bed-menu button:has-text('Delete')");
  expect((await count()) === n0, "the menu's Delete took the copy away");
  expect(!(await page.$(".bed-menu")), "the menu closed");

  step = "select and hide by colour, zoom to selection";
  await store(() => window.juracutStore.getState().addItems([{ id: "sc1", name: "Fold", op: "score", kind: "line", x1: 20, y1: 150, x2: 80, y2: 150 }]));
  await page.click(".op-chip button[title='Select every score shape']");
  const scored = await store(() => {
    const s = window.juracutStore.getState();
    const all = s.history.present.items;
    return { picked: s.selection.length, all: all.filter((i) => i.op === "score" && !i.hidden).length, onlyScore: s.selection.every((id) => all.find((i) => i.id === id).op === "score") };
  });
  expect(scored.picked > 0 && scored.picked === scored.all && scored.onlyScore, "the chip selected every scored shape");
  const zoomBefore = await page.evaluate(() => document.querySelector(".bed-svg > g").getAttribute("transform"));
  await page.keyboard.press("Shift+F");
  await page.waitForTimeout(100);
  expect((await page.evaluate(() => document.querySelector(".bed-svg > g").getAttribute("transform"))) !== zoomBefore, "Shift+F zoomed to the selection");
  await page.keyboard.press("f");
  await page.click(".op-chip button[aria-label='Hide score shapes']");
  expect(await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.op === "score").every((i) => i.hidden)), "the eye hid every scored shape");
  await page.click(".op-chip button[aria-label='Show score shapes']");
  expect(await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.op === "score").every((i) => !i.hidden)), "and showed them again");
  await store(() => window.juracutStore.getState().clearSelection());

  step = "outline, combine, step and repeat, words round a circle";
  const shapesNow = () => store(() => window.juracutStore.getState().history.present.items);
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([
      { id: "m1", name: "Plate", op: "cut", kind: "rect", x: 300, y: 20, w: 60, h: 40, radius: 0, angle: 0 },
      { id: "m2", name: "Hole", op: "cut", kind: "circle", cx: 330, cy: 40, r: 8 },
    ]);
    s.select(["m1", "m2"]);
  });
  // Combine › Cut out: one shape, the hole in it.
  await page.click(".make-more button:has-text('Cut out')");
  let all = await shapesNow();
  const cut = all.find((i) => i.name === "Cut-out shape");
  expect(cut && cut.kind === "shape" && cut.outlines.length === 2 && !all.some((i) => i.id === "m1" || i.id === "m2"), "the circle was cut out of the plate");
  // An outline 3 mm out: a new cut shape round it, 66 × 46.
  await page.click(".make-more button:has-text('Offset…')");
  {
    const w = page.locator(".modal[aria-label='Offset']");
    await w.locator("button[role='radio']:has-text('Out')").click();
    await w.locator("input[aria-label='Offset distance']").fill("3");
    await w.locator("input[aria-label='How many outlines']").fill("1");
    await w.locator("button:has-text('Add outline')").click();
  }
  all = await shapesNow();
  const outline = all.find((i) => i.name === "Outline");
  const ob = await store(() => {
    const s = window.juracutStore.getState();
    const it = s.history.present.items.find((i) => i.name === "Outline");
    let x0 = Infinity, x1 = -Infinity;
    for (const o of it.outlines) for (const g of o.segments) for (const p of [g.from, g.to]) if (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
    return x1 - x0;
  });
  expect(outline && Math.abs(ob - 66) < 0.05, `the outline is 3 mm out (${ob} across)`);
  // Step and repeat: 3 × 2 of the outline = 5 copies.
  const before5 = all.length;
  await page.click(".make-more button:has-text('Make 5 copies')");
  expect((await shapesNow()).length === before5 + 5, "step and repeat made 5 copies");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect((await shapesNow()).some((i) => i.id === "m1"), "undo put the plate and hole back");
  await store(() => {
    const s = window.juracutStore.getState();
    s.select(["m1", "m2"]);
    s.deleteSelected();
  });
  // Words bent over the top of a circle.
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "cw", name: "Round", op: "engrave", kind: "text", text: "ROUND WE GO", x: 400, y: 150, size: 6, font: "inter-bold", align: "left", angle: 0 }], { select: true });
  });
  await page.click("[aria-label='Round a circle'] button:has-text('Over the top')");
  const bent = (await shapesNow()).find((i) => i.id === "cw");
  expect(bent.curve > 0 && bent.align === "centre", "the words are bent over the top of a circle");
  await store(() => window.juracutStore.getState().deleteSelected());

  step = "polygon and star, break apart, round repeat, the toolbar fits";
  expect(await page.evaluate(() => {
    const t = document.querySelector(".toolbar");
    return t.scrollWidth <= t.clientWidth + 1;
  }), "every toolbar button fits at 1280 px");
  expect(await page.evaluate(() => {
    const t = document.querySelector(".modify-bar");
    return t.scrollWidth <= t.clientWidth + 1;
  }), "every Modify button fits at 1280 px");
  await store(() => window.juracutStore.getState().clearSelection());
  await page.keyboard.press("p");
  await drag([450, 150], [450, 170]);
  let poly = await store(() => {
    const s = window.juracutStore.getState();
    return s.history.present.items.find((i) => i.id === s.selection[0]);
  });
  expect(poly && poly.kind === "polygon" && Math.abs(poly.r - 20) < 0.01 && poly.angle === 90, "the Polygon tool drew one 40 mm across, a corner at the top");
  await page.click("[aria-label='Polygon or star'] button:has-text('Star')");
  await page.keyboard.press("v");
  poly = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "polygon"));
  expect(poly.star > 0, "it's a star now");
  await page.click("[aria-label='Copies in a grid or round a circle'] button:has-text('Round a circle')");
  const n15 = (await shapesNow()).length;
  await page.click(".make-more button:has-text('copies round a circle')");
  expect((await shapesNow()).length === n15 + 7, "8 round a circle = 7 copies");
  await page.keyboard.press("Control+z");
  await page.click("[aria-label='Copies in a grid or round a circle'] button:has-text('In a grid')");
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "ba", name: "Letters", op: "engrave", kind: "text", text: "OK", x: 450, y: 60, size: 10, font: "inter-bold", align: "left", angle: 0 }], { select: true });
  });
  await page.click(".make-more button:has-text('Break apart')");
  const letters = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Letters ")));
  expect(letters.length === 2 && letters.every((i) => i.kind === "shape"), "the words broke apart into two letters");
  await store(() => {
    const s = window.juracutStore.getState();
    s.select(s.history.present.items.filter((i) => i.name.startsWith("Letters ") || i.kind === "polygon").map((i) => i.id));
    s.deleteSelected();
  });

  step = "holding tabs and copies with different words";
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([
      { id: "nt", name: "Tag", op: "cut", kind: "rect", x: 400, y: 200, w: 50, h: 20, radius: 3, angle: 0 },
      { id: "nw", name: "Name", op: "engrave", kind: "text", text: "Name", x: 425, y: 207, size: 6, font: "inter-bold", align: "centre", angle: 0 },
    ]);
    s.select(["nt", "nw"]);
  });
  await page.fill("label:has-text('Tabs on each outline') input", "3");
  await page.keyboard.press("Enter");
  expect(await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "nt").tabs === 3), "the tag has 3 holding tabs");
  await page.fill("textarea[aria-label='Names, one per line']", "Amy\nBen\nCharlotte");
  const before16 = (await shapesNow()).length;
  await page.click(".make-more button:has-text('Make 2 named copies')");
  all = await shapesNow();
  expect(all.length === before16 + 4, "two more tags, each with its name");
  expect(["Amy", "Ben", "Charlotte"].every((n) => all.some((i) => i.kind === "text" && i.text === n)), "each name is on a tag");
  expect(all.filter((i) => i.name === "Tag").every((i) => i.tabs === 3), "the copies keep their tabs");
  await store(() => {
    const s = window.juracutStore.getState();
    s.select(s.history.present.items.filter((i) => i.name === "Tag" || i.name === "Name").map((i) => i.id));
    s.deleteSelected();
  });

  step = "a QR code: placed with its tool, typed in, exported and drawn right";
  await store(() => {
    const s = window.juracutStore.getState();
    s.clearSelection();
  });
  await page.keyboard.press("q");
  const qp = await bedPoint([500, 180]);
  await page.mouse.click(qp[0], qp[1]);
  await page.fill("textarea[aria-label='What the QR code holds']", "https://gm7dha.github.io/JuraCUT/");
  const qr = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "qr"));
  expect(qr && qr.text === "https://gm7dha.github.io/JuraCUT/" && qr.op === "engrave", "the QR code holds the address typed");
  expect((await page.textContent(".properties")).includes("29 × 29 squares"), "the panel says how many squares");
  // Exported alone and drawn on a canvas: dark in the middle of each of its three corner squares, light in their rings.
  const hid = await store(() => {
    const s = window.juracutStore.getState();
    const ids = s.history.present.items.filter((i) => i.kind !== "qr" && !i.hidden).map((i) => i.id);
    for (const id of ids) s.updateItem(id, (it) => ({ ...it, hidden: true }));
    return ids;
  });
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  const [qrDl] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save SVG')")]);
  const qrText = await readFile(await qrDl.path(), "utf8");
  await page.keyboard.press("Escape");
  const finders = await page.evaluate(async (svg) => {
    const img = new Image();
    img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 290;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 290, 290);
    g.drawImage(img, 0, 0, 290, 290);
    // 29 squares of 10 px: each corner square's middle (3.5 squares in) and its light ring (1.5 squares in).
    const dark = (x, y) => g.getImageData(x, y, 1, 1).data[0] < 128;
    const at = (sx, sy) => [dark(sx * 10 + 35, sy * 10 + 35), !dark(sx * 10 + 15, sy * 10 + 15)];
    return [at(0, 0), at(22, 0), at(0, 22)];
  }, qrText);
  expect(finders.every(([d, l]) => d && l), `the exported code has its three corner squares (${JSON.stringify(finders)})`);
  await page.evaluate((ids) => {
    const s = window.juracutStore.getState();
    for (const id of ids) s.updateItem(id, (it) => ({ ...it, hidden: false }));
    s.select(s.history.present.items.filter((i) => i.kind === "qr").map((i) => i.id));
    s.deleteSelected();
  }, hid);

  step = "editing points: double-click, drag a corner, add and take out points";
  await store(() => {
    const s = window.juracutStore.getState();
    s.clearSelection();
    s.setTool("select");
    s.addItems([{ id: "ep", name: "Reshape", op: "cut", kind: "rect", x: 300, y: 200, w: 40, h: 30, radius: 0, angle: 0 }]);
  });
  const epMid = await bedPoint([300, 215]);
  await page.mouse.dblclick(epMid[0], epMid[1]);
  let ep = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "ep"));
  expect(ep.kind === "shape" && (await store(() => window.juracutStore.getState().pointsOf)) === "ep", "a double-click starts editing its points");
  await page.keyboard.down("Shift");
  await drag([340, 230], [350, 240]);
  await page.keyboard.up("Shift");
  ep = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "ep"));
  expect(ep.outlines[0].segments.some((g) => Math.abs(g.from[0] - 350) < 0.2 && Math.abs(g.from[1] - 240) < 0.2), "the top-right corner was dragged out");
  // A point added half-way along the bottom, then taken out with Delete.
  const bottom = await bedPoint([320, 200]);
  await page.mouse.dblclick(bottom[0], bottom[1]);
  ep = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "ep"));
  expect(ep.outlines[0].segments.length === 5, "a double-click on a line added a point");
  await page.keyboard.press("Delete");
  ep = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "ep"));
  expect(ep && ep.outlines[0].segments.length === 4, "Delete took the point out, not the shape");
  await page.keyboard.press("Escape");
  expect((await store(() => window.juracutStore.getState().pointsOf)) === null, "Esc finished editing");
  await store(() => {
    const s = window.juracutStore.getState();
    s.select(["ep"]);
    s.deleteSelected();
  });

  step = "snapping to corners, locking, measuring";
  await store(() => {
    const s = window.juracutStore.getState();
    // A fresh design, so nothing left from earlier steps is near enough to snap to.
    s.newDocument();
    s.setTool("select");
    s.addItems([
      { id: "sa", name: "Base", op: "cut", kind: "rect", x: 500, y: 200, w: 40, h: 40, radius: 0, angle: 0 },
      { id: "sb", name: "Mover", op: "cut", kind: "rect", x: 560, y: 200, w: 20, h: 20, radius: 0, angle: 0 },
    ], { select: false });
  });
  // Drag the small square's bottom-left corner near the big one's top-right: it lands exactly on it.
  await drag([565, 205], [545.6, 244.6]);
  const mover = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "sb"));
  expect(Math.abs(mover.x - 540) < 1e-9 && Math.abs(mover.y - 240) < 1e-9, `the corner snapped onto the other's corner (at ${mover.x}, ${mover.y})`);
  // Locked: a click on it picks nothing, and a drag doesn't move it.
  await store(() => window.juracutStore.getState().updateItem("sa", (it) => ({ ...it, locked: true })));
  await store(() => window.juracutStore.getState().clearSelection());
  await drag([510, 210], [530, 220]);
  const base = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "sa"));
  expect(base.x === 500 && base.y === 200, "the locked shape didn't move");
  // Measure corner to corner across the 40 × 40 square: 56.6 mm at 45°.
  await page.keyboard.press("m");
  await drag([500.3, 200.2], [539.8, 239.7]);
  const said = await page.textContent(".bed-readout");
  expect(said.includes("56.6 mm (across 40, up 40) at 45°"), `the measurement says 56.6 mm at 45° (${said})`);
  await page.keyboard.press("v");
  await store(() => {
    const s = window.juracutStore.getState();
    s.updateItem("sa", (it) => ({ ...it, locked: false }));
    s.select(["sa", "sb"]);
    s.deleteSelected();
  });

  step = "a script font joins its letters";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.addItems([{ id: "sw", name: "Words", op: "engrave", kind: "text", text: "Wedding", x: 50, y: 150, size: 20, font: "inter-regular", align: "left", angle: 0 }]);
  });
  await page.selectOption(".properties select:near(:text('Font'))", "great-vibes");
  const sw = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "sw"));
  expect(sw.font === "great-vibes" && sw.weld === true, "picking a script font joins its letters");
  expect(await page.isChecked(".properties label:has-text('Join the letters') input"), "the Join box is ticked");

  step = "words along a circle, a round photo with a cut line round it";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.addItems([
      { id: "pc", name: "Ring", op: "score", kind: "circle", cx: 150, cy: 150, r: 40 },
      { id: "pt", name: "Words", op: "engrave", kind: "text", text: "ROUND THE TOP", x: 10, y: 10, size: 6, font: "inter-bold", align: "left", angle: 0 },
    ]);
    s.select(["pc", "pt"]);
  });
  await page.click(".make-more button:has-text('Put the words along the shape')");
  const onPath = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "pt"));
  expect(onPath.path && onPath.align === "centre", "the words follow the circle");
  expect((await page.textContent(".properties")).includes("Along a path"), "the panel shows the path settings");
  await page.evaluate((src) => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "pp", name: "Photo", op: "engrave", kind: "picture", src, cx: 300, cy: 150, w: 60, h: 60, turns: 0, flip: false, mode: "dots", brightness: 0, contrast: 0, invert: false, dpm: 10 }]);
  }, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAADqUlEQVR4nJXX4WfUARzH8R+NRqOjo9FoNBodjY5Go9Ho6Gg0Go1Go9FoNDoaOxodHR0dHY1Go6PR0ehodDQ6OjoaHR2NjkZHR6Ojo/6C14N9Hr+fvB59fYN/WH9//8DAwODgYCQSGRoaikajw8PDIyMj6qenp2dmZmZnZ+fm5ubn5xcWFhKJxOLiovrV1dW1tbV8Pr++vl4oFDY2NorF4ubmpvqdnZ1Go7G7u9tsNlut1t7eXrvd7nQ6wV9MAPUCqBdAPQF/MAHUC6BeAPUE/MYEUC+AegHUE/ALE0C9AOoFUE/AT0wA9QKoF0A9AT8wAdQLoF4A9QR8xwRQL4B6AdQTEARBV1dXd3d3T09PKBQKh8O9vb19fX3fsNHR0bGxsVgsFo/Hx8fHJyYmJicnp6am1CeTyeXl5VQqlU6nM5lMNpvN5XIrKyvqS6XS1tZWuVyuVCrVanV7e7tWq9XrdfUEfMUEUC+AegHUE/AFE0C9AOoFUE/AZ0wA9QKoF0A9AZ8wAdQLoF4A9QR8xARQL4B6AdQT8AETQL0A6gVQT8B7TAD1AqgXQH3wDtMhU69Dpl6HTD0P2VtMAPUCqBdAPQFvMAHUC6BeAPUEvMYEUC+AegHUE/AKE0C9AOoFUE/AS0wA9QKoF0A9AS8wAdQLoF4A9QQ8xwRQL4B6AdTv+x94humQqdchU69Dpp6Ap5gA6gVQL4B6Ap5gAqgXQL0A6gl4jAmgXgD1Aqgn4BEmgHoB1AugnoCHmADqBVAvgHoCHmACqBdAvQDqCbiPCaBeAPUCqA+WMB0y9Tpk6nXI1POQ3cMEUC+AegHUE3AXE0C9AOoFUE/AHUwA9QKoF0A9AbcxAdQLoF4A9QTcwgRQL4B6AdQTcBMTQL0A6gVQT8ANTAD1AqgXQP2+/4HrmA6Zeh0y9Tpk6gm4hgmgXgD1Aqgn4ComgHoB1AugnoArmADqBVAvgHoCLmMCqBdAvQDqCbiECaBeAPUCqCfgIiaAegHUC6CegAuYAOoFUC+A+uA8pkOmXodMvQ6Zeh6yc5gA6gVQL4B6As5iAqgXQL0A6gk4gwmgXgD1Aqgn4DQmgHoB1AugnoBTmADqBVAvgHoCTmICqBdAvQDqCTiBCaBeAPUCqN/3P3Ac0yFTr0OmXodMPQHHMAHUC6BeAPUEHMUEUC+AegHUE3AEE0C9AOoFUE/AYUwA9QKoF0A9AYcwAdQLoF4A9QQcxARQL4B6AdQTcAATQL0A6gVQ/x/jKulaiHLPtQAAAABJRU5ErkJggg==");
  await page.click("[aria-label=\"Photo's shape\"] button:text-is('Round')");
  await page.fill(".properties label:has-text('Left') input", "10");
  await page.keyboard.press("Enter");
  const roundPhoto = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "pp"));
  expect(roundPhoto.mask === "round" && Math.abs(roundPhoto.crop[0] - 0.1) < 1e-9 && Math.abs(roundPhoto.w - 54) < 1e-6, `the photo is round and cropped, keeping its scale (${roundPhoto.w} mm)`);
  await page.click(".properties button:has-text('Add a cut line round it')");
  const edge = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "Photo's edge"));
  expect(edge && edge.op === "cut", "a cut line goes round the photo");

  step = "the Oval tool, and names from a spreadsheet";
  await store(() => {
    const s = window.juracutStore.getState();
    // Messages (e.g. "Deleted … · Undo") sit over the bottom of the bed: clear them so the drag lands on the bed.
    window.juracutStore.setState({ toasts: [] });
    s.newDocument();
    s.setTool("select");
  });
  await page.keyboard.press("e");
  await page.keyboard.down("Shift");
  await drag([100, 100], [160, 130]);
  await page.keyboard.up("Shift");
  const oval = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "ellipse"));
  expect(oval && Math.abs(oval.rx - 30) < 0.2 && Math.abs(oval.ry - 15) < 0.2, "the Oval tool drew a 60 × 30 oval");
  // Typing a number straight after drawing sets its size (one undo step).
  await page.waitForSelector(".size-offer-tip");
  await page.keyboard.type("80");
  await page.keyboard.press("Tab");
  await page.keyboard.type("40");
  await page.keyboard.press("Enter");
  const typedOval = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "ellipse"));
  expect(Math.abs(typedOval.rx - 40) < 1e-6 && Math.abs(typedOval.ry - 20) < 1e-6, `typed sizes set the oval (${typedOval.rx} × ${typedOval.ry})`);
  await page.keyboard.press("v");
  // Ctrl held while moving: only straight across (the drag also went up a little).
  {
    const a = await bedPoint([typedOval.cx, typedOval.cy]);
    const b = await bedPoint([typedOval.cx + 23, typedOval.cy + 6]);
    await page.mouse.move(a[0], a[1]);
    await page.mouse.down();
    await page.mouse.move(a[0] + 6, a[1], { steps: 2 });
    await page.keyboard.down("Control");
    await page.mouse.move(b[0], b[1], { steps: 4 });
    const said = await page.textContent(".bed-readout");
    await page.mouse.up();
    await page.keyboard.up("Control");
    const slid = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "ellipse"));
    expect(slid.cy === typedOval.cy && slid.cx - typedOval.cx > 15, `Ctrl kept the move straight across (${slid.cx - typedOval.cx}, ${slid.cy - typedOval.cy}; ${said})`);
    expect(said.includes("straight across"), `the readout says it's straight across (${said})`);
    // Ctrl while drawing a rectangle: it comes out square.
    await page.keyboard.press("r");
    await page.keyboard.down("Control");
    await drag([100, 200], [150, 220]);
    await page.keyboard.up("Control");
    const sq = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.kind === "rect"));
    expect(sq && Math.abs(sq.w - sq.h) < 1e-6 && sq.w > 45 && sq.w < 60, `Ctrl drew a square (${sq?.w} × ${sq?.h})`);
    await page.keyboard.press("Escape");
    await page.keyboard.press("v");
    await store(() => window.juracutStore.getState().deleteSelected());
    // The pop-up message sits in the bottom-right corner, clear of the middle of the bed.
    const where = await page.evaluate(() => {
      const t = document.querySelector(".toast")?.getBoundingClientRect();
      return t ? [t.left, t.right, innerWidth] : null;
    });
    expect(where && where[0] > where[2] / 2, `the message is on the right (${where})`);
    // Nudging with an arrow key shows the gaps round the shape for a moment.
    await store(() => {
      const s = window.juracutStore.getState();
      s.select([s.history.present.items.find((i) => i.kind === "ellipse").id]);
    });
    await page.mouse.move(5, 5);
    await page.keyboard.press("ArrowRight");
    await page.waitForSelector(".gap-measure", { timeout: 1000 });
    await page.waitForSelector(".gap-measure", { state: "detached", timeout: 4000 });
    // Two plates picked: type one width for each of them (each stays where it is), and round their corners.
    await store(() => {
      const s = window.juracutStore.getState();
      s.addItems([
        { id: "e1", name: "Plate A", op: "cut", kind: "rect", x: 300, y: 200, w: 20, h: 10, radius: 0, angle: 0 },
        { id: "e2", name: "Plate B", op: "cut", kind: "rect", x: 360, y: 200, w: 40, h: 30, radius: 0, angle: 0 },
      ]);
      s.select(["e1", "e2"]);
    });
    await page.fill('label.field:has-text("Each one\'s width") input', "25");
    await page.keyboard.press("Enter");
    await page.fill('label.field:has-text("corner radius") input', "3");
    await page.keyboard.press("Enter");
    const each = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.id === "e1" || i.id === "e2"));
    expect(each.every((r) => Math.abs(r.w - 25) < 1e-6 && r.radius === 3), `each plate is 25 mm wide with 3 mm corners (${each.map((r) => `${r.w}/${r.radius}`)})`);
    expect(Math.abs(each[1].x + each[1].w / 2 - 380) < 1e-6, "each plate kept its own middle");
    await store(() => window.juracutStore.getState().deleteSelected());
  }
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "cw", name: "Card", op: "engrave", kind: "text", text: "{Name} - table {Table}", x: 200, y: 200, size: 5, font: "inter-regular", align: "left", angle: 0 }]);
  });
  await page.fill("textarea[aria-label='Names, one per line']", "Name,Table\nAmy,3\nBen,5\nCara,7");
  expect((await page.textContent(".make-more")).includes("{Name} {Table}"), "the panel lists the spreadsheet's columns");
  await page.click(".make-more button:has-text('Make 2 named copies')");
  const cards = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.kind === "text").map((i) => i.text));
  expect(["Amy - table 3", "Ben - table 5", "Cara - table 7"].every((t) => cards.includes(t)), `each card has its row (${cards.join(" / ")})`);

  step = "trimming where lines cross";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.addItems(
      [
        { id: "ta", name: "Left", op: "cut", kind: "circle", cx: 200, cy: 150, r: 20 },
        { id: "tb", name: "Right", op: "cut", kind: "circle", cx: 220, cy: 150, r: 20 },
      ],
      { select: false },
    );
  });
  await page.keyboard.press("x");
  // Click the left circle's arc inside the right one, then the right circle's arc inside the left: a figure of 8 → one outline.
  const inA = await bedPoint([220, 150]);
  await page.mouse.click(inA[0], inA[1]);
  const inB = await bedPoint([200, 150]);
  await page.mouse.click(inB[0], inB[1]);
  const two = await store(() => window.juracutStore.getState().history.present.items.map((i) => ({ kind: i.kind, n: i.outlines ? i.outlines.length : 0 })));
  expect(two.length === 2 && two.every((i) => i.kind === "shape" && i.n === 1), `both circles were trimmed (${JSON.stringify(two)})`);
  await page.keyboard.press("Control+z");
  expect((await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.kind === "circle").length)) === 1, "undo puts one trim back");
  await page.keyboard.press("v");

  step = "the cut order, and a photo masked by a star";
  await page.evaluate((src) => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.addItems([
      { id: "op", name: "Plate", op: "cut", kind: "rect", x: 20, y: 20, w: 60, h: 40, radius: 0, angle: 0 },
      { id: "oh", name: "Hole", op: "cut", kind: "circle", cx: 50, cy: 40, r: 8 },
      { id: "mp", name: "Photo", op: "engrave", kind: "picture", src, cx: 150, cy: 150, w: 60, h: 60, turns: 0, flip: false, mode: "dots", brightness: 0, contrast: 0, invert: false, dpm: 10 },
      { id: "ms", name: "Star", op: "cut", kind: "polygon", cx: 150, cy: 150, r: 28, sides: 5, angle: 90, star: 0.5 },
    ], { select: false });
    s.select(["mp", "ms"]);
  }, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAADqUlEQVR4nJXX4WfUARzH8R+NRqOjo9FoNBodjY5Go9Ho6Gg0Go1Go9FoNDoaOxodHR0dHY1Go6PR0ehodDQ6OjoaHR2NjkZHR6Ojo/6C14N9Hr+fvB59fYN/WH9//8DAwODgYCQSGRoaikajw8PDIyMj6qenp2dmZmZnZ+fm5ubn5xcWFhKJxOLiovrV1dW1tbV8Pr++vl4oFDY2NorF4ubmpvqdnZ1Go7G7u9tsNlut1t7eXrvd7nQ6wV9MAPUCqBdAPQF/MAHUC6BeAPUE/MYEUC+AegHUE/ALE0C9AOoFUE/AT0wA9QKoF0A9AT8wAdQLoF4A9QR8xwRQL4B6AdQTEARBV1dXd3d3T09PKBQKh8O9vb19fX3fsNHR0bGxsVgsFo/Hx8fHJyYmJicnp6am1CeTyeXl5VQqlU6nM5lMNpvN5XIrKyvqS6XS1tZWuVyuVCrVanV7e7tWq9XrdfUEfMUEUC+AegHUE/AFE0C9AOoFUE/AZ0wA9QKoF0A9AZ8wAdQLoF4A9QR8xARQL4B6AdQT8AETQL0A6gVQT8B7TAD1AqgXQH3wDtMhU69Dpl6HTD0P2VtMAPUCqBdAPQFvMAHUC6BeAPUEvMYEUC+AegHUE/AKE0C9AOoFUE/AS0wA9QKoF0A9AS8wAdQLoF4A9QQ8xwRQL4B6AdTv+x94humQqdchU69Dpp6Ap5gA6gVQL4B6Ap5gAqgXQL0A6gl4jAmgXgD1Aqgn4BEmgHoB1AugnoCHmADqBVAvgHoCHmACqBdAvQDqCbiPCaBeAPUCqA+WMB0y9Tpk6nXI1POQ3cMEUC+AegHUE3AXE0C9AOoFUE/AHUwA9QKoF0A9AbcxAdQLoF4A9QTcwgRQL4B6AdQTcBMTQL0A6gVQT8ANTAD1AqgXQP2+/4HrmA6Zeh0y9Tpk6gm4hgmgXgD1Aqgn4ComgHoB1AugnoArmADqBVAvgHoCLmMCqBdAvQDqCbiECaBeAPUCqCfgIiaAegHUC6CegAuYAOoFUC+A+uA8pkOmXodMvQ6Zeh6yc5gA6gVQL4B6As5iAqgXQL0A6gk4gwmgXgD1Aqgn4DQmgHoB1AugnoBTmADqBVAvgHoCTmICqBdAvQDqCTiBCaBeAPUCqN/3P3Ac0yFTr0OmXodMPQHHMAHUC6BeAPUEHMUEUC+AegHUE3AEE0C9AOoFUE/AYUwA9QKoF0A9AYcwAdQLoF4A9QQcxARQL4B6AdQTcAATQL0A6gVQ/x/jKulaiHLPtQAAAABJRU5ErkJggg==");
  await page.click(".make-more button:has-text('Engrave the photo only inside the shape')");
  expect(await store(() => !!window.juracutStore.getState().history.present.items.find((i) => i.id === "mp").clip), "the photo has the star as its mask");
  await store(() => window.juracutStore.getState().clearSelection());
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  await page.click("button:has-text('Show the cut order')");
  await page.waitForSelector(".cut-order-svg");
  await page.fill(".cut-order-controls input", "0.5");
  const said16 = await page.textContent(".cut-order");
  expect(said16.includes("Step 1 of 3: a hole"), `the first step is the hole (${said16})`);
  await page.keyboard.press("Escape");

  step = "butted pieces' shared edge cut once";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    // No kerf: with it, the two edges move apart and aren't on top of each other any more.
    s.setMaterial({ ...s.history.present.material, kerf: 0 });
    s.addItems([
      { id: "ba", name: "A", op: "cut", kind: "rect", x: 20, y: 20, w: 30, h: 30, radius: 0, angle: 0 },
      { id: "bb", name: "B", op: "cut", kind: "rect", x: 50, y: 20, w: 30, h: 30, radius: 0, angle: 0 },
    ], { select: false });
  });
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  expect((await page.textContent(".modal")).includes("(30 mm doubled)"), "Export finds the 30 mm edge the squares share");
  expect((await page.locator(".modal .export-step").count()) === 3, "Export is set out in three numbered steps");
  expect(/\.svg/.test(await page.textContent(".modal .export-file-name")), "Export says what the file will be called");
  expect(/rough time|of burning/.test(await page.textContent(".modal .export-time")), "Export offers a rough time (or says how to get one)");
  const [onceDl] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save SVG')")]);
  const onceText = await readFile(await onceDl.path(), "utf8");
  expect((onceText.match(/<path/g) ?? []).length >= 2, "both squares are in the file");
  await page.keyboard.press("Escape");

  step = "recent designs, and a test card from Materials";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.renameDocument("Remember me");
    s.addItems([{ id: "rm", name: "Square", op: "cut", kind: "rect", x: 20, y: 20, w: 30, h: 30, radius: 0, angle: 0 }]);
  });
  page.once("dialog", (d) => d.accept());
  await page.click(".topbar button:has-text('New')");
  await page.waitForFunction(() => window.juracutStore.getState().history.present.items.length === 0);
  await page.click(".recent-button");
  await page.waitForSelector(".recent-list li:has-text('Remember me')");
  await page.click(".recent-open:has-text('Remember me')");
  await page.waitForFunction(() => window.juracutStore.getState().history.present.name === "Remember me");
  expect(await store(() => window.juracutStore.getState().history.present.items.length === 1), "the earlier design came back from Recent");
  await page.click(".settings-button");
  await page.click(".settings-menu button:has-text('Materials')");
  await page.waitForSelector(".materials-table");
  await page.click(".modal button:has-text('Kerf and fit test card')");
  const card = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name === "Fit test comb" || i.name === "Kerf test cut").length);
  expect(card === 10, `the test card is on the bed (${card})`);

  step = "tidying a drawing, and the history list";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    const l = (a, b) => ({ segments: [{ kind: "line", from: a, to: b }], closed: false });
    s.addItems([{ id: "gap", name: "Gappy square", op: "cut", kind: "shape", outlines: [l([20, 20], [60, 20]), l([60.1, 20.05], [60, 60]), l([60, 60], [20.05, 60]), l([20, 59.9], [20, 20.1])] }]);
  });
  await page.click(".make-more button:text-is('Tidy up')");
  const tidy = await store(() => window.juracutStore.getState().history.present.items[0]);
  expect(tidy.outlines.length === 1 && tidy.outlines[0].closed, "Tidy up closed the square's gaps");
  await page.click(".history-button");
  await page.waitForSelector(".history-list li.current");
  await page.click(".history-step:has-text('Added \"Gappy square\"')");
  const back = await store(() => window.juracutStore.getState().history);
  expect(back.present.items[0].outlines.length === 4 && back.future.length === 1, "the history list went back one step");
  await page.keyboard.press("Control+y");

  step = "rounding corners and hatch fill";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.addItems([{ id: "tri", name: "Triangle", op: "cut", kind: "polygon", cx: 60, cy: 60, r: 30, sides: 3, angle: 90 }]);
  });
  await page.click(".make-more button:text-is('Round')");
  const roundTri = await store(() => window.juracutStore.getState().history.present.items[0]);
  expect(roundTri.kind === "shape" && roundTri.outlines[0].segments.filter((g) => g.kind === "arc").length === 3, "the triangle's three corners were rounded");
  await page.click(".make-more button:text-is('Fill with lines')");
  const hatched = await store(() => window.juracutStore.getState().history.present.items);
  expect(hatched.length === 2 && hatched[1].op === "score" && hatched[1].outlines.length > 20, `the triangle was filled with scored lines (${hatched[1]?.outlines?.length})`);

  step = "guide lines from the rulers, and copies along a path";
  await store(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.requestFit("bed");
  });
  // Let the view settle before working out where the bed is on screen.
  await page.waitForFunction(() => {
    const t = document.querySelector(".bed-svg > g")?.getAttribute("transform") ?? "";
    const was = window.__lastBedTransform;
    window.__lastBedTransform = t;
    return t && t === was;
  }, null, { polling: 150 });
  const svgBox = await page.evaluate(() => {
    const r = document.querySelector(".bed-svg").getBoundingClientRect();
    return [r.left, r.top];
  });
  const g100 = await bedPoint([520, 100]);
  const underRuler = await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el ? `${el.tagName}.${el.getAttribute("class") ?? ""}` : "nothing";
  }, [g100[0], svgBox[1] + 10]);
  await page.mouse.move(g100[0], svgBox[1] + 10);
  await page.mouse.down();
  await page.mouse.move(g100[0], (svgBox[1] + g100[1]) / 2, { steps: 4 });
  await page.mouse.move(g100[0], g100[1], { steps: 4 });
  const during = await page.evaluate(() => document.querySelector(".bed-readout")?.textContent ?? "");
  await page.mouse.up();
  const guideY = await store(() => window.juracutStore.getState().history.present.guides?.ys ?? []);
  expect(guideY.length === 1 && Math.abs(guideY[0] - 100) <= 1, `a level guide pulled out of the top ruler at y = 100 (${guideY}; under the pointer: ${underRuler}; readout: ${during}; at ${g100.map(Math.round)}, bed top ${svgBox.map(Math.round)})`);
  await drag([520, 100], [520, 120]);
  const moved = await store(() => window.juracutStore.getState().history.present.guides?.ys ?? []);
  expect(moved.length === 1 && Math.abs(moved[0] - 120) <= 1, `the guide was moved to y = 120 (${moved})`);
  const g120 = await bedPoint([520, 120]);
  await page.mouse.move(g120[0], g120[1]);
  await page.mouse.down();
  await page.mouse.move(g120[0], (svgBox[1] + g120[1]) / 2);
  await page.mouse.move(g120[0], svgBox[1] + 8);
  await page.mouse.up();
  expect(!(await store(() => window.juracutStore.getState().history.present.guides)), "the guide dropped on the ruler went");
  await store(() => {
    const s = window.juracutStore.getState();
    s.addItems([{ id: "dot", name: "Dot", op: "cut", kind: "circle", cx: 20, cy: 20, r: 3 }, { id: "big", name: "Big circle", op: "score", kind: "circle", cx: 150, cy: 150, r: 80 }]);
  });
  await page.click(".make-more button:text-is('Copy along the path')");
  const along = await store(() => window.juracutStore.getState().history.present.items.length);
  expect(along === 10, `8 copies made along the big circle (${along} shapes)`);

  step = "materials and kerf";
  await page.click(".settings-button");
  await page.click(".settings-menu button:has-text('Materials')");
  await page.waitForSelector(".materials-table");
  await page.click(".materials-table tr:nth-child(2) button:has-text('Use')");
  const material = await store(() => window.juracutStore.getState().history.present.material);
  expect(material.name === "6 mm plywood" && material.kerf === 0.2, "the design uses 6 mm plywood");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const s = window.juracutStore.getState();
    s.newDocument();
    s.setMaterial({ name: "test", thickness: 3, kerf: 0.2 });
    s.addItems([{ id: "k", name: "Square", op: "cut", kind: "rect", x: 10, y: 10, w: 40, h: 40, radius: 0, angle: 0 }]);
  });
  await page.click(".primary-button:has-text('Export for laser')");
  await page.waitForSelector(".export-preview svg");
  const [kerfed] = await Promise.all([page.waitForEvent("download"), page.click(".modal button:has-text('Save SVG')")]);
  const kerfText = await readFile(await kerfed.path(), "utf8");
  expect(kerfText.includes('width="40.2mm"'), "the square grew by the kerf");
  await page.keyboard.press("Escape");

  step = "scroll bars";
  // Fitted, nothing to scroll; zoomed in, both bars show, and dragging a thumb or clicking a track moves the view.
  await page.click(".tool-button:has-text('Fit')");
  await page.waitForTimeout(200);
  expect((await page.locator(".bed-scroll").count()) === 0, "no scroll bars with everything in view");
  const bedBox = await page.locator(".bed-area").boundingBox();
  await page.mouse.move(bedBox.x + bedBox.width / 2, bedBox.y + bedBox.height / 2);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -240);
  await page.waitForSelector(".bed-scroll.across .bed-scroll-thumb");
  expect((await page.locator(".bed-scroll.up").count()) === 1, "a scroll bar down the side when zoomed in");
  const thumb = await page.locator(".bed-scroll.across .bed-scroll-thumb").boundingBox();
  const rulerAt = async () => page.locator(".ruler-text").first().textContent();
  const was = await rulerAt();
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
  await page.mouse.down();
  await page.mouse.move(thumb.x + thumb.width / 2 + 80, thumb.y + thumb.height / 2, { steps: 4 });
  await page.mouse.up();
  const thumbNow = await page.locator(".bed-scroll.across .bed-scroll-thumb").boundingBox();
  expect(Math.abs(thumbNow.x - thumb.x - 80) < 3, `the thumb follows the drag (${thumbNow.x - thumb.x} px)`);
  expect((await rulerAt()) !== was, "dragging the scroll bar moved the view");
  const upThumb = await page.locator(".bed-scroll.up .bed-scroll-thumb").boundingBox();
  const track = await page.locator(".bed-scroll.up").boundingBox();
  await page.mouse.click(track.x + track.width / 2, upThumb.y + upThumb.height + (track.y + track.height - upThumb.y - upThumb.height) / 2);
  const paged = await page.locator(".bed-scroll.up .bed-scroll-thumb").boundingBox();
  expect(paged.y > upThumb.y + 1, "clicking the track below the thumb moves down a view's worth");
  await page.click(".tool-button:has-text('Fit')");

  step = "a base for JuraCAD's printed puzzle";
  // Its window opens filled in from a pretend JuraCAD tab, and puts a frame and a backing on the bed.
  await page.evaluate(() => {
    const cad = { inbox: [], cutTab: null, channel: new BroadcastChannel("jura-link.v1") };
    window.fakeJuraCAD = cad;
    cad.channel.onmessage = (e) => {
      const m = e.data;
      cad.inbox.push(m);
      if (m.type === "here" && m.app === "juracut") cad.cutTab = m.tab;
    };
    cad.channel.postMessage({ type: "who", from: "juracad", tab: "cad-tab-2" });
  });
  await page.waitForFunction(() => window.fakeJuraCAD.cutTab);
  await page.evaluate(() => {
    const cad = window.fakeJuraCAD;
    const content = JSON.stringify({ format: "jura-puzzle-base", version: 1, width: 168.5, height: 246, seaTop: 3, name: "Scotland", details: "56°49' N  4°12' W · Highest point 1,345 m", islandId: "scotland" });
    cad.channel.postMessage({ type: "parcel", tab: cad.cutTab, parcel: { id: "from-cad-2", from: "juracad", to: "juracut", name: "Scotland", kind: "puzzle-base", content } });
  });
  await page.waitForFunction(() => window.fakeJuraCAD.inbox.some((m) => m.type === "got" && m.id === "from-cad-2" && m.ok));
  await page.waitForSelector(".modal:has-text('Base for a printed puzzle')");
  expect((await page.inputValue(".modal input[aria-label='Puzzle width']")) === "168.5", "the puzzle's width is filled in");
  expect((await page.inputValue(".modal input[aria-label='Frame']")) === "3", "the frame is as thick as the puzzle's sea is high");
  const cardLine = await page.inputValue(".modal input[aria-label='Details']");
  expect(cardLine === "56.8° N · 4.2° W · Ben Nevis 1,345 m", `the details are Scotland's island card line, in the base's style (${JSON.stringify(cardLine)})`);
  const beforeBase = await store(() => window.juracutStore.getState().history.present.items.length);
  await page.click(".modal .primary-button:has-text('Put on the bed')");
  await page.waitForSelector(".modal", { state: "detached" });
  const baseNames = await store(() => window.juracutStore.getState().history.present.items.slice(-12).map((i) => i.name));
  expect(baseNames.some((n) => n.includes("base frame")) && baseNames.some((n) => n.includes("base backing")) && baseNames.some((n) => n.includes("window for the puzzle")), `the frame and the backing are on the bed (${JSON.stringify(baseNames)})`);
  expect((await store(() => window.juracutStore.getState().history.present.items.length)) > beforeBase + 3, "the base's shapes came in");
  const detailsItem = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "Scotland — details"));
  expect(detailsItem?.kind === "text" && detailsItem.font === "inter-regular" && detailsItem.text === "56.8° N · 4.2° W · Ben Nevis 1,345 m", `the details are plain words in Inter, mixed case (${JSON.stringify(detailsItem?.text)} ${detailsItem?.font})`);
  await store(() => window.juracutStore.getState().undo());
  // A puzzle that follows its coast: its outline (an island and a far islet) cut through the frame, not a rectangle.
  await page.evaluate(() => {
    const cad = window.fakeJuraCAD;
    const ring = (cx, cy, r, n, wob) => Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      const rr = r + wob * Math.sin(9 * a);
      return [Math.round((cx + rr * Math.cos(a)) * 1000) / 1000, Math.round((cy + rr * Math.sin(a)) * 1000) / 1000];
    });
    const windows = [ring(52, 52, 48, 300, 4), ring(118, 6, 6, 40, 0)];
    const content = JSON.stringify({ format: "jura-puzzle-base", version: 1, width: 124, height: 104, seaTop: 3, name: "Arran", windows });
    cad.channel.postMessage({ type: "parcel", tab: cad.cutTab, parcel: { id: "from-cad-3", from: "juracad", to: "juracut", name: "Arran", kind: "puzzle-base", content } });
  });
  await page.waitForFunction(() => window.fakeJuraCAD.inbox.some((m) => m.type === "got" && m.id === "from-cad-3" && m.ok));
  await page.waitForSelector(".modal:has-text('Base for a printed puzzle')");
  await page.waitForSelector(".modal :text('2 windows')");
  expect(await page.isChecked(".modal .check-row:has-text('Window shaped to the puzzle') input"), "the window is shaped to the puzzle");
  await page.click(".modal .primary-button:has-text('Put on the bed')");
  await page.waitForSelector(".modal", { state: "detached" });
  const shapedWindow = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name.includes("window for the puzzle")));
  expect(shapedWindow && shapedWindow.kind === "shape" && shapedWindow.outlines.length === 2 && shapedWindow.outlines[0].segments.length > 20, `the window follows the outline, in two pieces (${shapedWindow && shapedWindow.outlines.length})`);
  await store(() => window.juracutStore.getState().undo());
  await page.evaluate(() => window.fakeJuraCAD.channel.close());

  step = "find an action, size, flip, dashes";
  {
    // A fresh square, picked: Ctrl+K, "flip top" + Enter flips it; the size boxes and dashes work from the panel.
    await store(() => {
      const st = window.juracutStore.getState();
      st.addItems([{ id: "smoke-sq", name: "Smoke square", op: "cut", kind: "shape", outlines: [{ closed: true, segments: [
        { kind: "line", from: [20, 20], to: [60, 20] }, { kind: "line", from: [60, 20], to: [60, 30] },
        { kind: "line", from: [60, 30], to: [20, 30] }, { kind: "line", from: [20, 30], to: [20, 20] }] }] }], { select: true });
    });
    await page.mouse.move(5, 5);
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".palette-input");
    await page.keyboard.type("same width");
    expect(await page.locator(".palette-item.current .palette-label").innerText() === "Make the same width", "the palette finds Make the same width");
    expect(await page.locator(".palette-item.current.off").count() === 1, "…greyed with one shape picked");
    await page.fill(".palette-input", "flip top");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".palette-input", { state: "detached" });
    const flipped = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-sq"));
    expect(flipped && flipped.kind === "shape", "flipped from the palette");
    const sizeBox = page.locator(".properties .field:has-text('Width') input").first();
    await sizeBox.fill("80");
    await sizeBox.press("Enter");
    const sized = await store(() => {
      const st = window.juracutStore.getState();
      const it = st.history.present.items.find((i) => i.id === "smoke-sq");
      const xs = it.outlines[0].segments.flatMap((g) => [g.from[0], g.to[0]]);
      const ys = it.outlines[0].segments.flatMap((g) => [g.from[1], g.to[1]]);
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    });
    expect(Math.abs(sized[0] - 80) < 1e-6 && Math.abs(sized[1] - 20) < 1e-6, `sized to 80 mm wide, in proportion (got ${sized})`);
    await page.click(".properties button:has-text('Make the lines dashed')");
    const dashes = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-sq").outlines.length);
    expect(dashes > 20, `broken into dashes (${dashes})`);
    for (let k = 0; k < 3; k++) await store(() => window.juracutStore.getState().undo());
    // The Offset window: 2 mm in, two of them, previewed, then added.
    await store(() => window.juracutStore.getState().select(["smoke-sq"]));
    await page.keyboard.press("Control+k");
    await page.fill(".palette-input", "offset");
    await page.keyboard.press("Enter");
    const offsetWindow = page.locator(".modal[aria-label='Offset']");
    await offsetWindow.locator("button[role='radio']:has-text('In')").click();
    await offsetWindow.locator("input[aria-label='Offset distance']").fill("2");
    await offsetWindow.locator("input[aria-label='How many outlines']").fill("2");
    await offsetWindow.locator("button:has-text('Add 2 outlines')").waitFor();
    expect((await offsetWindow.locator(".offset-preview path").count()) >= 3, "the offset is previewed");
    await offsetWindow.locator("button:has-text('Add 2 outlines')").click();
    const insides = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Inside outline")).map((i) => {
      const xs = i.outlines.flatMap((o) => o.segments.flatMap((g) => [g.from[0], g.to[0]]));
      return Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100;
    }));
    expect(insides.join() === "36,32", `two inside outlines, 36 and 32 mm wide (got ${insides})`);
    await store(() => window.juracutStore.getState().undo());
    // The Modify bar's Grid: a window with a preview, 3 across × 2 up = 5 copies.
    await store(() => window.juracutStore.getState().select(["smoke-sq"]));
    await page.click(".modify-bar button:has-text('Grid')");
    const gridWindow = page.locator(".modal[aria-label='Copies in a grid']");
    await gridWindow.locator("input[aria-label='Across']").fill("3");
    await gridWindow.locator("input[aria-label='Up']").fill("2");
    await gridWindow.locator("input[aria-label='Gap up']").fill("4");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Copies in a grid'] .primary-button")].find((x) => x.textContent === "Make the copies");
      return b && !b.disabled && document.querySelectorAll(".modal[aria-label='Copies in a grid'] .offset-preview path").length >= 6;
    });
    const beforeGrid = (await items()).length;
    await gridWindow.locator("button:has-text('Make the copies')").click();
    expect((await items()).length === beforeGrid + 5, "the grid window made 5 copies");
    await store(() => window.juracutStore.getState().undo());
    // Wrap an outline round two shapes from the Modify bar.
    await store(() => window.juracutStore.getState().select(["smoke-sq"]));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Wrap an outline')");
    expect((await items()).some((i) => i.name === "Wrap outline"), "Wrap made an outline round it");
    await store(() => window.juracutStore.getState().undo());
    for (let k = 0; k < 1; k++) await store(() => window.juracutStore.getState().undo());
    // A barcode from the drawing tools down the left.
    await page.click(".creation-bar button[aria-label='Barcode']");
    const bcWindow = page.locator(".modal[aria-label='Barcode']");
    await bcWindow.locator("input[aria-label='Barcode words']").fill("JURA-42");
    await bcWindow.locator("button:has-text('Put it on the bed')").click();
    const bc = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Barcode")).map((i) => ({ kind: i.kind, bars: i.outlines ? i.outlines.length : 0 })));
    expect(bc.length === 2 && bc[0].bars > 20, `a barcode with its words (${JSON.stringify(bc)})`);
    await store(() => window.juracutStore.getState().undo());
    // Warp and bend from Find an action: the square bent into an arch is one closed loop of many short lines.
    await store(() => {
      window.juracutStore.getState().addItems([{ id: "smoke-lb", name: "Bar", op: "cut", kind: "shape", outlines: [{ closed: true, segments: [
        { kind: "line", from: [20, 20], to: [60, 20] }, { kind: "line", from: [60, 20], to: [60, 30] },
        { kind: "line", from: [60, 30], to: [20, 30] }, { kind: "line", from: [20, 30], to: [20, 20] }] }] }], { select: true });
    });
    await page.keyboard.press("Control+k");
    await page.fill(".palette-input", "warp");
    await page.keyboard.press("Enter");
    const warpWindow = page.locator(".modal[aria-label='Warp and bend']");
    await warpWindow.locator("input[aria-label='How far round']").waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".modal[aria-label='Warp and bend'] .offset-preview path").length >= 1);
    await warpWindow.locator("button:has-text('Warp it')").click();
    const bent = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-lb").outlines);
    expect(bent.length === 1 && bent[0].closed && bent[0].segments.length > 100, `the square bent into an arch (${bent[0].segments.length} lines)`);
    await store(() => window.juracutStore.getState().undo());
    // Turn by 2 points: pivot on its bottom-left corner, its bottom-right corner swung up to straight above → a quarter turn.
    await store(() => window.juracutStore.getState().select(["smoke-lb"]));
    await page.click(".creation-bar button[aria-label='Turn by 2 points']");
    await page.waitForSelector(".two-point-panel");
    await store(() => window.juracutStore.getState().requestFit());
    await page.waitForTimeout(300);
    for (const at of [[20, 20], [60, 20], [20, 60]]) {
      const q = await bedPoint(at);
      await page.mouse.click(q[0], q[1]);
    }
    const turned = await store(() => {
      const it = window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-lb");
      const pts = it.outlines.flatMap((o) => o.segments.flatMap((g) => [g.from, g.to]));
      const r = (v) => Math.round(v * 100) / 100;
      return [r(Math.min(...pts.map((p) => p[0]))), r(Math.max(...pts.map((p) => p[0]))), r(Math.min(...pts.map((p) => p[1]))), r(Math.max(...pts.map((p) => p[1])))];
    });
    expect(turned.join() === "10,20,20,60", `turned a quarter turn about its corner (box ${turned})`);
    await page.keyboard.press("Escape");
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Resize slots and tabs: a plate with a 3 mm notch, made 5 mm.
    await store(() => {
      const pts = [[100, 100], [160, 100], [160, 130], [131.5, 130], [131.5, 120], [128.5, 120], [128.5, 130], [100, 130]];
      window.juracutStore.getState().addItems([{ id: "smoke-slot", name: "Slotted plate", op: "cut", kind: "shape", outlines: [{ closed: true, segments: pts.map((p, i) => ({ kind: "line", from: p, to: pts[(i + 1) % pts.length] })) }] }], { select: true });
    });
    await page.keyboard.press("Control+k");
    await page.fill(".palette-input", "resize slots");
    await page.keyboard.press("Enter");
    const slotWindow = page.locator(".modal[aria-label='Resize slots and tabs']");
    await slotWindow.locator("input[aria-label='Slots now']").fill("3");
    await slotWindow.locator("input[aria-label='Make them']").fill("5");
    await slotWindow.locator("input[aria-label='Make them']").press("Tab");
    await slotWindow.locator("button:has-text('Resize them')").click();
    const slotXs = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-slot").outlines[0].segments.map((g) => g.from[0]));
    expect(slotXs.includes(127.5) && slotXs.includes(132.5), `the notch is 5 mm wide, still centred (${slotXs})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Border, Mirror and Holding tabs from the Modify bar.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-mm", name: "Tag", op: "cut", kind: "rect", x: 20, y: 20, w: 40, h: 20, radius: 0, angle: 0 }], { select: true }));
    await page.click(".modify-bar button:has-text('Border')");
    const borderWindow = page.locator(".modal[aria-label='Border']");
    await borderWindow.locator("input[aria-label='Clear of it by']").fill("5");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Border'] .primary-button")].find((x) => x.textContent === "Add the border");
      return b && !b.disabled;
    });
    await borderWindow.locator("button:has-text('Add the border')").click();
    const bordered = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.id === "smoke-mm" || i.name === "Border").map((i) => [i.group ?? "", i.kind === "rect" ? i.w : 0]));
    expect(bordered.length === 2 && bordered[0][0] && bordered[0][0] === bordered[1][0] && bordered[1][1] === 50, `a border 5 mm clear, grouped with the tag (${JSON.stringify(bordered)})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().select(["smoke-mm"]));
    await page.click(".modify-bar button:has-text('Mirror')");
    const mirrorWindow = page.locator(".modal[aria-label='Mirrored copy']");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Mirrored copy'] .primary-button")].find((x) => x.textContent === "Make the copy");
      return b && !b.disabled;
    });
    await mirrorWindow.locator("button:has-text('Make the copy')").click();
    const mirrored = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name === "Tag").map((i) => i.x));
    expect(mirrored.join() === "20,60", `a mirrored copy beside it (${mirrored})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().select(["smoke-mm"]));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Holding tabs')");
    const tabWindow = page.locator(".modal[aria-label='Holding tabs']");
    await tabWindow.locator("input[aria-label='Tabs on each outline']").fill("3");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Holding tabs'] .primary-button")].find((x) => x.textContent === "Add the tabs");
      return b && !b.disabled;
    });
    expect((await tabWindow.locator(".offset-preview path").count()) >= 3, "the tabs show as gaps in the preview");
    await tabWindow.locator("button:has-text('Add the tabs')").click();
    const tabbed = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-mm").tabs);
    expect(tabbed === 3, `three holding tabs (${tabbed})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // The knife: a line dragged across a plate cuts it in two; then an inlay for one half from the More menu.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-knife", name: "Plate", op: "cut", kind: "rect", x: 20, y: 20, w: 60, h: 30, radius: 0, angle: 0 }], { select: false }));
    await store(() => window.juracutStore.getState().requestFit());
    await page.waitForTimeout(200);
    await page.keyboard.press("k");
    expect(await store(() => window.juracutStore.getState().tool === "knife"), "K picks the knife");
    await drag([40, 10], [40, 60]);
    const halves = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Plate piece")).length);
    expect(halves === 2, `the knife cut the plate in two (${halves})`);
    await page.keyboard.press("v");
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Inlay')");
    const inlayWindow = page.locator(".modal[aria-label='Inlay']");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Inlay'] .primary-button")].find((x) => x.textContent === "Make the inlay");
      return b && !b.disabled;
    });
    await inlayWindow.locator("button:has-text('Make the inlay')").click();
    const inlays = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name === "Inlay").length);
    expect(inlays === 1, `an inlay beside the two pieces (${inlays})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Swap shapes from the More menu: two round holes become copies of a hexagon picked first.
    await store(() => {
      const s = window.juracutStore.getState();
      s.addItems([
        { id: "sw-a", name: "Hole", op: "cut", kind: "circle", cx: 40, cy: 40, r: 3 },
        { id: "sw-b", name: "Hole", op: "cut", kind: "circle", cx: 70, cy: 40, r: 3 },
        { id: "sw-h", name: "Hexagon", op: "cut", kind: "polygon", cx: 100, cy: 40, r: 10, sides: 6, angle: 90 },
      ], { select: false });
      s.select(["sw-h", "sw-a", "sw-b"]);
    });
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Swap shapes')");
    await page.locator(".modal[aria-label='Swap shapes'] button:has-text('Swap them')").click();
    const swapped = await store(() => {
      const items = window.juracutStore.getState().history.present.items;
      return { holes: items.filter((i) => i.id === "sw-a" || i.id === "sw-b").length, hexes: items.filter((i) => i.kind === "polygon" && i.name === "Hexagon").length };
    });
    expect(swapped.holes === 0 && swapped.hexes === 3, `both holes became hexagons (${JSON.stringify(swapped)})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Stencil bridges on an O from the More menu, then letter spacing typed in the panel.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-o", name: "Oh", op: "cut", kind: "text", text: "O", x: 20, y: 20, size: 30, font: "inter-bold", align: "left", angle: 0 }], { select: true }));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Stencil bridges')");
    const stencilWindow = page.locator(".modal[aria-label='Stencil bridges']");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Stencil bridges'] .primary-button")].find((x) => x.textContent === "Add the bridges");
      return b && !b.disabled;
    });
    await stencilWindow.locator("button:has-text('Add the bridges')").click();
    const bridged = await store(() => {
      const it = window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o");
      return it.kind === "shape" ? it.outlines.filter((o) => o.closed).length : -1;
    });
    expect(bridged === 1, `the O's middle is held by a bridge: one outline (${bridged})`);
    await store(() => window.juracutStore.getState().undo());
    // Bridges, again: then drag the bridge along the letter (it's re-cut) and double-click it away.
    await store(() => window.juracutStore.getState().select(["smoke-o"]));
    await store(() => window.juracutStore.getState().stencilSelected(2, false));
    await store(() => window.juracutStore.getState().requestFit("selection"));
    await page.waitForTimeout(300);
    const bridgeBox = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o").stencil.bridges[0]);
    const bm = [(bridgeBox.box[0] + bridgeBox.box[2]) / 2, (bridgeBox.box[1] + bridgeBox.box[3]) / 2];
    const along = bridgeBox.dir === "up" || bridgeBox.dir === "down" ? [3, 0] : [0, 3];
    expect((await page.locator(".bridge-handles rect").count()) === 1, "the stencil's bridge shows as a handle");
    await drag(bm, [bm[0] + along[0], bm[1] + along[1]]);
    const slid = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o").stencil.bridges[0].box);
    expect(Math.abs(slid[0] - bridgeBox.box[0] - along[0]) < 0.2 && Math.abs(slid[1] - bridgeBox.box[1] - along[1]) < 0.2, `the bridge was dragged ${along} mm (${slid} from ${bridgeBox.box})`);
    const bm2 = await bedPoint([bm[0] + along[0], bm[1] + along[1]]);
    await page.mouse.dblclick(bm2[0], bm2[1]);
    const left = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o").stencil.bridges.length);
    expect(left === 0, `a double-click takes the bridge away (${left} left)`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Fit words into a plaque from the More menu.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-plaque", name: "Plaque", op: "cut", kind: "rect", x: 300, y: 20, w: 120, h: 50, radius: 5, angle: 0 }], { select: false }));
    await store(() => window.juracutStore.getState().select(["smoke-o", "smoke-plaque"]));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Fit words inside')");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Fit words inside a shape'] .primary-button")].find((x) => x.textContent === "Fit them");
      return b && !b.disabled;
    });
    await page.locator(".modal[aria-label='Fit words inside a shape'] button:has-text('Fit them')").click();
    const fitted = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o"));
    expect(fitted.x > 300 && fitted.size > 30, `the words moved into the plaque and grew (${fitted.x}, ${fitted.size})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().select(["smoke-o"]));
    await page.locator(".properties .field:has-text('Letter spacing') input").first().fill("2");
    await page.locator(".properties .field:has-text('Letter spacing') input").first().press("Enter");
    const spacing = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-o").letterSpacing);
    expect(spacing === 2, `letter spacing typed in the panel (${spacing})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Pack two plates onto an L-shaped offcut from the Arrange menu: it becomes the material's outline.
    await store(() => window.juracutStore.getState().addItems([
      { id: "smoke-off", name: "Offcut", op: "cut", kind: "shape", outlines: [{ closed: true, segments: [[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]].map((p, i, a) => ({ kind: "line", from: [p[0] + 300, p[1] + 150], to: [a[(i + 1) % a.length][0] + 300, a[(i + 1) % a.length][1] + 150] })) }] },
      { id: "smoke-pa", name: "Plate A", op: "cut", kind: "rect", x: 20, y: 20, w: 30, h: 30, radius: 0, angle: 0 },
      { id: "smoke-pb", name: "Plate B", op: "cut", kind: "rect", x: 60, y: 20, w: 30, h: 30, radius: 0, angle: 0 },
    ], { select: true }));
    await page.click(".arrange-button");
    await page.click(".arrange-menu button:has-text('Pack onto an offcut')");
    const packed = await store(() => {
      const items = window.juracutStore.getState().history.present.items;
      const inL = (x, y) => x >= 300 && x <= 400 && y >= 150 && y <= 250 && !(x > 340 && y > 190);
      return [items.find((i) => i.id === "smoke-off").sheet === true, ...["smoke-pa", "smoke-pb"].map((id) => {
        const r = items.find((i) => i.id === id);
        return inL(r.x, r.y) && inL(r.x + r.w, r.y + r.h) && inL(r.x + r.w, r.y) && inL(r.x, r.y + r.h);
      })];
    });
    expect(packed.every(Boolean), `both plates on the offcut, which is now the material (${packed})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Bend a panel from the More menu: a living hinge in just the bend's strip.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-bend", name: "Side", op: "cut", kind: "rect", x: 20, y: 20, w: 200, h: 60, radius: 0, angle: 0 }], { select: true }));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Bend a panel')");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Bend a panel'] .primary-button")].find((x) => x.textContent === "Add the bend");
      return b && !b.disabled;
    });
    const bendNote = await page.locator(".modal[aria-label='Bend a panel']").innerText();
    expect(/takes [\d.]+ mm of the panel/.test(bendNote), "the Bend window says how much of the panel the bend takes");
    await page.locator(".modal[aria-label='Bend a panel'] button:has-text('Add the bend')").click();
    const bendCuts = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name === "Bend in Side").length);
    expect(bendCuts === 1, `a bend's hinge cuts were added (${bendCuts})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Export's "Before you cut" checklist: a square whose lines don't quite meet, tidied from the checklist.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-gap", name: "Traced square", op: "cut", kind: "shape", outlines: [{ closed: false, segments: [[[0, 0], [40, 0]], [[40, 0], [40, 40]], [[40, 40], [0, 40]], [[0, 40], [0, 0.1]]].map(([from, to]) => ({ kind: "line", from: [from[0] + 20, from[1] + 20], to: [to[0] + 20, to[1] + 20] })) }] }], { select: true }));
    await store(() => window.juracutStore.getState().openDialog("export"));
    await page.waitForSelector(".preflight");
    const gapCheck = await page.locator(".preflight").innerText();
    expect(/don't quite meet/.test(gapCheck), `the checklist spots the gap (${gapCheck})`);
    await page.click(".preflight button:has-text('Tidy them up')");
    await page.waitForFunction(() => !/don't quite meet/.test(document.querySelector(".preflight")?.textContent ?? ""));
    const closedNow = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-gap").outlines.every((o) => o.closed));
    expect(closedNow, "Tidy them up closed the square");
    await page.keyboard.press("Escape");
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Fill with a pattern: round holes in a plate, grouped with it.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-pat", name: "Grille", op: "cut", kind: "rect", x: 20, y: 20, w: 60, h: 40, radius: 0, angle: 0 }], { select: true }));
    await page.click(".modify-bar button:has-text('Pattern')");
    const patWindow = page.locator(".modal[aria-label='Fill with a pattern']");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Fill with a pattern'] .primary-button")].find((x) => x.textContent === "Add the pattern");
      return b && !b.disabled;
    });
    await patWindow.locator("button:has-text('Add the pattern')").click();
    const holesMade = await store(() => {
      const items = window.juracutStore.getState().history.present.items;
      const h = items.find((i) => i.name === "Holes in Grille");
      return h ? [h.outlines.length, h.group === items.find((i) => i.id === "smoke-pat").group] : null;
    });
    expect(holesMade && holesMade[0] > 20 && holesMade[1], `round holes in the plate, grouped with it (${JSON.stringify(holesMade)})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // Jigsaw cuts inside a circle, and a long sign split into bed-sized tiles, both from the More menu.
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-jig", name: "Disc", op: "cut", kind: "circle", cx: 80, cy: 80, r: 50 }], { select: true }));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Jigsaw cuts')");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Jigsaw cuts'] .primary-button")].find((x) => x.textContent === "Add the cuts");
      return b && !b.disabled;
    });
    await page.click(".modal[aria-label='Jigsaw cuts'] button:has-text('Add the cuts')");
    const jig = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "Jigsaw cuts in Disc"));
    expect(jig && jig.outlines.length >= 4, `jigsaw cuts inside the disc (${jig && jig.outlines.length})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().addItems([{ id: "smoke-long", name: "Long sign", op: "cut", kind: "rect", x: 10, y: 10, w: 900, h: 100, radius: 0, angle: 0 }], { select: true }));
    await page.click(".modify-more");
    await page.click("[role='menu'] button:has-text('Split into tiles')");
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll(".modal[aria-label='Split into tiles'] .primary-button")].find((x) => x.textContent === "Split it");
      return b && !b.disabled;
    });
    await page.click(".modal[aria-label='Split into tiles'] button:has-text('Split it')");
    const tiles = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name.startsWith("Long sign")).map((i) => i.name));
    expect(tiles.length === 2 && tiles[0].includes("tile 1"), `the long sign in two tiles (${tiles})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
    // A heart from the palette, then words turned into lines.
    await page.keyboard.press("Control+k");
    await page.fill(".palette-input", "add a heart");
    await page.keyboard.press("Enter");
    const heart = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.name === "Heart"));
    expect(heart && heart.kind === "shape" && heart.outlines[0].closed, "a heart from Find an action");
    await store(() => window.juracutStore.getState().undo());
    await store(() => {
      const st = window.juracutStore.getState();
      st.addItems([{ id: "smoke-words", name: "Words", op: "engrave", kind: "text", text: "Hi", x: 30, y: 30, size: 10, font: "inter-bold", align: "left", angle: 0 }], { select: true });
    });
    // Saved to My shapes, then put on the bed from the Library.
    await page.fill(".properties input[aria-label='Name to save it under']", "Smoke words");
    await page.click(".properties .tidy-row button:has-text('Save')");
    await page.click(".tool-button:has-text('Library')");
    await page.click(".library-card[aria-label='Put Smoke words on the bed']");
    await page.waitForSelector(".modal", { state: "detached" });
    const fromMine = await store(() => window.juracutStore.getState().history.present.items.filter((i) => i.name === "Words").length);
    expect(fromMine === 2, `put back from My shapes (${fromMine})`);
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().select(["smoke-words"]));
    await page.click(".properties button:has-text('Convert to lines')");
    const lined = await store(() => window.juracutStore.getState().history.present.items.find((i) => i.id === "smoke-words"));
    expect(lined.kind === "shape" && lined.outlines.length >= 2, "words turned into lines");
    await store(() => window.juracutStore.getState().undo());
    await store(() => window.juracutStore.getState().undo());
  }

  step = "undo, dark mode, help";
  // Undo takes the square back off; redo puts it back.
  const before = await store(() => window.juracutStore.getState().history.present.items.length);
  await page.keyboard.press("Control+z");
  const after = await store(() => window.juracutStore.getState().history.present.items.length);
  expect(after === before - 1, "undo took the last shape away");
  await page.keyboard.press("Control+y");
  expect((await store(() => window.juracutStore.getState().history.present.items.length)) === before, "redo put it back");
  await page.click(".settings-button");
  await page.click(".settings-menu button:has-text('Dark')");
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === "dark", "dark mode");
  await page.keyboard.press("Escape");
  await page.keyboard.type("?");
  await page.waitForSelector(".modal:has-text('Help and shortcuts')");
  // The Help screen's surprise (as JuraCAD's): the Windows / Mac buttons clicked 10 times within 5 seconds.
  {
    const win = page.getByRole("radio", { name: "Windows" });
    for (let i = 0; i < 10; i++) await win.click();
    await page.locator(".easter-egg img").waitFor({ timeout: 5_000 });
    // The picture itself arrives (it isn't just an empty frame).
    await page.waitForFunction(() => {
      const img = document.querySelector(".easter-egg img");
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 10_000 });
    await page.locator(".easter-egg").click();
    await page.locator(".easter-egg").waitFor({ state: "detached", timeout: 5_000 });
  }
  await page.keyboard.press("Escape");

  if (process.env.SMOKE_SCREENSHOT === "1") await page.screenshot({ path: join(dist, "smoke.png") });
  if (errors.length) throw new Error(`Console errors:\n${errors.join("\n")}`);
  annotate("notice", "Smoke test", "Drew shapes, exported SVG and DXF, imported, saved, opened, undid: all fine.");
} catch (e) {
  annotate("error", `Smoke test failed at "${step}"`, `${e instanceof Error ? e.message : e}${errors.length ? `\nConsole errors:\n${errors.join("\n")}` : ""}`);
  await page.screenshot({ path: join(dist, "smoke-failure.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
