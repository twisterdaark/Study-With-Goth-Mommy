"""Rainy Attic: under the slanted roof beams, a round window with the moon behind rain clouds, old trunks and
books, a writing desk with an oil lamp, and a lantern hanging from the collar beam."""
import sys

import numpy as np

from paint import C, Cam, Painter, cuboid, fbm, mix, save_anchors

OUT = sys.argv[1] if len(sys.argv) > 1 else __file__.replace('art/rooms/attic.py', 'src/assets/art/attic.webp')
p = Painter(seed=11)
W, H = p.w, p.h
cam = Cam(f=700, cx=800, cy=540, eye=1.35, pitch=7)

wood = fbm(W, H, 40, 4, 21, aniso=(1, 5))
woodx = fbm(W, H, 40, 4, 22, aniso=(5, 1))
blot = fbm(W, H, 70, 3, 23)
grain = fbm(W, H, 12, 3, 24)

GZ = 6.6  # gable wall
EAVE, RIDGE, HALF = 0.5, 5.0, 4.6
slope = lambda x: EAVE + (RIDGE - EAVE) * (1 - abs(x) / HALF)

# ---------- roof underside ----------
p.fill(p.rect(0, 0, W, H), C('#140c0c'))
for s in (-1, 1):
    plane = cam.pts([(s * HALF, EAVE, 0.9), (0, RIDGE, 0.9), (0, RIDGE, GZ), (s * HALF, EAVE, GZ)])
    m = p.poly(plane)
    p.fill(m, C('#2a1a16'))
    p.texture(m, woodx, 0.35)
    p.texture(m, blot, 0.25)
    # roof boards: lines running along the depth
    for t in np.linspace(0.06, 0.96, 14):
        x = s * HALF * (1 - t)
        p.fill(p.line(cam.pts([(x, slope(x), 0.9), (x, slope(x), GZ)]), 1.6), C('#120a08'))

# ---------- gable wall ----------
gable = cam.pts([(-HALF, 0, GZ), (HALF, 0, GZ), (HALF, EAVE, GZ), (0, RIDGE, GZ), (-HALF, EAVE, GZ)])
gm = p.poly(gable)
p.fill(gm, C('#3a2620'))
for i, x in enumerate(np.arange(-HALF, HALF, 0.32)):
    plank = cam.pts([(x, 0, GZ), (x + 0.32, 0, GZ), (x + 0.32, RIDGE, GZ), (x, RIDGE, GZ)])
    p.fill(p.clip(p.poly(plank), gm), C('#3a2620', 0.85 + 0.3 * ((i * 37) % 7) / 7))
    p.fill(p.clip(p.line([plank[0], plank[3]], 1.6), gm), C('#140a08'))
p.texture(gm, wood, 0.35)
p.texture(gm, blot, 0.2)

# ---------- round window ----------
WC = (0.0, 2.8, GZ)
WR = 1.28
cx, cy = cam(*WC)
r = cam(WR, WC[1], GZ)[0] - cx
p.anchor('window', cx, cy, r)
p.fill(p.ellipse(cx, cy + 4, r + 30, r + 30), C('#1a100c'))
p.fill(p.ellipse(cx, cy, r + 24, r + 24), C('#4a3020'))
p.fill(p.ellipse(cx, cy, r + 10, r + 10), C('#2a1a12'))
glass = p.ellipse(cx, cy, r, r)
sky = lambda X, Y: mix(C('#0e1236'), C('#3a2448'), np.clip((Y - (cy - r)) / (2 * r), 0, 1)[..., None] ** 1.3)
p.fill(glass, sky, emit=True)
# stars
rng = np.random.default_rng(3)
for _ in range(40):
    a, d = rng.uniform(0, 2 * np.pi), r * np.sqrt(rng.uniform(0, 1))
    sx, sy = cx + np.cos(a) * d, cy + np.sin(a) * d * 0.9 - r * 0.1
    p.fill(p.clip(p.ellipse(sx, sy, 1.1, 1.1), glass), C('#e8e4ff', rng.uniform(0.4, 1)), emit=True)
MX, MY, MR = cx - r * 0.34, cy - r * 0.36, r * 0.2
p.anchor('moon', MX, MY, MR)
p.glow(p.clip(p.ellipse(MX, MY, MR * 4, MR * 4, soft=MR * 1.4), glass), C('#8a86d0'), 0.35)
p.fill(p.clip(p.ellipse(MX, MY, MR, MR), glass), lambda X, Y: mix(C('#fffaf0'), C('#d8cdb8'), np.clip(((X - MX) + (Y - MY)) / (2 * MR) + 0.5, 0, 1)[..., None]), emit=True)
for (dx, dy, rr) in [(-0.3, -0.2, 0.22), (0.25, 0.3, 0.3), (0.35, -0.35, 0.14)]:
    p.fill(p.clip(p.ellipse(MX + dx * MR, MY + dy * MR, rr * MR, rr * MR), glass), C('#cfc3ae'), 0.5, emit=True)
