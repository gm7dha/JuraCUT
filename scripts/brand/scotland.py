import json, numpy as np, sys
sys.path.insert(0, "/home/claude/packtools")
import geo
from scipy import ndimage
GEO = "/home/claude/pack/scotland.geojson"
LAT0 = 56.5

def land_polys(min_km2=60, shetland=True):
    g = json.load(open(GEO))
    out = []
    for poly in g["coordinates"]:
        r = np.array(poly[0])
        if not shetland and r[:, 1].mean() > 59.7: continue
        x = r[:, 0] * np.cos(np.radians(LAT0)) * 111.32; y = r[:, 1] * 110.57
        a = 0.5 * abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
        if a >= min_km2: out.append(np.column_stack([x, -y]))  # y down
    return out

def grow(m, r, step):
    return ndimage.distance_transform_edt(~m) * step <= r
def shrink(m, r, step):
    return ndimage.distance_transform_edt(m) * step > r

def outline_mask(diag, line_w, min_gap, step, shetland=True, min_km2=60, close=None, smallest=None, opening=None, blur=0.0):
    """The coast drawn as a line `line_w` wide (drawing units), Cricut-safe: no white gap or black line under `min_gap`.
    Returns (mask, x0, y0) with pixel centres at x0+(j+.5)step; the drawing centred on (0, 0), its box diagonal `diag`."""
    polys = land_polys(min_km2, shetland)
    x0, y0, x1, y1 = geo.bbox(polys)
    k = (diag - line_w * np.sqrt(2)) / np.hypot(x1 - x0, y1 - y0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    polys = [np.column_stack([(p[:, 0] - cx) * k, (p[:, 1] - cy) * k]) for p in polys]
    bx0, by0, bx1, by1 = geo.bbox(polys)
    pad = line_w * 2 + min_gap
    X0, Y0 = bx0 - pad, by0 - pad
    W = int(np.ceil((bx1 - bx0 + 2 * pad) / step)); H = int(np.ceil((by1 - by0 + 2 * pad) / step))
    land = geo.fill(polys, X0, Y0, step, W, H, "evenodd")
    if blur:
        land = ndimage.gaussian_filter(land.astype(float), blur / step) > 0.5
    # Narrow inlets and channels filled, slivers of land taken off, lochs filled.
    c = close if close is not None else (line_w + min_gap) * 0.5
    land = shrink(grow(land, c, step), c, step)
    o = c if opening is None else opening
    land = grow(shrink(land, o, step), o, step)
    land = ndimage.binary_fill_holes(land)
    lab, n = ndimage.label(land)
    sizes = ndimage.sum(land, lab, range(1, n + 1)) * step * step
    least = smallest if smallest is not None else (line_w * 3) ** 2
    land = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= least])
    # The line: everything within line_w/2 of the coast.
    din = ndimage.distance_transform_edt(land) * step
    dout = ndimage.distance_transform_edt(~land) * step
    line = ((din <= line_w / 2) & land) | ((dout <= line_w / 2) & ~land)
    # White gaps narrower than min_gap filled in.
    white = ~line
    lab, n = ndimage.label(white)
    opened = grow(shrink(white, min_gap / 2, step), min_gap / 2, step)
    line = line | (white & ~opened)
    # Specks of white left (whole little holes) filled too.
    lab, n = ndimage.label(~line)
    if n:
        sizes = ndimage.sum(~line, lab, range(1, n + 1)) * step * step
        tiny = [i + 1 for i, s in enumerate(sizes) if s < min_gap * min_gap]
        line = line | np.isin(lab, tiny)
    return line, X0, Y0

def check(mask, step, min_gap):
    """(narrow white px, thin black px) under min_gap."""
    white = ~mask
    op_w = grow(shrink(white, min_gap / 2 * 0.98, step), min_gap / 2 * 0.98, step)
    op_b = grow(shrink(mask, min_gap / 2 * 0.98, step), min_gap / 2 * 0.98, step)
    return int((white & ~op_w).sum()), int((mask & ~op_b).sum())

def outline_mask2(diag, line_w, min_gap, step, shetland=True, min_km2=150, blur=0.5, close=0.6, opening=0.4, smallest=None):
    """Each land piece smoothed on its own (so islands stay islands), drawn as a line, then gaps under min_gap filled."""
    polys = land_polys(min_km2, shetland)
    x0, y0, x1, y1 = geo.bbox(polys)
    k = (diag - line_w * np.sqrt(2)) / np.hypot(x1 - x0, y1 - y0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    polys = [np.column_stack([(p[:, 0] - cx) * k, (p[:, 1] - cy) * k]) for p in polys]
    bx0, by0, bx1, by1 = geo.bbox(polys)
    pad = line_w * 2 + min_gap
    X0, Y0 = bx0 - pad, by0 - pad
    W = int(np.ceil((bx1 - bx0 + 2 * pad) / step)); H = int(np.ceil((by1 - by0 + 2 * pad) / step))
    line = np.zeros((H, W), bool)
    least = smallest if smallest is not None else (line_w * 2.5) ** 2
    for p in polys:
        px0, py0, px1, py1 = geo.bbox([p])
        m0 = 3 * (blur + close + line_w)
        j0 = max(0, int((px0 - m0 - X0) / step)); i0 = max(0, int((py0 - m0 - Y0) / step))
        j1 = min(W, int((px1 + m0 - X0) / step) + 1); i1 = min(H, int((py1 + m0 - Y0) / step) + 1)
        land = geo.fill([p], X0 + j0 * step, Y0 + i0 * step, step, j1 - j0, i1 - i0, "evenodd")
        if blur: land = ndimage.gaussian_filter(land.astype(float), blur / step) > 0.5
        land = shrink(grow(land, close, step), close, step)
        land = grow(shrink(land, opening, step), opening, step)
        land = ndimage.binary_fill_holes(land)
        lab, n = ndimage.label(land)
        if not n: continue
        sizes = ndimage.sum(land, lab, range(1, n + 1)) * step * step
        land = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= least])
        din = ndimage.distance_transform_edt(land) * step
        dout = ndimage.distance_transform_edt(~land) * step
        band = ((din <= line_w / 2) & land) | ((dout <= line_w / 2) & ~land)
        line[i0:i1, j0:j1] |= band
    white = ~line
    opened = grow(shrink(white, min_gap / 2, step), min_gap / 2, step)
    line = line | (white & ~opened)
    lab, n = ndimage.label(~line)
    if n:
        sizes = ndimage.sum(~line, lab, range(1, n + 1)) * step * step
        line = line | np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 4 * min_gap * min_gap])
    return line, X0, Y0

def cricut_safe(line, step, min_gap, rounds=8):
    """Fill white gaps and drop black slivers narrower than min_gap, until neither is left."""
    r = min_gap / 2
    for _ in range(rounds):
        white = ~line
        line = line | (white & ~grow(shrink(white, r, step), r, step))
        line = grow(shrink(line, r, step), r, step) | (line & ~grow(shrink(line, r, step), r * 1.6, step) & False)
        lab, n = ndimage.label(~line)
        if n:
            sizes = ndimage.sum(~line, lab, range(1, n + 1)) * step * step
            line = line | np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 4 * min_gap * min_gap])
        lab, n = ndimage.label(line)
        if n:
            sizes = ndimage.sum(line, lab, range(1, n + 1)) * step * step
            line = line & ~np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 4 * min_gap * min_gap])
        if check(line, step, min_gap) == (0, 0): break
    return line
