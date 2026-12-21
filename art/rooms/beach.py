"""Moonlit Beach: the moon over a calm sea with its silver path on the water, a lighthouse on the far point,
dark rocks, and a blanket on the sand with a lantern, books and tea. No people: it's a room to study in.
(The palm trees are drawn in the SVG overlay so they can sway.)"""
import sys

import numpy as np

from paint import C, Painter, Path, fbm, mix, save_anchors

OUT = sys.argv[1] if len(sys.argv) > 1 else __file__.replace('art/rooms/beach.py', 'src/assets/art/beach.webp')
p = Painter(seed=29)
W, H = p.w, p.h
rng = np.random.default_rng(29)
blot = fbm(W, H, 60, 4, 61)
fine = fbm(W, H, 8, 3, 62)
cloudn = fbm(W, H, 110, 5, 63, aniso=(4, 1))
waven = fbm(W, H, 18, 3, 64, aniso=(8, 1))

HZ = 520  # horizon
MX, MY, MR = 790, 215, 74
p.anchor('moon', MX, MY, MR)
p.anchor('horizon', HZ)

# ---------- sky ----------
sky = lambda X, Y: mix(mix(C('#090b26'), C('#211a46'), np.clip(Y / 330, 0, 1)[..., None]), C('#6a3058'), np.clip((Y - 300) / 220, 0, 1)[..., None] ** 1.6)
p.fill(p.rect(0, 0, W, HZ + 2), sky, emit=True)
p.halo(MX, MY, C('#8a84d8'), 0.32, 240)
p.halo(MX, MY, C('#d0c8ff'), 0.3, 110)
for _ in range(240):
    x, y = rng.uniform(0, W), rng.uniform(0, HZ - 40)
    if np.hypot(x - MX, y - MY) < MR * 2.4:
        continue
    b = rng.uniform(0.25, 1) * (1 - y / (HZ + 100))
    rr = 0.9 if rng.random() < 0.88 else 1.6
    p.fill(p.ellipse(x, y, rr, rr), C('#f4f0ff', b), emit=True)
for (cx_, cy_, w_, h_, a_) in [(300, 150, 380, 22, 0.65), (1260, 110, 420, 20, 0.55), (560, 360, 500, 26, 0.6), (1180, 330, 460, 24, 0.55), (900, 440, 600, 16, 0.45)]:
    m = p.ellipse(cx_, cy_, w_, h_, soft=10)
    m.m *= np.clip((cloudn[m.sl] - 0.22) * 2.2, 0, 1)
    p.fill(m, C('#2c2250'), a_, emit=True)
    e = p.ellipse(cx_, cy_ - h_ * 0.5, w_ * 0.85, h_ * 0.4, soft=6)
    e.m *= np.clip((cloudn[e.sl] - 0.4) * 2, 0, 1)
    p.glow(e, C('#a898e0'), 0.35 / (1 + (np.hypot(cx_ - MX, cy_ - MY) / 450) ** 2))
p.fill(p.ellipse(MX, MY, MR, MR), lambda X, Y: mix(C('#fffcf2'), C('#ddd2bc'), np.clip(((X - MX) * 0.6 + (Y - MY) * 0.8) / MR * 0.5 + 0.5, 0, 1)[..., None]), emit=True)
for (dx, dy, rr, a_) in [(-0.35, -0.25, 0.2, 0.3), (0.3, 0.3, 0.28, 0.28), (0.1, -0.45, 0.12, 0.3), (-0.2, 0.35, 0.16, 0.22)]:
    p.fill(p.ellipse(MX + dx * MR, MY + dy * MR, rr * MR, rr * MR, soft=2), C('#c4b8a2'), a_, emit=True)

# ---------- far land: an island on the left, the lighthouse point on the right ----------
isl = Path(60, HZ + 1).c(140, HZ - 26, 220, HZ - 40, 300, HZ - 30).c(360, HZ - 24, 400, HZ - 12, 470, HZ + 1).pts
p.fill(p.poly(isl), C('#1a1434'), emit=True)
pt = Path(1180, HZ + 1).c(1240, HZ - 10, 1300, HZ - 34, 1380, HZ - 46).l(1470, HZ - 52).c(1520, HZ - 50, 1570, HZ - 40, 1600, HZ - 36).l(1600, HZ + 1).pts
p.fill(p.poly(pt), C('#161030'), emit=True)
LHX, LHY = 1420, HZ - 50
tower = [(LHX - 13, LHY), (LHX - 9, LHY - 92), (LHX + 9, LHY - 92), (LHX + 13, LHY)]
p.fill(p.poly(tower), C('#2a2246'), emit=True)
for k in range(3):
    y = LHY - 18 - k * 26
    p.fill(p.poly([(LHX - 12 + k, y), (LHX + 12 - k, y), (LHX + 11 - k, y - 10), (LHX - 11 + k, y - 10)]), C('#5a2040'), emit=True)