# clouds across the lower moon
for (ox, oy, w_, h_) in [(-0.2, -0.05, 0.9, 0.12), (0.35, 0.12, 0.8, 0.1), (-0.5, 0.25, 0.7, 0.09)]:
    m = p.clip(p.ellipse(cx + ox * r, cy + oy * r, w_ * r, h_ * r, soft=4), glass)
    p.fill(m, C('#2a2448'), 0.9, emit=True)
    p.glow(p.clip(p.ellipse(cx + ox * r, cy + oy * r - h_ * r * 0.6, w_ * r * 0.8, h_ * r * 0.35, soft=3), glass), C('#6a64a0'), 0.25)
# rooftops and a spire beyond the window
roofs = [(cx - r, cy + r * 0.62), (cx - r * 0.7, cy + r * 0.5), (cx - r * 0.45, cy + r * 0.58), (cx - r * 0.2, cy + r * 0.4), (cx - r * 0.05, cy + r * 0.52),
         (cx + r * 0.18, cy + r * 0.45), (cx + r * 0.3, cy + r * 0.1), (cx + r * 0.34, cy - r * 0.2), (cx + r * 0.38, cy + r * 0.1), (cx + r * 0.5, cy + r * 0.48),
         (cx + r * 0.8, cy + r * 0.55), (cx + r, cy + r * 0.6), (cx + r, cy + r), (cx - r, cy + r)]
p.fill(p.clip(p.poly(roofs), glass), C('#0a0818'), emit=True)
for (wx, wy) in [(-0.6, 0.66), (-0.3, 0.6), (0.62, 0.68), (0.12, 0.62)]:
    p.fill(p.clip(p.rect(cx + wx * r, cy + wy * r, 5, 6), glass), C('#ffcf7a'), emit=True)
# mullions: a cross and an inner ring
mull = C('#2a1a12')
p.fill(p.line([(cx - r, cy), (cx + r, cy)], 9), mull)
p.fill(p.line([(cx, cy - r), (cx, cy + r)], 9), mull)
ring = [(cx + np.cos(t) * r * 0.5, cy + np.sin(t) * r * 0.5) for t in np.linspace(0, 2 * np.pi, 60)]
p.fill(p.line(ring, 6), mull)
# raindrops resting on the glass
for _ in range(22):
    a, d = rng.uniform(0, 2 * np.pi), r * 0.95 * np.sqrt(rng.uniform(0, 1))
    dx, dy = cx + np.cos(a) * d, cy + np.sin(a) * d
    p.glow(p.clip(p.ellipse(dx, dy, 1.6, 2.4, soft=0.5), glass), C('#b8c0ff'), 0.2)
# sill
p.fill(p.poly([(cx - r - 40, cy + r + 18), (cx + r + 40, cy + r + 18), (cx + r + 52, cy + r + 34), (cx - r - 52, cy + r + 34)]), C('#5a3a26'))

# ---------- floor ----------
floor = cam.pts([(-HALF, 0, 0.9), (HALF, 0, 0.9), (HALF, 0, GZ), (-HALF, 0, GZ)])
fm = p.poly(floor)
p.fill(fm, C('#3a2218'))
for i, x in enumerate(np.arange(-HALF, HALF, 0.28)):
    pl = cam.pts([(x, 0, 0.9), (x + 0.28, 0, 0.9), (x + 0.28, 0, GZ), (x, 0, GZ)])
    p.fill(p.poly(pl), C('#3a2218', 0.8 + 0.35 * ((i * 53) % 9) / 9))
    p.fill(p.line([pl[0], pl[3]], 1.4), C('#120806'))
p.texture(fm, wood, 0.3)
p.texture(fm, blot, 0.25)
# rug
rug = cam.pts([(-1.5, 0.01, 2.6), (1.4, 0.01, 2.6), (1.4, 0.01, 5.2), (-1.5, 0.01, 5.2)])
p.fill(p.poly(rug), C('#4a1426'))
p.texture(p.poly(rug), grain, 0.3)
inner = cam.pts([(-1.3, 0.012, 2.8), (1.2, 0.012, 2.8), (1.2, 0.012, 5.0), (-1.3, 0.012, 5.0)])
p.fill(p.line(inner + [inner[0]], 3), C('#a8803e'))
p.fill(p.line(cam.pts([(-1.15, 0.013, 2.95), (1.05, 0.013, 2.95), (1.05, 0.013, 4.85), (-1.15, 0.013, 4.85), (-1.15, 0.013, 2.95)]), 2), C('#2a0a16'))

