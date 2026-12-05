import sys, os, glob, numpy as np
sys.path.insert(0, "/home/claude/packtools")
import geo, logos, scotland
SRC = "/home/claude/pack/x/Shetland/box-logos-110mm"
OUT = "/home/claude/pack/out/Scotland/box-logos-110mm"
os.makedirs(OUT, exist_ok=True)
CAP, MIXED, OLDCAP, OLDMIXED = "SCOTLAND", "Scotland", "SHETLAND", "Shetland"
ROWS = {"BX1": ("peak-wave", (0, 119, 999, 140), logos.L, True), "BX2": ("stacked-horizon", (0, 145, 999, 155), logos.M, False),
        "BX3": ("island-emblem", (0, 165, 999, 179), logos.M, False), "BX4": ("ruled-name", (75, 111, 225, 127), logos.M, False)}
AX = {"wght": 700}

def advance(path, text, size, tr):
    f = geo.font(path, AX); gs = f.getGlyphSet(); cm = f.getBestCmap(); upm = f["head"].unitsPerEm
    return sum(gs[cm[ord(c)]].width for c in text) * size / upm + (len(text) - 1) * tr

def island(step):
    unit = 110 / 201.25
    m, x0, y0 = scotland.outline_mask2(82.7, 1.22, 0.6 / unit, step, blur=0.3, close=0.4, opening=0.25, min_km2=300, smallest=1.0, shetland=False)
    loops = geo.trace(m, x0, y0, step)
    bx0, by0, bx1, by1 = geo.bbox(loops)
    dx, dy = 149.95 - (bx0 + bx1) / 2, 69.99 - (by0 + by1) / 2
    return [l + [dx, dy] for l in loops]

for bx, (kind, box, path, mixed) in ROWS.items():
    src = f"{SRC}/shetland-{bx}-{kind}.svg"
    s, head, vb, wmm, p = logos.read_svg(src)
    step = (vb[2] / wmm) / logos.PX_PER_MM
    old_txt, new_txt = (OLDMIXED, MIXED) if mixed else (OLDCAP, CAP)
    old = [a for a in p if logos.in_box(a, box) and (a[:, 1].max() - a[:, 1].min()) > 2.5]
    fit = geo.fit_text(path, AX, old_txt, geo.glyph_boxes(old))
    print(bx, "fit rms", round(fit["rms"], 4))
    keep = [a for a in p if not any(a is o for o in old)]
    old_ox = fit["ox"]; old_adv = advance(path, old_txt, fit["size"], fit["tracking"])
    new_adv = advance(path, new_txt, fit["size"], fit["tracking"])
    ox = old_ox + (old_adv - new_adv) / 2
    new = logos.traced(geo.placed_text(path, AX, new_txt, fit["size"], fit["tracking"], ox, fit["baseline"]), step)
    if bx == "BX4":
        dashes = [a for a in keep if a[:, 1].min() > 111 and (a[:, 1].max() - a[:, 1].min()) < 2]
        keep = [a for a in keep if not any(a is d for d in dashes)]
        for d in dashes:
            if d[:, 0].max() < old_ox: keep.append(d + [ox - old_ox, 0])
            else: keep.append(d + [(ox + new_adv) - (old_ox + old_adv), 0])
    if bx == "BX3":
        keep = [a for a in keep if not np.all(np.hypot(a[:, 0] - 149.95, a[:, 1] - 69.99) < 50)]
        new += island(step)
    logos.write_svg(f"{OUT}/scotland-{bx}-{kind}.svg", s, keep, new)
    print("wrote", bx, len(keep), "+", len(new))
