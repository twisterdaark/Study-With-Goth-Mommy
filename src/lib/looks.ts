// How each tutor looks. Every look is made from the same picture (so all of her animation keeps working): the
// shader recolours her hair, skin, outfit, lips, eyes and jewellery by region masks, and accessories are drawn on top
// in picture space so they move with her. Looks only ever add clothing, never take any away.
import { type ArtId, READY } from './art'
import type { GirlId } from './girls'
import type { AccessoryId } from './rewards'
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
  /** Which drawing she is in (src/lib/art). */
  art: ArtId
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
  /** How full her drawn lips are compared with the usual (1), to match how full they're painted. */
  lipFull?: number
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
  lipFull: 1.2,
}

// Plain Mommy's painted lips are a natural rose pink (upper #aa5f65 to #c57c80, lower #be7076 to #cb7f87 on her close-up
// and full body), fuller than a thin line, with a soft shine.
const PLAIN_FACE = (lip: Hex, iris: [Hex, Hex]): FaceStyle => ({
  lipTop: lip,
  lipLow: ['#b2626b', '#cc7e86', '#bb6d75'],
  sheen: 'rgba(255, 232, 232, 0.45)',
  iris,
  blush: [226, 130, 130],
  lashes: false,
  sparkle: false,
  blushLines: false,
  lipFull: 1.2,
})

// Kiki's painted lips are a glossy rose pink (upper #c95e70, lower #d46677 with a lighter middle), her eyes violet into
// pink. Her winged liner, lashes, blush lines and the little heart under her eye are painted already, so none of them
// are drawn again over her open eyes or cheeks.
const KIKI_FACE: FaceStyle = {
  lipTop: '#c45a6c',
  lipLow: ['#c4546a', '#e2808f', '#d0687a'],
  sheen: 'rgba(255, 236, 240, 0.6)',
  iris: ['#5c2266', '#f27cb6'],
  blush: [236, 112, 128],
  lashes: false,
  sparkle: false,
  blushLines: false,
  lipFull: 1.15,
}
// Rina's painted lips are a glossy coral rose (upper #c65d52, lower #d87766), her eyes honey amber; her painted lashes
// are already full, so none are drawn over her open eyes.
const RINA_FACE: FaceStyle = {
  lipTop: '#c25a4f',
  lipLow: ['#b65649', '#e08270', '#cf6f5d'],
  sheen: 'rgba(255, 232, 222, 0.6)',
  iris: ['#5a2a06', '#e8a040'],
  blush: [250, 128, 130],
  lashes: false,
  sparkle: false,
  blushLines: false,
  lipFull: 1.3,
}
const VALE_FACE: FaceStyle = {
  lipTop: '#801c18',
  lipLow: ['#761c1c', '#a02826', '#88221d'],
  sheen: 'rgba(255, 175, 165, 0.6)',
  iris: ['#4a2618', '#b8743f'],
  blush: [225, 105, 90],
  lashes: true,
  sparkle: false,
  blushLines: false,
  lipFull: 1.3,
}
/** Plain Valeria: nude rose lips instead of her red lipstick. */
const VALE_PLAIN_FACE: FaceStyle = {
  ...VALE_FACE,
  lipTop: '#a84a3c',
  lipLow: ['#9a4238', '#c4604e', '#ae5042'],
  sheen: 'rgba(255, 205, 190, 0.55)',
}

/** A girl in her own drawing (nothing recoloured). */
const own = (id: LookId, girl: GirlId, art: ArtId, label: string, face: FaceStyle, extras: Extra[] = [], plain = false): Look => ({
  id,
  girl,
  art,
  plain,
  label,
  recolor: false,
  face,
  extras,
})