p.fill(p.rect(LHX - 12, LHY - 100, 24, 8), C('#1a1430'), emit=True)
p.fill(p.rect(LHX - 8, LHY - 114, 16, 14), C('#ffe2a0'), emit=True)
p.fill(p.poly([(LHX - 11, LHY - 114), (LHX + 11, LHY - 114), (LHX, LHY - 126)]), C('#1a1430'), emit=True)
p.halo(LHX, LHY - 107, C('#ffc870'), 0.5, 14)
p.anchor('lighthouse', LHX, LHY - 107)

# ---------- sea ----------
sea = lambda X, Y: mix(C('#141a40'), C('#2a2650'), np.clip((Y - HZ) / 260, 0, 1)[..., None])
p.fill(p.rect(0, HZ, W, 300), sea, emit=True)
# the horizon glows a little where the sky meets the water
p.glow(p.rect(0, HZ - 4, W, 10, soft=4), C('#9a6a9a'), 0.25)
# wave texture: horizontal ripples, darker troughs
sm = p.rect(0, HZ, W, 300)
rip = waven[sm.sl]
dy = (p.Y[sm.sl] - HZ) / 300
p.emi[sm.sl] *= (0.78 + 0.4 * rip)[..., None]
# the moon's path on the water: shimmering strokes, wider toward us
for _ in range(900):
    y = HZ + 3 + (rng.uniform(0, 1) ** 1.7) * 250
    t = (y - HZ) / 250
    spread = 14 + t * 150
    x = MX + rng.normal(0, spread * 0.45)
    L = 4 + t * 34 * rng.uniform(0.4, 1.2)
    b = np.exp(-((x - MX) / (spread + 1)) ** 2) * rng.uniform(0.35, 1.0)
    p.glow(p.line([(x - L / 2, y), (x + L / 2, y)], 0.8 + t * 2.2), C('#e8e2ff'), 0.55 * b)
p.glow(p.ellipse(MX, HZ + 120, 110, 140, soft=40), C('#7a74c0'), 0.18)
p.anchor('glitter', MX, HZ + 4, 14, HZ + 254, 164)
# far swells: thin bright crest lines
for k in range(16):
    y = HZ + 12 + (k / 16) ** 1.6 * 230
    for _ in range(5 + k):
        x = rng.uniform(0, W)
        L = 20 + k * 9 * rng.uniform(0.5, 1.4)
        p.glow(p.line([(x, y + rng.normal(0, 2)), (x + L, y + rng.normal(0, 2))], 1 + k * 0.12), C('#8a8ad0'), 0.12)

# ---------- shore ----------
SH = 790  # where the waves reach the sand
sand_top = Path(0, SH - 30).c(400, SH - 40, 800, SH - 12, 1200, SH - 30).c(1400, SH - 38, 1500, SH - 30, 1600, SH - 34).l(1600, H).l(0, H).pts
sand = lambda X, Y: mix(C('#5a4a6a'), C('#3a2c44'), np.clip((Y - 760) / 240, 0, 1)[..., None])
p.fill(p.poly(sand_top), sand)
p.texture(p.poly(sand_top), fine, 0.3)
p.texture(p.poly(sand_top), blot, 0.25)
# wet sand: darker and glossy with the moon reflected
wet = Path(0, SH - 30).c(400, SH - 40, 800, SH - 12, 1200, SH - 30).c(1400, SH - 38, 1500, SH - 30, 1600, SH - 34).l(1600, SH + 26).c(1200, SH + 30, 900, SH + 48, 500, SH + 30).c(300, SH + 20, 100, SH + 30, 0, SH + 28).pts
p.fill(p.poly(wet), C('#2a2444'))
p.glow(p.clip(p.ellipse(MX + 10, SH + 8, 90, 40, soft=14), p.poly(wet)), C('#b8b0f0'), 0.35)
# shore break: rows of foam
for (off, a_, w_) in [(-30, 0.65, 3), (-48, 0.4, 2.2), (-70, 0.3, 1.8), (-98, 0.22, 1.5)]:
    pts = [(x, SH + off + 8 * np.sin(x / 90) + 5 * np.sin(x / 37) + (off + 30) * 0.15 * np.sin(x / 210)) for x in np.linspace(-10, W + 10, 120)]
    fm1 = p.line(pts, w_ + 2, soft=1.5)
    fm1.m *= np.clip(waven[fm1.sl] * 1.8 - 0.3, 0, 1)
    p.glow(fm1, C('#d8d4ff'), a_ * 0.5)
    fm2 = p.line(pts, w_)
    fm2.m *= np.clip(waven[fm2.sl] * 1.8 - 0.4, 0, 1)
    p.glow(fm2, C('#f0eeff'), a_ * 0.8)
