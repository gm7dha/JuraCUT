import re, numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.basePen import BasePen

def svg_subpaths(d):
    """M/L/Z path data -> list of (N,2) arrays."""
    out = []
    for part in re.split(r"(?=M)", d.strip()):
        nums = re.findall(r"[-+]?\d*\.?\d+", part)
        if len(nums) >= 4:
            a = np.array(list(map(float, nums))).reshape(-1, 2)
            out.append(a)
    return out

def bbox(polys):
    allp = np.vstack(polys)
    return allp[:, 0].min(), allp[:, 1].min(), allp[:, 0].max(), allp[:, 1].max()

def fill(polys, x0, y0, step, W, H, rule="nonzero"):
    """Rasterise polygons: pixel (i,j) centre at (x0+(j+.5)step, y0+(i+.5)step)."""
    edges = []
    for p in polys:
        q = np.roll(p, -1, axis=0)
        edges.append(np.hstack([p, q]))
    E = np.vstack(edges)
    E = E[E[:, 1] != E[:, 3]]
    up = E[:, 3] > E[:, 1]
    ya = np.minimum(E[:, 1], E[:, 3]); yb = np.maximum(E[:, 1], E[:, 3])
    m = np.zeros((H, W), bool)
    xs_c = x0 + (np.arange(W) + 0.5) * step
    for i in range(H):
        y = y0 + (i + 0.5) * step
        sel = (ya <= y) & (yb > y)
        if not sel.any(): continue
        e = E[sel]
        t = (y - e[:, 1]) / (e[:, 3] - e[:, 1])
        x = e[:, 0] + t * (e[:, 2] - e[:, 0])
        w = np.where(up[sel], 1, -1)
        o = np.argsort(x); x = x[o]; w = w[o]
        cw = np.cumsum(w)
        inside = (cw != 0) if rule == "nonzero" else (np.cumsum(np.ones_like(w)) % 2 == 1)
        for k in range(len(x) - 1):
            if inside[k]:
                a = np.searchsorted(xs_c, x[k]); b = np.searchsorted(xs_c, x[k + 1])
                m[i, a:b] = True
    return m

def trace(mask, x0, y0, step):
    """Pixel-centre marching squares without interpolation: 45-degree and straight runs, like the pack's files."""
    m = np.pad(mask, 1).astype(np.uint8)
    H, W = m.shape
    # corners of cell (i,j): pixel centres (i,j) TL, (i,j+1) TR, (i+1,j+1) BR, (i+1,j) BL
    c = m[:-1, :-1] * 8 + m[:-1, 1:] * 4 + m[1:, 1:] * 2 + m[1:, :-1]
    segs = {}
    # edge midpoints in doubled pixel-centre coords: top (2i, 2j+1), right (2i+1, 2j+2), bottom (2i+2, 2j+1), left (2i+1, 2j)
    table = {1: [("l", "b")], 2: [("b", "r")], 3: [("l", "r")], 4: [("r", "t")], 5: [("l", "t"), ("r", "b")], 6: [("b", "t")], 7: [("l", "t")],
             8: [("t", "l")], 9: [("t", "b")], 10: [("t", "r"), ("b", "l")], 11: [("t", "r")], 12: [("r", "l")], 13: [("r", "b")], 14: [("b", "l")]}
    ii, jj = np.nonzero((c != 0) & (c != 15))
    for i, j in zip(ii.tolist(), jj.tolist()):
        mid = {"t": (2 * i, 2 * j + 1), "r": (2 * i + 1, 2 * j + 2), "b": (2 * i + 2, 2 * j + 1), "l": (2 * i + 1, 2 * j)}
        for a, b in table[int(c[i, j])]:
            segs[mid[a]] = mid[b]
    loops = []
    while segs:
        s, n = segs.popitem()
        loop = [s]
        while n != s:
            loop.append(n)
            n = segs.pop(n)
        # merge collinear
        pts = np.array(loop, float)
        keep = []
        L = len(pts)
        for k in range(L):
            a, b, cc = pts[k - 1], pts[k], pts[(k + 1) % L]
            if abs((b[0] - a[0]) * (cc[1] - b[1]) - (b[1] - a[1]) * (cc[0] - b[0])) > 1e-9:
                keep.append(b)
        pts = np.array(keep)
        # doubled pixel-centre coords (row, col) -> design units; padded by 1
        xs = x0 + ((pts[:, 1] / 2 - 1) + 0.5) * step
        ys = y0 + ((pts[:, 0] / 2 - 1) + 0.5) * step
        loops.append(np.stack([xs, ys], 1))
    return loops