# ---------- props ----------
# steamer trunk with a suitcase on top (left)
f = cuboid(p, cam, -3.5, -2.3, 0, 0.62, 3.4, 4.1, C('#4a1a20'), C('#5a2228'), C('#30121a'))
for t in (0.18, 0.82):
    x = -3.5 + 1.2 * t
    p.fill(p.line(cam.pts([(x, 0, 3.39), (x, 0.62, 3.39), (x, 0.62, 4.1)]), 6), C('#1e1210'))
for (x, y) in [(-3.5, 0.62), (-2.3, 0.62), (-3.5, 0), (-2.3, 0)]:
    q = cam(x, y, 3.39)
    p.fill(p.ellipse(q[0], q[1], 7, 7), C('#c9a24a'))
q = cam(-2.9, 0.5, 3.39)
p.fill(p.rect(q[0] - 8, q[1] - 6, 16, 14), C('#c9a24a'))
cuboid(p, cam, -3.35, -2.55, 0.62, 0.9, 3.5, 4.0, C('#2a2a3a'), C('#3a3a4c'), C('#1a1a26'))
q0, q1 = cam(-3.1, 0.92, 3.5), cam(-2.8, 0.92, 3.5)
p.fill(p.line([q0, (q0[0], q0[1] - 10), (q1[0], q1[1] - 10), q1], 4), C('#1a1210'))
# hat box and books beside the trunk
cuboid(p, cam, -2.2, -1.75, 0, 0.32, 3.1, 3.55, C('#5a3a5a'), C('#6a4a6a'), C('#3a2440'))
bk = ['#5a1a2a', '#1e2a4a', '#3a4a2a', '#6a4a2a', '#2a1a3a']
y = 0
for i, c in enumerate(bk):
    th = 0.07 + 0.02 * (i % 2)
    dx = 0.04 * ((i * 3) % 5 - 2)
    cuboid(p, cam, -1.65 + dx, -1.2 + dx, y, y + th, 2.6, 2.9, C(c), C('#d8ccb0'), C(c, 0.7))
    y += th

# frames leaning against the gable wall (right)
for (x0, w_, h_, c) in [(2.4, 0.9, 1.1, '#6a4a22'), (3.2, 0.7, 0.8, '#3a2a2a')]:
    fr = cam.pts([(x0, 0, GZ - 0.25), (x0 + w_, 0, GZ - 0.25), (x0 + w_ - 0.05, h_, GZ - 0.05), (x0 + 0.05, h_, GZ - 0.05)])
    p.fill(p.poly(fr), C(c))
    ins = cam.pts([(x0 + 0.1, 0.1, GZ - 0.23), (x0 + w_ - 0.1, 0.1, GZ - 0.23), (x0 + w_ - 0.13, h_ - 0.1, GZ - 0.07), (x0 + 0.13, h_ - 0.1, GZ - 0.07)])
    p.fill(p.poly(ins), C('#1a1420'))
# writing desk (right) with books, an oil lamp and tea
cuboid(p, cam, 1.5, 3.1, 0.0, 0.72, 3.9, 4.6, C('#2a160e'), C('#3a2014'), C('#1e100a'))
top = cuboid(p, cam, 1.42, 3.18, 0.72, 0.78, 3.85, 4.65, C('#4a2a18'), C('#5a341e'), C('#3a2014'))
for xa in (1.5, 3.02):
    p.fill(p.poly(cam.pts([(xa, 0, 3.86), (xa + 0.08, 0, 3.86), (xa + 0.08, 0.72, 3.86), (xa, 0.72, 3.86)])), C('#1a0e08'))
drawer = cam.pts([(1.8, 0.5, 3.849), (2.8, 0.5, 3.849), (2.8, 0.68, 3.849), (1.8, 0.68, 3.849)])
p.fill(p.poly(drawer), C('#1e100a'))
kn = cam(2.3, 0.59, 3.84)
p.fill(p.ellipse(kn[0], kn[1], 4, 4), C('#c9a24a'))
y = 0.78
for i, c in enumerate(['#3a1426', '#1e2a4a', '#5a3a1a', '#2a1a3a']):
    th = 0.06
    cuboid(p, cam, 2.45 + 0.02 * (i % 2), 2.95 - 0.02 * (i % 3), y, y + th, 4.1, 4.4, C(c), C('#e0d4bc'), C(c, 0.7))
    y += th
