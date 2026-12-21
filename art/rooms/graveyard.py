"""Graveyard Garden: a full moon over an iron gate, crooked headstones, dead trees and low fog, and a stone bench
with a lantern and books where you sit to study."""
import sys

import numpy as np

from paint import C, Painter, Path, fbm, mix, save_anchors

OUT = sys.argv[1] if len(sys.argv) > 1 else __file__.replace('art/rooms/graveyard.py', 'src/assets/art/graveyard.webp')
p = Painter(seed=17)
W, H = p.w, p.h
rng = np.random.default_rng(17)
blot = fbm(W, H, 60, 4, 31)
fine = fbm(W, H, 10, 3, 32)
cloudn = fbm(W, H, 120, 5, 33, aniso=(3, 1))

MX, MY, MR = 905, 235, 104
p.anchor('moon', MX, MY, MR)


def rot(pts, cx, cy, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in pts]


# ---------- sky ----------
sky = lambda X, Y: mix(mix(C('#080a22'), C('#1c1538'), np.clip(Y / 420, 0, 1)[..., None]), C('#4a2a4e'), np.clip((Y - 380) / 300, 0, 1)[..., None] ** 1.5)
p.fill(p.rect(0, 0, W, H), sky, emit=True)
p.halo(MX, MY, C('#8a80d0'), 0.3, 260)
p.halo(MX, MY, C('#c8c0ff'), 0.35, 120)
for _ in range(220):
    x, y = rng.uniform(0, W), rng.uniform(0, 560) ** 1.0
    if np.hypot(x - MX, y - MY) < MR * 2.2:
        continue
    b = rng.uniform(0.25, 1) * (1 - y / 700)
    rr = 0.9 if rng.random() < 0.85 else 1.6
    p.fill(p.ellipse(x, y, rr, rr), C('#f0ecff', b), emit=True)
# clouds: soft bands, lit from the moon on their upper edge
for (cx_, cy_, w_, h_, a_) in [(420, 170, 420, 30, 0.75), (1320, 120, 380, 26, 0.6), (700, 390, 520, 34, 0.7), (1250, 420, 420, 28, 0.6), (180, 330, 300, 20, 0.5)]:
    m = p.ellipse(cx_, cy_, w_, h_, soft=10)
    m.m *= np.clip((cloudn[m.sl] - 0.25) * 2.2, 0, 1)
    p.fill(m, C('#2a2044'), a_, emit=True)
    edge = p.ellipse(cx_, cy_ - h_ * 0.5, w_ * 0.85, h_ * 0.45, soft=6)
    edge.m *= np.clip((cloudn[edge.sl] - 0.4) * 2, 0, 1)
    d = 1 / (1 + (np.hypot(cx_ - MX, cy_ - MY) / 500) ** 2)
    p.glow(edge, C('#9a90d0'), 0.35 * d)
# the moon
p.fill(p.ellipse(MX, MY, MR, MR), lambda X, Y: mix(C('#fffbf0'), C('#d9ceb8'), np.clip(((X - MX) * 0.6 + (Y - MY) * 0.8) / MR * 0.5 + 0.5, 0, 1)[..., None]), emit=True)
for (dx, dy, rr, a_) in [(-0.35, -0.25, 0.2, 0.35), (0.3, 0.3, 0.28, 0.3), (0.1, -0.45, 0.12, 0.3), (-0.2, 0.35, 0.16, 0.25), (0.45, -0.1, 0.1, 0.3), (-0.5, 0.1, 0.1, 0.25)]:
    p.fill(p.ellipse(MX + dx * MR, MY + dy * MR, rr * MR, rr * MR, soft=2), C('#bfb29c'), a_, emit=True)

