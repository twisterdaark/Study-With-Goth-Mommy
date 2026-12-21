"""Moonlit Cathedral: down the nave toward a tall stained-glass window, moonlight slanting in from the left
clerestory, a row of tall candles along the aisle and votive racks glowing warm against the cold stone."""
import sys

import numpy as np

from paint import C, Cam, Painter, bez, fbm, mix, save_anchors

OUT = sys.argv[1] if len(sys.argv) > 1 else __file__.replace('art/rooms/cathedral.py', 'src/assets/art/cathedral.webp')
p = Painter(seed=7)
W, H = p.w, p.h
cam = Cam(f=640, cx=800, cy=440, eye=1.6, pitch=9)

stone = fbm(W, H, 60, 4, 3)
blocks = fbm(W, H, 18, 2, 8)
grain = fbm(W, H, 14, 3, 4)

NW = 4.4  # nave half width (pillar line)
AW = 8.5  # outer aisle wall
END = 19.0  # apse wall
BAYS = [3.6, 6.6, 9.6, 12.6, 15.6]
SPRING, ARCH, CLER, VSPR, VAPEX = 7.5, 10.8, 13.4, 14.2, 17.5


def arch2d(hw, spring, apex, n=18):
    """Pointed arch outline (u, v) from the left springer over the apex to the right springer."""
    a = bez((-hw, spring), (-hw, spring + 0.55 * (apex - spring)), (-hw * 0.42, apex - 0.12 * (apex - spring)), (0, apex), n)
    return a + [(-u, v) for u, v in reversed(a[:-1])]


def lancet2d(hw, sill, spring, apex):
    return [(-hw, sill)] + arch2d(hw, spring, apex) + [(hw, sill)]


def on_end(pts2d, cx=0.0, z=END):
    return cam.pts([(cx + u, v, z) for u, v in pts2d])


def on_side(pts2d, x, zc):
    return cam.pts([(x, v, zc + u) for u, v in pts2d])


def stonework(m, amt=0.32):
    p.texture(m, stone, amt)
    p.texture(m, blocks, amt * 0.6)


# ---------- the shell ----------
p.fill(p.rect(0, 0, W, H), lambda X, Y: mix(C('#1c1527'), C('#120c1b'), np.clip(Y / 1000, 0, 1)[..., None]))
stonework(p.rect(0, 0, W, H))

for side in (-1, 1):
    wall = cam.pts([(side * AW, 0, 2.5), (side * AW, 0, END), (side * AW, 12, END), (side * AW, 12, 2.5)])
    p.fill(p.poly(wall), C('#1d1528'))
    stonework(p.poly(wall))
    for zc in [(a + b) / 2 for a, b in zip(BAYS, BAYS[1:])]:
        win = on_side(lancet2d(0.6, 2.6, 5.4, 6.9), side * (AW - 0.05), zc)
        p.fill(p.poly(win), C('#120c18'))
        inner = on_side(lancet2d(0.48, 2.8, 5.4, 6.6), side * (AW - 0.06), zc)
        im = p.poly(inner)
        k = 0.8 if side < 0 else 0.6
        p.fill(im, lambda X_, Y_: (mix(C('#2c2a78'), C('#5a3a8a'), (np.sin(X_ * 0.21) * np.cos(Y_ * 0.17) * 0.5 + 0.5)[..., None]) * k), emit=True)
        for v in np.arange(3.3, 6.2, 0.5):
            p.fill(p.line(on_side([(-0.5, v), (0.5, v)], side * (AW - 0.07), zc), 1.6), C('#0d0912'))
        p.fill(p.line(on_side([(0, 2.8), (0, 6.5)], side * (AW - 0.07), zc), 2.5), C('#0d0912'))
        p.fill(p.line(on_side(lancet2d(0.48, 2.8, 5.4, 6.6) + [(-0.48, 2.8)], side * (AW - 0.07), zc), 3), C('#120c18'))

floor = cam.pts([(-AW, 0, 2.2), (AW, 0, 2.2), (AW, 0, END), (-AW, 0, END)])
p.fill(p.poly(floor), C('#2c2432'))
for zi, z in enumerate(np.arange(2.2, END, 1.1)):
    for xi, x in enumerate(np.arange(-AW, AW, 1.1)):
        if (zi + xi) % 2:
            p.fill(p.poly(cam.pts([(x, 0, z), (x + 1.1, 0, z), (x + 1.1, 0, z + 1.1), (x, 0, z + 1.1)])), C('#1c1621'))
