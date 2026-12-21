"""Velvet Parlour: a marble fireplace with a portrait above it, tall windows in velvet drapes, a candle
chandelier, two wingback armchairs and a tea table, firelight against the blue night in the windows."""
import sys

import numpy as np

from paint import C, Cam, Painter, Path, cuboid, fbm, mix, save_anchors

OUT = sys.argv[1] if len(sys.argv) > 1 else __file__.replace('art/rooms/parlour.py', 'src/assets/art/parlour.webp')
p = Painter(seed=23)
W, H = p.w, p.h
cam = Cam(f=720, cx=800, cy=500, eye=1.45, pitch=4)
rng = np.random.default_rng(23)

blot = fbm(W, H, 60, 4, 51)
fine = fbm(W, H, 10, 3, 52)
wood = fbm(W, H, 30, 4, 53, aniso=(1, 6))
velv = fbm(W, H, 26, 3, 54, aniso=(1, 4))

BZ, HW, CEIL = 6.4, 4.9, 4.3

# damask: a repeating motif in screen space, scaled to the back wall
ox, oy = cam(0, 0, BZ)
ppm = cam(1, 0, BZ)[0] - ox


def damask(X, Y):
    u = (X - ox) / ppm / 0.42
    v = (oy - Y) / ppm / 0.56
    fu, fv = u - np.floor(u) - 0.5, v - np.floor(v) - 0.5
    # a pointed oval medallion with a stem, alternating rows offset
    shift = (np.floor(v) % 2) * 0.5
    fu2 = (u + shift) - np.floor(u + shift) - 0.5
    d = (fu2 / 0.32) ** 2 + (fv / 0.42) ** 2 * (1 + 2.2 * np.abs(fu2))
    motif = (d < 1).astype(np.float32) * (1 - ((d > 0.55) & (d < 0.7)).astype(np.float32))
    stem = ((np.abs(fu2) < 0.03) & (np.abs(fv) < 0.5)).astype(np.float32)
    k = np.clip(motif + stem * 0.7, 0, 1)
    return mix(C('#2c0c22'), C('#4a1a36'), k[..., None])


# ---------- shell ----------
p.fill(p.rect(0, 0, W, H), C('#1a0a10'))
ceil = cam.pts([(-HW, CEIL, 0.6), (HW, CEIL, 0.6), (HW, CEIL, BZ), (-HW, CEIL, BZ)])
p.fill(p.poly(ceil), C('#1e1014'))
for t in np.linspace(-HW, HW, 9):
    p.fill(p.line(cam.pts([(t, CEIL, 0.6), (t, CEIL, BZ)]), 2), C('#2e1a1e'))
back = cam.pts([(-HW, 0, BZ), (HW, 0, BZ), (HW, CEIL, BZ), (-HW, CEIL, BZ)])
bm = p.poly(back)
p.fill(bm, damask)
p.texture(bm, blot, 0.25)
for s in (-1, 1):
    side = cam.pts([(s * HW, 0, 0.6), (s * HW, 0, BZ), (s * HW, CEIL, BZ), (s * HW, CEIL, 0.6)])
    sm = p.poly(side)
    p.fill(sm, damask)
    p.shade(sm, 0.7)
    p.texture(sm, blot, 0.3)
    # wainscot on the side walls
    wain = cam.pts([(s * HW, 0, 0.6), (s * HW, 0, BZ), (s * HW, 1.0, BZ), (s * HW, 1.0, 0.6)])
    p.fill(p.poly(wain), C('#2a1410'))
    p.texture(p.poly(wain), wood, 0.3)
    p.fill(p.line(cam.pts([(s * HW, 1.0, 0.6), (s * HW, 1.0, BZ)]), 4), C('#6a4224'))
    for z in np.arange(1.0, BZ, 0.9):
        pan = cam.pts([(s * HW, 0.15, z), (s * HW, 0.15, z + 0.7), (s * HW, 0.85, z + 0.7), (s * HW, 0.85, z)])
        p.fill(p.line(pan + [pan[0]], 1.5), C('#140806'))
    # side wall portraits, foreshortened
    for z, (h0, h1) in [(2.6, (1.6, 2.7)), (4.6, (1.8, 2.6))]:
        fr = cam.pts([(s * (HW - 0.02), h0, z - 0.4), (s * (HW - 0.02), h0, z + 0.4), (s * (HW - 0.02), h1, z + 0.4), (s * (HW - 0.02), h1, z - 0.4)])
        p.fill(p.poly(fr), C('#8a6a2a'))
        ins = cam.pts([(s * (HW - 0.03), h0 + 0.08, z - 0.32), (s * (HW - 0.03), h0 + 0.08, z + 0.32), (s * (HW - 0.03), h1 - 0.08, z + 0.32), (s * (HW - 0.03), h1 - 0.08, z - 0.32)])
        p.fill(p.poly(ins), lambda X, Y: mix(C('#2a1a2e'), C('#4a2a3a'), np.clip((Y - ins[2][1]) / 160, 0, 1)[..., None]))
