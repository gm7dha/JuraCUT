import sys, os, re, glob, numpy as np, pikepdf
sys.path.insert(0, "/home/claude/packtools")
import geo, pdfops, scotland
from fontTools.pens.basePen import BasePen
from skimage import measure
M = "/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf"
SRC = "/home/claude/pack/x/Shetland/insert-cards"
GB = "/home/claude/pack/x/Great Britain/insert-cards"
OUT = "/home/claude/pack/out/Scotland/insert-cards"
os.makedirs(OUT, exist_ok=True)
GAP = 0.45
SEP1, SEP2 = "  ·  ", "   ·   "
LAT, LON, PEAK = "56.8° N", "4.2° W", "BEN NEVIS 1,345 m"

class PdfPen(BasePen):
    def __init__(self, gs, tf):
        super().__init__(gs); self.out = []; self.tf = tf
    def _p(self, p):
        x, y = self.tf(p); return f"{x:.3f} {y:.3f}"
    def _moveTo(self, p): self.out.append(self._p(p) + " m"); self.last = p
    def _lineTo(self, p): self.out.append(self._p(p) + " l"); self.last = p
    def _curveToOne(self, a, b, c): self.out.append(f"{self._p(a)} {self._p(b)} {self._p(c)} c"); self.last = c
    def _qCurveToOne(self, a, b):
        p0 = self.last
        c1 = (p0[0] + 2 / 3 * (a[0] - p0[0]), p0[1] + 2 / 3 * (a[1] - p0[1]))
        c2 = (b[0] + 2 / 3 * (a[0] - b[0]), b[1] + 2 / 3 * (a[1] - b[1]))
        self._curveToOne(c1, c2, b)
    def _closePath(self): self.out.append("h")
    _endPath = _closePath

def text_ops(text, size, tr, centre, baseline, wght=600):
    f = geo.font(M, {"wght": wght}); gs = f.getGlyphSet(); cm = f.getBestCmap(); upm = f["head"].unitsPerEm
    k = size / upm
    adv = sum(gs[cm[ord(c)]].width for c in text) * k + (len(text) - 1) * tr
    ox = centre - adv / 2
    out = []; X = 0.0
    for i, ch in enumerate(text):
        g = gs[cm[ord(ch)]]
        x0 = ox + i * tr
        pen = PdfPen(gs, lambda p, X=X, x0=x0: (x0 + (p[0] + X) * k, baseline - p[1] * k))
        g.draw(pen); out += pen.out
        X += g.width
    return "\n".join(out)

def adv_centre(text, size, tr, ox, wght=600):
    f = geo.font(M, {"wght": wght}); gs = f.getGlyphSet(); cm = f.getBestCmap(); upm = f["head"].unitsPerEm
    return ox + (sum(gs[cm[ord(c)]].width for c in text) * size / upm + (len(text) - 1) * tr) / 2

def outline_ops(maxw, maxh, top, cx):
    """Scotland's outline fitted into maxw x maxh, its top at `top`, centred on cx, line 0.016 x the box's diagonal."""
    diag = 82.7
    for _ in range(3):
        s = diag / 82.7
        step = 0.03 * s
        m, x0, y0 = scotland.outline_mask2(diag, 0.016 * diag, GAP * 0.016 * diag, step, blur=0.3 * s, close=0.4 * s, opening=0.25 * s, min_km2=300, smallest=1.0 * s * s, shetland=False)
        ii, jj = np.nonzero(m)
        w = (jj.max() - jj.min() + 1) * step; h = (ii.max() - ii.min() + 1) * step
        k = min(maxw / w, maxh / h)
        if abs(k - 1) < 0.003: break
        diag *= k
    cs = measure.find_contours(np.pad(m, 2).astype(float), 0.5)
    loops = []
    for c in cs:
        c = measure.approximate_polygon(c, tolerance=0.6)
        ys = y0 + (c[:, 0] - 2 + 0.5) * step; xs = x0 + (c[:, 1] - 2 + 0.5) * step
        loops.append(np.column_stack([xs, ys]))
    bx0, by0, bx1, by1 = geo.bbox(loops)
    dx = cx - (bx0 + bx1) / 2; dy = top - by0
    ops = []
    for l in loops:
        l = l + [dx, dy]
        ops.append(f"{l[0,0]:.3f} {l[0,1]:.3f} m")
        ops += [f"{p[0]:.3f} {p[1]:.3f} l" for p in l[1:]]
        ops.append("h")
    print("   outline box", round(bx1 - bx0, 2), "x", round(by1 - by0, 2), "loops", len(loops))
    return "\n".join(ops), [l + [dx, dy] for l in loops]