p.texture(p.poly(floor), grain, 0.22)
run = cam.pts([(-0.9, 0.01, 2.2), (0.9, 0.01, 2.2), (0.9, 0.01, 15.0), (-0.9, 0.01, 15.0)])
p.fill(p.poly(run), C('#30101c'))
p.texture(p.poly(run), grain, 0.35)
for s in (-1, 1):
    p.fill(p.line(cam.pts([(s * 0.8, 0.012, 2.2), (s * 0.8, 0.012, 15.0)]), 2.5), C('#7a5a32'))

for z0, y in [(15.0, 0.18), (15.6, 0.36), (16.2, 0.54)]:
    top = cam.pts([(-NW, y, z0), (NW, y, z0), (NW, y, END), (-NW, y, END)])
    front = cam.pts([(-NW, y - 0.18, z0), (NW, y - 0.18, z0), (NW, y, z0), (-NW, y, z0)])
    p.fill(p.poly(top), C('#2e2634'))
    p.fill(p.poly(front), C('#141019'))
    p.fill(p.line([front[3], front[2]], 2), C('#4a3d52'))

endwall = cam.pts([(-NW, 0.54, END), (NW, 0.54, END), (NW, VAPEX + 2, END), (-NW, VAPEX + 2, END)])
p.fill(p.poly(endwall), C('#241b2e'))
stonework(p.poly(endwall))

# ---------- the great window: Voronoi shards, medallions, tracery ----------
WHW, WSILL, WSPR, WAPX = 2.35, 3.0, 10.6, 14.3
p.fill(p.poly(on_end(lancet2d(WHW + 0.4, WSILL - 0.35, WSPR, WAPX + 0.55))), C('#130d19'))
glass_out = lancet2d(WHW, WSILL, WSPR, WAPX)
gp = on_end(glass_out)
gm = p.poly(gp)
xs_, ys_ = [q[0] for q in gp], [q[1] for q in gp]
p.anchor('window', (min(xs_) + max(xs_)) / 2, (min(ys_) + max(ys_)) / 2, max(xs_) - min(xs_), max(ys_) - min(ys_))

MED = [(u, v) for u in (-WHW * 2 / 3, 0, WHW * 2 / 3) for v in (4.5, 6.6, 8.7)]
ROSE = (0, 12.25)


def to_uv(x, y):
    """Screen -> window plane (u, v), close enough: the end wall is nearly frontal."""
    ox, oy = cam(0, 8, END)
    sx = cam(1, 8, END)[0] - ox
    sy = cam(0, 9, END)[1] - oy
    return (x - ox) / sx, 8 + (y - oy) / sy


rng = np.random.default_rng(5)
ys, xs = gm.sl
U, V = to_uv(p.X[ys, xs], p.Y[ys, xs])
seeds = []
for v in np.arange(WSILL, WAPX + 0.3, 0.42):
    for u in np.arange(-WHW, WHW + 0.2, 0.42):
        seeds.append((u + rng.uniform(-0.17, 0.17), v + rng.uniform(-0.17, 0.17)))
for (mu, mv) in MED:
    for k in range(9):
        a = k / 9 * 2 * np.pi + rng.uniform(0, 0.3)
        seeds.append((mu + np.cos(a) * 0.3, mv + np.sin(a) * 0.3))
    seeds.append((mu, mv))
for k in range(12):
    a = k / 12 * 2 * np.pi
    seeds.append((ROSE[0] + np.cos(a) * 0.75, ROSE[1] + np.sin(a) * 0.75))
    seeds.append((ROSE[0] + np.cos(a + 0.26) * 0.38, ROSE[1] + np.sin(a + 0.26) * 0.38))
seeds = np.array(seeds, np.float32)
best = np.full(U.shape, 1e9, np.float32)
lab = np.zeros(U.shape, np.int32)
for i, (su, sv) in enumerate(seeds):
    d = (U - su) ** 2 + (V - sv) ** 2
    better = d < best
    best[better] = d[better]
    lab[better] = i
