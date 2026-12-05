import sys, json, re, numpy as np, pikepdf
sys.path.insert(0, "/home/claude/packtools")
import geo, logos, pdfops

def dp(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; d = b - a; L = np.hypot(*d)
    if L < 1e-12: dist = np.hypot(*(pts - a).T)
    else: dist = np.abs(d[0] * (pts[:, 1] - a[1]) - d[1] * (pts[:, 0] - a[0])) / L
    i = int(np.argmax(dist))
    if dist[i] <= tol: return np.array([a, b])
    return np.vstack([dp(pts[: i + 1], tol)[:-1], dp(pts[i:], tol)])

def simplify_loop(l, tol):
    i = int(np.argmax(np.hypot(*(l - l[0]).T)))
    a = dp(np.vstack([l[: i + 1]]), tol); b = dp(np.vstack([l[i:], l[:1]]), tol)
    return np.vstack([a[:-1], b[:-1]])

def art(loops_mm, tol=0.012):
    """Loops in mm with y down -> BrandArt piece: y up, box from (0, 0), simplified."""
    x0, y0, x1, y1 = geo.bbox(loops_mm)
    out = []
    for l in loops_mm:
        s = simplify_loop(l, tol)
        if len(s) >= 3: out.append([[round(float(p[0] - x0), 3), round(float(y1 - p[1]), 3)] for p in s])
    return {"loops": out, "w": round(float(x1 - x0), 3), "h": round(float(y1 - y0), 3)}

def name_from_bx3(svg):
    s, head, vb, wmm, p = logos.read_svg(svg)
    k = wmm / vb[2]
    row = [a for a in p if a[:, 1].min() > 165 and a[:, 1].max() < 179]
    return art([a * k for a in row])

def card_piece(pdf, idx):
    with pikepdf.open(pdf) as d:
        st = d.pages[1].Contents.read_bytes()
    o = pdfops.objects(st)[idx]
    k = 25.4 / 72
    return art([a * k for a in pdfops.subpaths(o, 10)])

if __name__ == "__main__":
    box, peak, ref = sys.argv[1], sys.argv[2], sys.argv[3]
    old = json.load(open(ref))
    new = {"logo": old["logo"], "name": name_from_bx3(box), "info": card_piece(peak, 2), "outline": card_piece(peak, 0)}
    for key in new:
        a, b = old[key], new[key]
        print(key, "w", a["w"], b["w"], "h", a["h"], b["h"], "loops", len(a["loops"]), len(b["loops"]), "pts", sum(map(len, a["loops"])), sum(map(len, b["loops"])))
    if len(sys.argv) > 4: json.dump(new, open(sys.argv[4], "w"), separators=(",", ":"))
