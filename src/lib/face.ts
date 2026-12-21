// Her face drawings: eyes, lids, lips, blush and little effects (hearts, sparkles, Zzz), redrawn over the picture in
// picture pixels for blinks, expressions and talking. Colours come from the current look's palette.
import { heartPath, type Palette } from './looks'
import type { Feature, Pt, Rig } from './rigs'
import type { Mood, MouthShape } from './voice'

export type Eyes = 'open' | 'closed' | 'happy' | 'half' | 'wink' | 'sleepy' | 'heart' | 'sparkle' | 'stern' | 'smug'
/** Lip-sync shapes plus the closed-mouth poses of her moods. */
export type Lips = MouthShape | 'pout' | 'smirk' | 'kiss' | 'flat' | 'frown' | 'wavy' | 'yawn'
/** Little extras drawn around her head. */
export type Fx = 'hearts' | 'kissHeart' | 'zzz' | 'sparkles' | 'anger' | 'flush' | 'twinkle'

export interface Face {
  eyes: Eyes
  mouth: Lips
  open: number
  blush: number
  fx: Fx[]
  /** Seconds since the mood began (animates the effects). */
  t: number
}

export interface Expression {
  eyes: Eyes
  blush: number
  /** Lifts (+) or lowers (-) her visible eyebrow. */
  brow: number
  /** Head tilt in degrees. */
  tilt: number
  /** Closed-mouth pose (or an open shape) while she isn't talking. */
  mouth?: Lips
  open?: number
  fx?: Fx[]
}

export const EXPRESSIONS: Record<Mood, Expression> = {
  idle: { eyes: 'open', blush: 0, brow: 0, tilt: 0 },
  speaking: { eyes: 'open', blush: 0.1, brow: 0, tilt: 0 },
  thinking: { eyes: 'half', blush: 0, brow: 0.3, tilt: 3.5 },
  proud: { eyes: 'happy', blush: 0.7, brow: 0.2, tilt: -2, mouth: 'a', open: 0.55 },
  happy: { eyes: 'happy', blush: 0.6, brow: 0.2, tilt: -1.5, mouth: 'a', open: 0.5 },
  gentle: { eyes: 'half', blush: 0.35, brow: 0, tilt: 2.5 },
  tease: { eyes: 'wink', blush: 0.45, brow: 0, tilt: -2.5, mouth: 'smirk' },
  surprised: { eyes: 'open', blush: 0.3, brow: 1, tilt: 1, mouth: 'o', open: 0.6 },
  sad: { eyes: 'half', blush: 0, brow: -0.4, tilt: 4, mouth: 'frown' },
  pout: { eyes: 'half', blush: 0.75, brow: -0.35, tilt: 3, mouth: 'pout', fx: ['anger'] },
  blush: { eyes: 'happy', blush: 1, brow: 0.1, tilt: 2, mouth: 'wavy', fx: ['flush'] },
  smug: { eyes: 'smug', blush: 0.25, brow: 0.3, tilt: -3, mouth: 'smirk' },
  wink: { eyes: 'wink', blush: 0.5, brow: 0.15, tilt: -2.5, mouth: 'a', open: 0.35, fx: ['twinkle'] },
  love: { eyes: 'heart', blush: 1, brow: 0.3, tilt: -1.5, mouth: 'a', open: 0.4, fx: ['hearts'] },
  kiss: { eyes: 'closed', blush: 0.9, brow: 0.1, tilt: 2, mouth: 'kiss', fx: ['kissHeart'] },
  sleepy: { eyes: 'sleepy', blush: 0.1, brow: -0.1, tilt: 5, fx: ['zzz'] },
  excited: { eyes: 'sparkle', blush: 0.7, brow: 0.6, tilt: -1, mouth: 'a', open: 0.75, fx: ['sparkles'] },
  stern: { eyes: 'stern', blush: 0, brow: -0.6, tilt: 0, mouth: 'flat' },
}

/** Moods whose face is animated (their effects move), so the face is redrawn every frame. */
export const animated = (f: Face) => f.fx.length > 0

type Ctx = CanvasRenderingContext2D