blues = [C(h) for h in ('#2c3590', '#3b47b0', '#25307a', '#4a3a9e', '#33429a', '#5a4ab8')]
warm = [C(h) for h in ('#9a2448', '#b8385e', '#7a1d4c', '#c25a3a', '#a02a5a')]
golds = [C(h) for h in ('#d9a44a', '#e8c070', '#c98a3a')]
roses = [C(h) for h in ('#c46aa8', '#8a3a9a', '#e08ab0', '#6a3ab0')]
cols = np.zeros((len(seeds), 3), np.float32)
for i, (su, sv) in enumerate(seeds):
    dm = min(np.hypot(su - mu, sv - mv) for mu, mv in MED)
    dr = np.hypot(su - ROSE[0], sv - ROSE[1])
    if dr < 1.05:
        c = golds[i % 3] * 1.1 if dr < 0.2 else roses[rng.integers(4)]
    elif dm < 0.12:
        c = golds[rng.integers(3)]
    elif dm < 0.42:
        c = warm[rng.integers(len(warm))]
    elif dm < 0.62:
        c = golds[rng.integers(3)] * 0.8
    else:
        c = blues[rng.integers(len(blues))]
    # brighter toward the top left, where the moon sits outside
    lift = 0.7 + 0.45 * np.clip((sv - WSILL) / (WAPX - WSILL), 0, 1) + 0.12 * np.clip(-su / WHW, 0, 1)
    cols[i] = c * lift * rng.uniform(0.85, 1.1)
glass = cols[lab]
edge = np.zeros(lab.shape, bool)
edge[:, 1:] |= lab[:, 1:] != lab[:, :-1]
edge[1:, :] |= lab[1:, :] != lab[:-1, :]
edge[:, :-1] |= edge[:, 1:].copy()
glass[edge] *= 0.12
p.fill(gm, lambda X_, Y_: glass, emit=True)
lead = C('#0b0810')
for mu, mv in MED:
    ring = [(mu + np.cos(t) * 0.52, mv + np.sin(t) * 0.52) for t in np.linspace(0, 2 * np.pi, 36)]
    p.fill(p.line(on_end(ring), 3.5), lead)
for u in (-WHW / 3, WHW / 3):
    p.fill(p.line(on_end([(u, WSILL), (u, WSPR + 0.3)]), 5.5), C('#120c18'))
for s in (-1, 1):
    p.fill(p.line(on_end([(s * (WHW * 2 / 3) + u * (WHW / 3), v) for u, v in arch2d(1, WSPR - 0.5, WSPR + 1.05)]), 4), C('#120c18'))
p.fill(p.line(on_end(arch2d(WHW / 3, WSPR + 0.3, WSPR + 1.6)), 4.5), C('#120c18'))
p.fill(p.line(on_end([(np.cos(t) * 1.08, ROSE[1] + np.sin(t) * 1.08) for t in np.linspace(0, 2 * np.pi, 48)]), 5.5), C('#120c18'))
p.fill(p.line(on_end(glass_out + [glass_out[0]]), 7), C('#120c18'))
wc = cam(0, 8.5, END)
p.halo(wc[0], wc[1], C('#5a4ac0'), 0.08, 240)

# altar
p.fill(p.poly(cam.pts([(-1.5, 0.54, 17.6), (1.5, 0.54, 17.6), (1.5, 1.55, 17.6), (-1.5, 1.55, 17.6)])), C('#2a2032'))
cloth = cam.pts([(-1.6, 1.55, 17.5), (1.6, 1.55, 17.5), (1.6, 1.12, 17.5), (-1.6, 1.12, 17.5)])
p.fill(p.poly(cloth), C('#6a1834'))
p.fill(p.line([cloth[3], cloth[2]], 2), C('#c9a24a'))
p.fill(p.poly(cam.pts([(-0.35, 0.75, 17.45), (0.35, 0.75, 17.45), (0.35, 1.55, 17.45), (-0.35, 1.55, 17.45)])), C('#a8843e', 0.7))
FLAMES = []
for s in (-1, 1):
    base, top = cam(s * 1.2, 1.55, 17.5), cam(s * 1.2, 2.3, 17.5)
    p.fill(p.line([base, top], 7), C('#e9dcc4'))
    p.fill(p.ellipse(base[0], base[1], 8, 3), C('#8a6a3a'))
    FLAMES.append((top[0], top[1], 0.42))