# crown moulding and back wainscot
p.fill(p.line(cam.pts([(-HW, CEIL - 0.05, BZ), (HW, CEIL - 0.05, BZ)]), 10), C('#3a2016'))
p.fill(p.line(cam.pts([(-HW, CEIL - 0.13, BZ), (HW, CEIL - 0.13, BZ)]), 3), C('#8a6a3a'))
wain = cam.pts([(-HW, 0, BZ), (HW, 0, BZ), (HW, 1.0, BZ), (-HW, 1.0, BZ)])
p.fill(p.poly(wain), C('#2a1410'))
p.texture(p.poly(wain), wood, 0.3)
p.fill(p.line([wain[3], wain[2]], 4), C('#6a4224'))
for x in np.arange(-HW + 0.1, HW, 0.8):
    pan = cam.pts([(x, 0.15, BZ), (x + 0.65, 0.15, BZ), (x + 0.65, 0.85, BZ), (x, 0.85, BZ)])
    p.fill(p.line(pan + [pan[0]], 1.5), C('#140806'))

# floor: parquet with a big rug
floor = cam.pts([(-HW, 0, 0.6), (HW, 0, 0.6), (HW, 0, BZ), (-HW, 0, BZ)])
fm = p.poly(floor)
p.fill(fm, C('#2a160e'))
for i, x in enumerate(np.arange(-HW, HW, 0.22)):
    pl = cam.pts([(x, 0, 0.6), (x + 0.22, 0, 0.6), (x + 0.22, 0, BZ), (x, 0, BZ)])
    p.fill(p.poly(pl), C('#2a160e', 0.8 + 0.4 * ((i * 41) % 7) / 7))
p.texture(fm, wood, 0.25)
rug = cam.pts([(-3.0, 0.01, 1.4), (3.0, 0.01, 1.4), (3.0, 0.01, 5.3), (-3.0, 0.01, 5.3)])
p.fill(p.poly(rug), C('#4a1020'))
p.texture(p.poly(rug), fine, 0.35)
for d, col, w_ in [(0.15, '#b08a3a', 3), (0.3, '#1e0a14', 6), (0.5, '#8a5a2a', 2)]:
    q = cam.pts([(-3.0 + d, 0.012, 1.4 + d), (3.0 - d, 0.012, 1.4 + d), (3.0 - d, 0.012, 5.3 - d), (-3.0 + d, 0.012, 5.3 - d)])
    p.fill(p.line(q + [q[0]], w_), C(col))
med = cam(0, 0.013, 3.35)
p.fill(p.ellipse(med[0], med[1], 260, 52), C('#2a0c1a'))
p.fill(p.ellipse(med[0], med[1], 200, 38), C('#4a1428'))
p.fill(p.ellipse(med[0], med[1], 120, 22), C('#5a3a1a'))