# ---------- far hills and the chapel ----------
hill = Path(0, 590).c(200, 540, 320, 560, 460, 548).c(620, 535, 760, 600, 960, 590).c(1160, 580, 1300, 540, 1600, 575).l(1600, 1000).l(0, 1000).pts
p.fill(p.poly(hill), C('#22183a'))
p.texture(p.poly(hill), blot, 0.25)
CH = (330, 552)
chapel = [(CH[0] - 70, CH[1] + 8), (CH[0] - 70, CH[1] - 70), (CH[0] - 2, CH[1] - 128), (CH[0] + 66, CH[1] - 70), (CH[0] + 66, CH[1] + 8)]
p.fill(p.poly(chapel), C('#140e24'))
tower = [(CH[0] + 40, CH[1] + 8), (CH[0] + 40, CH[1] - 150), (CH[0] + 62, CH[1] - 236), (CH[0] + 84, CH[1] - 150), (CH[0] + 84, CH[1] + 8)]
p.fill(p.poly(tower), C('#120c20'))
p.fill(p.line([(CH[0] + 62, CH[1] - 236), (CH[0] + 62, CH[1] - 262)], 3), C('#120c20'))
p.fill(p.line([(CH[0] + 54, CH[1] - 252), (CH[0] + 70, CH[1] - 252)], 3), C('#120c20'))
for (wx, wy) in [(CH[0] - 30, CH[1] - 40), (CH[0] + 62, CH[1] - 120)]:
    p.fill(p.poly([(wx - 7, wy + 16), (wx - 7, wy), (wx, wy - 9), (wx + 7, wy), (wx + 7, wy + 16)]), C('#ffb860'), emit=True)
    p.halo(wx, wy + 4, C('#ff9a50'), 0.25, 16)
p.anchor('chapel', CH[0] - 30, CH[1] - 36)
# far fog band
p.glow(p.rect(0, 540, W, 120, soft=28), C('#7a68b0'), 0.12)

# ---------- cemetery wall and the gate ----------
WALL_Y = 668
wall = [(0, WALL_Y - 40), (W, WALL_Y - 46), (W, WALL_Y + 20), (0, WALL_Y + 22)]
p.fill(p.poly(wall), C('#2a2236'))
p.texture(p.poly(wall), fine, 0.35)
for x in range(0, W, 46):
    p.fill(p.line([(x, WALL_Y - 42), (x, WALL_Y + 20)], 1.5), C('#140e1e'))
p.fill(p.line([(0, WALL_Y - 41), (W, WALL_Y - 47)], 3), C('#6a5a8a'))
GX0, GX1 = 640, 930
GT = 420  # gate top
# fence on the wall, either side of the gate
for x in list(range(10, GX0 - 50, 26)) + list(range(GX1 + 60, W, 26)):
    y0 = WALL_Y - 42
    p.fill(p.line([(x, y0), (x, y0 - 92)], 4), C('#08060c'))
    p.fill(p.poly([(x - 5, y0 - 90), (x, y0 - 106), (x + 5, y0 - 90)]), C('#08060c'))
p.fill(p.line([(0, WALL_Y - 120), (GX0 - 50, WALL_Y - 120)], 3), C('#08060c'))
p.fill(p.line([(GX1 + 50, WALL_Y - 122), (W, WALL_Y - 124)], 3), C('#08060c'))
# gate pillars with stone urns
for px in (GX0 - 36, GX1 + 36):
    p.fill(p.rect(px - 30, GT + 40, 60, WALL_Y + 40 - GT - 40), C('#2e2640'))
    p.texture(p.rect(px - 30, GT + 40, 60, WALL_Y - GT), fine, 0.3)
    p.fill(p.rect(px - 38, GT + 30, 76, 16), C('#3a3050'))
    p.fill(p.line([(px - 38, GT + 30), (px + 38, GT + 30)], 3), C('#7a6a9a'))
    urn = Path(px - 16, GT + 30).c(px - 26, GT + 10, px - 22, GT - 6, px - 10, GT - 14).l(px - 14, GT - 24).l(px + 14, GT - 24).l(px + 10, GT - 14).c(px + 22, GT - 6, px + 26, GT + 10, px + 16, GT + 30).pts
    p.fill(p.poly(urn), C('#2a2238'))
    p.fill(p.line(urn[:8], 2), C('#7a6a9a'))
# the gate leaves: bars, spear tips, scrolls, and an arch with a crescent
mid = (GX0 + GX1) / 2
gate_dark = C('#07050b')
for x in np.linspace(GX0, GX1, 17):
    top = GT + 70 - 40 * np.cos((x - mid) / (GX1 - GX0) * np.pi)
    p.fill(p.line([(x, WALL_Y + 28), (x, top)], 4.5), gate_dark)
    p.fill(p.poly([(x - 6, top + 2), (x, top - 16), (x + 6, top + 2)]), gate_dark)
for y in (WALL_Y - 10, WALL_Y - 150, GT + 120):
    p.fill(p.line([(GX0, y), (GX1, y)], 5), gate_dark)
p.fill(p.line([(mid, WALL_Y + 28), (mid, GT + 40)], 7), gate_dark)
# scrollwork between the upper rails
for k in range(4):
    for s in (-1, 1):
        x0 = mid + s * (20 + k * 34)
        sc = [(x0 + s * 16 * np.cos(t) * (1 - t / 9), GT + 150 + 16 * np.sin(t) * (1 - t / 9)) for t in np.linspace(0, 2.2 * np.pi, 30)]
        p.fill(p.line(sc, 3), gate_dark)