p.anchor('shore', SH)

# ---------- rocks on the left: a craggy cluster, moonlit on top ----------
def crag(outline, top_n, base, light, seed):
    m = p.poly(outline)
    p.fill(m, lambda X, Y: mix(C(base) * 1.25, C(base) * 0.45, np.clip((X - outline[0][0]) / 420, 0, 1)[..., None] * 0.5 + np.clip((Y - 560) / 440, 0, 1)[..., None] * 0.5))
    p.texture(m, blot, 0.5)
    p.texture(m, fine, 0.35)
    r = np.random.default_rng(seed)
    # facets: lighter planes facing the moon, dark cracks between them
    for _ in range(9):
        x0 = r.uniform(min(q[0] for q in outline), max(q[0] for q in outline))
        y0 = r.uniform(min(q[1] for q in outline) + 10, 980)
        fac = [(x0, y0), (x0 + r.uniform(30, 90), y0 + r.uniform(-20, 10)), (x0 + r.uniform(20, 80), y0 + r.uniform(40, 110)), (x0 - r.uniform(0, 30), y0 + r.uniform(30, 90))]
        p.fill(p.clip(p.poly(fac), m), C(light), r.uniform(0.15, 0.35))
        p.fill(p.clip(p.line([fac[0], fac[3], (fac[3][0] + 10, fac[3][1] + 60)], 2.5), m), C('#0a0610'))
    p.glow(p.line(outline[:top_n], 2.2), C('#b0a8e8'), 0.4)


crag(Path(0, 600).l(40, 570).l(90, 560).l(130, 585).l(175, 572).l(230, 600).l(270, 640).l(300, 700).l(330, 740).l(360, 830).l(380, 1000).l(0, 1000).pts, 11, '#3a3050', '#7a70a0', 1)
crag(Path(230, 1000).l(250, 820).l(290, 770).l(350, 750).l(400, 770).l(450, 800).l(500, 860).l(520, 930).l(540, 1000).pts, 9, '#30283e', '#6a6090', 2)
small = Path(560, 800).c(580, 770, 640, 765, 670, 790).c(690, 808, 680, 830, 640, 832).l(570, 830).c(550, 826, 548, 812, 560, 800).pts
p.fill(p.poly(small), C('#1e1828'))
p.glow(p.line(small[:14], 1.6), C('#a8a0e0'), 0.3)
p.glow(p.line([(530, 834), (690, 834)], 3, soft=2), C('#d8d4ff'), 0.25)

# driftwood and shells
p.fill(p.taper([(610, 930), (700, 915), (800, 920), (870, 908)], 16, 7), C('#4a3a42'))
p.fill(p.taper([(700, 915), (720, 890), (735, 875)], 6, 2), C('#4a3a42'))
p.glow(p.taper([(610, 924), (700, 909), (800, 914), (870, 903)], 3, 1), C('#a8a0d0'), 0.3)
for (sx, sy) in [(760, 860), (930, 975), (560, 955), (1500, 990)]:
    p.fill(p.ellipse(sx, sy, 7, 5), C('#c8b8c8'))
    p.fill(p.line([(sx - 5, sy), (sx + 5, sy)], 1), C('#6a5a70'))
# footprints from the blanket to the water
for k in range(9):
    fx = 1040 - k * 24 + 6 * np.sin(k)
    fy = 900 - k * 16
    p.fill(p.ellipse(fx + (k % 2) * 14, fy, 6 - k * 0.3, 3 - k * 0.15), C('#2a2036'))

# ---------- the study spot: blanket, lantern, books, tea ----------
bl = [(980, 880), (1420, 872), (1500, 1000), (880, 1000)]
blm = p.poly(bl)


def stripes(X, Y):
    # a tartan blanket in perspective: bands across (v) and along (u) the blanket, wine on plum with cream lines
    v = np.clip((Y - 876) / 124, 0, 1)
    left = 980 + (880 - 980) * v
    right = 1420 + (1500 - 1420) * v
    u = np.clip((X - left) / (right - left), 0, 1)
    base = mix(C('#5a1430'), C('#3a0e24'), ((np.floor(u * 6) + np.floor(v * 4)) % 2)[..., None] * 0.6)
    line = (np.abs((u * 6) % 1 - 0.5) < 0.05) | (np.abs((v * 4) % 1 - 0.5) < 0.07)
    dark = (np.abs((u * 3) % 1 - 0.5) < 0.12) & (np.abs((v * 2) % 1 - 0.5) < 0.2)
    out = np.where(line[..., None], C('#c8b49a'), base)
    return np.where(dark[..., None], out * 0.6, out)