function inFrame(ctx: Ctx, rig: Rig, f: Pt, draw: () => void) {
  ctx.save()
  ctx.translate(f.x, f.y)
  ctx.rotate((rig.angle * Math.PI) / 180)
  ctx.scale(rig.unit, rig.unit)
  draw()
  ctx.restore()
}
/** A point in her head's frame, in picture pixels. */
function headPt(rig: Rig, x: number, y: number): Pt {
  const a = (rig.angle * Math.PI) / 180
  return { x: rig.look.c.x + x * Math.cos(a) - y * Math.sin(a), y: rig.look.c.y + x * Math.sin(a) + y * Math.cos(a) }
}

function star(ctx: Ctx, x: number, y: number, r: number) {
  // a four-point twinkle
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x + r * 0.16, y - r * 0.16, x + r, y)
  ctx.quadraticCurveTo(x + r * 0.16, y + r * 0.16, x, y + r)
  ctx.quadraticCurveTo(x - r * 0.16, y + r * 0.16, x - r, y)
  ctx.quadraticCurveTo(x - r * 0.16, y - r * 0.16, x, y - r)
  ctx.closePath()
}

// ---------- eyes ----------

/** Where the lid line sits for lidded eyes (in eye heights): inner corner, middle, outer corner. */
const LIDS: Partial<Record<Eyes, [number, number, number]>> = {
  half: [0.02, -0.22, -0.12],
  smug: [0.1, -0.02, -0.06],
  sleepy: [0.2, 0.34, 0.12],
  stern: [0.14, -0.06, -0.34],
}

function lashes(ctx: Ctx, w: number, h: number, outer: number, y: number, down = false) {
  // big flicked lashes at the outer corner (and two little ones under the eye)
  const ink = '#120a10'
  ctx.fillStyle = ink
  const d = down ? 1 : -1
  for (let i = 0; i < 4; i++) {
    const bx = outer * w * (0.18 + i * 0.1)
    const by = y + (down ? 0 : -h * 0.07 * (3 - i))
    const len = h * (0.5 + i * 0.14)
    ctx.beginPath()
    ctx.moveTo(bx - outer * h * 0.1, by)
    ctx.quadraticCurveTo(bx + outer * len * 0.3, by + d * len * 0.6, bx + outer * len * 0.8, by + d * len * 0.95)
    ctx.quadraticCurveTo(bx + outer * len * 0.15, by + d * len * 0.3, bx + outer * h * 0.12, by)
    ctx.closePath()
    ctx.fill()
  }
  if (down) return
  ctx.strokeStyle = ink
  ctx.lineCap = 'round'
  ctx.lineWidth = h * 0.07
  for (let i = 0; i < 2; i++) {
    const bx = outer * w * (0.2 + i * 0.12)
    const by = h * (0.44 - i * 0.08)
    ctx.beginPath()
    ctx.moveTo(bx, by)
    ctx.lineTo(bx + outer * h * 0.12, by + h * 0.22)
    ctx.stroke()
  }
}

function sparkles(ctx: Ctx, w: number, h: number, big: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  star(ctx, -w * 0.07, -h * 0.12, h * 0.36 * big)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(w * 0.1, h * 0.16, h * 0.08 * big, 0, Math.PI * 2)
  ctx.fill()
}