# ---------- arcade ----------
def pillar(x, z, w=0.95):
    a = cam.pts([(x - w / 2, 0, z), (x + w / 2, 0, z), (x + w / 2, VSPR, z), (x - w / 2, VSPR, z)])
    m = p.poly(a)
    s = 1 if x > 0 else -1
    xl, xr = a[0][0], a[1][0]

    def shade(X_, Y_):
        t = np.clip((X_ - xl) / (xr - xl + 1e-3), 0, 1)
        lit = t if s < 0 else 1 - t
        cyl = 0.18 + 0.82 * np.sin(np.clip(lit * 1.15, 0, 1) * np.pi / 2) ** 2.2
        rib = 0.75 + 0.25 * np.cos(t * np.pi * 7) ** 2
        return mix(C('#0e0a14'), C('#56486a'), (cyl * rib)[..., None])

    p.fill(m, shade)
    stonework(m, 0.25)
    for yb, hb, col in [(0, 0.5, '#3a3046'), (SPRING - 0.25, 0.4, '#4e4260'), (VSPR - 0.2, 0.25, '#4e4260')]:
        q = cam.pts([(x - w / 2 - 0.12, yb, z - 0.05), (x + w / 2 + 0.12, yb, z - 0.05), (x + w / 2 + 0.12, yb + hb, z - 0.05), (x - w / 2 - 0.12, yb + hb, z - 0.05)])
        p.fill(p.poly(q), C(col))
        p.fill(p.line([q[3], q[2]], 2), C('#7a6a8a'))


for side in (-1, 1):
    x = side * NW
    for za, zb in zip(BAYS, BAYS[1:] + [END]):
        zc, hw = (za + zb) / 2, (zb - za) / 2
        arch = [(x, v, zc + u) for u, v in arch2d(hw - 0.48, SPRING, ARCH)]
        wall = [(x, SPRING, zb), (x, VSPR + 3.5, zb), (x, VSPR + 3.5, za), (x, SPRING, za)] + arch
        m = p.poly(cam.pts(wall))
        p.fill(m, C('#2c2238'))
        stonework(m)
        p.fill(p.line(cam.pts(arch), 3.2), C('#5a4a68'))
        tri = cam.pts([(x, ARCH + 0.4, za + 0.5), (x, ARCH + 0.4, zb - 0.5), (x, ARCH + 0.75, zb - 0.5), (x, ARCH + 0.75, za + 0.5)])
        p.fill(p.poly(tri), C('#16101e'))
        cw = cam.pts([(x, v, zc + u) for u, v in lancet2d(0.7, CLER - 1.6, CLER + 0.2, CLER + 1.3)])
        p.fill(p.poly(cw), C('#a0a6ff' if side < 0 else '#3a3c80'), emit=True)
        p.fill(p.line(cam.pts([(x, CLER - 1.6, zc), (x, CLER + 0.7, zc)]), 2), C('#0d0912'))

for side in (-1, 1):
    for z in reversed(BAYS):
        pillar(side * NW, z)

# banners on the second pair of pillars
for s in (-1, 1):
    x, z = s * (NW - 0.5), BAYS[1] - 0.1
    pts = cam.pts([(x - 0.36, 9.6, z), (x + 0.36, 9.6, z), (x + 0.36, 4.6, z), (x, 4.0, z), (x - 0.36, 4.6, z)])
    m = p.poly(pts)
    p.fill(m, lambda X_, Y_: mix(C('#7a1c3a'), C('#3a0c1c'), np.clip((np.cos((X_ - pts[0][0]) / 9) * 0.5 + 0.5) * 0.6, 0, 1)[..., None]))
    p.fill(p.line(pts + [pts[0]], 3), C('#b8903e'))
    p.fill(p.line([cam(x - 0.5, 9.65, z), cam(x + 0.5, 9.65, z)], 5), C('#3a2a1a'))
    cx, cy = cam(x, 6.9, z)
    r = (cam(x + 0.22, 6.9, z)[0] - cx)
    p.fill(p.ellipse(cx, cy, r, r), C('#d9b060'))
    p.fill(p.ellipse(cx + r * 0.45, cy - r * 0.2, r * 0.85, r * 0.85), C('#5a1430'))

# vault ribs
for za, zb in zip(BAYS, BAYS[1:] + [END]):
    for s in (-1, 1):
        diag = cam.pts([(s * NW * (1 - 2 * t), VSPR + (VAPEX - VSPR) * np.sin(np.pi * t) ** 0.7, za + (zb - za) * t) for t in np.linspace(0, 1, 24)])
        p.fill(p.line(diag, 4), C('#463852'))
