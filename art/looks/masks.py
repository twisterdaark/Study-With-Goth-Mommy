# Builds the region masks the shader recolours by: hair, skin, outfit body, outfit lace, lips, iris, metal, cover.
# python3 -I masks.py bust|full  -> src/assets/art/mommy-<rig>-mask.webp and a preview in /tmp/swarm-girls
import sys, os, math, importlib.util
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '..', '..', 'src', 'assets', 'art')

def regions(name):
  spec = importlib.util.spec_from_file_location('r', os.path.join(HERE, f'regions_{name}.py'))
  m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def box(x, r):
  p = np.pad(x, ((r + 1, r), (r + 1, r)), mode='edge').astype(np.float64)
  c = p.cumsum(0).cumsum(1); n = 2 * r + 1
  return ((c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)).astype(np.float32)

def soft(x, r=1, it=2):
  for _ in range(it): x = box(x, r)
  return x

def poly(shape, pts):
  im = Image.new('L', (shape[1], shape[0]), 0)
  if pts: ImageDraw.Draw(im).polygon([tuple(p) for p in pts], fill=255)
  return np.array(im).astype(np.float32) / 255

def polys(shape, many):
  out = np.zeros(shape, np.float32)
  for p in many: out = np.maximum(out, poly(shape, p))
  return out

def ellipse(shape, e):
  H, W = shape; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
  a = math.radians(e['angle']); cx, cy = e['c']; rx, ry = e['r']
  dx, dy = xx - cx, yy - cy
  u = dx * math.cos(a) + dy * math.sin(a); v = -dx * math.sin(a) + dy * math.cos(a)
  d = (u / rx) ** 2 + (v / ry) ** 2
  return np.clip((1.15 - d) / 0.3, 0, 1)

def build(name):
  R = regions(name)
  im = np.array(Image.open(os.path.join(ART, f'mommy-{name}-cut.webp')).convert('RGBA')).astype(np.float32) / 255
  rgb, a = im[..., :3], im[..., 3]
  sh = a.shape
  l = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
  mx, mn = rgb.max(-1), rgb.min(-1)
  sat = (mx - mn) / (mx + 1e-4)
  fg = (a > 0.02).astype(np.float32)
  # the soft smudge left around the cut-out is not hair or cloth: keep it out of every region so it stays a shadow
  # (only where it joins the empty background: see-through spots inside her are still recoloured)
  opaque = (a > 0.95).astype(np.float32)
  loose = (a < 0.95) & (box(opaque, 3) < 0.04)
  out = (a < 0.02).astype(np.float32)
  for _ in range(400):
    grown = np.maximum(out, (box(out, 2) > 0).astype(np.float32) * loose)
    if np.array_equal(grown, out): break
    out = grown
  halo = out * (a >= 0.02)
  fg *= 1 - halo

  # skin: light and warm (r > g > b), not grey or lavender
  warm = (rgb[..., 0] - rgb[..., 2])
  skin_c = ((l > getattr(R, 'SKIN_L', 0.5)) & (warm > 0.04) & (rgb[..., 0] >= rgb[..., 1]) & (sat > 0.07) & (sat < 0.45)).astype(np.float32)
  face = poly(sh, R.FACE)
  cutout = poly(sh, R.CUTOUT)
  body = poly(sh, R.CORSET)
  lace = np.maximum(polys(sh, [R.SLEEVE_L, R.SLEEVE_R]), poly(sh, R.YOKE))
  front = polys(sh, R.HAIR_FRONT)
  keep = polys(sh, [getattr(R, 'BOOK', []), getattr(R, 'BOOTS', [])])  # props that keep their own colours
  body *= (1 - front) * (1 - keep); lace *= (1 - front) * (1 - keep)
  outfit = np.maximum(body, lace)
  lips = np.zeros(sh, np.float32)
  if getattr(R, 'MOUTH', None): lips = ellipse(sh, R.MOUTH) * (l < 0.45) * face
  iris = np.zeros(sh, np.float32)
  for e in getattr(R, 'EYES', []):
    iris = np.maximum(iris, ellipse(sh, e))  # the shader picks the purple pixels inside
  # metal: light, low-saturation, cool grey inside the outfit (chain, pendant, buttons)
  metal = ((l > 0.5) & (sat < 0.22) & (rgb[..., 2] >= rgb[..., 0] - 0.04)).astype(np.float32) * outfit
  metal = np.maximum(metal, polys(sh, getattr(R, 'METAL', [])) * (l > 0.35))
  # skin: by colour outside the outfit, plus the opening and the neck above the collar ruffle
  neck = poly(sh, getattr(R, 'NECK', [])) * skin_c
  lace *= 1 - neck
  outfit = np.maximum(body, lace)
  skin = skin_c * (1 - outfit) * (1 - metal)
  skin = np.maximum(skin, np.maximum(skin_c * cutout, neck))
  # dark features drawn on the face (lashes, brows, lines) stay as they are
  hair = fg * (1 - skin) * (1 - outfit) * (1 - face) * (1 - metal) * (1 - keep)
  hair = np.maximum(hair, fg * front * (1 - skin))
  cover = cutout * fg * (1 - metal)
  # the fabric that covers the opening gets its own soft shading (not the skin's): lighter in the middle, a shadow
  # under the yoke band and along the neckline, darker toward the bottom
  shade = np.zeros(sh, np.float32)
  if R.CUTOUT:
    ys = [p[1] for p in R.CUTOUT]; y0, y1 = min(ys), max(ys)
    yy, xx = np.mgrid[0:sh[0], 0:sh[1]].astype(np.float32)
    v = np.clip((yy - y0) / max(1, y1 - y0), 0, 1)
    inner = soft(cutout, 9, 3)
    g = lambda cx, cy, rx, ry: np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2))
    # soft fullness on each side, gathers fanning down from the point of the yoke, darker toward the bottom
    hx, hy = R.COVER_GATHER
    ang = np.arctan2(xx - hx, yy - hy)
    dist = np.hypot(xx - hx, yy - hy)
    gathers = np.sin(ang * 11) * np.clip((dist - 15) / 60, 0, 1) * np.clip(1 - (dist - 60) / 120, 0, 1)
    full = sum(g(cx, cy, rx, ry) for cx, cy, rx, ry in R.COVER_FULL)
    shade = np.clip(0.36 + 0.42 * inner + 0.2 * full - 0.14 * v + 0.06 * gathers, 0, 1) * cutout
  ch = dict(hair=hair, skin=skin, body=body * fg * (1 - metal) * (1 - skin * cutout), lace=lace * fg * (1 - metal),
            lips=lips, iris=iris, metal=metal, cover=cover)
  ch = {k: soft(v) for k, v in ch.items()}
  ch['shade'] = shade
  return im, ch