function drawEye(ctx: Ctx, rig: Rig, e: Feature, kind: Eyes, outer: 1 | -1, pal: Palette, t: number) {
  const { w, h } = e
  const opened = kind === 'open' || kind === 'heart' || kind === 'sparkle'
  if (kind === 'open' && !pal.lashes && !pal.sparkle) return
  inFrame(ctx, rig, e, () => {
    const ink = '#160c13'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const a = -w * 0.52 * outer
    const b = w * 0.52 * outer
    if (opened) {
      if (kind === 'heart') {
        // lovestruck: a glossy heart over the iris
        const s = h * 1.5 * (1 + Math.sin(t * 6) * 0.06)
        heartPath(ctx, -outer * w * 0.04, h * 0.06, s * 1.08)
        ctx.fillStyle = '#7a0f36'
        ctx.fill()
        heartPath(ctx, -outer * w * 0.04, h * 0.04, s)
        const g = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5)
        g.addColorStop(0, '#ff9cc4')
        g.addColorStop(0.5, '#ff3f86')
        g.addColorStop(1, '#c8155a')
        ctx.fillStyle = g
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.beginPath()
        ctx.ellipse(-outer * w * 0.04 - s * 0.18, -s * 0.12, s * 0.1, s * 0.07, -0.6, 0, Math.PI * 2)
        ctx.fill()
      } else if (kind === 'sparkle') {
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, h * 0.7)
        g.addColorStop(0, `${pal.iris[1]}aa`)
        g.addColorStop(1, `${pal.iris[1]}00`)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.ellipse(0, h * 0.02, h * 0.6, h * 0.5, 0, 0, Math.PI * 2)
        ctx.fill()
        sparkles(ctx, w, h, 1.35 + Math.sin(t * 7) * 0.15)
      }
      if (pal.sparkle && kind !== 'heart') sparkles(ctx, w, h, kind === 'sparkle' ? 0.7 : 0.85)
      if (pal.lashes) lashes(ctx, w, h, outer, -h * 0.3)
      return
    }
    // cover the open eye with her skin and lidded eyeshadow
    ctx.save()
    ctx.filter = `blur(${0.72 / rig.unit}px)`
    const lid = LIDS[kind]
    if (lid) {
      const [yi, yc, yo] = lid.map((v) => v * h)
      ctx.beginPath()
      ctx.ellipse(0, -h * 0.3, w * 0.63, h * 0.88, 0, 0, Math.PI * 2)
      ctx.clip()
      const ytop = Math.min(yi, yo, yc)
      const g = ctx.createLinearGradient(0, ytop - h * 0.9, 0, Math.max(yi, yo))
      g.addColorStop(0, pal.skin)
      g.addColorStop(0.55, pal.skinShade)
      g.addColorStop(1, pal.lid)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(-w, -h * 2)
      ctx.lineTo(w, -h * 2)
      // the lid edge, a touch below the drawn line so no eye shows above it
      const yr = outer === 1 ? yo : yi
      const yl = outer === 1 ? yi : yo
      ctx.lineTo(w, yr - h * 0.02)
      ctx.quadraticCurveTo(0, yc * 2 - (yi + yo) / 2 + h * 0.06, -w, yl - h * 0.02)
      ctx.closePath()
      ctx.fill()
    } else {
      const g = ctx.createLinearGradient(0, -h * 1.15, 0, h * 0.6)
      g.addColorStop(0, pal.skin)
      g.addColorStop(0.45, pal.skinShade)
      g.addColorStop(0.8, pal.lid)
      g.addColorStop(1, pal.skinShade)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, -h * 0.24, w * 0.63, h * 0.9, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    if (lid) {
      const [yi, yc, yo] = lid.map((v) => v * h)
      // heavy lid line with a flick at the outer corner
      ctx.lineWidth = h * 0.3
      ctx.beginPath()
      ctx.moveTo(a, yi)
      ctx.quadraticCurveTo(0, yc, b, yo)
      ctx.stroke()
      ctx.lineWidth = h * 0.14
      ctx.beginPath()
      ctx.moveTo(b, yo)
      if (kind === 'sleepy') ctx.lineTo(b + outer * w * 0.1, yo + h * 0.12)
      else ctx.lineTo(b + outer * w * 0.16, yo - h * 0.22)
      ctx.stroke()
      if (kind === 'smug') {
        // a lifted lower lid makes the knowing squint
        ctx.lineWidth = h * 0.08
        ctx.beginPath()
        ctx.moveTo(-w * 0.34, h * 0.5)
        ctx.quadraticCurveTo(0, h * 0.3, w * 0.34, h * 0.46)
        ctx.stroke()
      }
      if (pal.lashes) lashes(ctx, w, h, outer, yo, kind === 'sleepy')
      return
    }
    if (kind === 'closed') {
      // a gently closed lid: a curve sagging down, thicker toward the outer corner
      ctx.lineWidth = h * 0.24
      ctx.beginPath()
      ctx.moveTo(a, -h * 0.05)
      ctx.quadraticCurveTo(0, h * 0.42, b, -h * 0.12)
      ctx.stroke()
      ctx.lineWidth = h * 0.13
      const n = pal.lashes ? 4 : 3
      for (let i = 0; i < n; i++) {
        const x = b - outer * i * w * 0.09
        ctx.beginPath()
        ctx.moveTo(x, -h * 0.08 + i * h * 0.06)
        ctx.lineTo(x + outer * w * (pal.lashes ? 0.15 : 0.1), h * (pal.lashes ? 0.24 : 0.16) + i * h * 0.05)
        ctx.stroke()
      }
    } else {
      // ^ ^ smiling eyes (a wink is one of these)
      ctx.lineWidth = h * 0.26
      ctx.beginPath()
      ctx.moveTo(a, h * 0.12)
      ctx.quadraticCurveTo(0, -h * 0.62, b, h * 0.05)
      ctx.stroke()
      ctx.lineWidth = h * 0.12
      ctx.beginPath()
      ctx.moveTo(b, h * 0.05)
      ctx.lineTo(b + outer * w * 0.12, -h * 0.18)
      ctx.stroke()
      if (pal.lashes) {
        ctx.lineWidth = h * 0.1
        for (let i = 0; i < 2; i++) {
          ctx.beginPath()
          ctx.moveTo(b - outer * w * (0.06 + i * 0.1), -h * (0.1 + i * 0.06))
          ctx.lineTo(b + outer * w * (0.06 - i * 0.04), -h * (0.42 + i * 0.06))
          ctx.stroke()
        }
      }
    }
  })
}