arch = [(x, GT + 70 - 40 * np.cos((x - mid) / (GX1 - GX0) * np.pi) - 18) for x in np.linspace(GX0, GX1, 40)]
p.fill(p.line(arch, 5), gate_dark)
p.fill(p.ellipse(mid, GT + 8, 22, 22), gate_dark)
p.fill(p.ellipse(mid + 8, GT + 4, 18, 18), sky)
# moon rim on the gate's top edges
p.glow(p.line(arch, 1.6), C('#a8a0e0'), 0.4)
p.anchor('gate', GX0, GT, GX1, WALL_Y)
# path through the gate
path = Path(mid - 34, WALL_Y + 24).c(mid - 60, 760, mid - 110, 820, mid - 150, 880).c(mid - 190, 940, mid - 240, 975, mid - 270, 1000).l(mid + 190, 1000).c(mid + 140, 950, mid + 80, 880, mid + 60, 820).c(mid + 44, 760, mid + 40, 720, mid + 34, WALL_Y + 24).pts

# ---------- ground ----------
ground = Path(0, WALL_Y + 10).l(W, WALL_Y + 4).l(W, H).l(0, H).pts
p.fill(p.poly(ground), lambda X, Y: mix(C('#241c30'), C('#140e1a'), np.clip((Y - 660) / 340, 0, 1)[..., None]))
p.texture(p.poly(ground), blot, 0.35)
p.texture(p.poly(ground), fine, 0.3)
p.fill(p.poly(path), lambda X, Y: mix(C('#3e3450'), C('#241c2c'), np.clip((Y - 680) / 320, 0, 1)[..., None]))
p.texture(p.poly(path), fine, 0.45)

# ---------- headstones ----------
stone_c = C('#6a6084')


def stone_round(x, y, w, h, tilt=0, col=stone_c):
    pts = [(x - w / 2, y)] + [(x + np.cos(t) * w / 2, y - h + w / 2 - np.sin(t) * w / 2) for t in np.linspace(np.pi, 0, 20)] + [(x + w / 2, y)]
    pts = rot(pts, x, y, tilt)
    p.fill(p.poly(pts), lambda X, Y: mix(col * 1.15, col * 0.55, np.clip((X - x + w / 2) / w, 0, 1)[..., None]))
    p.texture(p.poly(pts), fine, 0.35)
    p.glow(p.line(pts[1:-1], 2.2), C('#b8b0f0'), 0.45)
    return pts


def stone_cross(x, y, w, h, tilt=0, col=stone_c):
    a = rot([(x - w * 0.16, y), (x - w * 0.16, y - h), (x + w * 0.16, y - h), (x + w * 0.16, y)], x, y, tilt)
    b = rot([(x - w / 2, y - h * 0.72), (x - w / 2, y - h * 0.58), (x + w / 2, y - h * 0.58), (x + w / 2, y - h * 0.72)], x, y, tilt)
    for q in (a, b):
        p.fill(p.poly(q), col * 0.9)
        p.texture(p.poly(q), fine, 0.3)
    p.glow(p.line([a[1], a[2]], 1.6), C('#a8a0e0'), 0.35)
    p.glow(p.line([b[0], b[3]], 1.6), C('#a8a0e0'), 0.3)
    base = [(x - w * 0.35, y + 4), (x + w * 0.35, y + 4), (x + w * 0.3, y - 10), (x - w * 0.3, y - 10)]
    p.fill(p.poly(base), col * 0.7)


def obelisk(x, y, w, h, col=stone_c):
    pts = [(x - w / 2, y), (x - w * 0.38, y - h), (x, y - h - w * 0.5), (x + w * 0.38, y - h), (x + w / 2, y)]
    p.fill(p.poly(pts), lambda X, Y: mix(col * 1.2, col * 0.5, np.clip((X - x + w / 2) / w, 0, 1)[..., None]))
    p.texture(p.poly(pts), fine, 0.3)
    p.fill(p.rect(x - w * 0.7, y - 18, w * 1.4, 22), col * 0.8)
    p.glow(p.line(pts[1:4], 1.6), C('#a8a0e0'), 0.35)