# open book
ob = cam.pts([(1.6, 0.79, 4.0), (2.3, 0.79, 4.0), (2.28, 0.79, 4.35), (1.62, 0.79, 4.35)])
p.fill(p.poly(ob), C('#e0d2b4'))
p.fill(p.line([cam(1.95, 0.8, 4.0), cam(1.95, 0.8, 4.35)], 2), C('#8a7a60'))
for k in range(5):
    for s in (0, 1):
        a, b = cam(1.66 + s * 0.33, 0.795, 4.05 + k * 0.055), cam(1.9 + s * 0.33, 0.795, 4.05 + k * 0.055)
        p.fill(p.line([a, b], 1), C('#7a6a58'))
# oil lamp: brass base, glass chimney, warm flame
lb, lt = cam(2.0, 0.78, 4.42), cam(2.0, 1.12, 4.42)
p.fill(p.ellipse(lb[0], lb[1] - 8, 18, 14), C('#a8803e'))
p.fill(p.ellipse(lb[0], lb[1] - 2, 22, 5), C('#6a4a22'))
ch = p.poly([(lt[0] - 9, lt[1]), (lt[0] + 9, lt[1]), (lt[0] + 15, lb[1] - 30), (lt[0] + 11, lb[1] - 20), (lt[0] - 11, lb[1] - 20), (lt[0] - 15, lb[1] - 30)])
p.fill(ch, C('#ffd9a0', 0.55), emit=True)
LAMP = (lt[0], lb[1] - 34)
p.fill(p.ellipse(LAMP[0], LAMP[1], 4, 9), C('#fff2c8'), emit=True)
p.anchor('lamp', LAMP[0], LAMP[1])
# teacup
tc = cam(2.75, 0.78, 3.98)
p.fill(p.poly([(tc[0] - 13, tc[1] - 18), (tc[0] + 13, tc[1] - 18), (tc[0] + 9, tc[1] - 2), (tc[0] - 9, tc[1] - 2)]), C('#e6dcd0'))
p.fill(p.ellipse(tc[0], tc[1] - 1, 18, 4), C('#cfc4b8'))
p.fill(p.line([(tc[0] + 12, tc[1] - 15), (tc[0] + 19, tc[1] - 12), (tc[0] + 11, tc[1] - 6)], 2.5), C('#e6dcd0'))
p.fill(p.ellipse(tc[0], tc[1] - 18, 12, 3), C('#5a2a1a'))
p.anchor('tea', tc[0], tc[1] - 20)
# a dust sheet over a chair (left, far)
sheet = cam.pts([(-3.2, 0, 5.6), (-1.9, 0, 5.6), (-1.95, 0.5, 5.6), (-2.1, 1.15, 5.8), (-2.6, 1.25, 5.8), (-3.0, 1.1, 5.8), (-3.1, 0.5, 5.6)])
p.fill(p.poly(sheet), lambda X, Y: mix(C('#6a6070'), C('#3a3240'), np.clip((X - sheet[0][0]) / 140, 0, 1)[..., None]))
for k in range(4):
    a = cam(-3.05 + k * 0.3, 0.05, 5.6)
    b = cam(-2.9 + k * 0.25, 0.9, 5.7)
    p.fill(p.line([a, b], 2), C('#2a2430'))

# ---------- beams: rafters, collar ties, ridge ----------
for z in np.arange(1.0, GZ, 0.85):
    for s in (-1, 1):
        a, b = cam(s * HALF, EAVE, z), cam(0, RIDGE, z)
        w_ = 0.16 * cam.f / z
        p.fill(p.line([a, b], w_), C('#2e1c12'))
        # lit underside edge
        p.fill(p.line([cam(s * HALF, EAVE - 0.08, z), cam(0, RIDGE - 0.08, z)], max(1.5, w_ * 0.18)), C('#6a4228'))
for z, y in ((2.6, 3.1), (5.15, 4.3)):
    hx = HALF * (1 - (y - EAVE) / (RIDGE - EAVE))
    a, b = cam(-hx, y, z), cam(hx, y, z)
    p.fill(p.line([a, b], 0.2 * cam.f / z), C('#2a1810'))
    p.fill(p.line([cam(-hx, y - 0.1, z), cam(hx, y - 0.1, z)], 0.04 * cam.f / z), C('#6a4228'))