def svg_d(loops, nd=3):
    return " ".join("M" + " L".join(f"{p[0]:.{nd}f},{p[1]:.{nd}f}" for p in l) + " Z" for l in loops)

class FlatPen(BasePen):
    def __init__(self, gs, steps=12):
        super().__init__(gs); self.polys = []; self.cur = []; self.steps = steps
    def _moveTo(self, p):
        self.cur = [p]
    def _lineTo(self, p):
        self.cur.append(p)
    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for k in range(1, self.steps + 1):
            t = k / self.steps; u = 1 - t
            self.cur.append((u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0], u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1]))
    def _qCurveToOne(self, p1, p2):
        p0 = self.cur[-1]
        for k in range(1, self.steps + 1):
            t = k / self.steps; u = 1 - t
            self.cur.append((u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0], u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]))
    def _closePath(self):
        if len(self.cur) > 2: self.polys.append(np.array(self.cur))
        self.cur = []
    _endPath = _closePath

_fonts = {}
def font(path, axes):
    key = (path, tuple(sorted(axes.items())))
    if key not in _fonts:
        f = TTFont(path)
        if "fvar" in f and axes: f = instancer.instantiateVariableFont(f, axes)
        _fonts[key] = f
    return _fonts[key]

def kern_pairs(f):
    """Pair kerning from GPOS PairPos (format 1 and 2), first subtable wins."""
    out = {}
    if "GPOS" not in f: return out
    g = f["GPOS"].table
    for li in range(g.LookupList.LookupCount):
        lk = g.LookupList.Lookup[li]
        subs = lk.SubTable
        if lk.LookupType == 9: subs = [s.ExtSubTable for s in subs]
        for st in subs:
            if getattr(st, "LookupType", 2) != 2 and lk.LookupType not in (2, 9): continue
            if not hasattr(st, "Format") or not hasattr(st, "Coverage"): continue
            cov = st.Coverage.glyphs
            if st.Format == 1:
                for i, g1 in enumerate(cov):
                    for pvr in st.PairSet[i].PairValueRecord:
                        v = getattr(pvr.Value1, "XAdvance", 0) if pvr.Value1 else 0
                        out.setdefault((g1, pvr.SecondGlyph), v)
            elif st.Format == 2:
                c1 = st.ClassDef1.classDefs; c2 = st.ClassDef2.classDefs
                for g1 in cov:
                    k1 = c1.get(g1, 0)
                    rec = st.Class1Record[k1]
                    for g2, k2 in list(c2.items()):
                        v = getattr(rec.Class2Record[k2].Value1, "XAdvance", 0) if rec.Class2Record[k2].Value1 else 0
                        if v: out.setdefault((g1, g2), v)
    return out

def text_polys(path, axes, text, size, tracking=0.0, kern=True):
    """Text laid out from x=0 on baseline y=0 (y up, font units scaled so units/em = size). Returns polys, advance list."""
    f = font(path, axes)
    gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    kp = kern_pairs(f) if kern else {}
    k = size / upm
    x = 0.0; polys = []; xs = []
    names = [cmap[ord(ch)] for ch in text]
    for n, name in enumerate(names):
        pen = FlatPen(gs); gs[name].draw(pen)
        for p in pen.polys:
            polys.append(np.column_stack([p[:, 0] * k + x, p[:, 1] * k]))
        xs.append(x)
        adv = gs[name].width * k
        if n + 1 < len(names): adv += kp.get((name, names[n + 1]), 0) * k
        x += adv + (tracking if n + 1 < len(names) else 0)
    return polys, xs, x