export const LOOKS: Record<LookId, Look> = {
  goth: own('goth', 'goth', 'goth', 'Goth', GOTH_FACE),
  egirl: own('egirl', 'egirl', 'egirl', 'E-girl', KIKI_FACE),
  gyaru: own('gyaru', 'gyaru', 'gyaru', 'Gyaru', RINA_FACE),
  latina: own('latina', 'latina', 'latina', 'Latina', VALE_FACE),
  // Plain: the same girl in her own plain drawing (everyday clothes, glasses drawn in), never a recolour.
  'goth-plain': own('goth-plain', 'goth', 'goth-plain', 'Plain', PLAIN_FACE('#b0646b', ['#3a2a5c', '#a690d0']), [], true),
  'egirl-plain': own('egirl-plain', 'egirl', 'egirl-plain', 'Plain', KIKI_FACE, [], true),
  'gyaru-plain': own('gyaru-plain', 'gyaru', 'gyaru-plain', 'Plain', RINA_FACE, [], true),
  'latina-plain': own('latina-plain', 'latina', 'latina-plain', 'Plain', VALE_PLAIN_FACE, [], true),
}

export const lookFor = (girl: GirlId, persona: Persona): Look => {
  // A girl whose drawing isn't finished yet is shown as Mommy, and a plain look waits for its own drawing.
  const g: GirlId = READY[girl] ? girl : 'goth'
  const plain = LOOKS[`${g}-plain` as const]
  return persona === 'plain' && READY[plain.art] && plain.art !== LOOKS[g].art ? plain : LOOKS[g]
}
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

/** Round reading glasses over her eyes, in the face's tilt: thin metal rims with a bright edge, faint lenses with a
 *  glare, a bridge over her nose and the arm back toward her visible ear. */
function glasses(ctx: CanvasRenderingContext2D, rig: Rig, metal: Ramp = ['#2a1c18', '#5a4036', '#a88a74']) {
  const eyes = [rig.eyeL, rig.eyeR]
  const u = rig.unit
  const rad = (rig.angle * Math.PI) / 180
  const ax = Math.cos(rad)
  const ay = Math.sin(rad)
  const ry = (Math.max(rig.eyeL.w, rig.eyeR.w) * 0.5 + 12) * u * 0.9
  const L = eyes.map((e, i) => {
    const far = i === 0
    const rx = (e.w * 0.5 + (far ? 13 : 16)) * u
    const shift = (far ? 1 : -1) * rx * 0.08 // a touch toward the nose
    return { x: e.x + ax * shift - ay * 4 * u, y: e.y + ay * shift + ax * 4 * u, rx, ry }
  })
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const rim = (w: number) => {
    const g = ctx.createLinearGradient(0, -ry, 0, ry)
    g.addColorStop(0, metal[2])
    g.addColorStop(0.35, metal[1])
    g.addColorStop(1, metal[0])
    ctx.strokeStyle = g
    ctx.lineWidth = w
  }
  for (const l of L) {
    ctx.save()
    ctx.translate(l.x, l.y)
    ctx.rotate(rad)
    ctx.beginPath()
    ctx.ellipse(0, 0, l.rx, l.ry, 0, 0, Math.PI * 2)
    const lg = ctx.createLinearGradient(-l.rx, -l.ry, l.rx, l.ry)
    lg.addColorStop(0, 'rgba(235, 242, 255, 0.16)')
    lg.addColorStop(1, 'rgba(200, 215, 240, 0.05)')
    ctx.fillStyle = lg
    ctx.fill()
    // a soft glare across the glass
    ctx.save()
    ctx.clip()
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.beginPath()
    ctx.moveTo(-l.rx * 0.05, -l.ry * 1.1)
    ctx.lineTo(l.rx * 0.22, -l.ry * 1.1)
    ctx.lineTo(-l.rx * 0.32, l.ry * 1.1)
    ctx.lineTo(-l.rx * 0.6, l.ry * 1.1)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    // the rim: dark outer line, metal on top, a bright glint up top
    ctx.beginPath()
    ctx.ellipse(0, 0, l.rx, l.ry, 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(20, 10, 10, 0.55)'
    ctx.lineWidth = 4.6 * u
    ctx.stroke()
    rim(3.2 * u)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.75)'
    ctx.lineWidth = 1.1 * u
    ctx.beginPath()
    ctx.ellipse(0, 0, l.rx, l.ry, 0, Math.PI * 1.15, Math.PI * 1.45)
    ctx.stroke()
    ctx.restore()
  }
  // bridge over the nose: a little arch between the inner edges of the rims
  const a = { x: L[0].x + ax * L[0].rx, y: L[0].y + ay * L[0].rx }
  const b = { x: L[1].x - ax * L[1].rx, y: L[1].y - ay * L[1].rx }
  const up = { x: ay, y: -ax }
  const arch = (w: number, style: string | CanvasGradient) => {
    ctx.strokeStyle = style
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(a.x + up.x * 3 * u, a.y + up.y * 3 * u)
    ctx.quadraticCurveTo((a.x + b.x) / 2 + up.x * 12 * u, (a.y + b.y) / 2 + up.y * 12 * u, b.x + up.x * 3 * u, b.y + up.y * 3 * u)
    ctx.stroke()
  }
  arch(4.2 * u, 'rgba(20, 10, 10, 0.5)')
  arch(2.8 * u, metal[1])
  // the arm toward the ear you can see
  const c = { x: L[1].x + ax * L[1].rx, y: L[1].y + ay * L[1].rx }
  const ear = rig.look.lobe
  const e = { x: c.x + (ear.x - c.x) * 0.8, y: c.y - 4 * u + (ear.y - 24 * u - c.y) * 0.8 }
  ctx.strokeStyle = 'rgba(20, 10, 10, 0.5)'
  ctx.lineWidth = 4.4 * u
  ctx.beginPath()
  ctx.moveTo(c.x, c.y - 4 * u)
  ctx.lineTo(e.x, e.y)
  ctx.stroke()
  ctx.strokeStyle = metal[1]
  ctx.lineWidth = 3 * u
  ctx.stroke()
}

