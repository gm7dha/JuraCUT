import re, sys, numpy as np
sys.path.insert(0, "/home/claude/packtools")
import geo
M = "/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf"
L = "/usr/share/fonts/truetype/google-fonts/Lora-Variable.ttf"
PX_PER_MM = 80.0

def read_svg(path):
    s = open(path).read()
    head = s[: s.index("<path")]
    vb = list(map(float, re.search(r'viewBox="([^"]*)"', s).group(1).split()))
    wmm = float(re.search(r'width="([\d.]+)mm"', s).group(1))
    d = re.search(r' d="([^"]*)"', s).group(1)
    return s, head, vb, wmm, geo.svg_subpaths(d)

def in_box(a, box):
    x0, y0, x1, y1 = box
    return a[:, 0].min() >= x0 and a[:, 1].min() >= y0 and a[:, 0].max() <= x1 and a[:, 1].max() <= y1

def traced(polys, step, pad=1.0, rule="nonzero"):
    x0, y0, x1, y1 = geo.bbox(polys)
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad
    W = int(np.ceil((x1 - x0) / step)); H = int(np.ceil((y1 - y0) / step))
    m = geo.fill(polys, x0, y0, step, W, H, rule)
    return geo.trace(m, x0, y0, step)

def stroke_polys(line, width, closed=True, n=10):
    """A polyline drawn with a round pen of `width`: one round-capped quad/disc per piece (filled nonzero together)."""
    r = width / 2; out = []
    pts = np.asarray(line, float)
    segs = list(zip(pts[:-1], pts[1:])) + ([(pts[-1], pts[0])] if closed else [])
    ang = np.linspace(0, 2 * np.pi, 2 * n, endpoint=False)
    for a, b in segs:
        d = b - a; L = np.hypot(*d)
        if L < 1e-9: continue
        nrm = np.array([-d[1], d[0]]) / L * r
        quad = np.array([a + nrm, b + nrm, b - nrm, a - nrm])
        if (quad[1][0]-quad[0][0])*(quad[2][1]-quad[1][1]) - (quad[1][1]-quad[0][1])*(quad[2][0]-quad[1][0]) < 0: quad = quad[::-1]
        out.append(quad)
    for p in pts:
        out.append(np.column_stack([p[0] + r * np.cos(ang), p[1] + r * np.sin(ang)]))
    return out

def write_svg(path, s, kept, new_loops):
    d = geo.svg_d(kept + new_loops)
    out = re.sub(r' d="[^"]*"', ' d="' + d + '"', s, count=1)
    open(path, "w").write(out)