# ---------- windows with velvet drapes ----------
WIN = []
for s in (-1, 1):
    xc = s * 3.25
    sill, top, hw = 0.95, 3.35, 0.62
    outline = [(xc - hw, sill, BZ), (xc + hw, sill, BZ), (xc + hw, top - hw * 0.6, BZ)] + [(xc + np.cos(t) * hw, top - hw * 0.6 + np.sin(t) * hw * 0.6, BZ) for t in np.linspace(0, np.pi, 18)] + [(xc - hw, top - hw * 0.6, BZ)]
    op = cam.pts(outline)
    p.fill(p.poly(cam.pts([(xc - hw - 0.1, sill - 0.08, BZ), (xc + hw + 0.1, sill - 0.08, BZ), (xc + hw + 0.1, top + 0.1, BZ), (xc - hw - 0.1, top + 0.1, BZ)])), C('#2a1610'))
    gm = p.poly(op)
    y0, y1 = min(q[1] for q in op), max(q[1] for q in op)
    p.fill(gm, lambda X, Y: mix(C('#141a48'), C('#3a2a58'), np.clip((Y - y0) / (y1 - y0), 0, 1)[..., None]), emit=True)
    x0_, x1_ = min(q[0] for q in op), max(q[0] for q in op)
    for _ in range(10):
        sx, sy = rng.uniform(x0_, x1_), rng.uniform(y0, y0 + (y1 - y0) * 0.6)
        p.fill(p.clip(p.ellipse(sx, sy, 1, 1), gm), C('#ffffff', rng.uniform(0.4, 0.9)), emit=True)
    if s < 0:
        mx, my = (x0_ + x1_) / 2 + 18, y0 + (y1 - y0) * 0.3
        p.glow(p.clip(p.ellipse(mx, my, 60, 60, soft=20), gm), C('#8a86d0'), 0.4)
        p.fill(p.clip(p.ellipse(mx, my, 22, 22), gm), C('#fff8e8'), emit=True)
        p.fill(p.clip(p.ellipse(mx + 9, my - 5, 19, 19), gm), C('#1e2050'), emit=True)
        p.anchor('moon', mx, my, 22)
    # tree tops outside
    tt = [(x0_, y1)] + [(x0_ + (x1_ - x0_) * t, y1 - 60 - 30 * np.sin(t * 9 + s) - 20 * np.sin(t * 23)) for t in np.linspace(0, 1, 30)] + [(x1_, y1)]
    p.fill(p.clip(p.poly(tt), gm), C('#0a0c1e'), emit=True)
    # muntins
    for t in (1 / 3, 2 / 3):
        p.fill(p.line(cam.pts([(xc - hw, sill + (top - sill) * t * 0.85, BZ), (xc + hw, sill + (top - sill) * t * 0.85, BZ)]), 3), C('#1a0e0a'))
    p.fill(p.line(cam.pts([(xc, sill, BZ), (xc, top, BZ)]), 4), C('#1a0e0a'))
    WIN.append((xc, sill, top, hw, op))
    # drapes: folds of velvet over both edges, tied back with gold tassels
    for d in (-1, 1):
        ex = xc + d * (hw + 0.28)
        ix = xc + d * (hw - 0.22)
        drape = cam.pts([(ex, CEIL - 0.25, BZ - 0.12), (ix, CEIL - 0.25, BZ - 0.12), (ix + d * 0.06, 2.4, BZ - 0.12), (xc + d * (hw + 0.05), 1.5, BZ - 0.12), (ix + d * 0.1, 0.6, BZ - 0.12), (ix - d * 0.05, 0.0, BZ - 0.12), (ex + d * 0.06, 0.0, BZ - 0.12)])
        m = p.poly(drape)
        xa, xb = drape[0][0], drape[1][0]

        def folds(X, Y, xa=xa, xb=xb):
            t = (X - min(xa, xb)) / (abs(xb - xa) + 1e-3)
            f = 0.5 + 0.5 * np.cos(t * np.pi * 7 + np.sin(Y / 60) * 0.6)
            return mix(C('#2a0612'), C('#8a1c3a'), (f ** 1.6)[..., None])

        p.fill(m, folds)
        p.texture(m, velv, 0.3)
        tie = cam(xc + d * (hw + 0.08), 1.5, BZ - 0.15)
        p.fill(p.ellipse(tie[0], tie[1], 11, 7), C('#c9a24a'))
        p.fill(p.poly([(tie[0] - 5, tie[1] + 4), (tie[0] + 5, tie[1] + 4), (tie[0] + 8, tie[1] + 34), (tie[0] - 8, tie[1] + 34)]), C('#a8823a'))
    val = cam.pts([(xc - hw - 0.45, CEIL - 0.1, BZ - 0.14), (xc + hw + 0.45, CEIL - 0.1, BZ - 0.14), (xc + hw + 0.45, CEIL - 0.55, BZ - 0.14), (xc, CEIL - 0.75, BZ - 0.14), (xc - hw - 0.45, CEIL - 0.55, BZ - 0.14)])
    p.fill(p.poly(val), lambda X, Y: mix(C('#6a1430'), C('#300818'), np.clip((Y - val[0][1]) / 70, 0, 1)[..., None]))
    p.fill(p.line(val[2:] + [val[2]][:0], 3), C('#c9a24a'))