def glyph_boxes(polys):
    """Outer subpaths (not inside another's box), sorted left to right, as (x0, y0, x1, y1)."""
    bs = [(p[:, 0].min(), p[:, 1].min(), p[:, 0].max(), p[:, 1].max()) for p in polys]
    outer = []
    for i, b in enumerate(bs):
        inside = any(j != i and o[0] <= b[0] and o[1] <= b[1] and o[2] >= b[2] and o[3] >= b[3] and (o[2]-o[0])*(o[3]-o[1]) > (b[2]-b[0])*(b[3]-b[1]) for j, o in enumerate(bs))
        if not inside: outer.append(b)
    return sorted(outer)

def em_boxes(path, axes, text):
    f = font(path, axes); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    out = []; X = 0.0
    for ch in text:
        g = gs[cmap[ord(ch)]]
        if ch != " ":
            pen = FlatPen(gs); g.draw(pen); a = np.vstack(pen.polys) / upm
            out.append((X + a[:, 0].min(), a[:, 1].min(), X + a[:, 0].max(), a[:, 1].max(), X))
        X += g.width / upm
    return out

def fit_text(path, axes, text, boxes):
    """Least-squares size s, tracking t (per letter), origin ox and baseline by (svg y down) so `text` lands on `boxes`."""
    em = em_boxes(path, axes, text)
    letters = [i for i, ch in enumerate(text) if ch != " "]
    assert len(em) == len(boxes), (len(em), len(boxes))
    rows = []; rhs = []
    for (ex0, ey0, ex1, ey1, _), (bx0, by0, bx1, by1), i in zip(em, boxes, letters):
        rows.append([ex0, i, 1, 0]); rhs.append(bx0)
        rows.append([ex1, i, 1, 0]); rhs.append(bx1)
        rows.append([-ey1, 0, 0, 1]); rhs.append(by0)
        rows.append([-ey0, 0, 0, 1]); rhs.append(by1)
    A = np.array(rows); b = np.array(rhs)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    res = b - A @ sol
    return dict(size=sol[0], tracking=sol[1], ox=sol[2], baseline=sol[3], rms=float(np.sqrt(np.mean(res**2))), worst=float(np.abs(res).max()))

def placed_text(path, axes, text, size, tracking, ox, baseline):
    """Polygons of the text placed in svg (y down) units."""
    f = font(path, axes); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    k = size / upm; X = 0.0; out = []
    for i, ch in enumerate(text):
        g = gs[cmap[ord(ch)]]
        pen = FlatPen(gs); g.draw(pen)
        for p in pen.polys:
            out.append(np.column_stack([ox + (p[:, 0] + X) * k + i * tracking, baseline - p[:, 1] * k]))
        X += g.width
    return out

def text_width(path, axes, text, size, tracking):
    em = em_boxes(path, axes, text)
    return (em[-1][2] - em[0][0]) * size + (len(text) - 1) * tracking, em[0][0] * size

def glyph_groups(polys, slack=0.0):
    """Contours merged into letters where their x ranges overlap; boxes left to right."""
    bs = sorted([(p[:, 0].min(), p[:, 1].min(), p[:, 0].max(), p[:, 1].max()) for p in polys])
    out = []
    for b in bs:
        if out and b[0] < out[-1][2] - slack:
            o = out[-1]; out[-1] = (min(o[0], b[0]), min(o[1], b[1]), max(o[2], b[2]), max(o[3], b[3]))
        else: out.append(b)
    return out