def save(name, im, ch):
  H, W = im.shape[:2]
  h2, w2 = (H + 1) // 2, (W + 1) // 2
  tiles = [('hair', 'skin', 'body'), ('lace', 'lips', 'iris'), ('metal', 'cover', 'shade')]
  atlas = np.zeros((h2, w2 * 3, 3), np.uint8)
  for t, chans in enumerate(tiles):
    for c, k in enumerate(chans):
      if k is None: continue
      x = Image.fromarray((np.clip(ch[k], 0, 1) * 255).astype(np.uint8)).resize((w2, h2), Image.BILINEAR)
      atlas[:, t * w2:(t + 1) * w2, c] = np.array(x)
  out = os.path.join(ART, f'mommy-{name}-mask.webp')
  Image.fromarray(atlas).save(out, lossless=True, quality=100, method=6)
  print('wrote', out, os.path.getsize(out), 'bytes')
  # preview: each region tinted
  cols = dict(hair=(255, 210, 60), skin=(60, 200, 255), body=(255, 60, 160), lace=(160, 60, 255), lips=(255, 0, 0),
              iris=(0, 255, 120), metal=(255, 255, 255), cover=(0, 120, 255))
  bg = np.ones((H, W, 3), np.float32) * 0.5
  base = im[..., :3] * im[..., 3:] + bg * (1 - im[..., 3:])
  pv = base * 0.45
  for k, c in cols.items():
    if k not in ch: continue
    m = np.clip(ch[k], 0, 1)[..., None]
    pv = pv * (1 - m * 0.55) + np.array(c, np.float32) / 255 * m * 0.55
  os.makedirs('/tmp/swarm-girls', exist_ok=True)
  Image.fromarray((np.clip(pv, 0, 1) * 255).astype(np.uint8)).save(f'/tmp/swarm-girls/mask-{name}.png')

if __name__ == '__main__':
  for n in sys.argv[1:]:
    im, ch = build(n); save(n, im, ch)