# small oval portraits between windows and fireplace
for s in (-1, 1):
    c_ = cam(s * 1.95, 2.45, BZ)
    rx, ry = ppm * 0.32, ppm * 0.42
    p.fill(p.ellipse(c_[0], c_[1], rx + 8, ry + 8), C('#a8823a'))
    p.fill(p.ellipse(c_[0], c_[1], rx + 3, ry + 3), C('#5a3a16'))
    p.fill(p.ellipse(c_[0], c_[1], rx, ry), lambda X, Y, c_=c_: mix(C('#6a4a5a'), C('#2a1a28'), np.clip(np.hypot(X - c_[0], Y - c_[1]) / 50, 0, 1)[..., None]))
    # a profile silhouette: head, neck and shoulders, facing the fireplace
    hx, hy = c_[0] - s * 2, c_[1] - ry * 0.18
    sil = Path(hx - s * 14, hy - 20).c(hx + s * 2, hy - 34, hx + s * 22, hy - 24, hx + s * 20, hy - 6).l(hx + s * 25, hy + 2).l(hx + s * 19, hy + 6).c(hx + s * 18, hy + 14, hx + s * 12, hy + 16, hx + s * 8, hy + 18).l(hx + s * 8, hy + 26).c(hx + s * 30, hy + 32, hx + s * 34, hy + 48, hx + s * 30, hy + ry * 0.75).l(hx - s * 36, hy + ry * 0.75).c(hx - s * 34, hy + 40, hx - s * 22, hy + 28, hx - s * 10, hy + 26).c(hx - s * 30, hy + 10, hx - s * 30, hy - 10, hx - s * 14, hy - 20).pts
    p.fill(p.poly(sil), C('#120a12'))

# ---------- fireplace ----------
FX = 0.0
sur = cam.pts([(-1.15, 0, BZ - 0.05), (1.15, 0, BZ - 0.05), (1.15, 1.3, BZ - 0.05), (-1.15, 1.3, BZ - 0.05)])
m = p.poly(sur)
p.fill(m, lambda X, Y: mix(C('#3a3440'), C('#24202a'), np.clip((X - sur[0][0]) / (sur[1][0] - sur[0][0]), 0, 1)[..., None]))
p.texture(m, blot, 0.4)
p.texture(m, fine, 0.25)
# marble veins
for k in range(7):
    xa = rng.uniform(sur[0][0], sur[1][0])
    vein = [(xa + 20 * np.sin(t * 3 + k), sur[2][1] + t * (sur[0][1] - sur[2][1])) for t in np.linspace(0, 1, 12)]
    p.fill(p.clip(p.line(vein, 1.2), m), C('#6a6070'), 0.5)
opening = [(-0.62, 0, BZ - 0.06), (0.62, 0, BZ - 0.06), (0.62, 0.62, BZ - 0.06)] + [(np.cos(t) * 0.62, 0.62 + np.sin(t) * 0.26, BZ - 0.06) for t in np.linspace(0, np.pi, 16)] + [(-0.62, 0.62, BZ - 0.06)]
op = cam.pts(opening)
om = p.poly(op)
p.fill(om, C('#070304'))
fx0, fx1 = min(q[0] for q in op), max(q[0] for q in op)
fy0, fy1 = min(q[1] for q in op), max(q[1] for q in op)
# back of the firebox glowing
p.glow(p.clip(p.ellipse((fx0 + fx1) / 2, fy1 - 10, (fx1 - fx0) * 0.5, (fy1 - fy0) * 0.7, soft=14), om), C('#ff7a30'), 0.5)
# logs and embers
lb = cam(0, 0.08, BZ - 0.3)
for (dx, dy, w_, a_) in [(-38, 0, 70, 0.15), (30, 2, 74, -0.12), (0, -12, 80, 0.02)]:
    pts = [(lb[0] + dx - w_ / 2 * np.cos(a_), lb[1] + dy - w_ / 2 * np.sin(a_)), (lb[0] + dx + w_ / 2 * np.cos(a_), lb[1] + dy + w_ / 2 * np.sin(a_))]
    p.fill(p.line(pts, 14), C('#2a1208'))
    p.fill(p.line(pts, 4), C('#ff6a20'), 0.7, emit=True)