// ---------- rewards she can wear (src/lib/rewards.ts), drawn by hand in her art style ----------

/** The colours of the things she can wear, chosen to suit each girl: dark, middle and light of each. */
interface WornStyle {
  ribbon: Ramp
  beret: Ramp
  /** Cat-ear headband: the band and outer ears, and the pink inside of the ears. */
  band: Ramp
  inner: Ramp
  velvet: Ramp
  charm: Ramp
  frame: Ramp
}
const GOLD: Ramp = ['#7a5410', '#d4a23a', '#fff0b0']
const SILVER: Ramp = ['#5a5a68', '#b8b8c6', '#ffffff']
const WORN: Record<GirlId, WornStyle> = {
  goth: {
    ribbon: ['#2a0410', '#7c1432', '#d8587a'],
    beret: ['#0c080e', '#2a2030', '#6a5874'],
    band: ['#0c080e', '#241c28', '#5e5068'],
    inner: ['#7a3a6a', '#c27ab0', '#f0c8e4'],
    velvet: ['#2a0410', '#5e0e28', '#a8385c'],
    charm: SILVER,
    frame: ['#100a10', '#2e2430', '#8a7890'],
  },
  egirl: {
    ribbon: ['#a8285e', '#ff6fa8', '#ffd4e6'],
    beret: ['#0e0a0e', '#2a2028', '#6e5a68'],
    band: ['#0e0a0e', '#262026', '#6a5c68'],
    inner: ['#c2417e', '#ff8cc0', '#ffd3e6'],
    velvet: ['#060407', '#1c141e', '#5a4a62'],
    charm: SILVER,
    frame: ['#0e0a0e', '#2a2028', '#8a7486'],
  },
  gyaru: {
    ribbon: ['#b8285e', '#ff6aa2', '#ffd0e2'],
    beret: ['#b84470', '#ec84ac', '#ffd6e6'],
    band: ['#c8a890', '#f6ece2', '#ffffff'],
    inner: ['#d05888', '#ff9cc4', '#ffe0ee'],
    velvet: ['#8a1e4a', '#d44a82', '#ff9cc2'],
    charm: GOLD,
    frame: GOLD,
  },
  latina: {
    ribbon: ['#5a060e', '#b8121e', '#ff6a62'],
    beret: ['#4a0a10', '#981822', '#e0565a'],
    band: ['#0e0a0a', '#2a2020', '#6a5450'],
    inner: ['#9a3a3a', '#d87070', '#ffc4b8'],
    velvet: ['#0a0606', '#241818', '#6a4e4a'],
    charm: GOLD,
    frame: GOLD,
  },
}