def raw_object(stream, o):
    """The raw text of an object's path, from its first moveto to its paint op."""
    first = next(a for op, a in o["ops"] if op == b"m")
    head = re.compile(re.escape(first[0]) + rb"\s+" + re.escape(first[1]) + rb"\s+m(?=\s)")
    a = head.search(stream).start()
    paint = re.compile(rb"\s" + re.escape(o["paint"].encode()) + rb"(?=\s)")
    b = paint.search(stream, a).end()
    return stream[a:b]

def swap_tokens(data, old, new):
    """Replace every run of tokens equal to old's tokens (whatever the white space between them) with new."""
    toks = [(m.start(), m.end()) for m in re.finditer(rb"\S+", data)]
    joined = b" ".join(data[a:b] for a, b in toks)
    starts = []; pos = 0
    for a, b in toks:
        starts.append(pos); pos += (b - a) + 1
    import bisect
    want = b" ".join(old.split())
    out = []; last = 0; n = 0; i = joined.find(want)
    while i >= 0:
        k0 = bisect.bisect_left(starts, i); k1 = bisect.bisect_left(starts, i + len(want)) - 1
        if starts[k0] != i: i = joined.find(want, i + 1); continue
        out.append(data[last:toks[k0][0]]); out.append(new); last = toks[k1][1]; n += 1
        i = joined.find(want, i + len(want))
    out.append(data[last:])
    return b"".join(out), n

def objs(path, page=1):
    with pikepdf.open(path) as pdf:
        st = pdf.pages[page].Contents.read_bytes() if not isinstance(pdf.pages[page].Contents, pikepdf.Array) else b"".join(c.read_bytes() for c in pdf.pages[page].Contents)
    return st, pdfops.objects(st)

def fitted(o, text, wght=600):
    return geo.fit_text(M, {"wght": wght}, text, geo.glyph_groups(pdfops.subpaths(o, 12)))

def build(kind, idx, outline_box):
    st, ob = objs(f"{SRC}/shetland-card-{kind}-A6.pdf")
    reps = []
    # Outline
    i_out, i_name, i_det = idx
    ops, loops = outline_ops(*outline_box)
    reps.append((raw_object(st, ob[i_out]), (ops + "\nf*").encode()))
    # Name
    old = "SHETLAND"; fn = fitted(ob[i_name], old)
    c = adv_centre(old, fn["size"], fn["tracking"], fn["ox"])
    reps.append((raw_object(st, ob[i_name]), (text_ops("SCOTLAND", fn["size"], fn["tracking"], c, fn["baseline"]) + "\nf").encode()))
    # Details
    if kind == "peak":
        oldd = f"60.4° N{SEP1}1.4° W{SEP2}RONAS HILL 450 m"; newd = f"{LAT}{SEP1}{LON}{SEP2}{PEAK}"
    else:
        oldd = "60.4° N · 1.4° W"; newd = f"{LAT} · {LON}"
    fd = fitted(ob[i_det], oldd)
    print("  ", kind, "details fit rms", round(fd["rms"], 4), "name rms", round(fn["rms"], 4))
    c = adv_centre(oldd, fd["size"], fd["tracking"], fd["ox"])
    reps.append((raw_object(st, ob[i_det]), (text_ops(newd, fd["size"], fd["tracking"], c, fd["baseline"]) + "\nf").encode()))
    if kind == "rules":
        gst, gob = objs(f"{GB}/gb-card-rules-A6.pdf")
        reps.append((raw_object(st, ob[3]), raw_object(gst, gob[3])))
    for size in ("A6", "A4-4up"):
        src = f"{SRC}/shetland-card-{kind}-{size}.pdf"
        with pikepdf.open(src) as pdf:
            for pi, page in enumerate(pdf.pages):
                cont = page.Contents
                data = b"".join(c.read_bytes() for c in cont) if isinstance(cont, pikepdf.Array) else cont.read_bytes()
                n0 = 0
                for a, b in reps:
                    data, n = swap_tokens(data, a, b); n0 += n
                if pi == 1 or n0:
                    print("    ", size, "page", pi + 1, "replaced", n0)
                page.Contents = pdf.make_stream(data)
            pdf.save(f"{OUT}/scotland-card-{kind}-{size}.pdf")
    return loops

if __name__ == "__main__":
    build("peak", (0, 1, 2), (81.2, 70.4, 30.0, 209.76))
    build("rules", (0, 1, 2), (81.25, 135.4, 36.3, 79.37))
    build("monogram", (9, 10, 11), (92.1, 151.7, 42.2, 334.49))