p.fill(p.ellipse(lb[0], lb[1] + 8, 70, 7), C('#ff8a3a'), emit=True)
p.anchor('fire', lb[0], lb[1] - 6, fx1 - fx0, fy1 - fy0)
# grate bars and hearth
for x in np.linspace(fx0 + 14, fx1 - 14, 9):
    p.fill(p.line([(x, fy1 - 4), (x, fy1 - 34)], 3), C('#100806'))
p.fill(p.line([(fx0 + 8, fy1 - 34), (fx1 - 8, fy1 - 34)], 3), C('#100806'))
hearth = cam.pts([(-1.4, 0, BZ - 0.05), (1.4, 0, BZ - 0.05), (1.4, 0.04, BZ - 0.75), (-1.4, 0.04, BZ - 0.75)])
p.fill(p.poly(hearth), C('#2e2832'))
mant = cuboid(p, cam, -1.38, 1.38, 1.3, 1.42, BZ - 0.32, BZ - 0.02, C('#3a3442'), C('#4a4454'), C('#2a2430'))
p.fill(p.line([mant[3], mant[2]], 2), C('#8a8098'))

# portrait above the mantel: a lady in a moonlit gown, in a heavy gilt frame
PF = cam.pts([(-0.78, 1.72, BZ - 0.03), (0.78, 1.72, BZ - 0.03), (0.78, 3.45, BZ - 0.03), (-0.78, 3.45, BZ - 0.03)])
p.fill(p.poly(PF), lambda X, Y: mix(C('#c9a24a'), C('#6a4a1a'), np.clip(np.abs(np.sin((X + Y) / 9)), 0, 1)[..., None] * 0.6))
PI = cam.pts([(-0.64, 1.86, BZ - 0.035), (0.64, 1.86, BZ - 0.035), (0.64, 3.31, BZ - 0.035), (-0.64, 3.31, BZ - 0.035)])
pim = p.poly(PI)
px0, px1, py0, py1 = PI[0][0], PI[1][0], PI[2][1], PI[0][1]
p.fill(pim, lambda X, Y: mix(C('#3a2a4a'), C('#140c1c'), np.clip(np.hypot((X - (px0 + px1) / 2) / (px1 - px0), (Y - py0) / (py1 - py0) - 0.35) * 1.8, 0, 1)[..., None]))
pcx = (px0 + px1) / 2
pw, ph = px1 - px0, py1 - py0
lady = Path(pcx - pw * 0.08, py0 + ph * 0.22).c(pcx - pw * 0.12, py0 + ph * 0.1, pcx + pw * 0.12, py0 + ph * 0.08, pcx + pw * 0.1, py0 + ph * 0.24) \
    .c(pcx + pw * 0.1, py0 + ph * 0.32, pcx + pw * 0.05, py0 + ph * 0.36, pcx + pw * 0.04, py0 + ph * 0.38) \
    .c(pcx + pw * 0.22, py0 + ph * 0.42, pcx + pw * 0.3, py0 + ph * 0.6, pcx + pw * 0.4, py1).l(pcx - pw * 0.4, py1) \
    .c(pcx - pw * 0.3, py0 + ph * 0.6, pcx - pw * 0.2, py0 + ph * 0.42, pcx - pw * 0.04, py0 + ph * 0.38) \
    .c(pcx - pw * 0.06, py0 + ph * 0.34, pcx - pw * 0.1, py0 + ph * 0.3, pcx - pw * 0.08, py0 + ph * 0.22).pts
p.fill(p.clip(p.poly(lady), pim), C('#0c0610'))
# her long hair and a pale collar catch a little light
hair = Path(pcx - pw * 0.1, py0 + ph * 0.18).c(pcx - pw * 0.2, py0 + ph * 0.3, pcx - pw * 0.2, py0 + ph * 0.5, pcx - pw * 0.24, py0 + ph * 0.6).l(pcx - pw * 0.14, py0 + ph * 0.48).c(pcx - pw * 0.12, py0 + ph * 0.36, pcx - pw * 0.1, py0 + ph * 0.3, pcx - pw * 0.1, py0 + ph * 0.18).pts
p.fill(p.clip(p.poly(hair), pim), C('#1a0c18'))
p.fill(p.clip(p.line([(pcx - pw * 0.12, py0 + ph * 0.42), (pcx, py0 + ph * 0.45), (pcx + pw * 0.12, py0 + ph * 0.42)], 3), pim), C('#7a5a7a'))
p.glow(p.clip(p.line(lady[:12], 1.5), pim), C('#9a7ab0'), 0.25)