for z in BAYS + [END]:
    tr = cam.pts([(u, v, z) for u, v in arch2d(NW, VSPR, VAPEX, 22)])
    p.fill(p.line(tr, 7), C('#4a3c58'))
    p.fill(p.line(tr, 2), C('#7a6a8a'))
p.fill(p.line(cam.pts([(0, VAPEX, z) for z in np.linspace(BAYS[0], END, 20)]), 4), C('#463852'))

# ---------- pews ----------
for z in np.arange(13.6, 3.6, -0.95):
    for s in (-1, 1):
        xi, xo = s * 1.25, s * 3.9
        p.fill(p.poly(cam.pts([(xi, 0.45, z), (xo, 0.45, z), (xo, 0.45, z + 0.45), (xi, 0.45, z + 0.45)])), C('#2a1a1a'))
        back = cam.pts([(xi, 0, z + 0.5), (xo, 0, z + 0.5), (xo, 1.0, z + 0.5), (xi, 1.0, z + 0.5)])
        p.fill(p.poly(back), C('#22151a'))
        p.texture(p.poly(back), grain, 0.3)
        p.fill(p.line([back[3], back[2]], max(1.5, 14 / z)), C('#5a3a2e'))
        end = cam.pts([(xi, 0, z - 0.02), (xi, 0, z + 0.55), (xi, 1.12, z + 0.55), (xi, 1.12, z + 0.25), (xi, 1.2, z + 0.12), (xi, 1.12, z - 0.02)])
        p.fill(p.poly(end), C('#3a2420'))
        p.fill(p.line([end[2], end[4], end[5]], max(1.2, 9 / z)), C('#7a5038'))

# ---------- tall candles along the aisle ----------
LIGHTS = []
for z in (13.0, 10.0, 7.0, 4.0):
    for s in (-1, 1):
        x = s * 1.05
        foot, top = cam(x, 0, z), cam(x, 1.25, z)
        k = 640 / z / 100
        p.fill(p.ellipse(foot[0], foot[1], 16 * k, 5 * k), C('#16100c'))
        p.fill(p.line([foot, top], 4.5 * k), C('#2a1e14'))
        p.fill(p.line([cam(x - 0.14, 1.25, z), cam(x + 0.14, 1.25, z)], 5 * k), C('#5a4226'))
        ct = cam(x, 1.62, z)
        p.fill(p.line([top, ct], 9 * k), lambda X_, Y_, ct=ct, k=k: 0.55 * mix(C('#f4e8d0'), C('#8a7a68'), np.clip((X_ - ct[0] + 6 * k) / (12 * k), 0, 1)[..., None]))
        for d in (-0.035, 0.04):
            dp = cam(x + d, 1.62, z)
            p.fill(p.line([dp, (dp[0], dp[1] + 14 * k)], 2.2 * k), C('#fff4e0'))
        FLAMES.append((ct[0], ct[1], 0.5 * k * 1.25))
        LIGHTS.append(ct)

