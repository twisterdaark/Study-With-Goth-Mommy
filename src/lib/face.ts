// Her face drawings: eyes, lids, lips, blush and little effects (hearts, sparkles, Zzz), redrawn over the picture in
// picture pixels for blinks, expressions and talking. Colours come from the current look's palette.
import { heartPath, mixHex, type Palette } from './looks'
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
      const f = rig.lidFlick ?? 1
      if (kind === 'sleepy') ctx.lineTo(b + outer * w * 0.1 * f, yo + h * 0.12 * f)
      else ctx.lineTo(b + outer * w * 0.16 * f, yo - h * 0.22 * f)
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
// Her lips are drawn the way her picture paints them: a dark line where they part with little flicks at the corners, a
// thin upper lip with a cupid's bow, a fuller lower lip with one soft shine on it, and (when she opens) a shaded mouth
// with a hint of upper teeth and tongue. Every size is a share of the painted mouth's width (`w`), so the drawn mouth
// is as wide as her own and never opens wider than her face allows.

function hideLips(ctx: Ctx, w: number, h: number, pal: Palette) {
  ctx.save()
  ctx.filter = 'blur(1.6px)'
  const g = ctx.createRadialGradient(0, h * 0.06, 1, 0, h * 0.06, w * 0.62)
  g.addColorStop(0, pal.skin)
  g.addColorStop(0.75, pal.skin)
  g.addColorStop(1, mixHex(pal.skin, pal.skinShade, 0.5))
  ctx.fillStyle = g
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

/** The line art of her lips: dark, a touch warmer than her lip colour. */
const inkOf = (pal: Palette) => mixHex(pal.lipTop, '#1a070d', 0.72)

/** A mouth, in shares of the painted mouth's width. Corners at x = ±hw; y grows down from the parting line. */
interface MouthGeo {
  hw: number
  /** Corner heights (negative = raised, a smile). */
  yl: number
  yr: number
  /** How far the opening drops at the middle (0 = closed lips). */
  gap: number
  /** Upper and lower lip thickness at their fullest. */
  tU: number
  tL: number
  /** Roundness of the top and bottom of the opening (1 = gentle curve, 0.5 = round like an oval). */
  pT: number
  pB: number
  /** How far the middle of the parting line sits below the corners' line. */
  sag: number
  /** Share of the opening above the parting line (an 'o' opens up as well as down). */
  up: number
  /** Upper teeth showing (height), tongue on/off. */
  teeth: number
  tongue: boolean
  /** Little dark flicks at the corners of a smile. */
  flick: number
}

const N = 28
const bump = (s: number, p: number) => Math.pow(Math.max(0, 1 - (2 * s - 1) ** 2), p)

function drawLips(ctx: Ctx, pal: Palette, w: number, m: MouthGeo) {
  const hw = m.hw * w
  const X = (s: number) => -hw + 2 * hw * s
  const corner = (s: number) => m.yl * w + (m.yr - m.yl) * w * s
  // the parting line (top of the opening) and the bottom of the opening
  const T = (s: number) => corner(s) + m.sag * w * bump(s, 1)
  const topOf = (s: number) => T(s) - m.up * m.gap * w * bump(s, m.pT)
  const B = (s: number) => T(s) + (1 - m.up) * m.gap * w * bump(s, m.pB)
  // upper lip: fullest either side of a little dip in the middle (the cupid's bow)
  const U = (s: number) => topOf(s) - m.tU * w * bump(s, 0.6) * (1 - 0.32 * Math.exp(-(((s - 0.5) / 0.075) ** 2)))
  const L = (s: number) => B(s) + m.tL * w * bump(s, 0.75)
  const pts = (f: (s: number) => number, rev = false) => {
    const out: [number, number][] = []
    for (let i = 0; i <= N; i++) {
      const s = rev ? 1 - i / N : i / N
      out.push([X(s), f(s)])
    }
    return out
  }
  const trace = (a: [number, number][], move = true) => {
    a.forEach(([x, y], i) => (i === 0 && move ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  }
  const ink = inkOf(pal)
  const open = m.gap * w > 0.6
  const ymid = T(0.5)
  // a round mouth ('o', a yawn) is ringed by her lips all the way round: the opening pushed out along its normals
  const ring = m.up > 0.24
  let rim: [number, number][] = []
  if (ring) {
    const poly = [...pts(topOf), ...pts(B, true).slice(1, -1)]
    const n = poly.length
    const cy = (topOf(0.5) + B(0.5)) / 2
    const tc = Math.min(m.tU, m.tL) * 0.45
    rim = poly.map(([x, y], i) => {
      const [x0, y0] = poly[(i - 1 + n) % n]
      const [x1, y1] = poly[(i + 1) % n]
      let nx = y1 - y0
      let ny = -(x1 - x0)
      const l = Math.hypot(nx, ny) || 1
      nx /= l
      ny /= l
      if (nx * x + ny * (y - cy) < 0) {
        nx = -nx
        ny = -ny
      }
      const top = i <= N
      const sv = top ? i / N : 1 - (i - N) / N
      const full = top ? m.tU * (1 - 0.3 * Math.exp(-(((sv - 0.5) / 0.08) ** 2))) : m.tL
      const t = w * (tc + (full - tc) * bump(sv, 0.8))
      return [x + nx * t, y + ny * t]
    })
    ctx.save()
    ctx.filter = 'blur(0.45px)'
    ctx.beginPath()
    trace(rim)
    ctx.closePath()
    const y0 = topOf(0.5) - m.tU * w
    const y1 = B(0.5) + m.tL * w
    const g = ctx.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, mixHex(pal.lipTop, pal.lipLow[1], 0.3))
    g.addColorStop(0.3, pal.lipTop)
    g.addColorStop(0.55, pal.lipLow[0])
    g.addColorStop(0.85, pal.lipLow[1])
    g.addColorStop(1, pal.lipLow[2])
    ctx.fillStyle = g
    ctx.fill()
    ctx.restore()
  }

  // the open mouth: dark at the top, warmer toward the tongue
  if (open) {
    ctx.save()
    ctx.beginPath()
    trace(pts(topOf))
    trace(pts(B, true), false)
    ctx.closePath()
    const g = ctx.createLinearGradient(0, ymid, 0, B(0.5))
    g.addColorStop(0, '#45131d')
    g.addColorStop(1, mixHex('#8c3846', pal.lipLow[0], 0.2))
    ctx.fillStyle = g
    ctx.fill()
    ctx.clip()
    const gap = B(0.5) - topOf(0.5)
    if (m.tongue && gap > w * 0.05) {
      // the tongue, resting low and soft-edged
      const ty = B(0.5) + gap * 0.06
      const tg = ctx.createLinearGradient(0, ty - gap * 0.4, 0, ty + gap * 0.1)
      tg.addColorStop(0, '#b04e60')
      tg.addColorStop(1, '#d77d89')
      ctx.save()
      ctx.filter = 'blur(0.7px)'
      ctx.fillStyle = tg
      ctx.beginPath()
      ctx.ellipse(0, ty, hw * 0.55, gap * 0.45, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    if (m.teeth > 0) {
      // a row of upper teeth under the lip, softly shaded where they meet the dark
      const th = Math.min(m.teeth * w, gap * 0.4)
      ctx.beginPath()
      const s0 = 0.1
      for (let i = 0; i <= N; i++) {
        const s = s0 + ((1 - 2 * s0) * i) / N
        const y = topOf(s) - 1
        if (i === 0) ctx.moveTo(X(s), y)
        else ctx.lineTo(X(s), y)
      }
      for (let i = N; i >= 0; i--) {
        const s = s0 + ((1 - 2 * s0) * i) / N
        ctx.lineTo(X(s), topOf(s) + th * bump((s - s0) / (1 - 2 * s0), 0.3))
      }
      ctx.closePath()
      const tg = ctx.createLinearGradient(0, ymid, 0, ymid + th)
      tg.addColorStop(0, '#f3e8e6')
      tg.addColorStop(0.7, '#e6d6d5')
      tg.addColorStop(1, '#c9b0b1')
      ctx.fillStyle = tg
      ctx.fill()
    }
    // shadow cast by the upper lip into the mouth
    ctx.strokeStyle = 'rgba(30, 6, 12, 0.25)'
    ctx.lineWidth = w * 0.03
    ctx.beginPath()
    trace(pts(topOf))
    ctx.stroke()
    ctx.restore()
  }

  // the lips themselves, with soft outer edges
  ctx.save()
  ctx.filter = 'blur(0.45px)'
  if (ring) ctx.globalAlpha = 0
  ctx.beginPath()
  trace(pts(topOf))
  trace(pts(U, true), false)
  ctx.closePath()
  const ug = ctx.createLinearGradient(0, ymid - m.tU * w, 0, ymid)
  ug.addColorStop(0, mixHex(pal.lipTop, pal.lipLow[1], 0.3))
  ug.addColorStop(1, pal.lipTop)
  ctx.fillStyle = ug
  ctx.fill()
  ctx.beginPath()
  trace(pts(B))
  trace(pts(L, true), false)
  ctx.closePath()
  const yb = B(0.5)
  ctx.fillStyle = lowGrad(ctx, pal, yb, yb + m.tL * w)
  ctx.fill()
  ctx.restore()

  // line art: the parting line, thickest in the middle, and the corner flicks
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = ink
  ctx.beginPath()
  const lw = w * (open ? 0.02 : 0.026)
  trace(pts((s) => topOf(s) - lw * 0.5 * bump(s, 0.5)))
  trace(pts((s) => topOf(s) + lw * 0.6 * bump(s, 0.5), true), false)
  ctx.closePath()
  ctx.fill()
  if (open) {
    // a faint line along the bottom of the opening
    ctx.strokeStyle = mixHex(ink, pal.lipLow[0], 0.5)
    ctx.globalAlpha = 0.5
    ctx.lineWidth = w * 0.012
    ctx.beginPath()
    trace(pts(B).slice(4, N - 3))
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (m.flick > 0) {
    ctx.strokeStyle = ink
    ctx.lineWidth = w * 0.018
    for (const side of [-1, 1]) {
      const s = side < 0 ? 0 : 1
      const x = X(s)
      const y = T(s)
      const k = m.flick * w * (side < 0 ? 1 : 1) * (side > 0 && m.yr < m.yl ? 1.4 : 1)
      ctx.beginPath()
      ctx.moveTo(x - side * w * 0.02, y + w * 0.004)
      ctx.quadraticCurveTo(x + side * k * 0.55, y + k * 0.05, x + side * k * 0.8, y - k * 0.6)
      ctx.stroke()
    }
  }
  ctx.restore()

  // one soft shine in the middle of the lower lip (clipped to it, so it never floats below), a glint on the upper one
  ctx.save()
  ctx.beginPath()
  if (ring) trace(rim)
  else {
    trace(pts(B))
    trace(pts(L, true), false)
  }
  ctx.closePath()
  ctx.clip()
  ctx.filter = 'blur(0.8px)'
  ctx.globalAlpha = 0.55
  const ss = 0.42
  const sy = B(ss) + m.tL * w * bump(ss, ring ? 0.8 : 0.75) * (ring ? 0.5 : 0.42)
  ctx.translate(X(ss), sy)
  ctx.rotate(Math.atan2(B(ss + 0.02) - B(ss - 0.02), X(ss + 0.02) - X(ss - 0.02)))
  shine(ctx, pal, 0, 0, hw * 0.13, m.tL * w * 0.13)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = 0.3
  const us = 0.63
  shine(ctx, pal, X(us), (U(us) + topOf(us)) / 2, hw * 0.07, m.tU * w * 0.13)
  ctx.restore()
}

/** Talking and open-mouthed shapes, opened `open` (0-1). Openings stay small, the way anime faces talk: a soft
 * rounded gap with thin lips around it, never a wide dark hole or a ring of thick lips. */
function mouthGeo(shape: MouthShape | 'yawn', open: number, full: number): MouthGeo {
  const o = Math.max(0, Math.min(1, open))
  const k = full
  switch (shape) {
    case 'a':
      return { hw: 0.34, yl: -0.045, yr: -0.045, gap: 0.19 * o, tU: 0.05 * k, tL: 0.078 * k, pT: 1.1, pB: 0.7, sag: 0.025, up: 0.03, teeth: 0.045, tongue: true, flick: 0.045 }
    case 'e':
      return { hw: 0.38, yl: -0.045, yr: -0.045, gap: 0.11 * o, tU: 0.052 * k, tL: 0.08 * k, pT: 1.1, pB: 0.85, sag: 0.02, up: 0, teeth: 0.05, tongue: false, flick: 0.045 }
    case 'o':
      return { hw: 0.18 + 0.03 * o, yl: -0.01, yr: -0.01, gap: 0.17 * Math.max(o, 0.45), tU: 0.045 * k, tL: 0.07 * k, pT: 0.65, pB: 0.5, sag: 0, up: 0.16, teeth: 0, tongue: true, flick: 0 }
    case 'yawn':
      return { hw: 0.22, yl: 0, yr: 0, gap: 0.3 * Math.max(o, 0.2), tU: 0.045 * k, tL: 0.065 * k, pT: 0.65, pB: 0.55, sag: 0, up: 0.16, teeth: 0.02, tongue: true, flick: 0 }
    case 'm':
      return { hw: 0.34, yl: -0.025, yr: -0.025, gap: 0, tU: 0.062 * k, tL: 0.09 * k, pT: 1, pB: 1, sag: 0.02, up: 0, teeth: 0, tongue: false, flick: 0.04 }
    default:
      return { hw: 0.35, yl: -0.03, yr: -0.03, gap: 0.08 * o, tU: 0.056 * k, tL: 0.085 * k, pT: 1.1, pB: 0.85, sag: 0.02, up: 0, teeth: 0.035, tongue: false, flick: 0.045 }
  }
}

function drawMouth(ctx: Ctx, rig: Rig, m: Feature, shape: Lips, open: number, pal: Palette, t: number) {
  if ((shape === 'rest' || shape === 'm' || shape === 'a' || shape === 'e') && open < 0.08) return
  inFrame(ctx, rig, m, () => {
    const { w, h } = m
    const k = pal.lipFull ?? 1
    hideLips(ctx, w, h, pal)
    if (shape === 'pout') {
      // pursed, pushed-out lips with the corners turned down
      const ww = w * 0.2
      const y = h * 0.08
      ctx.save()
      ctx.filter = 'blur(0.45px)'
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
      ctx.restore()
      ctx.strokeStyle = inkOf(pal)
      ctx.lineWidth = w * 0.02
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-ww * 0.95, y + h * 0.1)
      ctx.quadraticCurveTo(0, y - h * 0.02, ww * 0.95, y + h * 0.1)
      ctx.stroke()
      shine(ctx, pal, -ww * 0.25, y + h * 0.22, ww * 0.22, h * 0.05)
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
      ctx.save()
      ctx.filter = 'blur(0.45px)'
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
      ctx.restore()
      ctx.fillStyle = '#2a0912'
      ctx.beginPath()
      ctx.ellipse(0, 0, ww * 0.28, hh * 0.16, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(30, 8, 16, 0.35)'
      ctx.lineWidth = 1.1
      for (const sx of [-0.45, 0, 0.45]) {
        ctx.beginPath()
        ctx.moveTo(sx * ww, -hh * 0.5)
        ctx.lineTo(sx * ww * 1.1, -hh * 0.22)
        ctx.moveTo(sx * ww, hh * 0.58)
        ctx.lineTo(sx * ww * 1.1, hh * 0.3)
        ctx.stroke()
      }
      shine(ctx, pal, -ww * 0.3, hh * 0.4, ww * 0.25, hh * 0.09)
      return
    }
    if (shape === 'smirk') {
      // one corner up: the near side lifts
      drawLips(ctx, pal, w, { hw: 0.38, yl: 0.0, yr: -0.2, gap: 0, tU: 0.066 * k, tL: 0.1 * k, pT: 1, pB: 1, sag: 0.03, up: 0, teeth: 0, tongue: false, flick: 0.05 })
      return
    }
    if (shape === 'flat' || shape === 'frown') {
      const frown = shape === 'frown'
      drawLips(ctx, pal, w, { hw: 0.33, yl: frown ? 0.035 : 0, yr: frown ? 0.02 : -0.012, gap: 0, tU: 0.064 * k, tL: 0.095 * k, pT: 1, pB: 1, sag: frown ? -0.05 : 0.004, up: 0, teeth: 0, tongue: false, flick: 0 })
      return
    }
    if (shape === 'wavy') {
      // a flustered little wobble
      ctx.strokeStyle = inkOf(pal)
      ctx.lineWidth = w * 0.03
      ctx.lineCap = 'round'
      ctx.beginPath()
      const n = 3
      for (let i = 0; i <= n * 8; i++) {
        const x = -w * 0.24 + (w * 0.48 * i) / (n * 8)
        const y = Math.sin((i / 8) * Math.PI * 2 + t * 4) * h * 0.1
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.globalAlpha = 0.7
      ctx.strokeStyle = pal.lipLow[1]
      ctx.lineWidth = w * 0.035
      ctx.beginPath()
      for (let i = 0; i <= n * 8; i++) {
        const x = -w * 0.2 + (w * 0.4 * i) / (n * 8)
        const y = w * 0.035 + Math.sin((i / 8) * Math.PI * 2 + t * 4) * h * 0.08
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
      return
    }
    drawLips(ctx, pal, w, mouthGeo(shape === 'yawn' ? 'yawn' : shape, open, k))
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