# mantel things: a clock, two candlesticks, a vase
FLAMES = []
ck = cam(0, 1.42, BZ - 0.2)
k = ppm / 100
p.fill(p.poly([(ck[0] - 28 * k, ck[1]), (ck[0] + 28 * k, ck[1]), (ck[0] + 22 * k, ck[1] - 40 * k), (ck[0], ck[1] - 52 * k), (ck[0] - 22 * k, ck[1] - 40 * k)]), C('#5a3a1a'))
p.fill(p.ellipse(ck[0], ck[1] - 26 * k, 14 * k, 14 * k), C('#e8dcc0'))
p.fill(p.line([(ck[0], ck[1] - 26 * k), (ck[0], ck[1] - 36 * k)], 1.5), C('#1a1010'))
p.fill(p.line([(ck[0], ck[1] - 26 * k), (ck[0] + 7 * k, ck[1] - 26 * k)], 1.5), C('#1a1010'))
p.anchor('clock', ck[0], ck[1] - 26 * k, 14 * k)
for s in (-1, 1):
    b = cam(s * 0.9, 1.42, BZ - 0.18)
    p.fill(p.poly([(b[0] - 8, b[1]), (b[0] + 8, b[1]), (b[0] + 3, b[1] - 10), (b[0] + 3, b[1] - 34), (b[0] + 7, b[1] - 38), (b[0] - 7, b[1] - 38), (b[0] - 3, b[1] - 34), (b[0] - 3, b[1] - 10)]), C('#b08a3a'))
    p.fill(p.line([(b[0], b[1] - 38), (b[0], b[1] - 64)], 6), C('#ece0c8'))
    FLAMES.append((b[0], b[1] - 64, 0.42))
v_ = cam(0.5, 1.42, BZ - 0.2)
p.fill(p.ellipse(v_[0], v_[1] - 12, 9, 13), C('#3a2a5a'))
for a in (-0.5, 0, 0.6):
    p.fill(p.line([(v_[0], v_[1] - 22), (v_[0] + np.sin(a) * 18, v_[1] - 44)], 1.5), C('#2a3a2a'))
    p.fill(p.ellipse(v_[0] + np.sin(a) * 18, v_[1] - 46, 5, 5), C('#8a1c3a'))

# ---------- armchairs ----------
def chair(zx, z, s):
    """A wingback armchair, three-quarters toward the fire. s=-1 is the left chair."""
    bx, by = cam(zx, 0, z)
    m = cam.f / z

    def P(u, v):
        # u across the chair (toward the fire is +), v up; the far half is foreshortened
        uu = u * (0.82 if u * s < 0 else 1.0)
        return (bx + -s * uu * m * -1, by - v * m)

    vel = lambda X, Y: mix(C('#6a1430'), C('#2a0612'), np.clip((Y - (by - 1.25 * m)) / (1.25 * m), 0, 1)[..., None] ** 0.8)
    back = [P(-0.42, 0.42), P(-0.46, 1.05), P(-0.3, 1.22), P(0, 1.28), P(0.3, 1.22), P(0.46, 1.05), P(0.42, 0.42)]
    p.fill(p.poly(back), vel)
    p.texture(p.poly(back), velv, 0.35)
    for t in (-0.18, 0, 0.18):
        p.fill(p.ellipse(*P(t, 0.95), 2.6, 2.6), C('#c9a24a'))
        p.fill(p.ellipse(*P(t * 1.1, 0.72), 2.6, 2.6), C('#c9a24a'))
    for w in (-1, 1):
        wing = [P(w * 0.42, 0.62), P(w * 0.58, 0.7), P(w * 0.6, 1.02), P(w * 0.46, 1.08)]
        p.fill(p.poly(wing), C('#4a0e22'))
    p.fill(p.poly([P(-0.4, 0.42), P(0.4, 0.42), P(0.44, 0.55), P(-0.44, 0.55)]), C('#7a1a38'))
    p.fill(p.poly([P(-0.5, 0.12), P(0.5, 0.12), P(0.5, 0.44), P(-0.5, 0.44)]), C('#4a0c20'))
    p.fill(p.line([P(-0.5, 0.13), P(0.5, 0.13)], 3), C('#b08a3a'))
    for w in (-1, 1):
        arm = [P(w * 0.4, 0.12), P(w * 0.6, 0.12), P(w * 0.6, 0.6), P(w * 0.4, 0.6)]
        p.fill(p.poly(arm), C('#5a1028'))
        ac = P(w * 0.5, 0.62)
        p.fill(p.ellipse(ac[0], ac[1], 0.11 * m, 0.07 * m), C('#7a1a38'))
    for w in (-1, 1):
        lg = P(w * 0.46, 0.12)
        p.fill(p.poly([(lg[0] - 5, lg[1]), (lg[0] + 5, lg[1]), (lg[0] + 3, lg[1] + 0.12 * m), (lg[0] - 3, lg[1] + 0.12 * m)]), C('#1e0e08'))