# back row (small, foggy)
for (x, w, h, t, kind) in [(470, 34, 46, -4, 'r'), (560, 26, 52, 0, 'c'), (1030, 30, 42, 6, 'r'), (1110, 26, 60, 0, 'o'), (1200, 34, 44, -3, 'r'), (1330, 28, 54, 3, 'c'), (1450, 32, 40, 0, 'r'), (140, 30, 44, 3, 'r'), (260, 26, 56, 0, 'c')]:
    y = WALL_Y + 34
    col = C('#3a3250') * 0.85
    {'r': lambda: stone_round(x, y, w, h, t, col), 'c': lambda: stone_cross(x, y, w * 1.6, h * 1.3, t, col), 'o': lambda: obelisk(x, y, w * 0.8, h * 1.5, col)}[kind]()
p.glow(p.rect(0, WALL_Y - 10, W, 60, soft=20), C('#8a78c0'), 0.08)
# middle row
for (x, w, h, t, kind) in [(360, 70, 104, -6, 'r'), (530, 60, 120, 0, 'c'), (1080, 70, 96, 5, 'r'), (1240, 44, 150, 0, 'o'), (1420, 64, 92, -4, 'r'), (190, 56, 130, 3, 'c')]:
    y = WALL_Y + 100
    {'r': lambda: stone_round(x, y, w, h, t), 'c': lambda: stone_cross(x, y, w * 1.5, h * 1.2, t), 'o': lambda: obelisk(x, y, w, h)}[kind]()


# front row, left of the path: big, close and leaning
fs = stone_round(470, 905, 120, 170, -7, C('#5a5274'))
for k in range(4):
    y = 905 - 120 + k * 22
    p.fill(p.line(rot([(430, y), (510, y)], 470, 905, -7), 2), C('#2a2238'))
stone_cross(300, 930, 150, 230, 5, C('#544c6c'))


# ---------- dead trees ----------
def branch(x, y, ang, length, width, depth, out):
    if depth == 0 or width < 0.9:
        return
    pts = [(x, y)]
    a = ang
    side = []
    for i in range(8):
        a += rng.normal(0, 0.24)
        # gnarled: limbs bend back toward the sky a little
        a += (-np.pi / 2 - a) * 0.04
        x += np.cos(a) * length / 8
        y += np.sin(a) * length / 8
        pts.append((x, y))
        if i in (3, 5) and depth > 1 and rng.random() < 0.7:
            side.append((x, y, a))
    out.append((pts, width, width * 0.6))
    for sx, sy, sa in side:
        branch(sx, sy, sa + rng.choice([-1, 1]) * rng.uniform(0.5, 1.0), length * 0.45, width * 0.45, depth - 2, out)
    n = 2 if depth > 2 else 3
    for k in range(n):
        na = a + rng.uniform(-0.6, 0.6) + (k - (n - 1) / 2) * 0.5
        branch(x, y, na, length * rng.uniform(0.5, 0.7), width * 0.6, depth - 1, out)


def tree(x, y, h, w, lean, seed):
    global rng
    rng = np.random.default_rng(seed)
    segs = []
    trunk = [(x, y), (x + lean * 0.3, y - h * 0.35), (x + lean * 0.7, y - h * 0.7), (x + lean, y - h)]
    segs.append((trunk, w, w * 0.55))
    for k, (fx, a, L) in enumerate([(0.42, -2.6, h * 0.38), (0.58, -0.5, h * 0.36), (0.78, -2.1, h * 0.34), (0.9, -0.9, h * 0.32), (1.0, -1.55, h * 0.3)]):
        bx = x + lean * fx
        by = y - h * fx
        branch(bx, by, a + rng.normal(0, 0.15), L, w * 0.48, 5, segs)
    for pts, w0, w1 in segs:
        p.fill(p.taper(pts, w0, w1), C('#0a0710'))
    # roots
    for d in (-1, 1):
        p.fill(p.taper([(x, y - 10), (x + d * w * 0.8, y + 4), (x + d * w * 1.6, y + 14)], w * 0.5, 3), C('#0a0710'))
    # moon rim along the trunk's right edge
    p.glow(p.taper([(px + w * 0.32, py) for px, py in trunk], 2.2, 1.2), C('#9a90d0'), 0.22)


tree(150, 900, 760, 60, 90, 5)
tree(1520, 880, 600, 44, -70, 9)

