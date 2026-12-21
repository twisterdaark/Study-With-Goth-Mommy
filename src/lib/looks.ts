// How each tutor looks. Every look is made from the same picture (so all of her animation keeps working): the
// shader recolours her hair, skin, outfit, lips, eyes and jewellery by region masks, and accessories are drawn on top
// in picture space so they move with her. Looks only ever add clothing, never take any away.
import type { GirlId } from './girls'
import type { Pt, Rig } from './rigs'
import { getSettings, type Persona, type Settings, useSettings } from './settings'

// ---------- colours ----------

export type RGB = [number, number, number]
export const rgb = (h: Hex): RGB => {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const hex2 = (v: number) =>
  Math.round(Math.max(0, Math.min(1, v)) * 255)
    .toString(16)
    .padStart(2, '0')
export const toHex = (c: RGB): Hex => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`
export const mixHex = (a: Hex, b: Hex, t: number): Hex => {
  const x = rgb(a)
  const y = rgb(b)
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
}
export type LookId = GirlId | `${GirlId}-plain`
type Hex = string
/** Dark, middle and light colour of something, picked by how light the original picture is there. */
export type Ramp = [Hex, Hex, Hex]
/** lo, hi: the original lightness range that is stretched over the ramp; gamma bends it. */
export type Range = [number, number, number]

export type Extra = 'catHeadphones' | 'heartClip' | 'heartPendant' | 'goldHeart' | 'hoops' | 'glasses'

export interface Look {
  id: LookId
  girl: GirlId
  plain: boolean
  /** Shown in pickers. */
  label: string
  /** false: her own picture as painted, nothing recoloured. */
  recolor: boolean
  hair?: { ramp: Ramp; streak: Ramp; range: Range }
  /** Split dye: hair on the left of the split line uses `hair`, on the right this. */
  hair2?: { ramp: Ramp; streak: Ramp }
  /** Multiplies her skin (a tan, or nothing). */
  skin?: Hex
  body?: { ramp: Ramp; range: Range }
  lace?: { ramp: Ramp; range: Range }
  /** Fabric over the opening at her neckline. */
  cover?: Ramp
  lips?: Ramp
  iris?: Ramp
  metal?: Ramp
  face: FaceStyle
  extras: Extra[]
}

export interface FaceStyle {
  /** Her lips: upper lip, lower lip (dark, mid, light) and the shine on them. */
  lipTop: Hex
  lipLow: Ramp
  sheen: string
  /** Iris colours for drawn eyes (heart eyes, sparkles): dark and light. */
  iris: [Hex, Hex]
  /** Blush tint (r, g, b, 0-255). */
  blush: [number, number, number]
  /** Extra-long lashes. */
  lashes: boolean
  /** Little star glints in her eyes. */
  sparkle: boolean
  /** Painted blush lines under her eyes. */
  blushLines: boolean
}

const GOTH_FACE: FaceStyle = {
  lipTop: '#0d0912',
  lipLow: ['#0f0a10', '#4a353a', '#22161b'],
  sheen: 'rgba(255, 205, 220, 0.35)',
  iris: ['#3a1e5c', '#9d86c8'],
  blush: [238, 110, 140],
  lashes: false,
  sparkle: false,
  blushLines: false,
}

const HAIR_RANGE: Range = [0, 0.2, 0.7]
const PLAIN_FACE = (lip: Hex, iris: [Hex, Hex]): FaceStyle => ({
  lipTop: lip,
  lipLow: [lip, '#c08886', '#a46e6e'],
  sheen: 'rgba(255, 230, 225, 0.25)',
  iris,
  blush: [226, 130, 130],
  lashes: false,
  sparkle: false,
  blushLines: false,
})
// Plain: a soft knit cardigan over a plain top, glasses, natural brown hair, bare lips. Each girl keeps a hint of
// herself (Mommy's darker brown, Kiki's warmer brown, Rina's light caramel and her tan).
const plain = (girl: GirlId, o: { hair?: Ramp; streak?: Ramp; skin?: Hex; top: Ramp; knit: Ramp; lips: Ramp; iris: Ramp }): Look => ({
  id: `${girl}-plain`,
  girl,
  plain: true,
  label: 'Plain',
  recolor: true,
  // Her own hair unless the look says otherwise: recolouring by mask leaves dark patches at the edges.
  hair: o.hair && o.streak ? { ramp: o.hair, streak: o.streak, range: [0, 0.2, 0.8] } : undefined,
  skin: o.skin,
  body: { ramp: o.top, range: [0, 0.14, 1] },
  lace: { ramp: o.knit, range: [0, 0.4, 0.6] },
  cover: [mixHex(o.top[0], o.top[1], 0.6), o.top[1], o.top[2]],
  lips: o.lips,
  iris: o.iris,
  metal: ['#5c5a60', '#a8a6ae', '#e4e2ea'],
  face: PLAIN_FACE(o.lips[1], [o.iris[0], o.iris[2]]),
  extras: ['glasses'],
})

export const LOOKS: Record<LookId, Look> = {
  goth: { id: 'goth', girl: 'goth', plain: false, label: 'Goth', recolor: false, face: GOTH_FACE, extras: [] },
  egirl: {
    id: 'egirl',
    girl: 'egirl',
    plain: false,
    label: 'E-girl',
    recolor: true,
    // split dye: pastel pink on one side, black with pink streaks on the other
    hair: { ramp: ['#7a2c56', '#f08cbc', '#ffd6ea'], streak: ['#c0508a', '#ffb6d8', '#fff0f8'], range: HAIR_RANGE },
    hair2: { ramp: ['#060408', '#1a141c', '#4a3c4e'], streak: ['#a03a72', '#ff8cc6', '#ffd0e8'] },
    skin: '#fbeeee',
    body: { ramp: ['#0c0910', '#1d1620', '#3a2a3a'], range: [0, 0.14, 1] },
    lace: { ramp: ['#6a2a4a', '#f2a0c4', '#e8c2b4'], range: [0, 0.32, 0.55] },
    cover: ['#8a3462', '#e87cac', '#ffc4dc'],
    lips: ['#5a1030', '#d0578a', '#ff9cc0'],
    iris: ['#5a0e3a', '#ff5fa8', '#ffd0e6'],
    metal: ['#8a5a78', '#e8c6dc', '#fff4fa'],
    face: {
      lipTop: '#7a1c44',
      lipLow: ['#8a2450', '#e0739e', '#b04a76'],
      sheen: 'rgba(255, 230, 240, 0.5)',
      iris: ['#7a1048', '#ff79b6'],
      blush: [255, 120, 170],
      lashes: false,
      sparkle: false,
      blushLines: true,
    },
    extras: ['catHeadphones', 'heartClip', 'heartPendant'],
  },
  gyaru: {
    id: 'gyaru',
    girl: 'gyaru',
    plain: false,
    label: 'Gyaru',
    recolor: true,
    hair: { ramp: ['#5a3414', '#c88a40', '#ffe1a0'], streak: ['#c99a55', '#fff0c8', '#fffaf0'], range: HAIR_RANGE },
    skin: '#eed2bc',
    body: { ramp: ['#7a2a4c', '#ee86ac', '#ffd0e2'], range: [0, 0.14, 0.8] },
    lace: { ramp: ['#b8a4b4', '#fbf6f8', '#e8bca8'], range: [0, 0.32, 0.55] },
    cover: ['#c9a2b6', '#f6e2ec', '#fffafc'],
    lips: ['#8a2c48', '#e8789a', '#ffb6c8'],
    iris: ['#4a2408', '#d98a2a', '#ffe2a8'],
    metal: ['#7a5010', '#e0b040', '#fff0b0'],
    face: {
      lipTop: '#b2405e',
      lipLow: ['#b44866', '#f39ab4', '#d6708e'],
      sheen: 'rgba(255, 250, 250, 0.7)',
      iris: ['#5a2a06', '#e8a040'],
      blush: [255, 140, 150],
      lashes: true,
      sparkle: true,
      blushLines: false,
    },
    extras: ['hoops', 'goldHeart'],
  },
  // Plain Mommy: her own black hair, a deep navy dress and charcoal sleeves (dark, so the shading still reads).
  'goth-plain': plain('goth', {
    top: ['#10131c', '#262d40', '#4e5874'],
    knit: ['#1e1c22', '#3a3640', '#686270'],
    lips: ['#6a3436', '#b47a78', '#d8a4a0'],
    iris: ['#2a1a10', '#7a5434', '#c8a884'],
  }),
  'egirl-plain': plain('egirl', {
    hair: ['#24160e', '#5a3a26', '#a07a5a'],
    streak: ['#4a2e1e', '#7a5238', '#b08a6a'],
    skin: '#fbeeee',
    top: ['#3a3440', '#6a6070', '#9a90a0'],
    knit: ['#94807e', '#b8a2a0', '#d0bebc'],
    lips: ['#7a3a42', '#c4848a', '#e4aab0'],
    iris: ['#2e1a12', '#80583a', '#cca888'],
  }),
  'gyaru-plain': plain('gyaru', {
    hair: ['#3a2210', '#8a6038', '#c8a070'],
    streak: ['#5a3a1e', '#a07848', '#d8b484'],
    skin: '#f6e2d2',
    top: ['#3a3c44', '#62666e', '#8e929a'],
    knit: ['#a09682', '#c6bca6', '#ddd3be'],
    lips: ['#7a3e3e', '#c48a84', '#e4b0a8'],
    iris: ['#3a2010', '#8a6034', '#d0ac80'],
  }),
}

export const lookFor = (girl: GirlId, persona: Persona): Look => LOOKS[persona === 'plain' ? (`${girl}-plain` as const) : girl]
/** The look of the tutor you picked, as she should appear right now. */
export const lookOf = (s: Settings = getSettings()): Look => lookFor(s.girl, s.persona)

/** React hook: the current look (changes when you pick another girl or the plain persona). */
export function useLook(): Look {
  const s = useSettings()
  return lookFor(s.girl, s.persona)
}

/** Her skin colour in a look (the same multiply the shader does), for the face drawings. */
export const tintSkin = (h: Hex, look: Look): Hex => {
  if (!look.recolor || !look.skin) return h
  const a = rgb(h)
  const m = rgb(look.skin)
  return toHex([a[0] * m[0], a[1] * m[1], a[2] * m[2]])
}

/** Colours the face drawings use: her skin in this look, lips, eyes and makeup. */
export interface Palette extends FaceStyle {
  skin: Hex
  skinShade: Hex
  lid: Hex
}
export const paletteOf = (rig: Rig, look: Look): Palette => ({
  ...look.face,
  skin: tintSkin(rig.skin, look),
  skinShade: tintSkin(rig.skinShade, look),
  lid: look.plain ? mixHex(tintSkin(rig.skinShade, look), tintSkin(rig.lid, look), 0.4) : look.recolor ? mixHex(tintSkin(rig.lid, look), look.face.lipTop, 0.2) : rig.lid,
})
/** A palette part-way from one look to the next (for the cross-fade). */
export function mixPalette(a: Palette, b: Palette, t: number): Palette {
  if (t <= 0) return a
  if (t >= 1) return b
  const m = (x: Hex, y: Hex) => mixHex(x, y, t)
  return {
    ...(t < 0.5 ? a : b),
    skin: m(a.skin, b.skin),
    skinShade: m(a.skinShade, b.skinShade),
    lid: m(a.lid, b.lid),
    lipTop: m(a.lipTop, b.lipTop),
    lipLow: [m(a.lipLow[0], b.lipLow[0]), m(a.lipLow[1], b.lipLow[1]), m(a.lipLow[2], b.lipLow[2])],
    iris: [m(a.iris[0], b.iris[0]), m(a.iris[1], b.iris[1])],
    blush: [0, 1, 2].map((i) => a.blush[i] + (b.blush[i] - a.blush[i]) * t) as [number, number, number],
  }
}

// ---------- accessories, drawn in picture pixels ----------

/** Draw in her head's frame: origin between her eyes, x toward her left ear (picture right), y down her face. */
function inHead(ctx: CanvasRenderingContext2D, rig: Rig, draw: () => void, at: Pt = rig.look.c) {
  ctx.save()
  ctx.translate(at.x, at.y)
  ctx.rotate((rig.angle * Math.PI) / 180)
  draw()
  ctx.restore()
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  // a heart s wide, centred on x, y
  ctx.beginPath()
  ctx.moveTo(x, y + s * 0.42)
  ctx.bezierCurveTo(x - s * 0.62, y - s * 0.02, x - s * 0.42, y - s * 0.56, x, y - s * 0.24)
  ctx.bezierCurveTo(x + s * 0.42, y - s * 0.56, x + s * 0.62, y - s * 0.02, x, y + s * 0.42)
  ctx.closePath()
}
export { heart as heartPath }

function catHeadphones(ctx: CanvasRenderingContext2D, rig: Rig) {
  const A = rig.look
  const s = A.ear / 153 // 1 on the close-up
  inHead(ctx, rig, () => {
    const cy = A.earDrop * 0.55
    const rx = A.ear * 1.02
    const ry = A.top + cy + 6 * s
    const pinkD = '#c2417e'
    const pink = '#ff8cc0'
    const pinkL = '#ffd3e6'
    const black = '#151017'
    // the band over the top of her head
    ctx.lineCap = 'round'
    ctx.strokeStyle = black
    ctx.lineWidth = 24 * s
    ctx.beginPath()
    ctx.ellipse(0, cy, rx, ry, 0, Math.PI * 1.08, Math.PI * 1.92)
    ctx.stroke()
    ctx.strokeStyle = pink
    ctx.lineWidth = 15 * s
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 4 * s
    ctx.beginPath()
    ctx.ellipse(0, cy, rx - 3 * s, ry - 3 * s, 0, Math.PI * 1.25, Math.PI * 1.6)
    ctx.stroke()
    // cat ears standing on the band
    for (const side of [-1, 1]) {
      const a = Math.PI * 1.5 + side * 0.33
      const bx = Math.cos(a) * rx
      const by = cy + Math.sin(a) * ry
      ctx.save()
      ctx.translate(bx, by)
      ctx.rotate(side * 0.42)
      const w = 46 * s
      const h = 62 * s
      ctx.fillStyle = black
      ctx.beginPath()
      ctx.moveTo(-w * 0.62, 8 * s)
      ctx.quadraticCurveTo(-w * 0.45, -h * 0.55, -w * 0.08, -h)
      ctx.quadraticCurveTo(w * 0.25, -h * 0.62, w * 0.62, 8 * s)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = pink
      ctx.beginPath()
      ctx.moveTo(-w * 0.4, 2 * s)
      ctx.quadraticCurveTo(-w * 0.3, -h * 0.45, -w * 0.07, -h * 0.76)
      ctx.quadraticCurveTo(w * 0.15, -h * 0.48, w * 0.4, 2 * s)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = pinkL
      ctx.beginPath()
      ctx.ellipse(-w * 0.14, -h * 0.42, w * 0.07, h * 0.16, -0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    // ear cups, glowing pink rims; the far one sits higher and smaller, over the hair beside her face
    for (const side of [-1, 1]) {
      const far = side === -1
      const k = far ? 0.8 : 1
      const x = side * rx * (far ? 1.04 : 1)
      const y = far ? -A.top * 0.3 : cy + 4 * s
      const w = 34 * s * k
      const h = 56 * s * k
      ctx.save()
      ctx.translate(x, y)
      ctx.fillStyle = black
      ctx.beginPath()
      ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2)
      ctx.fill()
      const g = ctx.createRadialGradient(-w * 0.2, -h * 0.3, 2, 0, 0, h)
      g.addColorStop(0, pinkL)
      g.addColorStop(0.45, pink)
      g.addColorStop(1, pinkD)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(side * 4 * s, 0, w * 0.72, h * 0.78, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = black
      heart(ctx, side * 4 * s, 2 * s, w * 0.75)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.beginPath()
      ctx.ellipse(-w * 0.15 + side * 4 * s, -h * 0.45, w * 0.3, h * 0.1, -0.3, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  })
}

function heartClip(ctx: CanvasRenderingContext2D, rig: Rig) {
  const s = rig.look.ear / 153
  inHead(
    ctx,
    rig,
    () => {
      ctx.rotate(0.5)
      // a little bar clip with two hearts
      ctx.fillStyle = '#f7f1f5'
      ctx.strokeStyle = '#2a1424'
      ctx.lineWidth = 3 * s
      ctx.beginPath()
      ctx.roundRect(-30 * s, -5 * s, 60 * s, 10 * s, 5 * s)
      ctx.fill()
      ctx.stroke()
      for (const [x, y, w] of [
        [-14, -2, 30],
        [16, 4, 22],
      ]) {
        heart(ctx, x * s, y * s, w * s)
        ctx.fillStyle = '#ff5fa2'
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,0.7)'
        ctx.beginPath()
        ctx.ellipse((x - w * 0.18) * s, (y - w * 0.12) * s, w * 0.09 * s, w * 0.06 * s, -0.5, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    rig.look.clip,
  )
}

function pendant(ctx: CanvasRenderingContext2D, rig: Rig, cols: [Hex, Hex, Hex], edge: Hex) {
  const p = rig.look.pendant
  const s = p.r / 30
  ctx.save()
  ctx.translate(p.x, p.y)
  heart(ctx, 0, 0, 74 * s)
  ctx.fillStyle = edge
  ctx.fill()
  heart(ctx, 0, 1 * s, 62 * s)
  const g = ctx.createLinearGradient(-30 * s, -25 * s, 25 * s, 30 * s)
  g.addColorStop(0, cols[2])
  g.addColorStop(0.45, cols[1])
  g.addColorStop(1, cols[0])
  ctx.fillStyle = g
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.beginPath()
  ctx.ellipse(-12 * s, -8 * s, 7 * s, 4 * s, -0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function hoop(ctx: CanvasRenderingContext2D, rig: Rig) {
  const p = rig.look.lobe
  const s = rig.look.ear / 153
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(((rig.angle + 10) * Math.PI) / 180)
  const r = 27 * s
  // back of the ring, then the front, so it reads as a hoop through the ear
  ctx.lineWidth = 5.5 * s
  ctx.strokeStyle = '#8a5c12'
  ctx.beginPath()
  ctx.ellipse(0, r, r * 0.72, r, 0, Math.PI * 1.05, Math.PI * 1.95)
  ctx.stroke()
  const g = ctx.createLinearGradient(-r, 0, r, r * 2)
  g.addColorStop(0, '#fff2b0')
  g.addColorStop(0.4, '#e8b53e')
  g.addColorStop(1, '#9a6a14')
  ctx.strokeStyle = g
  ctx.lineWidth = 6.5 * s
  ctx.beginPath()
  ctx.ellipse(0, r, r * 0.72, r, 0, -Math.PI * 0.05, Math.PI * 1.05)
  ctx.stroke()
  ctx.fillStyle = '#fffbe0'
  ctx.beginPath()
  ctx.arc(-r * 0.45, r * 1.7, 2 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function glasses(ctx: CanvasRenderingContext2D, rig: Rig) {
  const frame = '#3a2c28'
  const eyes = [rig.eyeL, rig.eyeR]
  const u = rig.unit
  ctx.lineJoin = 'round'
  // each lens is drawn around its eye, in the face's tilt; the far lens (her right eye) is narrower
  const rad = (rig.angle * Math.PI) / 180
  const ax = Math.cos(rad)
  const ay = Math.sin(rad)
  const lens = (i: number) => {
    const e = eyes[i]
    const far = i === 0
    const w = (e.w * (far ? 1.05 : 1.0) + 30) * u
    const shift = (far ? 1 : -1) * w * 0.12 // toward the nose
    return { x: e.x + ax * shift, y: e.y + ay * shift + 6 * u, w, h: (far ? 34 : 38) * u }
  }
  const L = [lens(0), lens(1)]
  for (const l of L) {
    ctx.save()
    ctx.translate(l.x, l.y)
    ctx.rotate(rad)
    ctx.beginPath()
    ctx.roundRect(-l.w / 2, -l.h / 2, l.w, l.h, l.h * 0.42)
    ctx.fillStyle = 'rgba(225, 236, 255, 0.10)'
    ctx.fill()
    ctx.lineWidth = 4.2 * u
    ctx.strokeStyle = frame
    ctx.stroke()
    // a soft glare across the glass
    ctx.save()
    ctx.clip()
    ctx.fillStyle = 'rgba(255,255,255,0.22)'
    ctx.beginPath()
    ctx.moveTo(-l.w * 0.1, -l.h)
    ctx.lineTo(l.w * 0.12, -l.h)
    ctx.lineTo(-l.w * 0.18, l.h)
    ctx.lineTo(-l.w * 0.4, l.h)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    ctx.restore()
  }
  // bridge over the nose and the arm back toward her visible ear
  const a = { x: L[0].x + (ax * L[0].w) / 2, y: L[0].y + (ay * L[0].w) / 2 }
  const b = { x: L[1].x - (ax * L[1].w) / 2, y: L[1].y - (ay * L[1].w) / 2 }
  ctx.strokeStyle = frame
  ctx.lineWidth = 3.6 * u
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(a.x, a.y - 4 * u)
  ctx.quadraticCurveTo((a.x + b.x) / 2 + ay * 6 * u, (a.y + b.y) / 2 - ax * 6 * u, b.x, b.y - 4 * u)
  ctx.stroke()
  const c = { x: L[1].x + (ax * L[1].w) / 2, y: L[1].y + (ay * L[1].w) / 2 }
  const ear = rig.look.lobe
  ctx.lineWidth = 4 * u
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 6 * u)
  ctx.lineTo(c.x + (ear.x - c.x) * 0.72, c.y - 6 * u + (ear.y - 20 * u - c.y) * 0.72)
  ctx.stroke()
}

/** Everything a look wears on top of the picture, for one rig. `box` is the part of the picture the canvas covers. */
export function drawAccessories(ctx: CanvasRenderingContext2D, rig: Rig, look: Look, box: { x0: number; y0: number }) {
  ctx.save()
  ctx.translate(-box.x0, -box.y0)
  for (const x of look.extras) {
    if (x === 'catHeadphones') catHeadphones(ctx, rig)
    else if (x === 'heartClip') heartClip(ctx, rig)
    else if (x === 'heartPendant') pendant(ctx, rig, ['#b02a6a', '#ff6fae', '#ffd2e6'], '#3a0e26')
    else if (x === 'goldHeart') pendant(ctx, rig, ['#94640e', '#e8b53e', '#fff2b0'], '#6a4408')
    else if (x === 'hoops') hoop(ctx, rig)
    else if (x === 'glasses') glasses(ctx, rig)
  }
  ctx.restore()
}