# ---------- votive racks in the front corners ----------
VOT = []
for s in (-1, 1):
    xb, zb = s * 3.15, 3.0
    # back rail, frame and legs
    frame = cam.pts([(xb - 0.82, 0.75, zb + 0.55), (xb + 0.82, 0.75, zb + 0.55), (xb + 0.7, 1.55, zb + 0.55), (xb - 0.7, 1.55, zb + 0.55)])
    p.fill(p.poly(frame), C('#160f0c'))
    p.fill(p.line(frame + [frame[0]], 4), C('#3a2a1c'))
    tc0, tc1 = cam(xb, 1.55, zb + 0.55), cam(xb, 2.05, zb + 0.55)
    p.fill(p.line([tc0, tc1], 14), lambda X_, Y_, tc0=tc0: mix(C('#f4e8d0'), C('#a89880'), np.clip((X_ - tc0[0] + 7) / 14, 0, 1)[..., None]))
    p.fill(p.ellipse(tc0[0], tc0[1] + 2, 16, 5), C('#5a4226'))
    FLAMES.append((tc1[0], tc1[1], 0.9))
    for tier in range(3):
        y, zt = 0.8 + tier * 0.2, zb + tier * 0.16
        shelf = cam.pts([(xb - 0.75, y, zt), (xb + 0.75, y, zt), (xb + 0.75, y, zt + 0.25), (xb - 0.75, y, zt + 0.25)])
        p.fill(p.poly(shelf), C('#2a1e18'))
        p.fill(p.line([shelf[0], shelf[1]], 3), C('#7a5a32'))
        n = 6 - tier
        for k in range(n):
            xx = xb - 0.62 + k * (1.24 / (n - 1))
            c0 = cam(xx, y + 0.02, zt + 0.1)
            c1 = cam(xx, y + 0.1, zt + 0.1)
            r = (cam(xx + 0.045, y, zt)[0] - cam(xx, y, zt)[0])
            p.fill(p.poly([(c0[0] - r, c0[1]), (c0[0] + r, c0[1]), (c1[0] + r * 1.1, c1[1]), (c1[0] - r * 1.1, c1[1])]),
                   lambda X_, Y_, c0=c0, c1=c1: mix(C('#e0602a'), C('#6a1024'), np.clip((Y_ - c1[1]) / (c0[1] - c1[1] + 1e-3), 0, 1)[..., None]), emit=True)
            VOT.append((c1[0], c1[1]))
    for d in (-0.72, 0.72):
        p.fill(p.line(cam.pts([(xb + d, 0, zb), (xb + d, 0.8, zb)]), 6), C('#1e1510'))
    p.anchor(f'rack{"L" if s < 0 else "R"}', *cam(xb, 1.05, zb + 0.2))

# ---------- moonlight from the left clerestory ----------
shafts = []
for za, zb in zip(BAYS[:-2], BAYS[1:-1]):
    zc = (za + zb) / 2
    t0, t1 = cam(-NW, CLER + 0.5, zc - 0.5), cam(-NW, CLER + 0.5, zc + 0.5)
    poly = [t0, t1, cam(2.6, 0, zc + 3.4), cam(0.4, 0, zc + 1.4)]
    shafts.append(poly)
    pool = cam.pts([(-0.4, 0.01, zc + 1.4), (2.8, 0.01, zc + 1.4), (2.8, 0.01, zc + 3.2), (-0.4, 0.01, zc + 3.2)])
    p.area(p.full(p.poly(pool, soft=8)), C('#9aa0ff'), 0.5)
    # the beams themselves are drawn (and breathe) in the SVG overlay
for i, s in enumerate(shafts):
    p.anchor(f'shaft{i}', *[c for q in s for c in q])

# ---------- lights ----------
p.ambient(C('#4a3f6a', 0.32))
p.point(800, 430, C('#7a6af0'), 0.3, 300)
p.point(800, 260, C('#8a7aff'), 0.45, 150)
for x, y in LIGHTS:
    p.point(x, y, C('#ffb070'), 0.9, 55)
    p.point(x, y, C('#ff8a50'), 0.25, 170)
for s in (-1, 1):
    rx, ry = cam(s * 3.15, 1.1, 3.2)
    p.point(rx, ry, C('#ffa060'), 1.6, 90)
    p.point(rx, ry, C('#ff7040'), 0.45, 280)
for s in (-1, 1):
    ax, ay = cam(s * AW, 4.5, 11)
    p.point(ax, ay, C('#5a5ab0'), 0.3, 150)
for s in (-1, 1):
    x, y = cam(s * 1.2, 2.3, 17.5)
    p.point(x, y, C('#ffb870'), 0.25, 26)

for x, y in VOT:
    p.fill(p.ellipse(x, y - 2, 1.8, 3.4), C('#ffe6b0'), emit=True)
    p.halo(x, y - 3, C('#ff9a50'), 0.1, 9)
for x, y, s in FLAMES:
    p.halo(x, y - 4, C('#ffb060'), 0.1, 6 + 6 * s)
for i, (x, y, s) in enumerate(FLAMES):
    p.anchor(f'flame{i}', x, y, s)

# a cool haze deep in the nave
p.halo(800, 380, C('#5a50a0'), 0.07, 420)


def grade(img):
    return img * 0.95 + C('#120a1a') * (1 - img) * 0.55


p.render(OUT, K=48, bloom=(0.48, 0.34), blotch=0.07, grain=0.09, grade=grade, vignette=0.45, preview=None)
save_anchors(p, __file__.replace('.py', '.anchors.json'))
print('ok', OUT)