/** What she actually puts on of the things you asked her to wear: never a second pair of glasses over her painted
 *  ones (the plain looks), a second choker (Kiki wears one) or cat ears over her cat-ear headphones (Kiki). */
export function wornOn(look: Look, worn: readonly AccessoryId[]): AccessoryId[] {
  return worn.filter((a) => {
    if (a === 'glasses') return !look.plain
    if (a === 'choker') return look.girl !== 'egirl'
    if (a === 'cat-ears-headband') return look.id !== 'egirl'
    return true
  })
}

const ink = 'rgba(26, 10, 18, 0.85)'

/** A satin bow tied in her hair: two puffed loops with a sheen along their tops, a knot, and two notched tails. */
function hairRibbon(ctx: CanvasRenderingContext2D, rig: Rig, c: Ramp) {
  const A = rig.look
  const at = A.bow ?? A.clip
  const s = A.ear / 153
  const rad = (rig.angle * Math.PI) / 180
  // which side of her head the bow is on (it leans outward)
  const side = (at.x - A.c.x) * Math.cos(rad) + (at.y - A.c.y) * Math.sin(rad) >= 0 ? 1 : -1
  ctx.save()
  ctx.translate(at.x, at.y)
  ctx.rotate(rad + side * 0.32)
  ctx.scale(s, s)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // tails, behind the loops
  for (const t of [-1, 1]) {
    ctx.save()
    ctx.rotate(t * 0.38)
    const g = ctx.createLinearGradient(-8, 0, 8, 0)
    g.addColorStop(0, c[0])
    g.addColorStop(0.45, c[1])
    g.addColorStop(1, c[0])
    ctx.beginPath()
    ctx.moveTo(-7, 4)
    ctx.bezierCurveTo(-9, 22, -4, 40, -10, 58)
    ctx.lineTo(0, 50)
    ctx.lineTo(9, 60)
    ctx.bezierCurveTo(6, 40, 9, 22, 7, 4)
    ctx.closePath()
    ctx.fillStyle = g
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.6
    ctx.stroke()
    ctx.strokeStyle = c[2]
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(-1, 8)
    ctx.bezierCurveTo(-3, 24, 1, 36, -2, 48)
    ctx.stroke()
    ctx.restore()
  }
  // the two loops
  for (const t of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(0, -6)
    ctx.bezierCurveTo(t * 16, -34, t * 50, -40, t * 57, -15)
    ctx.bezierCurveTo(t * 62, 3, t * 57, 22, t * 45, 25)
    ctx.bezierCurveTo(t * 30, 27, t * 13, 14, 0, 6)
    ctx.closePath()
    const g = ctx.createLinearGradient(0, -36, t * 20, 26)
    g.addColorStop(0, c[2])
    g.addColorStop(0.3, c[1])
    g.addColorStop(0.75, c[1])
    g.addColorStop(1, c[0])
    ctx.fillStyle = g
    ctx.fill()
    ctx.save()
    ctx.clip()
    // the fold inside the loop, and shade where it pinches into the knot
    ctx.fillStyle = c[0]
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.ellipse(t * 24, 2, 15, 7, t * -0.25, 0, Math.PI * 2)
    ctx.fill()
    const k = ctx.createRadialGradient(0, 0, 2, 0, 0, 22)
    k.addColorStop(0, c[0])
    k.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.8
    ctx.fillStyle = k
    ctx.fillRect(-24, -24, 48, 48)
    ctx.restore()
    ctx.strokeStyle = ink
    ctx.lineWidth = 1.8
    ctx.stroke()
    // satin sheen along the top of the loop
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(t * 12, -20)
    ctx.bezierCurveTo(t * 24, -32, t * 42, -33, t * 50, -20)
    ctx.stroke()
  }
  // the knot
  ctx.beginPath()
  ctx.roundRect(-9, -11, 18, 23, 7)
  const kg = ctx.createLinearGradient(-9, -11, 9, 12)
  kg.addColorStop(0, c[2])
  kg.addColorStop(0.45, c[1])
  kg.addColorStop(1, c[0])
  ctx.fillStyle = kg
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.8
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.beginPath()
  ctx.ellipse(-3, -4, 2.5, 4.5, 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** A soft wool beret worn tipped to one side: a wide pillowy crown, wider than her head and drooping on the far side,
 *  a snug band where it sits on her hair, soft folds, and the little stalk on top. */
function beret(ctx: CanvasRenderingContext2D, rig: Rig, c: Ramp) {
  const A = rig.look
  inHead(ctx, rig, () => {
    ctx.translate(A.ear * 0.04, -A.top * 0.54)
    ctx.rotate(0.12)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const bw = A.ear * 0.66
    const bh = A.top * 0.07
    const bt = A.ear * 0.055
    const rx = A.ear * 1.04
    const H = A.top * 0.6
    const body = () => {
      ctx.beginPath()
      ctx.moveTo(-bw, 0)
      ctx.bezierCurveTo(-rx * 0.95, -H * 0.02, -rx * 1.08, -H * 0.3, -rx * 0.92, -H * 0.55)
      ctx.bezierCurveTo(-rx * 0.72, -H * 0.92, -rx * 0.2, -H * 1.05, rx * 0.12, -H)
      ctx.bezierCurveTo(rx * 0.6, -H * 0.95, rx * 1.12, -H * 0.62, rx * 1.1, -H * 0.18)
      ctx.bezierCurveTo(rx * 1.08, H * 0.05, bw * 1.25, bh * 0.7, bw, -bh * 0.2)
      ctx.quadraticCurveTo(0, bh * 1.4, -bw, 0)
      ctx.closePath()
    }
    body()
    const g = ctx.createRadialGradient(-rx * 0.35, -H * 0.8, H * 0.05, rx * 0.1, -H * 0.3, rx * 1.25)
    g.addColorStop(0, c[2])
    g.addColorStop(0.42, c[1])
    g.addColorStop(1, c[0])
    ctx.fillStyle = g
    ctx.fill()
    ctx.save()
    ctx.clip()
    // shade toward the band and under the drooping side
    const sh = ctx.createLinearGradient(0, -H * 0.45, 0, bh)
    sh.addColorStop(0, 'rgba(0,0,0,0)')
    sh.addColorStop(1, 'rgba(0,0,0,0.38)')
    ctx.fillStyle = sh
    ctx.fillRect(-rx * 1.3, -H * 0.45, rx * 2.6, H)
    // soft folds of the wool
    ctx.strokeStyle = c[0]
    ctx.globalAlpha = 0.45
    ctx.lineWidth = A.ear * 0.028
    ctx.beginPath()
    ctx.moveTo(-rx * 0.7, -H * 0.3)
    ctx.quadraticCurveTo(-rx * 0.25, -H * 0.12, rx * 0.3, -H * 0.22)
    ctx.moveTo(rx * 0.45, -H * 0.78)
    ctx.quadraticCurveTo(rx * 0.85, -H * 0.5, rx * 0.95, -H * 0.12)
    ctx.stroke()
    ctx.restore()
    body()
    ctx.strokeStyle = ink
    ctx.lineWidth = A.ear * 0.014
    ctx.stroke()
    // the band where it sits on her hair
    ctx.beginPath()
    ctx.moveTo(-bw, 0)
    ctx.quadraticCurveTo(0, bh * 1.4, bw, -bh * 0.2)
    ctx.lineTo(bw * 0.98, -bh * 0.2 - bt)
    ctx.quadraticCurveTo(0, bh * 1.4 - bt, -bw * 0.98, -bt)
    ctx.closePath()
    const bg = ctx.createLinearGradient(0, -bt, 0, bh)
    bg.addColorStop(0, c[1])
    bg.addColorStop(1, c[0])
    ctx.fillStyle = bg
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = A.ear * 0.01
    ctx.stroke()
    // a sheen across the crown, and the stalk
    ctx.strokeStyle = 'rgba(255,255,255,0.38)'
    ctx.lineWidth = A.ear * 0.024
    ctx.beginPath()
    ctx.moveTo(-rx * 0.7, -H * 0.62)
    ctx.quadraticCurveTo(-rx * 0.4, -H * 0.92, rx * 0.02, -H * 0.9)
    ctx.stroke()
    const st = { x: rx * 0.12, y: -H }
    ctx.beginPath()
    ctx.moveTo(st.x - A.ear * 0.028, st.y + A.ear * 0.02)
    ctx.quadraticCurveTo(st.x - A.ear * 0.03, st.y - A.ear * 0.06, st.x + A.ear * 0.012, st.y - A.ear * 0.065)
    ctx.quadraticCurveTo(st.x + A.ear * 0.035, st.y - A.ear * 0.02, st.x + A.ear * 0.028, st.y + A.ear * 0.02)
    ctx.closePath()
    ctx.fillStyle = c[0]
    ctx.fill()
    ctx.strokeStyle = ink
    ctx.lineWidth = A.ear * 0.01
    ctx.stroke()
  })
}

/** A thin headband over her hair with two cat ears: a fluffy outer ear, a pink inside and a tuft of fur. */
function catEarBand(ctx: CanvasRenderingContext2D, rig: Rig, c: Ramp, inner: Ramp) {
  const A = rig.look
  const s = A.ear / 153
  inHead(ctx, rig, () => {
    const cy = A.earDrop * 0.4
    const rx = A.ear * 0.96
    const ry = A.top * 0.9 + cy
    ctx.lineCap = 'round'
    // the band
    ctx.strokeStyle = 'rgba(20, 10, 16, 0.8)'
    ctx.lineWidth = 12 * s
    ctx.beginPath()
    ctx.ellipse(0, cy, rx, ry, 0, Math.PI * 1.12, Math.PI * 1.88)
    ctx.stroke()
    ctx.strokeStyle = c[1]
    ctx.lineWidth = 8.5 * s
    ctx.stroke()
    ctx.strokeStyle = c[2]
    ctx.globalAlpha = 0.6
    ctx.lineWidth = 2.5 * s
    ctx.beginPath()
    ctx.ellipse(0, cy, rx - 2 * s, ry - 2 * s, 0, Math.PI * 1.3, Math.PI * 1.62)
    ctx.stroke()
    ctx.globalAlpha = 1
    for (const side of [-1, 1]) {
      const a = Math.PI * 1.5 + side * 0.5
      ctx.save()
      ctx.translate(Math.cos(a) * rx, cy + Math.sin(a) * ry)
      ctx.rotate(side * 0.5)
      const w = 74 * s
      const h = 84 * s
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(-w * 0.55, 6 * s)
      ctx.bezierCurveTo(-w * 0.5, -h * 0.4, -w * 0.25, -h * 0.85, -w * 0.02, -h)
      ctx.bezierCurveTo(w * 0.2, -h * 0.8, w * 0.5, -h * 0.4, w * 0.55, 6 * s)
      ctx.closePath()
      const g = ctx.createLinearGradient(-w * 0.5, -h, w * 0.5, 0)
      g.addColorStop(0, c[2])
      g.addColorStop(0.35, c[1])
      g.addColorStop(1, c[0])
      ctx.fillStyle = g
      ctx.fill()
      ctx.strokeStyle = ink
      ctx.lineWidth = 2 * s
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-w * 0.32, 2 * s)
      ctx.bezierCurveTo(-w * 0.3, -h * 0.35, -w * 0.15, -h * 0.65, -w * 0.03, -h * 0.76)
      ctx.bezierCurveTo(w * 0.1, -h * 0.6, w * 0.3, -h * 0.35, w * 0.32, 2 * s)
      ctx.closePath()
      const ig = ctx.createLinearGradient(0, -h * 0.76, 0, 0)
      ig.addColorStop(0, inner[2])
      ig.addColorStop(0.5, inner[1])
      ig.addColorStop(1, inner[0])
      ctx.fillStyle = ig
      ctx.fill()
      // a tuft of fur at the base, and a glint on the outer edge
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.lineWidth = 1.6 * s
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath()
        ctx.moveTo(i * w * 0.1, 0)
        ctx.quadraticCurveTo(i * w * 0.12, -h * 0.18, i * w * 0.2 - w * 0.02, -h * 0.3)
        ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'
      ctx.lineWidth = 2.2 * s
      ctx.beginPath()
      ctx.moveTo(-w * 0.44, -h * 0.25)
      ctx.quadraticCurveTo(-w * 0.35, -h * 0.65, -w * 0.08, -h * 0.9)
      ctx.stroke()
      ctx.restore()
    }
  })
}

/** A velvet ribbon choker round her neck with a little heart charm on a ring. */
function choker(ctx: CanvasRenderingContext2D, rig: Rig, velvet: Ramp, charm: Ramp) {
  const A = rig.look
  const s = A.ear / 153
  const p = rig.head.pivot
  const nw = A.ear * 0.42
  const bw = A.ear * 0.085
  const sag = A.ear * 0.07
  ctx.save()
  ctx.translate(p.x, p.y - A.ear * 0.03)
  ctx.rotate((rig.angle * 0.15 * Math.PI) / 180)
  ctx.lineJoin = 'round'
  const band = () => {
    ctx.beginPath()
    ctx.moveTo(-nw, -bw * 0.5)
    ctx.quadraticCurveTo(0, sag * 2 - bw * 0.5, nw, -bw * 0.5)
    ctx.lineTo(nw, bw * 0.5)
    ctx.quadraticCurveTo(0, sag * 2 + bw * 0.5, -nw, bw * 0.5)
    ctx.closePath()
  }
  band()
  const g = ctx.createLinearGradient(0, -bw * 0.5 + sag, 0, bw * 0.5 + sag)
  g.addColorStop(0, velvet[1])
  g.addColorStop(0.3, velvet[2])
  g.addColorStop(0.55, velvet[1])
  g.addColorStop(1, velvet[0])
  ctx.fillStyle = g
  ctx.fill()
  // it turns away round the sides of her neck
  ctx.save()
  ctx.clip()
  const side = ctx.createLinearGradient(-nw, 0, nw, 0)
  side.addColorStop(0, 'rgba(0,0,0,0.65)')
  side.addColorStop(0.22, 'rgba(0,0,0,0)')
  side.addColorStop(0.78, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(0,0,0,0.65)')
  ctx.fillStyle = side
  ctx.fillRect(-nw, -bw * 2, nw * 2, bw * 4 + sag * 2)
  ctx.restore()
  band()
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.6 * s
  ctx.stroke()
  // the ring and the heart
  const cy = sag + bw * 0.5
  ctx.strokeStyle = charm[1]
  ctx.lineWidth = 2.2 * s
  ctx.beginPath()
  ctx.arc(0, cy + 3 * s, 3.6 * s, 0, Math.PI * 2)
  ctx.stroke()
  const hy = cy + 6.5 * s + 8 * s
  heart(ctx, 0, hy, 20 * s)
  const hg = ctx.createLinearGradient(-8 * s, hy - 8 * s, 8 * s, hy + 8 * s)
  hg.addColorStop(0, charm[2])
  hg.addColorStop(0.45, charm[1])
  hg.addColorStop(1, charm[0])
  ctx.fillStyle = hg
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.3 * s
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.beginPath()
  ctx.ellipse(-3.5 * s, hy - 3 * s, 1.8 * s, 1.2 * s, -0.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Everything a look wears on top of the picture, for one rig, plus the rewards you asked her to wear (`worn`).
 *  `box` is the part of the picture the canvas covers. */
export function drawAccessories(ctx: CanvasRenderingContext2D, rig: Rig, look: Look, box: { x0: number; y0: number }, worn: readonly AccessoryId[] = []) {
  ctx.save()
  ctx.translate(-box.x0, -box.y0)
  const on = wornOn(look, worn)
  const st = WORN[look.girl]
  // back to front: the headband behind the beret, glasses over her face, the choker at her neck
  if (on.includes('cat-ears-headband')) catEarBand(ctx, rig, st.band, st.inner)
  if (on.includes('beret')) beret(ctx, rig, st.beret)
  if (on.includes('hair-ribbon')) hairRibbon(ctx, rig, st.ribbon)
  if (on.includes('choker')) choker(ctx, rig, st.velvet, st.charm)
  if (on.includes('glasses')) glasses(ctx, rig, st.frame)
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