chair(-2.15, 3.3, -1)
chair(2.15, 3.3, 1)

# ---------- tea table ----------
tz = 2.75
tt = cam(0, 0.62, tz)
tr = ppm * BZ / tz * 0.55
p.fill(p.poly([(tt[0] - 8, tt[1]), (tt[0] + 8, tt[1]), (tt[0] + 6, cam(0, 0, tz)[1]), (tt[0] - 6, cam(0, 0, tz)[1])]), C('#1e0e08'))
fb = cam(0, 0, tz)
for d in (-1, 1):
    p.fill(p.line([(fb[0], fb[1] - 10), (fb[0] + d * 50, fb[1] + 4)], 6), C('#1e0e08'))
p.fill(p.ellipse(tt[0], tt[1] + 6, tr, tr * 0.22), C('#1e0e08'))
p.fill(p.ellipse(tt[0], tt[1], tr, tr * 0.22), C('#4a2414'))
p.texture(p.ellipse(tt[0], tt[1], tr, tr * 0.22), wood, 0.3)
p.fill(p.ellipse(tt[0], tt[1] - 1, tr * 0.6, tr * 0.12), C('#8a7a80'), 0.85)  # lace doily
# teapot
tp = (tt[0] - tr * 0.22, tt[1] - 4)
pot = Path(tp[0] - 26, tp[1]).c(tp[0] - 34, tp[1] - 20, tp[0] - 24, tp[1] - 40, tp[0], tp[1] - 40).c(tp[0] + 24, tp[1] - 40, tp[0] + 34, tp[1] - 20, tp[0] + 26, tp[1]).pts
p.fill(p.poly(pot), lambda X, Y: 0.42 * mix(C('#f0e6e0'), C('#a89aa8'), np.clip((X - tp[0] + 26) / 52, 0, 1)[..., None]))
p.fill(p.line([(tp[0] + 26, tp[1] - 22), (tp[0] + 46, tp[1] - 34), (tp[0] + 52, tp[1] - 40)], 5), C('#e0d6d0'))
p.fill(p.line([(tp[0] - 26, tp[1] - 30), (tp[0] - 40, tp[1] - 24), (tp[0] - 30, tp[1] - 10)], 4), C('#d0c6c0'))
p.fill(p.ellipse(tp[0], tp[1] - 41, 12, 4), C('#d8ccc8'))
p.fill(p.ellipse(tp[0], tp[1] - 46, 4, 4), C('#c9a24a'))
p.fill(p.line([(tp[0] - 24, tp[1] - 20), (tp[0] + 24, tp[1] - 20)], 2), C('#8a1c3a'))
p.anchor('teapot', tp[0] + 52, tp[1] - 42)
for (cx_, cy_) in [(tt[0] + tr * 0.25, tt[1] + 2), (tt[0] + tr * 0.55, tt[1] - 6)]:
    p.fill(p.ellipse(cx_, cy_ + 2, 22, 5), C('#e0d6d0'))
    p.fill(p.poly([(cx_ - 13, cy_ - 14), (cx_ + 13, cy_ - 14), (cx_ + 9, cy_), (cx_ - 9, cy_)]), C('#f0e8e2', 0.45))
    p.fill(p.ellipse(cx_, cy_ - 14, 13, 3), C('#6a2a1a'))
    p.fill(p.line([(cx_ + 12, cy_ - 11), (cx_ + 19, cy_ - 8), (cx_ + 11, cy_ - 3)], 2.5), C('#e8e0da'))