p.fill(p.line(cam.pts([(0, RIDGE - 0.1, 0.9), (0, RIDGE - 0.1, GZ)]), 18), C('#24160e'))
# cobwebs in the ridge corner
wc = cam(0, RIDGE - 0.25, GZ - 0.05)
for k in range(5):
    rr = 20 + k * 16
    p.glow(p.line([(wc[0] - rr, wc[1] + rr * 0.3), (wc[0] - rr * 0.4, wc[1] + rr * 0.55), (wc[0], wc[1] + rr * 0.7), (wc[0] + rr * 0.4, wc[1] + rr * 0.55), (wc[0] + rr, wc[1] + rr * 0.3)], 1), C('#a8a0c0'), 0.18)
for a in np.linspace(0.3, 2.84, 6):
    p.glow(p.line([wc, (wc[0] + np.cos(a) * 95, wc[1] + np.sin(a) * 80)], 1), C('#a8a0c0'), 0.15)

# ---------- hanging lantern ----------
LZ = 4.2
hook = cam(-1.35, 3.6, LZ)
lan = cam(-1.35, 2.35, LZ)
p.fill(p.line([hook, (lan[0], lan[1] - 42)], 2), C('#1a120c'))
k = cam.f / LZ / 100
body = [(lan[0] - 16 * k, lan[1] - 30 * k), (lan[0] + 16 * k, lan[1] - 30 * k), (lan[0] + 18 * k, lan[1] + 20 * k), (lan[0] - 18 * k, lan[1] + 20 * k)]
p.fill(p.poly(body), lambda X, Y: mix(C('#ffe0a0'), C('#ff9a40'), np.clip((Y - lan[1] + 30 * k) / (50 * k), 0, 1)[..., None]), emit=True)
p.fill(p.poly([(lan[0] - 24 * k, lan[1] - 30 * k), (lan[0] + 24 * k, lan[1] - 30 * k), (lan[0] + 10 * k, lan[1] - 46 * k), (lan[0] - 10 * k, lan[1] - 46 * k)]), C('#1e140e'))
p.fill(p.rect(lan[0] - 22 * k, lan[1] + 20 * k, 44 * k, 7 * k), C('#1e140e'))
for dx in (-16, 0, 16):
    p.fill(p.line([(lan[0] + dx * k, lan[1] - 30 * k), (lan[0] + dx * 1.1 * k, lan[1] + 20 * k)], 2.2 * k), C('#1e140e'))
p.fill(p.ellipse(lan[0], lan[1] - 4 * k, 4 * k, 9 * k), C('#fff6d8'), emit=True)
p.anchor('lantern', lan[0], lan[1] - 4 * k, k)

# ---------- light ----------
p.ambient(C('#4a3a6a', 0.3))
# moonlight through the window: onto the floor, with the mullion cross in shadow
pool_c = cam(0, 0, 3.6)
poolm = p.full(p.ellipse(pool_c[0], pool_c[1], 190, 60, soft=10))
cross = p.full(p.union(p.line([(pool_c[0] - 200, pool_c[1]), (pool_c[0] + 200, pool_c[1])], 12), p.line([(pool_c[0], pool_c[1] - 70), (pool_c[0], pool_c[1] + 70)], 16)))
p.area(poolm * (1 - cross * 0.85), C('#9aa0ff'), 0.8)
p.point(cx, cy, C('#7a78d0'), 0.5, 200)
p.anchor('beam', cx - r * 0.7, cy - r * 0.2, cx + r * 0.7, cy - r * 0.2, pool_c[0] + 200, pool_c[1], pool_c[0] - 200, pool_c[1])
# lantern and lamp (warm)
p.point(lan[0], lan[1], C('#ffb060'), 1.8, 140)
p.point(lan[0], lan[1], C('#ff8040'), 0.7, 460)
p.point(LAMP[0], LAMP[1], C('#ffb060'), 1.6, 90)
p.point(LAMP[0], LAMP[1], C('#ff8040'), 0.5, 300)
p.halo(lan[0], lan[1], C('#ffa050'), 0.25, 36)
p.halo(LAMP[0], LAMP[1], C('#ffa050'), 0.3, 26)


def grade(img):
    return img * 0.96 + C('#140a14') * (1 - img) * 0.5


p.render(OUT, K=44, bloom=(0.5, 0.32), blotch=0.08, grain=0.09, grade=grade, vignette=0.45, preview=None)
save_anchors(p, __file__.replace('.py', '.anchors.json'))
print('ok', OUT)
