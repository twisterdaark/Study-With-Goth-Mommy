"""Posterize a reference into flat colour regions and trace each region's outline as polygons (marching squares).
usage: python3 -I vectorize.py in.png out.json K [maxside]"""
import sys, json
import numpy as np
from PIL import Image, ImageFilter
src, out, K = sys.argv[1], sys.argv[2], int(sys.argv[3])
maxside = int(sys.argv[4]) if len(sys.argv) > 4 else 0
im = Image.open(src).convert('RGB')
if maxside and max(im.size) > maxside:
    s = maxside / max(im.size); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
up = float(sys.argv[5]) if len(sys.argv) > 5 else 1
if up != 1: im = im.resize((round(im.width * up), round(im.height * up)), Image.LANCZOS)
W, H = im.size
sm = im.filter(ImageFilter.MedianFilter(3))
# ink: dark line art, found before smoothing so thin strokes survive
g = np.asarray(im.convert('L'), dtype=np.float32)
loc = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(6 * up)), dtype=np.float32)
ink = (g < loc * 0.62) & (g < 60)
a = np.asarray(sm, dtype=np.float32).reshape(-1, 3)
# k-means (k-means++ init) on a sample, then assign all pixels
rng = np.random.default_rng(1)
samp = a[rng.choice(len(a), min(60000, len(a)), replace=False)]
C = [samp[rng.integers(len(samp))]]
for _ in range(K - 1):
    d = np.min(((samp[:, None, :] - np.array(C)[None]) ** 2).sum(-1), 1)
    C.append(samp[rng.choice(len(samp), p=d / d.sum())])
C = np.array(C)
for _ in range(25):
    lab = np.argmin(((samp[:, None, :] - C[None]) ** 2).sum(-1), 1)
    for k in range(K):
        if (lab == k).any(): C[k] = samp[lab == k].mean(0)
lab = np.empty(len(a), np.int32)
for i in range(0, len(a), 200000):
    lab[i:i+200000] = np.argmin(((a[i:i+200000, None, :] - C[None]) ** 2).sum(-1), 1)
L = lab.reshape(H, W)
# remove speckle: mode filter on the label map
Li = Image.fromarray(L.astype(np.uint8)).filter(ImageFilter.ModeFilter(3))
L = np.asarray(Li).astype(np.int32)

def loops(mask):
    m = np.pad(mask.astype(np.uint8), 1)
    # corner values: tl, tr, br, bl -> case
    tl, tr, br, bl = m[:-1, :-1], m[:-1, 1:], m[1:, 1:], m[1:, :-1]
    case = tl * 8 + tr * 4 + br * 2 + bl
    ys, xs = np.nonzero((case > 0) & (case < 15))
    # edges as midpoints: top (x+.5,y), right (x+1,y+.5), bottom (x+.5,y+1), left (x,y+.5)
    # segment table oriented so filled region is on the left (gives consistent winding)
    T = {1: [('l', 'b')], 2: [('b', 'r')], 3: [('l', 'r')], 4: [('r', 't')], 5: [('l', 't'), ('r', 'b')], 6: [('b', 't')], 7: [('l', 't')],
         8: [('t', 'l')], 9: [('t', 'b')], 10: [('t', 'r'), ('b', 'l')], 11: [('t', 'r')], 12: [('r', 'l')], 13: [('r', 'b')], 14: [('b', 'l')]}
    def pt(x, y, e):
        return {'t': (2 * x + 1, 2 * y), 'r': (2 * x + 2, 2 * y + 1), 'b': (2 * x + 1, 2 * y + 2), 'l': (2 * x, 2 * y + 1)}[e]
    nxt = {}
    for y, x in zip(ys.tolist(), xs.tolist()):
        for a_, b_ in T[int(case[y, x])]:
            nxt[pt(x, y, a_)] = pt(x, y, b_)
    res = []
    while nxt:
        s, p = next(iter(nxt.items()))
        start = s; poly = [start]; cur = nxt.pop(start)
        while cur != start and cur in nxt:
            poly.append(cur); cur = nxt.pop(cur)
        if len(poly) > 2: res.append([((px / 2) - 1, (py / 2) - 1) for px, py in poly])
    return res

def rdp(P, eps):
    P = np.array(P)
    if len(P) < 4: return P.tolist()
    keep = np.zeros(len(P), bool); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        i, j = st.pop()
        if j <= i + 1: continue
        a_, b_ = P[i], P[j]; d = b_ - a_; n = np.hypot(*d) or 1
        v = P[i+1:j] - a_
        dist = np.abs(d[0] * v[:, 1] - d[1] * v[:, 0]) / n
        k = int(np.argmax(dist)) + i + 1
        if dist[k - i - 1] > eps: keep[k] = True; st += [(i, k), (k, j)]
    return P[keep].tolist()

def area(P):
    P = np.array(P); return 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])

layers = []
counts = [(int((L == k).sum()), k) for k in range(K)]
for cnt, k in sorted(counts, reverse=True):
    if cnt == 0: continue
    mask = (L == k)
    # grow 1px under later layers so no seams show between regions
    mk = np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(3))) > 0
    ls = []
    for P in loops(mk):
        if abs(area(P)) < 6: continue
        A = np.array(P)
        # smooth the marching-squares staircase (circular moving average)
        A = (np.roll(A, 1, 0) + 2 * A + np.roll(A, -1, 0)) / 4
        Q = A.tolist()
        if len(Q) >= 3: ls.append([[round(x, 1), round(y, 1)] for x, y in Q])
    col = '#%02x%02x%02x' % tuple(int(v) for v in C[k])
    layers.append({'color': col, 'loops': ls})
ls = []
inkm = np.asarray(Image.fromarray(ink.astype(np.uint8) * 255).filter(ImageFilter.ModeFilter(3))) > 0
for P in loops(inkm):
    if abs(area(P)) < 3 * up * up: continue
    A = np.array(P); A = (np.roll(A, 1, 0) + 2 * A + np.roll(A, -1, 0)) / 4
    ls.append([[round(x, 1), round(y, 1)] for x, y in A.tolist()])
layers.append({'color': '#0b0710', 'loops': ls})
json.dump({'w': W, 'h': H, 'layers': layers}, open(out, 'w'))
print(W, H, sum(len(l['loops']) for l in layers), 'loops', sum(len(p) for l in layers for p in l['loops']), 'points')