// ---------- mouth ----------

function hideLips(ctx: Ctx, w: number, h: number, pal: Palette) {
  ctx.save()
  ctx.filter = 'blur(1.6px)'
  ctx.fillStyle = pal.skin
  ctx.beginPath()
  ctx.ellipse(0, h * 0.06, w * 0.6, h * 0.78, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function lowGrad(ctx: Ctx, pal: Palette, y0: number, y1: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, pal.lipLow[0])
  g.addColorStop(0.55, pal.lipLow[1])
  g.addColorStop(1, pal.lipLow[2])
  return g
}

function shine(ctx: Ctx, pal: Palette, x: number, y: number, rx: number, ry: number) {
  ctx.fillStyle = pal.sheen
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

/** Closed lips along a mouth line from (x0, y0) to (x1, y1) that bows by `bow` (negative = smiles). */
function closedLips(ctx: Ctx, pal: Palette, x0: number, y0: number, x1: number, y1: number, bow: number, lipT: number, lipB: number) {
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2 + bow
  // lower lip
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.quadraticCurveTo(mx, my, x1, y1)
  ctx.quadraticCurveTo(mx, my + lipB * 2.1, x0, y0)
  ctx.closePath()
  ctx.fillStyle = lowGrad(ctx, pal, my, my + lipB * 1.3)
  ctx.fill()
  // upper lip with a soft cupid's bow
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.bezierCurveTo(x0 + (mx - x0) * 0.5, my - lipT * 1.1, mx - (x1 - x0) * 0.08, my - lipT * 1.3, mx, my - lipT * 0.85)
  ctx.bezierCurveTo(mx + (x1 - x0) * 0.08, my - lipT * 1.3, x1 - (x1 - mx) * 0.5, my - lipT * 1.1, x1, y1)
  ctx.quadraticCurveTo(mx, my, x0, y0)
  ctx.closePath()
  ctx.fillStyle = pal.lipTop
  ctx.fill()
  ctx.strokeStyle = 'rgba(20, 6, 12, 0.75)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.quadraticCurveTo(mx, my, x1, y1)
  ctx.stroke()
  shine(ctx, pal, mx - (x1 - x0) * 0.06, my + lipB * 0.7, Math.abs(x1 - x0) * 0.08, lipB * 0.18)
}

function drawMouth(ctx: Ctx, rig: Rig, m: Feature, shape: Lips, open: number, pal: Palette, t: number) {
  if ((shape === 'rest' || shape === 'm' || shape === 'a' || shape === 'e') && open < 0.08) return
  inFrame(ctx, rig, m, () => {
    const { w, h } = m
    hideLips(ctx, w, h, pal)
    if (shape === 'pout') {
      // pursed, pushed-out lips with the corners turned down
      const ww = w * 0.2
      const y = h * 0.08
      ctx.beginPath()
      ctx.ellipse(0, y + h * 0.12, ww * 0.95, h * 0.27, 0, 0, Math.PI * 2)
      ctx.fillStyle = lowGrad(ctx, pal, y, y + h * 0.4)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(-ww * 1.1, y + h * 0.1)
      ctx.bezierCurveTo(-ww * 0.7, y - h * 0.3, -ww * 0.2, y - h * 0.3, 0, y - h * 0.14)
      ctx.bezierCurveTo(ww * 0.2, y - h * 0.3, ww * 0.7, y - h * 0.3, ww * 1.1, y + h * 0.1)
      ctx.quadraticCurveTo(0, y - h * 0.02, -ww * 1.1, y + h * 0.1)
      ctx.fillStyle = pal.lipTop
      ctx.fill()
      shine(ctx, pal, -ww * 0.25, y + h * 0.2, ww * 0.22, h * 0.06)
      // little puffed-cheek marks
      ctx.strokeStyle = 'rgba(120, 40, 60, 0.45)'
      ctx.lineWidth = 1.6
      for (const sx of [-1, 1]) {
        ctx.beginPath()
        const a0 = sx > 0 ? 0 : Math.PI
        ctx.arc(sx * w * 0.42, y, h * 0.3, a0 - 0.9, a0 + 0.9)
        ctx.stroke()
      }
      return
    }
    if (shape === 'kiss') {
      // a puckered little kiss: full rounded lips pushed forward, a tiny dark centre
      const p = 1 + Math.sin(t * 5) * 0.05
      const ww = w * 0.17 * p
      const hh = h * 0.42 * p
      ctx.beginPath()
      ctx.moveTo(-ww, 0)
      ctx.bezierCurveTo(-ww * 1.05, hh * 0.9, ww * 1.05, hh * 0.9, ww, 0)
      ctx.closePath()
      ctx.fillStyle = lowGrad(ctx, pal, 0, hh * 0.8)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(-ww, 0)
      ctx.bezierCurveTo(-ww * 1.0, -hh * 0.75, -ww * 0.2, -hh * 0.85, 0, -hh * 0.45)
      ctx.bezierCurveTo(ww * 0.2, -hh * 0.85, ww * 1.0, -hh * 0.75, ww, 0)
      ctx.closePath()
      ctx.fillStyle = pal.lipTop
      ctx.fill()
      ctx.fillStyle = '#2a0912'
      ctx.beginPath()
      ctx.ellipse(0, 0, ww * 0.28, hh * 0.16, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(30, 8, 16, 0.45)'
      ctx.lineWidth = 1.2
      for (const sx of [-0.45, 0, 0.45]) {
        ctx.beginPath()
        ctx.moveTo(sx * ww, -hh * 0.5)
        ctx.lineTo(sx * ww * 1.1, -hh * 0.22)
        ctx.moveTo(sx * ww, hh * 0.62)
        ctx.lineTo(sx * ww * 1.1, hh * 0.3)
        ctx.stroke()
      }
      shine(ctx, pal, -ww * 0.3, hh * 0.42, ww * 0.25, hh * 0.1)
      return
    }
    if (shape === 'smirk') {
      // one corner up: the near side lifts
      closedLips(ctx, pal, -w * 0.4, h * 0.02, w * 0.44, -h * 0.38, h * 0.02, h * 0.22, h * 0.24)
      ctx.strokeStyle = 'rgba(20, 6, 12, 0.6)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(w * 0.44, -h * 0.38)
      ctx.quadraticCurveTo(w * 0.52, -h * 0.42, w * 0.53, -h * 0.55)
      ctx.stroke()
      return
    }
    if (shape === 'flat' || shape === 'frown') {
      const bow = shape === 'frown' ? -h * 0.2 : -h * 0.03
      closedLips(ctx, pal, -w * 0.34, h * 0.04, w * 0.36, -h * 0.02, bow, h * 0.18, h * 0.2)
      return
    }
    if (shape === 'wavy') {
      // a flustered little wobble
      ctx.strokeStyle = pal.lipTop
      ctx.lineWidth = h * 0.16
      ctx.lineCap = 'round'
      ctx.beginPath()
      const n = 3
      for (let i = 0; i <= n * 8; i++) {
        const x = -w * 0.26 + (w * 0.52 * i) / (n * 8)
        const y = Math.sin((i / 8) * Math.PI * 2 + t * 4) * h * 0.1
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      shine(ctx, pal, 0, h * 0.18, w * 0.1, h * 0.06)
      return
    }
    const sh: MouthShape = shape === 'yawn' ? 'o' : shape
    const big = shape === 'yawn'
    const ww = big ? w * 0.27 : sh === 'o' ? w * 0.34 : sh === 'e' ? w * 0.5 : w * 0.46
    const lift = sh === 'o' ? 0 : h * 0.28 // smiling corners sit higher than the middle
    const gap = big ? h * 1.25 * open : h * (sh === 'a' ? 0.85 : sh === 'o' ? 0.8 : 0.5) * Math.max(open, sh === 'o' ? 0.45 : 0)
    const top = big ? -h * 0.3 : -h * 0.12
    const cornerY = top - lift * 0.4
    const lipT = h * 0.3
    const lipB = h * 0.38

    // the open mouth
    ctx.beginPath()
    ctx.moveTo(-ww, cornerY)
    ctx.bezierCurveTo(-ww * 0.5, top + h * 0.05, ww * 0.5, top + h * 0.05, ww, cornerY)
    ctx.bezierCurveTo(ww * 0.6, top + gap * 1.15, -ww * 0.6, top + gap * 1.15, -ww, cornerY)
    ctx.closePath()
    ctx.fillStyle = '#2a0912'
    ctx.fill()
    ctx.save()
    ctx.clip()
    if (sh !== 'o' && gap > h * 0.18) {
      ctx.fillStyle = '#f1e3e0'
      ctx.fillRect(-ww, top - h * 0.1, ww * 2, h * 0.22 + gap * 0.12)
    }
    ctx.fillStyle = '#8a2f43'
    ctx.beginPath()
    ctx.ellipse(0, top + gap * 1.05, ww * 0.55, gap * 0.42 + 1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // upper lip with a cupid's bow
    ctx.beginPath()
    ctx.moveTo(-ww * 1.08, cornerY)
    ctx.bezierCurveTo(-ww * 0.7, top - lipT * 0.9, -ww * 0.25, top - lipT * 1.25, 0, top - lipT * 0.85)
    ctx.bezierCurveTo(ww * 0.25, top - lipT * 1.25, ww * 0.7, top - lipT * 0.9, ww * 1.08, cornerY)
    ctx.bezierCurveTo(ww * 0.5, top + h * 0.05, -ww * 0.5, top + h * 0.05, -ww * 1.08, cornerY)
    ctx.closePath()
    ctx.fillStyle = pal.lipTop
    ctx.fill()

    // lower lip, with a soft sheen
    const by = top + gap * 1.15
    ctx.beginPath()
    ctx.moveTo(-ww * 1.02, cornerY + h * 0.02)
    ctx.bezierCurveTo(-ww * 0.6, by - h * 0.02, ww * 0.6, by - h * 0.02, ww * 1.02, cornerY + h * 0.02)
    ctx.bezierCurveTo(ww * 0.7, by + lipB * 1.4, -ww * 0.7, by + lipB * 1.4, -ww * 1.02, cornerY + h * 0.02)
    ctx.closePath()
    ctx.fillStyle = lowGrad(ctx, pal, by, by + lipB * 1.2)
    ctx.fill()
    ctx.fillStyle = pal.sheen
    ctx.beginPath()
    ctx.ellipse(-ww * 0.15, by + lipB * 0.55, ww * 0.12, lipB * 0.16, 0, 0, Math.PI * 2)
    ctx.ellipse(ww * 0.22, by + lipB * 0.5, ww * 0.08, lipB * 0.13, 0, 0, Math.PI * 2)
    ctx.fill()
  })
}

// ---------- blush and makeup ----------

const rgba = (c: [number, number, number], a: number) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`

function drawBlush(ctx: Ctx, rig: Rig, amount: number, pal: Palette, flush: boolean) {
  if (amount < 0.05) return
  const deep: [number, number, number] = [pal.blush[0] * 0.9, pal.blush[1] * 0.73, pal.blush[2] * 0.79]
  for (const c of [rig.cheekL, rig.cheekR]) {
    inFrame(ctx, rig, c, () => {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 34)
      g.addColorStop(0, rgba(pal.blush, 0.42 * amount))
      g.addColorStop(1, rgba(pal.blush, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, 0, 34, 16, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = rgba(deep, 0.55 * amount)
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath()
        ctx.moveTo(i * 11 - 3, 5)
        ctx.lineTo(i * 11 + 4, -5)
        ctx.stroke()
      }
    })
  }
  if (!flush) return
  // a flush across the bridge of her nose, with fine hatching
  const mid = { x: (rig.cheekL.x + rig.cheekR.x) / 2, y: (rig.cheekL.y + rig.cheekR.y) / 2 - 12 * rig.unit }
  inFrame(ctx, rig, mid, () => {
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 70)
    g.addColorStop(0, rgba(pal.blush, 0.45 * amount))
    g.addColorStop(1, rgba(pal.blush, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(0, 0, 80, 18, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = rgba(deep, 0.6 * amount)
    ctx.lineWidth = 1.8
    ctx.lineCap = 'round'
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath()
      ctx.moveTo(i * 12 - 3, 6)
      ctx.lineTo(i * 12 + 4, -6)
      ctx.stroke()
    }
  })
}

/** E-girl makeup: blush painted under her eyes with little lines, and a tiny heart. */
function drawMakeup(ctx: Ctx, rig: Rig, pal: Palette) {
  if (!pal.blushLines) return
  const eyes: [Feature, number][] = [
    [rig.eyeL, -1],
    [rig.eyeR, 1],
  ]
  for (const [e, outer] of eyes) {
    inFrame(ctx, rig, e, () => {
      const { w, h } = e
      const y = h * 1.25
      const g = ctx.createRadialGradient(0, y, 2, 0, y, w * 0.5)
      g.addColorStop(0, rgba(pal.blush, 0.4))
      g.addColorStop(1, rgba(pal.blush, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, y, w * 0.55, h * 0.5, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(214, 60, 120, 0.8)'
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      for (let i = -1; i <= 1; i++) {
        const x = i * w * 0.16
        ctx.beginPath()
        ctx.moveTo(x - w * 0.04, y + h * 0.22)
        ctx.lineTo(x + w * 0.05, y - h * 0.2)
        ctx.stroke()
      }
      if (outer === 1) {
        heartPath(ctx, w * 0.5, y - h * 0.1, h * 0.55)
        ctx.fillStyle = '#ff4f99'
        ctx.fill()
      }
    })
  }
}

// ---------- effects around her head ----------

function drawFx(ctx: Ctx, rig: Rig, f: Face, pal: Palette) {
  const t = f.t
  for (const fx of f.fx) {
    if (fx === 'anger') {
      // a cute cross-vein mark, pulsing
      const p = headPt(rig, rig.look.ear * 0.45, -rig.look.top * 0.48)
      const s = (rig.look.ear / 153) * (1 + Math.max(0, Math.sin(t * 9)) * 0.18)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.strokeStyle = '#e8264a'
      ctx.lineWidth = 5 * s
      ctx.lineCap = 'round'
      for (let i = 0; i < 4; i++) {
        ctx.save()
        ctx.rotate((i * Math.PI) / 2 + Math.PI / 4)
        ctx.beginPath()
        ctx.arc(13 * s, 13 * s, 9 * s, Math.PI, Math.PI * 1.5)
        ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
    } else if (fx === 'hearts') {
      const starts: [number, number][] = [
        [1.25, 0.05],
        [-0.8, -0.5],
        [0.3, -0.6],
      ]
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.55 + i / 3) % 1
        const s = rig.look.ear / 153
        const p = headPt(rig, rig.look.ear * starts[i][0], rig.look.top * starts[i][1])
        const y = p.y - k * 120 * s
        const x = p.x + Math.sin(k * 6 + i) * 10 * s
        ctx.globalAlpha = Math.min(1, k * 4) * (1 - k)
        heartPath(ctx, x, y, (22 + i * 6) * s)
        ctx.fillStyle = i === 2 ? '#ff7fb0' : '#ff3f86'
        ctx.fill()
        ctx.globalAlpha = 1
      }
    } else if (fx === 'kissHeart') {
      // a blown kiss: a heart leaves her lips and floats up toward you
      const k = (t / 2.2) % 1
      const s = rig.look.ear / 153
      const a = (rig.angle * Math.PI) / 180
      const dx = Math.cos(a) * 1 + Math.sin(a) * 1.2
      const dy = Math.sin(a) * 1 - Math.cos(a) * 1.2
      const x = rig.mouth.x + dx * k * 95 * s
      const y = rig.mouth.y + dy * k * 95 * s
      ctx.globalAlpha = Math.min(1, k * 6) * (k > 0.7 ? (1 - k) / 0.3 : 1)
      heartPath(ctx, x, y, (10 + k * 30) * s)
      ctx.fillStyle = '#ff3f86'
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.beginPath()
      ctx.ellipse(x - (3 + k * 7) * s, y - (2 + k * 4) * s, (1.5 + k * 3) * s, (1 + k * 2) * s, -0.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    } else if (fx === 'zzz') {
      const s = rig.look.ear / 153
      const p = headPt(rig, rig.look.ear * 1.15, -rig.look.top * 0.05)
      ctx.fillStyle = '#f4ecff'
      ctx.strokeStyle = '#3a2452'
      ctx.lineJoin = 'round'
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.4 + i / 3) % 1
        const size = (14 + k * 16) * s
        ctx.globalAlpha = Math.min(1, k * 5) * (1 - k)
        ctx.font = `700 ${size}px Inter, system-ui, sans-serif`
        ctx.lineWidth = 3 * s
        const x = p.x + k * 25 * s
        const y = p.y - k * 75 * s
        ctx.strokeText('z', x, y)
        ctx.fillText('z', x, y)
      }
      ctx.globalAlpha = 1
    } else if (fx === 'sparkles' || fx === 'twinkle') {
      const s = rig.look.ear / 153
      const spots: [number, number, number][] =
        fx === 'twinkle'
          ? [[rig.look.ear * 0.72, -rig.look.top * 0.36, 0]]
          : [
              [-rig.look.ear * 0.75, -rig.look.top * 0.5, 0],
              [rig.look.ear * 0.3, -rig.look.top * 0.62, 1.3],
              [rig.look.ear * 1.3, rig.look.top * 0.05, 2.4],
            ]
      for (const [hx, hy, ph] of spots) {
        const p = headPt(rig, hx, hy)
        const k = Math.max(0, Math.sin(t * 4 + ph))
        ctx.fillStyle = `rgba(255, 246, 200, ${0.35 + k * 0.65})`
        star(ctx, p.x, p.y, (8 + k * 12) * s)
        ctx.fill()
      }
    }
  }
  void pal
}

/** Draws her whole face overlay into a canvas that covers `rig.faceBox`. */
export function drawFace(ctx: Ctx, rig: Rig, f: Face, pal: Palette) {
  const fb = rig.faceBox
  ctx.clearRect(0, 0, fb.x1 - fb.x0, fb.y1 - fb.y0)
  ctx.save()
  ctx.translate(-fb.x0, -fb.y0)
  drawBlush(ctx, rig, f.blush, pal, f.fx.includes('flush'))
  drawMakeup(ctx, rig, pal)
  drawEye(ctx, rig, rig.eyeL, f.eyes === 'wink' ? 'open' : f.eyes, -1, pal, f.t)
  drawEye(ctx, rig, rig.eyeR, f.eyes === 'wink' ? 'happy' : f.eyes, 1, pal, f.t)
  drawMouth(ctx, rig, rig.mouth, f.mouth, f.open, pal, f.t)
  drawFx(ctx, rig, f, pal)
  ctx.restore()
}

/** Picks the face to draw from her mood, whether she's talking and how open her mouth is. */
export function faceKey(f: Face, palKey: string) {
  const anim = animated(f) || f.mouth === 'wavy' || f.mouth === 'kiss' || f.eyes === 'heart' || f.eyes === 'sparkle'
  return `${f.eyes}|${f.mouth}|${Math.round(f.open * 6)}|${Math.round(f.blush * 5)}|${f.fx.join(',')}|${anim ? Math.floor(f.t * 30) : 0}|${palKey}`
}