p.anchor('cup', tt[0] + tr * 0.25, tt[1] - 14)
# books on the table edge
for i, c in enumerate(['#1e2a4a', '#5a1a2a']):
    p.fill(p.rect(tt[0] - tr * 0.85 + i * 4, tt[1] - 10 - i * 9, 60, 9), C(c))
    p.fill(p.rect(tt[0] - tr * 0.85 + i * 4 + 3, tt[1] - 8 - i * 9, 54, 2), C('#d8ccb0', 0.8))

# ---------- chandelier ----------
CZ = 3.6
top = cam(0, CEIL, CZ)
hub = cam(0, 3.05, CZ)
p.fill(p.line([top, (hub[0], hub[1] - 30)], 3), C('#3a2a14'))
m = cam.f / CZ / 100
p.fill(p.ellipse(hub[0], hub[1] - 12, 9 * m, 16 * m), C('#4a3414'))
p.fill(p.ellipse(hub[0], hub[1] + 8 * m, 5 * m, 9 * m), C('#5a4018'))
for i, a in enumerate(np.linspace(0, 2 * np.pi, 8, endpoint=False)):
    ex, ez = np.cos(a) * 0.62, np.sin(a) * 0.3
    zc = CZ + ez
    tip = cam(ex, 3.0, zc)
    mid_ = cam(ex * 0.5, 2.88, CZ + ez * 0.5)
    p.fill(p.line([hub, mid_, tip], 3.2), C('#5a4018'))
    cup = cam(ex, 3.04, zc)
    p.fill(p.ellipse(cup[0], cup[1], 8 * m, 3 * m), C('#b08a3a'))
    ct = cam(ex, 3.28, zc)
    p.fill(p.line([cup, ct], 4.2 * m), C('#ece0c8'))
    FLAMES.append((ct[0], ct[1], 0.34 * m * 1.2))
    # crystal drops
    for d in (0.35, 0.7):
        dp = cam(ex * d, 2.86 - 0.08 * d, CZ + ez * d)
        p.fill(p.ellipse(dp[0], dp[1] + 6, 2.2, 4), C('#e8e0ff'), emit=True)
p.anchor('chandelier', hub[0], hub[1], m)

# ---------- light ----------
p.ambient(C('#4a2a4a', 0.28))
fc = cam(0, 0.35, BZ - 0.3)
p.point(fc[0], fc[1], C('#ff9a40'), 1.5, 120)
p.point(fc[0], fc[1], C('#ff7030'), 0.75, 480)
p.point(hub[0], hub[1] + 20, C('#ffc070'), 0.6, 180)
for x, y, s in FLAMES[:2]:
    p.point(x, y, C('#ffb870'), 0.5, 50)
for xc, sill, top_, hw, op in WIN:
    wx, wy = cam(xc, 2.0, BZ)
    p.point(wx, wy, C('#6a70d0'), 0.45, 150)
    pool = cam.pts([(xc - hw, 0.01, BZ - 0.3), (xc + hw, 0.01, BZ - 0.3), (xc + hw * 1.4, 0.01, BZ - 2.4), (xc - hw * 0.6, 0.01, BZ - 2.4)])
    p.area(p.full(p.poly(pool, soft=16)), C('#7a80e0'), 0.45)
for x, y, s in FLAMES:
    p.halo(x, y - 3, C('#ffb060'), 0.12, 6 + 8 * s)
for i, (x, y, s) in enumerate(FLAMES):
    p.anchor(f'flame{i}', x, y, s)
p.halo(fc[0], fc[1], C('#ff8a3a'), 0.25, 90)


def grade(img):
    return img * 0.96 + C('#140810') * (1 - img) * 0.5


p.render(OUT, K=46, bloom=(0.5, 0.32), blotch=0.07, grain=0.08, grade=grade, vignette=0.42, preview=None)
save_anchors(p, __file__.replace('.py', '.anchors.json'))
print('ok', OUT)
