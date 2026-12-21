"""A small painting kit for the study rooms (numpy + PIL only).

Every room is painted in two layers: albedo (what things are made of) and emission (sky, glass, flames). Lights are
summed into a light map, so a candle warms the wood around it and moonlight cools the stone. Then bloom, a soft
tone curve, painterly blotches, and a k-means posterize so the rooms share the old library's painted look.
"""
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SS = 3  # supersampling for shape edges


def C(h, k=1.0):
    """'#rrggbb' -> float rgb, optionally scaled."""
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32) * k


def mix(a, b, t):
    return a * (1 - t) + b * t


def box(a, r, axis):
    r = int(r)
    if r < 1:
        return a
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    p = np.pad(a, pad, mode='edge')
    c = np.cumsum(p, axis=axis, dtype=np.float32)
    n = a.shape[axis]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return (hi - lo) / (2 * r + 1)


def resize(a, w, h, method=Image.BILINEAR):
    if a.ndim == 3:
        return np.stack([resize(a[..., i], w, h, method) for i in range(a.shape[2])], -1)
    return np.array(Image.fromarray(a.astype(np.float32), 'F').resize((w, h), method), np.float32)


def blur(a, s):
    """Gaussian-ish blur (three box passes); big radii run at a lower resolution."""
    if s <= 0.3:
        return a
    h, w = a.shape[:2]
    f = int(s // 8)
    if f > 1 and min(w, h) // f > 8:
        small = resize(a, max(1, w // f), max(1, h // f))
        return resize(blur(small, s / f), w, h)
    out = a
    for _ in range(3):
        out = box(box(out, s, 0), s, 1)
    return out


def fbm(w, h, scale, octaves=4, seed=0, aniso=(1, 1)):
    """Fractal value noise in 0..1. aniso stretches it (e.g. (4, 1) for wood grain along x)."""
    rng = np.random.default_rng(seed)
    total = np.zeros((h, w), np.float32)
    amp, s, norm = 1.0, float(scale), 0.0
    for _ in range(octaves):
        sx, sy = max(1.0, s * aniso[0]), max(1.0, s * aniso[1])
        gw, gh = int(w / sx) + 3, int(h / sy) + 3
        g = rng.random((gh, gw)).astype(np.float32)
        up = resize(g, int(gw * sx), int(gh * sy), Image.BICUBIC)[:h, :w]
        total += up * amp
        norm += amp
        amp *= 0.5
        s /= 2
    t = total / norm
    lo, hi = np.percentile(t, 1), np.percentile(t, 99)
    return np.clip((t - lo) / (hi - lo + 1e-6), 0, 1)


def bez(p0, p1, p2, p3, n=20):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = (np.array(p, np.float32) for p in (p0, p1, p2, p3))
    pts = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
    return [tuple(p) for p in pts]


def qbez(p0, p1, p2, n=16):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2 = (np.array(p, np.float32) for p in (p0, p1, p2))
    pts = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2
    return [tuple(p) for p in pts]


class Path:
    """Tiny path builder: Path(x, y).l(x, y).c(...).q(...).pts"""

    def __init__(self, x, y):
        self.pts = [(x, y)]

    def l(self, x, y):
        self.pts.append((x, y))
        return self

    def c(self, x1, y1, x2, y2, x, y, n=20):
        self.pts += bez(self.pts[-1], (x1, y1), (x2, y2), (x, y), n)[1:]
        return self

    def q(self, x1, y1, x, y, n=16):
        self.pts += qbez(self.pts[-1], (x1, y1), (x, y), n)[1:]
        return self


class Mask:
    def __init__(self, x0, y0, m):
        self.x0, self.y0, self.m = x0, y0, m

    @property
    def sl(self):
        h, w = self.m.shape
        return (slice(self.y0, self.y0 + h), slice(self.x0, self.x0 + w))

    def __mul__(self, k):
        return Mask(self.x0, self.y0, self.m * k)


class Painter:
    def __init__(self, w=1600, h=1000, seed=1):
        self.w, self.h = w, h
        self.alb = np.zeros((h, w, 3), np.float32)
        self.emi = np.zeros((h, w, 3), np.float32)
        self.L = np.zeros((h, w, 3), np.float32)
        self.Y, self.X = np.mgrid[0:h, 0:w].astype(np.float32)
        self.seed = seed
        self.anchors = {}

    # ---------- shapes ----------
    def _raster(self, bbox, draw, soft=0):
        x0, y0, x1, y1 = bbox
        pad = int(soft * 3) + 3
        x0, y0 = max(0, int(math.floor(x0)) - pad), max(0, int(math.floor(y0)) - pad)
        x1, y1 = min(self.w, int(math.ceil(x1)) + pad), min(self.h, int(math.ceil(y1)) + pad)
        if x1 <= x0 or y1 <= y0:
            return None
        w, h = x1 - x0, y1 - y0
        img = Image.new('L', (w * SS, h * SS), 0)
        draw(ImageDraw.Draw(img), lambda p: ((p[0] - x0) * SS, (p[1] - y0) * SS))
        m = np.asarray(img.resize((w, h), Image.BOX), np.float32) / 255
        if soft:
            m = blur(m, soft)
        return Mask(x0, y0, m)

    @staticmethod
    def _bb(pts, pad=0):
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)

    def poly(self, pts, soft=0):
        pts = [(float(x), float(y)) for x, y in pts]
        return self._raster(self._bb(pts), lambda d, t: d.polygon([t(p) for p in pts], fill=255), soft)

    def rect(self, x, y, w, h, soft=0):
        return self.poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], soft)

    def ellipse(self, cx, cy, rx, ry, soft=0):
        bb = (cx - rx, cy - ry, cx + rx, cy + ry)
        return self._raster(bb, lambda d, t: d.ellipse([t((cx - rx, cy - ry)), t((cx + rx, cy + ry))], fill=255), soft)

    def line(self, pts, width, soft=0):
        pts = [(float(x), float(y)) for x, y in pts]

        def draw(d, t):
            q = [t(p) for p in pts]
            d.line(q, fill=255, width=max(1, int(round(width * SS))), joint='curve')
            r = width * SS / 2
            for x, y in (q[0], q[-1]):
                d.ellipse([x - r, y - r, x + r, y + r], fill=255)

        return self._raster(self._bb(pts, width), draw, soft)

    def taper(self, pts, w0, w1, soft=0):
        """A stroke that thins from w0 to w1 (branches, roots, ribbons)."""
        pts = [(float(x), float(y)) for x, y in pts]
        n = len(pts)

        def draw(d, t):
            for i in range(n - 1):
                a, b = t(pts[i]), t(pts[i + 1])
                wd = (w0 + (w1 - w0) * i / max(1, n - 2)) * SS
                d.line([a, b], fill=255, width=max(1, int(round(wd))))
                r = wd / 2
                d.ellipse([b[0] - r, b[1] - r, b[0] + r, b[1] + r], fill=255)

        return self._raster(self._bb(pts, max(w0, w1)), draw, soft)

    def union(self, *ms):
        ms = [m for m in ms if m is not None]
        x0 = min(m.x0 for m in ms)
        y0 = min(m.y0 for m in ms)
        x1 = max(m.x0 + m.m.shape[1] for m in ms)
        y1 = max(m.y0 + m.m.shape[0] for m in ms)
        out = np.zeros((y1 - y0, x1 - x0), np.float32)
        for m in ms:
            h, w = m.m.shape
            sl = out[m.y0 - y0:m.y0 - y0 + h, m.x0 - x0:m.x0 - x0 + w]
            np.maximum(sl, m.m, out=sl)
        return Mask(x0, y0, out)

    def clip(self, m, by):
        """m limited to the inside of another shape."""
        if m is None or by is None:
            return None
        out = np.zeros_like(m.m)
        h, w = m.m.shape
        bh, bw = by.m.shape
        x0, y0 = max(m.x0, by.x0), max(m.y0, by.y0)
        x1, y1 = min(m.x0 + w, by.x0 + bw), min(m.y0 + h, by.y0 + bh)
        if x1 > x0 and y1 > y0:
            out[y0 - m.y0:y1 - m.y0, x0 - m.x0:x1 - m.x0] = by.m[y0 - by.y0:y1 - by.y0, x0 - by.x0:x1 - by.x0]
        return Mask(m.x0, m.y0, m.m * out)

    def full(self, m=None):
        out = np.zeros((self.h, self.w), np.float32)
        if m is not None:
            out[m.sl] = m.m
        return out

    # ---------- colour ----------
    def _col(self, m, col):
        ys, xs = m.sl
        if callable(col):
            return col(self.X[ys, xs], self.Y[ys, xs])
        return np.broadcast_to(np.asarray(col, np.float32), m.m.shape + (3,))

    def fill(self, m, col, a=1.0, emit=False):
        """Paint a shape. emit=True paints light (sky, glass, flame) that the light map doesn't darken."""
        if m is None:
            return
        k = (m.m * a)[..., None]
        c = self._col(m, col)
        sl = m.sl
        if emit:
            self.emi[sl] = self.emi[sl] * (1 - k) + c * k
            self.alb[sl] = self.alb[sl] * (1 - k)
        else:
            self.alb[sl] = self.alb[sl] * (1 - k) + c * k
            self.emi[sl] = self.emi[sl] * (1 - k)

    def glow(self, m, col, a=1.0):
        """Add light on top (haze, shafts, halos)."""
        if m is None:
            return
        self.emi[m.sl] += self._col(m, col) * (m.m * a)[..., None]

    def shade(self, m, f):
        """Multiply albedo inside a shape by f (number or f(X, Y) -> (h, w))."""
        if m is None:
            return
        ys, xs = m.sl
        k = f(self.X[ys, xs], self.Y[ys, xs]) if callable(f) else f
        k = np.asarray(k, np.float32)
        if k.ndim == 2:
            k = k[..., None]
        mm = m.m[..., None]
        self.alb[m.sl] *= (1 - mm) + mm * k

    def texture(self, m, noise, amt):
        """Vary albedo by a full-frame noise field (0..1) by +-amt inside a shape."""
        if m is None:
            return
        n = noise[m.sl][..., None]
        mm = m.m[..., None]
        self.alb[m.sl] *= 1 + mm * amt * (n - 0.5) * 2

    # ---------- light ----------
    def ambient(self, col):
        self.L += np.asarray(col, np.float32)

    def point(self, x, y, col, power, r, mask=None, z=0.0):
        d2 = ((self.X - x) ** 2 + (self.Y - y) ** 2 + z * z) / (r * r)
        f = power / (1 + d2) ** 1.4
        if mask is not None:
            f = f * mask
        self.L += f[..., None] * np.asarray(col, np.float32)

    def area(self, maskfull, col, power):
        self.L += (maskfull * power)[..., None] * np.asarray(col, np.float32)

    def halo(self, x, y, col, power, r):
        d2 = ((self.X - x) ** 2 + (self.Y - y) ** 2) / (r * r)
        self.emi += (power / (1 + d2) ** 1.6)[..., None] * np.asarray(col, np.float32)

    def anchor(self, name, *v):
        self.anchors[name] = [round(float(x), 1) for x in v]

    # ---------- finish ----------
    def render(self, out, K=40, bloom=(0.55, 0.35), blotch=0.07, grain=0.07, grade=None, vignette=0.35, posterize=True, preview=None, q=82):
        img = self.alb * self.L + self.emi
        # bloom from bright parts
        th, k = bloom
        hi = np.maximum(img - th, 0)
        img = img + blur(hi, 6) * k + blur(hi, 26) * k * 0.9 + blur(hi, 70) * k * 0.6
        # soft shoulder so flames and moons don't clip flat
        knee = 0.78
        img = np.where(img < knee, img, knee + (1 - knee) * (1 - np.exp(-(img - knee) / (1 - knee))))
        if grade is not None:
            img = grade(img)
        # painterly blotches: low-frequency variation, like brush patches
        n1 = fbm(self.w, self.h, 38, 3, self.seed + 101)
        n2 = fbm(self.w, self.h, 9, 2, self.seed + 202)
        img = img * (1 + blotch * ((n1 - 0.5) * 1.4 + (n2 - 0.5) * 0.8))[..., None]
        # fine grain: after the posterize it breaks flat areas into the speckled, hand-painted texture of the library
        if grain:
            rng = np.random.default_rng(self.seed + 303)
            g = resize(rng.random((self.h // 2, self.w // 2)).astype(np.float32), self.w, self.h, Image.BILINEAR)
            img = img * (1 + grain * (g - 0.5) * 2)[..., None]
        if vignette:
            cx, cy = self.w / 2, self.h * 0.45
            d = np.sqrt(((self.X - cx) / (self.w * 0.62)) ** 2 + ((self.Y - cy) / (self.h * 0.7)) ** 2)
            img = img * (1 - vignette * np.clip(d - 0.55, 0, 1) ** 1.3)[..., None]
        img = np.clip(img, 0, 1)
        if preview:
            Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(preview)
        if posterize:
            img = poster(img, K, self.seed)
        im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
        im.save(out, 'WEBP', quality=q, method=6)
        return im


def poster(img, K, seed=1):
    """k-means posterize in a lifted (sqrt) space so dark tones keep their steps, then clean speckle."""
    h, w, _ = img.shape
    a = np.sqrt(np.clip(img, 0, 1).reshape(-1, 3).astype(np.float32))
    rng = np.random.default_rng(seed)
    samp = a[rng.choice(len(a), min(80000, len(a)), replace=False)]
    Cn = [samp[rng.integers(len(samp))]]
    for _ in range(K - 1):
        d = np.min(((samp[:, None, :] - np.array(Cn)[None]) ** 2).sum(-1), 1)
        Cn.append(samp[rng.choice(len(samp), p=d / d.sum())])
    Cn = np.array(Cn)
    for _ in range(18):
        lab = np.argmin(((samp[:, None, :] - Cn[None]) ** 2).sum(-1), 1)
        for k in range(K):
            if (lab == k).any():
                Cn[k] = samp[lab == k].mean(0)
    lab = np.empty(len(a), np.int32)
    for i in range(0, len(a), 150000):
        lab[i:i + 150000] = np.argmin(((a[i:i + 150000, None, :] - Cn[None]) ** 2).sum(-1), 1)
    L = Image.fromarray(lab.reshape(h, w).astype(np.uint8)).filter(ImageFilter.ModeFilter(3))
    L = np.asarray(L).astype(np.int32)
    return (Cn ** 2)[L]


def save_anchors(p, path):
    with open(path, 'w') as f:
        json.dump(p.anchors, f, indent=1)


class Cam:
    """Pin-hole camera for rooms in perspective: x right, y up, z forward (metres). pitch (degrees) tilts it up,
    so tall things lean in toward the top like they do when you look up in a nave."""

    def __init__(self, f=760, cx=800, cy=520, eye=1.5, pitch=0.0):
        self.f, self.cx, self.cy, self.eye = f, cx, cy, eye
        self.cs, self.sn = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))

    def __call__(self, X, Y, Z):
        y = Y - self.eye
        zc = Z * self.cs + y * self.sn
        yc = y * self.cs - Z * self.sn
        return (self.cx + self.f * X / zc, self.cy - self.f * yc / zc)

    def pts(self, ps):
        return [self(*p) for p in ps]


if __name__ == '__main__':
    print('import me', file=sys.stderr)


def cuboid(p, cam, x0, x1, y0, y1, z0, z1, front, top=None, side=None, shade=None):
    """An axis-aligned box: draws the faces the camera can see (sides, top, then the front).
    Colours may be callables; returns the projected front face."""
    top = top if top is not None else front * 1.25 if not callable(front) else front
    side = side if side is not None else front * 0.7 if not callable(front) else front
    if x0 > 0:
        p.fill(p.poly(cam.pts([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)])), side)
    if x1 < 0:
        p.fill(p.poly(cam.pts([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)])), side)
    if y1 < cam.eye:
        p.fill(p.poly(cam.pts([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)])), top)
    f = cam.pts([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)])
    p.fill(p.poly(f), front)
    return f
