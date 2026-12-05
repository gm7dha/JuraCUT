"""Split a cairo page content stream into drawn objects (each ending in a paint op), with bboxes."""
import re, sys
TOK = re.compile(rb"\[[^\]]*\]|/[^\s/\[\]()<>]+|\([^)]*\)|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?|[A-Za-z*'\"]+")
PAINT = {b"f", b"f*", b"S", b"B", b"B*", b"b", b"b*", b"n", b"s", b"F"}
def objects(stream: bytes):
    toks = TOK.findall(stream)
    out = []; cur = []; args = []; pts = []; state = []
    for t in toks:
        if re.fullmatch(rb"[A-Za-z*'\"]+", t):
            op = t
            cur.append((op, args))
            if op in (b"m", b"l"): pts.append((float(args[0]), float(args[1])))
            elif op == b"c": pts += [(float(args[i]), float(args[i+1])) for i in (0, 2, 4)]
            elif op == b"re":
                x, y, w, h = map(float, args); pts += [(x, y), (x + w, y + h)]
            if op in PAINT:
                out.append({"ops": cur, "pts": pts, "paint": op.decode()})
                cur = []; pts = []
            args = []
        else:
            args.append(t)
    if cur: out.append({"ops": cur, "pts": [], "paint": None})
    return out
def bbox(o):
    if not o["pts"]: return None
    xs = [p[0] for p in o["pts"]]; ys = [p[1] for p in o["pts"]]
    return (min(xs), min(ys), max(xs), max(ys))
def text(o):
    return b"\n".join(b" ".join(a) + (b" " if a else b"") + op for op, a in o["ops"])

def subpaths(o, steps=8):
    """Flattened subpaths of one drawn object (in its own coordinates)."""
    out = []; cur = []
    for op, a in o["ops"]:
        if op == b"m":
            if len(cur) > 1: out.append(cur)
            cur = [(float(a[0]), float(a[1]))]
        elif op == b"l": cur.append((float(a[0]), float(a[1])))
        elif op == b"c":
            p0 = cur[-1]; p1 = (float(a[0]), float(a[1])); p2 = (float(a[2]), float(a[3])); p3 = (float(a[4]), float(a[5]))
            for k in range(1, steps + 1):
                t = k / steps; u = 1 - t
                cur.append((u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0], u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1]))
        elif op == b"h":
            if len(cur) > 1: out.append(cur)
            cur = []
        elif op == b"re":
            x, y, w, h = map(float, a); out.append([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
    if len(cur) > 1: out.append(cur)
    import numpy as np
    return [np.array(c) for c in out]

def page_streams(pdf_bytes):
    import re
    return re.findall(rb"stream\r?\n(.*?)endstream", pdf_bytes, re.S)