# ---------- the bench, lantern and books (the study spot) ----------
BX, BY = 1215, 850
bench_c = C('#4a4058')
p.fill(p.rect(BX - 190, BY - 52, 380, 22), bench_c * 1.1)  # seat top
p.fill(p.line([(BX - 190, BY - 52), (BX + 190, BY - 52)], 3), C('#8a7aa8'))
p.fill(p.rect(BX - 186, BY - 30, 372, 14), bench_c * 0.6)
for lx in (BX - 150, BX + 150):
    p.fill(p.rect(lx - 26, BY - 30, 52, 70), bench_c * 0.75)
    p.fill(p.poly([(lx - 30, BY + 40), (lx + 30, BY + 40), (lx + 24, BY + 30), (lx - 24, BY + 30)]), bench_c * 0.5)
p.texture(p.rect(BX - 190, BY - 52, 380, 92), fine, 0.3)
# books on the bench
for i, (c, th) in enumerate([('#5a1a2a', 14), ('#1e2a4a', 12), ('#3a2a4a', 16)]):
    y0 = BY - 52 - sum(t for _, t in [('#5a1a2a', 14), ('#1e2a4a', 12), ('#3a2a4a', 16)][:i + 1])
    dx = (i % 2) * 8 - 4
    p.fill(p.rect(BX + 40 + dx, y0, 112 - i * 8, th - 1), C(c))
    p.fill(p.rect(BX + 44 + dx, y0 + 2, 106 - i * 8, 3), C('#d8ccb0', 0.8))
ob = [(BX - 130, BY - 54), (BX - 20, BY - 54), (BX - 26, BY - 72), (BX - 76, BY - 66), (BX - 124, BY - 72)]
p.fill(p.poly(ob), C('#e0d4b8'))
p.fill(p.line([(BX - 76, BY - 66), (BX - 75, BY - 54)], 2), C('#8a7a60'))
# lantern
LX, LY = BX - 160, BY - 52
p.fill(p.poly([(LX - 20, LY), (LX + 20, LY), (LX + 16, LY - 8), (LX - 16, LY - 8)]), C('#1a1410'))
body = [(LX - 15, LY - 8), (LX + 15, LY - 8), (LX + 13, LY - 52), (LX - 13, LY - 52)]
p.fill(p.poly(body), lambda X, Y: mix(C('#ffe6a8'), C('#ff9440'), np.clip((Y - LY + 52) / 44, 0, 1)[..., None]), emit=True)
for dx in (-14, 0, 14):
    p.fill(p.line([(LX + dx, LY - 8), (LX + dx * 0.9, LY - 52)], 2.2), C('#1a1410'))
p.fill(p.poly([(LX - 20, LY - 52), (LX + 20, LY - 52), (LX + 6, LY - 68), (LX - 6, LY - 68)]), C('#1a1410'))
p.fill(p.line([(LX - 8, LY - 68), (LX - 8, LY - 80), (LX + 8, LY - 80), (LX + 8, LY - 68)], 2.5), C('#1a1410'))
p.fill(p.ellipse(LX, LY - 30, 4, 9), C('#fff6d8'), emit=True)
p.anchor('lantern', LX, LY - 30)

# grass tufts in the foreground
for _ in range(90):
    gx = rng.uniform(0, W)
    gy = rng.uniform(800, 1000)
    if abs(gx - (mid + (gy - 668) * -0.1)) < 200 and gy < 1000:
        continue
    for k in range(4):
        a = -np.pi / 2 + rng.normal(0, 0.35)
        L = rng.uniform(12, 30)
        p.fill(p.taper([(gx, gy), (gx + np.cos(a) * L * 0.5, gy + np.sin(a) * L * 0.5), (gx + np.cos(a) * L, gy + np.sin(a) * L)], 3, 1), C('#100c16'))

# ---------- light ----------
p.ambient(C('#5a4a8a', 0.42))
p.point(MX, MY + 300, C('#8a80d0'), 0.55, 500)
p.point(LX, LY - 30, C('#ffb060'), 1.3, 70)
p.point(LX, LY - 30, C('#ff8040'), 0.6, 260)
p.halo(LX, LY - 30, C('#ffa050'), 0.3, 26)

# ---------- low fog in front ----------
fogm = p.rect(0, 850, W, 150, soft=30)
fogm.m *= np.clip(fbm(W, H, 140, 4, 41, aniso=(4, 1))[fogm.sl] * 1.4 - 0.3, 0, 1)
p.glow(fogm, C('#7a68b0'), 0.18)


def grade(img):
    return img * 0.96 + C('#100a1a') * (1 - img) * 0.5


p.render(OUT, K=44, bloom=(0.55, 0.3), blotch=0.07, grain=0.08, grade=grade, vignette=0.4, preview=None)
save_anchors(p, __file__.replace('.py', '.anchors.json'))
print('ok', OUT)