p.fill(blm, stripes)
p.texture(blm, fine, 0.25)
p.fill(p.line(bl + [bl[0]], 2), C('#2a0a16'))
for k in range(12):
    x = 990 + k * 36
    p.fill(p.line([(x, 878), (x - 2, 868)], 1.5), C('#c8b8a0'))
# books stack
for i, (c, th, w_) in enumerate([('#2a3a6a', 16, 130), ('#6a1a30', 14, 120), ('#3a2a4a', 18, 126)]):
    y0 = 930 - 16 * (i + 1)
    dx = (i % 2) * 10
    p.fill(p.poly([(1250 + dx, y0), (1250 + dx + w_, y0 - 4), (1250 + dx + w_, y0 + th - 4), (1250 + dx, y0 + th)]), C(c))
    p.fill(p.poly([(1252 + dx, y0 + 2), (1248 + dx + w_, y0 - 2), (1248 + dx + w_, y0 + 2), (1252 + dx, y0 + 6)]), C('#e0d4bc', 0.85))
# open book
ob = [(1010, 948), (1080, 932), (1150, 944), (1150, 962), (1080, 952), (1010, 968)]
p.fill(p.poly(ob), C('#ece0c8'))
p.fill(p.line([(1080, 932), (1080, 952)], 2), C('#8a7a60'))
for k in range(4):
    p.fill(p.line([(1018, 952 + k * 3.5), (1072, 940 + k * 3.5)], 1), C('#8a7a68'))
    p.fill(p.line([(1088, 940 + k * 3.5), (1142, 950 + k * 3.5)], 1), C('#8a7a68'))
# teacup
tc = (1195, 925)
p.fill(p.ellipse(tc[0], tc[1] + 4, 20, 5), C('#e0d6d0'))
p.fill(p.poly([(tc[0] - 13, tc[1] - 16), (tc[0] + 13, tc[1] - 16), (tc[0] + 9, tc[1] + 2), (tc[0] - 9, tc[1] + 2)]), C('#f0e8e2'))
p.fill(p.ellipse(tc[0], tc[1] - 16, 13, 3), C('#6a2a1a'))
p.fill(p.line([(tc[0] + 12, tc[1] - 12), (tc[0] + 20, tc[1] - 8), (tc[0] + 11, tc[1] - 2)], 2.5), C('#e8e0da'))
p.anchor('tea', tc[0], tc[1] - 18)
# lantern
LX, LY = 1075, 900
p.fill(p.poly([(LX - 22, LY), (LX + 22, LY), (LX + 18, LY - 8), (LX - 18, LY - 8)]), C('#1a1410'))
body = [(LX - 16, LY - 8), (LX + 16, LY - 8), (LX + 14, LY - 56), (LX - 14, LY - 56)]
p.fill(p.poly(body), lambda X, Y: mix(C('#ffe6a8'), C('#ff9440'), np.clip((Y - LY + 56) / 48, 0, 1)[..., None]), emit=True)
for dx in (-15, 0, 15):
    p.fill(p.line([(LX + dx, LY - 8), (LX + dx * 0.9, LY - 56)], 2.4), C('#1a1410'))
p.fill(p.poly([(LX - 22, LY - 56), (LX + 22, LY - 56), (LX + 7, LY - 72), (LX - 7, LY - 72)]), C('#1a1410'))
p.fill(p.line([(LX - 9, LY - 72), (LX - 9, LY - 86), (LX + 9, LY - 86), (LX + 9, LY - 72)], 2.5), C('#1a1410'))
p.fill(p.ellipse(LX, LY - 32, 4, 10), C('#fff6d8'), emit=True)
p.anchor('lantern', LX, LY - 32)
# ---------- light ----------
p.ambient(C('#5a4a8a', 0.5))
p.point(MX, SH, C('#8a84d0'), 0.35, 420)
p.point(LX, LY - 32, C('#ffb060'), 1.1, 70)
p.point(LX, LY - 32, C('#ff8040'), 0.6, 280)
p.halo(LX, LY - 32, C('#ffa050'), 0.32, 30)


def grade(img):
    return img * 0.96 + C('#100a1e') * (1 - img) * 0.5


p.render(OUT, K=44, bloom=(0.55, 0.3), blotch=0.06, grain=0.08, grade=grade, vignette=0.38, preview=None)
save_anchors(p, __file__.replace('.py', '.anchors.json'))
print('ok', OUT)
