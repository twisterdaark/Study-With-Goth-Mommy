import { useEffect, useRef, useState } from 'react'
import type { Feature, Pt, Rig } from '../lib/rigs'
import { getSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { companionNow, type Mood, type MouthShape, mouthNow, poke } from '../lib/voice'

// Goth Mommy, alive: the picture is laid on a fine mesh that bends (breathing, swaying, head tilt, hair, a waving
// hand, and springy chest physics), and her eyes and lips are redrawn on top for blinks, expressions and talking.

type Eyes = 'open' | 'closed' | 'happy' | 'half' | 'wink'
interface Face {
  eyes: Eyes
  mouth: MouthShape
  open: number
  blush: number
  brow: number
  tilt: number
}

const EXPRESSIONS: Record<Mood, Omit<Face, 'open' | 'mouth'> & { mouth?: MouthShape; open?: number }> = {
  idle: { eyes: 'open', blush: 0, brow: 0, tilt: 0 },
  speaking: { eyes: 'open', blush: 0.1, brow: 0, tilt: 0 },
  thinking: { eyes: 'half', blush: 0, brow: 0.3, tilt: 3.5 },
  proud: { eyes: 'happy', blush: 0.7, brow: 0.2, tilt: -2, mouth: 'a', open: 0.55 },
  happy: { eyes: 'happy', blush: 0.6, brow: 0.2, tilt: -1.5, mouth: 'a', open: 0.5 },
  gentle: { eyes: 'half', blush: 0.35, brow: 0, tilt: 2.5 },
  tease: { eyes: 'wink', blush: 0.45, brow: 0, tilt: -2.5 },
  surprised: { eyes: 'open', blush: 0.3, brow: 1, tilt: 1, mouth: 'o', open: 0.6 },
  sad: { eyes: 'half', blush: 0, brow: -0.4, tilt: 4 },
  pout: { eyes: 'half', blush: 0.5, brow: -0.3, tilt: 3 },
  blush: { eyes: 'happy', blush: 1, brow: 0.1, tilt: 2 },
  smug: { eyes: 'half', blush: 0.3, brow: 0.2, tilt: -3 },
  wink: { eyes: 'wink', blush: 0.5, brow: 0.1, tilt: -2.5 },
  love: { eyes: 'happy', blush: 1, brow: 0.3, tilt: -1.5, mouth: 'a', open: 0.45 },
  kiss: { eyes: 'closed', blush: 0.9, brow: 0.1, tilt: 2, mouth: 'o', open: 0.2 },
  sleepy: { eyes: 'half', blush: 0.1, brow: -0.1, tilt: 5 },
  excited: { eyes: 'happy', blush: 0.7, brow: 0.6, tilt: -1, mouth: 'a', open: 0.7 },
  stern: { eyes: 'half', blush: 0, brow: -0.5, tilt: 0 },
}

// ---------- drawing her eyes and lips (canvas 2D, in picture coordinates) ----------

function inFrame(ctx: CanvasRenderingContext2D, rig: Rig, f: Pt, draw: () => void) {
  ctx.save()
  ctx.translate(f.x, f.y)
  ctx.rotate((rig.angle * Math.PI) / 180)
  ctx.scale(rig.unit, rig.unit)
  draw()
  ctx.restore()
}

function drawEye(ctx: CanvasRenderingContext2D, rig: Rig, e: Feature, kind: Eyes, outer: 1 | -1) {
  if (kind === 'open') return
  const { w, h } = e
  inFrame(ctx, rig, e, () => {
    const ink = '#160c13'
    // cover the open eye with her skin and lidded eyeshadow
    ctx.save()
    ctx.filter = `blur(${1.2 * (1 / rig.unit) * 0.6}px)`
    if (kind === 'half') {
      ctx.beginPath()
      ctx.ellipse(0, -h * 0.42, w * 0.64, h * 0.8, 0, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = rig.skinShade
      ctx.fillRect(-w, -h * 2, w * 2, h * 1.95)
      const g = ctx.createLinearGradient(0, -h * 1.2, 0, 0)
      g.addColorStop(0, rig.lid)
      g.addColorStop(1, rig.skinShade)
      ctx.fillStyle = g
      ctx.fillRect(-w, -h * 2, w * 2, h * 1.95)
    } else {
      const g = ctx.createLinearGradient(0, -h * 1.1, 0, h * 0.6)
      g.addColorStop(0, rig.lid)
      g.addColorStop(0.55, rig.skinShade)
      g.addColorStop(1, rig.skinShade)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, -h * 0.28, w * 0.64, h * 0.98, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const a = -w * 0.52 * outer
    const b = w * 0.52 * outer
    if (kind === 'closed' || (kind === 'wink' && outer === 1)) {
      // a gently closed lid: a curve sagging down, thicker toward the outer corner
      ctx.lineWidth = h * 0.24
      ctx.beginPath()
      ctx.moveTo(a, -h * 0.05)
      ctx.quadraticCurveTo(0, h * 0.42, b, -h * 0.12)
      ctx.stroke()
      ctx.lineWidth = h * 0.13
      for (let i = 0; i < 3; i++) {
        const x = b - outer * i * w * 0.09
        ctx.beginPath()
        ctx.moveTo(x, -h * 0.08 + i * h * 0.06)
        ctx.lineTo(x + outer * w * 0.1, h * 0.16 + i * h * 0.05)
        ctx.stroke()
      }
    } else if (kind === 'happy' || kind === 'wink') {
      // ^ ^ smiling eyes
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
    } else if (kind === 'half') {
      // heavy, sultry lid across the middle of the eye
      ctx.lineWidth = h * 0.3
      ctx.beginPath()
      ctx.moveTo(a, h * 0.02)
      ctx.quadraticCurveTo(0, -h * 0.22, b, -h * 0.12)
      ctx.stroke()
      ctx.lineWidth = h * 0.14
      ctx.beginPath()
      ctx.moveTo(b, -h * 0.12)
      ctx.lineTo(b + outer * w * 0.16, -h * 0.34)
      ctx.stroke()
    }
  })
}

function drawMouth(ctx: CanvasRenderingContext2D, rig: Rig, m: Feature, shape: MouthShape, open: number) {
  if (open < 0.08 && shape !== 'o') return
  inFrame(ctx, rig, m, () => {
    const { w, h } = m
    // hide the painted lips
    ctx.save()
    ctx.filter = 'blur(1.6px)'
    ctx.fillStyle = rig.skin
    ctx.beginPath()
    ctx.ellipse(0, h * 0.06, w * 0.6, h * 0.78, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    const ww = shape === 'o' ? w * 0.34 : shape === 'e' ? w * 0.5 : w * 0.46
    const lift = shape === 'o' ? 0 : h * 0.28 // smiling corners sit higher than the middle
    const gap = h * (shape === 'a' ? 0.85 : shape === 'o' ? 0.8 : 0.5) * Math.max(open, shape === 'o' ? 0.45 : 0)
    const top = -h * 0.12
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
    if (shape !== 'o' && gap > h * 0.18) {
      ctx.fillStyle = '#f1e3e0'
      ctx.fillRect(-ww, top - h * 0.1, ww * 2, h * 0.22 + gap * 0.12)
    }
    ctx.fillStyle = '#8a2f43'
    ctx.beginPath()
    ctx.ellipse(0, top + gap * 1.05, ww * 0.55, gap * 0.42 + 1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // upper lip (glossy black) with a cupid's bow
    ctx.beginPath()
    ctx.moveTo(-ww * 1.08, cornerY)
    ctx.bezierCurveTo(-ww * 0.7, top - lipT * 0.9, -ww * 0.25, top - lipT * 1.25, 0, top - lipT * 0.85)
    ctx.bezierCurveTo(ww * 0.25, top - lipT * 1.25, ww * 0.7, top - lipT * 0.9, ww * 1.08, cornerY)
    ctx.bezierCurveTo(ww * 0.5, top + h * 0.05, -ww * 0.5, top + h * 0.05, -ww * 1.08, cornerY)
    ctx.closePath()
    ctx.fillStyle = '#0d0912'
    ctx.fill()

    // lower lip, with the mauve sheen of the original art
    const by = top + gap * 1.15
    ctx.beginPath()
    ctx.moveTo(-ww * 1.02, cornerY + h * 0.02)
    ctx.bezierCurveTo(-ww * 0.6, by - h * 0.02, ww * 0.6, by - h * 0.02, ww * 1.02, cornerY + h * 0.02)
    ctx.bezierCurveTo(ww * 0.7, by + lipB * 1.4, -ww * 0.7, by + lipB * 1.4, -ww * 1.02, cornerY + h * 0.02)
    ctx.closePath()
    const g = ctx.createLinearGradient(0, by, 0, by + lipB * 1.2)
    g.addColorStop(0, '#0f0a10')
    g.addColorStop(0.55, '#4a353a')
    g.addColorStop(1, '#22161b')
    ctx.fillStyle = g
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 205, 220, 0.35)'
    ctx.beginPath()
    ctx.ellipse(-ww * 0.15, by + lipB * 0.55, ww * 0.12, lipB * 0.16, 0, 0, Math.PI * 2)
    ctx.ellipse(ww * 0.22, by + lipB * 0.5, ww * 0.08, lipB * 0.13, 0, 0, Math.PI * 2)
    ctx.fill()
  })
}

function drawBlush(ctx: CanvasRenderingContext2D, rig: Rig, amount: number) {
  if (amount < 0.05) return
  for (const c of [rig.cheekL, rig.cheekR]) {
    inFrame(ctx, rig, c, () => {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 34)
      g.addColorStop(0, `rgba(238, 110, 140, ${0.42 * amount})`)
      g.addColorStop(1, 'rgba(238, 110, 140, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, 0, 34, 16, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = `rgba(214, 80, 110, ${0.55 * amount})`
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
}

// ---------- the WebGL mesh ----------

const VS = `attribute vec2 a_pos; attribute vec2 a_uv; uniform vec4 u_view; varying vec2 v_uv;
void main(){ vec2 p=(a_pos-u_view.xy)/u_view.zw; gl_Position=vec4(p.x*2.0-1.0, 1.0-p.y*2.0, 0.0, 1.0); v_uv=a_uv; }`
const FS = `precision mediump float; varying vec2 v_uv; uniform sampler2D u_base; uniform sampler2D u_face; uniform vec4 u_box; uniform vec2 u_size;
void main(){ vec4 c=texture2D(u_base,v_uv); vec2 q=(v_uv*u_size-u_box.xy)/u_box.zw;
 if(q.x>0.0&&q.y>0.0&&q.x<1.0&&q.y<1.0){ vec4 o=texture2D(u_face,q); c=o+c*(1.0-o.a); }
 gl_FragColor=c; }`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
  return s
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

interface Spring {
  x: number
  y: number
  vx: number
  vy: number
}
const spring = (): Spring => ({ x: 0, y: 0, vx: 0, vy: 0 })
function step(s: Spring, tx: number, ty: number, k: number, c: number, dt: number) {
  s.vx += (-k * (s.x - tx) - c * s.vx) * dt
  s.vy += (-k * (s.y - ty) - c * s.vy) * dt
  s.x += s.vx * dt
  s.y += s.vy * dt
}

export interface RigView {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Animated Goth Mommy. `view` picks the part of the picture to show (picture pixels); the canvas keeps that
 * aspect ratio and fills its container's width.
 */
export function MommyRig({ rig, view, className = '', label = 'Goth Mommy, your tutor' }: { rig: Rig; view?: RigView; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const v = view ?? { x: 0, y: 0, w: rig.w, h: rig.h }

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true })
    if (!gl) {
      setFailed(true)
      return
    }
    let raf = 0
    let alive = true
    let visible = true

    // program
    const prog = gl.createProgram()!
    try {
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS))
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS))
      gl.linkProgram(prog)
    } catch {
      setFailed(true)
      return
    }
    gl.useProgram(prog)

    // mesh
    const NX = 44
    const NY = Math.round((NX * rig.h) / rig.w)
    const rest = new Float32Array((NX + 1) * (NY + 1) * 2)
    const uv = new Float32Array(rest.length)
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const k = (j * (NX + 1) + i) * 2
        rest[k] = (i / NX) * rig.w
        rest[k + 1] = (j / NY) * rig.h
        uv[k] = i / NX
        uv[k + 1] = j / NY
      }
    const idx = new Uint16Array(NX * NY * 6)
    let n = 0
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i
        idx.set([a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1], n)
        n += 6
      }
    const pos = new Float32Array(rest)
    const posBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    const uvBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf)
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)
    const aUv = gl.getAttribLocation(prog, 'a_uv')
    gl.enableVertexAttribArray(aUv)
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0)
    const ib = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)

    // per-vertex weights, worked out once
    const N = rest.length / 2
    const wHead = new Float32Array(N)
    const wTorso = new Float32Array(N)
    const wChestL = new Float32Array(N)
    const wChestR = new Float32Array(N)
    const wHair = new Float32Array(N)
    const hairLag = new Float32Array(N)
    const wHand = new Float32Array(N)
    const wBrow = new Float32Array(N)
    const wSway = new Float32Array(N)
    const H = rig.head
    for (let q = 0; q < N; q++) {
      const x = rest[q * 2]
      const y = rest[q * 2 + 1]
      const dh = Math.hypot(x - H.center.x, y - H.center.y)
      wHead[q] = (1 - smooth(H.r * 0.9, H.r * 1.35, dh)) * (1 - smooth(H.pivot.y - 20, H.pivot.y + 40, y))
      wTorso[q] = smooth(rig.torsoTop, rig.torsoTop + 90, y) * (1 - smooth(rig.h * 0.8, rig.h, y))
      const ch = (c: Pt) => {
        const d = Math.hypot(x - c.x, (y - c.y) * 1.1) / rig.chest.radius
        return d >= 1 ? 0 : (1 - d * d) ** 2
      }
      wChestL[q] = ch(rig.chest.l)
      wChestR[q] = ch(rig.chest.r)
      for (const b of rig.hair) {
        if (x >= b.x0 - 30 && x <= b.x1 + 30 && y >= b.y0) {
          const inX = smooth(b.x0 - 30, b.x0 + 20, x) * (1 - smooth(b.x1 - 20, b.x1 + 30, x))
          const down = Math.min(1, (y - b.y0) / (b.y1 - b.y0))
          const w = inX * down ** 1.4
          if (w > wHair[q]) {
            wHair[q] = w
            hairLag[q] = b.lag
          }
        }
      }
      if (rig.hand) {
        const b = rig.hand.box
        wHand[q] =
          smooth(b.x0 - 25, b.x0 + 15, x) * (1 - smooth(b.x1 - 15, b.x1 + 25, x)) * smooth(b.y0 - 25, b.y0 + 10, y) * (1 - smooth(b.y1 - 30, b.y1 + 10, y))
      }
      if (rig.brow) {
        const d = Math.hypot(x - rig.brow.x, y - rig.brow.y) / rig.brow.r
        wBrow[q] = d >= 1 ? 0 : (1 - d * d) ** 2
      }
      wSway[q] = 1 - y / rig.h
    }

    // textures
    const tex = (unit: number) => {
      const t = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      return t
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    const baseTex = tex(0)
    const faceTex = tex(1)
    const fb = rig.faceBox
    const face = document.createElement('canvas')
    face.width = fb.x1 - fb.x0
    face.height = fb.y1 - fb.y0
    const fctx = face.getContext('2d')!
    gl.uniform1i(gl.getUniformLocation(prog, 'u_base'), 0)
    gl.uniform1i(gl.getUniformLocation(prog, 'u_face'), 1)
    gl.uniform4f(gl.getUniformLocation(prog, 'u_box'), fb.x0, fb.y0, face.width, face.height)
    gl.uniform2f(gl.getUniformLocation(prog, 'u_size'), rig.w, rig.h)
    gl.uniform4f(gl.getUniformLocation(prog, 'u_view'), v.x, v.y, v.w, v.h)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    let ready = false
    const img = new Image()
    img.onload = () => {
      if (!alive) return
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, baseTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      ready = true
    }
    img.onerror = () => setFailed(true)
    img.src = rig.src

    let faceKey = ''
    const drawFace = (f: Face) => {
      const key = `${f.eyes}|${f.mouth}|${Math.round(f.open * 6)}|${Math.round(f.blush * 5)}`
      if (key === faceKey) return
      faceKey = key
      fctx.clearRect(0, 0, face.width, face.height)
      fctx.save()
      fctx.translate(-fb.x0, -fb.y0)
      drawBlush(fctx, rig, f.blush)
      drawEye(fctx, rig, rig.eyeL, f.eyes === 'wink' ? 'open' : f.eyes, -1)
      drawEye(fctx, rig, rig.eyeR, f.eyes, 1)
      drawMouth(fctx, rig, rig.mouth, f.mouth, Math.round(f.open * 6) / 6)
      fctx.restore()
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, faceTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face)
    }

    // physics state
    const chestL = spring()
    const chestR = spring()
    const head = spring() // x = tilt degrees, y = nod pixels
    const hair = spring()
    const hand = spring()
    let blushNow = 0
    let browNow = 0
    let lastMood: Mood = 'idle'
    let moodAt = 0
    let nextBlink = performance.now() + 2500
    let blinkUntil = 0
    let lastOpen = 0
    let lastPokes = companionNow().pokes
    let wave = 0
    let last = performance.now()
    const rad = (rig.angle * Math.PI) / 180
    const up = { x: Math.sin(rad), y: -Math.cos(rad) } // "up" on her face
    const unit = rig.w / 1024

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!ready || !visible) return
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      const t = now / 1000
      const st = companionNow()
      const s = getSettings()
      const still = !s.animateMommy || matchMedia('(prefers-reduced-motion: reduce)').matches

      if (st.mood !== lastMood) {
        // a happy little bounce when she brightens up
        if ((st.mood === 'happy' || st.mood === 'proud' || st.mood === 'surprised') && !still) {
          chestL.vy -= 190 * unit
          chestR.vy -= 170 * unit
          head.vy -= 60 * unit
        }
        lastMood = st.mood
        moodAt = now
      }
      const mood: Mood = st.speaking ? (st.mood === 'idle' ? 'speaking' : st.mood) : now - moodAt > 6500 ? 'idle' : st.mood
      const ex = EXPRESSIONS[mood]
      const m = mouthNow(now)
      const talking = st.speaking

      // blinking
      if (now > nextBlink) {
        blinkUntil = now + 130
        nextBlink = now + 2200 + Math.random() * 4200
        if (Math.random() < 0.18) nextBlink = now + 260 // double blink
      }
      let eyes: Eyes = ex.eyes
      if (now < blinkUntil && (eyes === 'open' || eyes === 'half')) eyes = 'closed'
      if (mood === 'tease' && now - moodAt > 1600 && !talking) eyes = 'half'

      blushNow += (ex.blush - blushNow) * Math.min(1, dt * 3)
      browNow += (ex.brow - browNow) * Math.min(1, dt * 6)
      drawFace({
        eyes,
        mouth: talking ? m.shape : (ex.mouth ?? 'rest'),
        open: talking ? m.open : (ex.open ?? 0),
        blush: blushNow,
        brow: browNow,
        tilt: ex.tilt,
      })

      // pokes and talking nudges
      if (st.pokes !== lastPokes) {
        lastPokes = st.pokes
        if (!still) {
          chestL.vy += 340 * unit
          chestR.vy += 300 * unit
          chestL.vx -= 70 * unit
          chestR.vx += 60 * unit
          head.vx += 40
          wave = 1.6
        }
      }
      if (talking && m.open > 0.6 && lastOpen < 0.25 && !still) {
        chestL.vy += 40 * unit
        chestR.vy += 34 * unit
        head.vy += 18 * unit
      }
      lastOpen = m.open

      // motion targets
      const breath = still ? 0 : Math.sin((t * Math.PI * 2) / 4.2)
      const sway = still ? 0 : Math.sin(t / 1.9) * 2.4 * unit
      const idleTilt = still ? 0 : Math.sin(t / 2.7) * 1.4 + Math.sin(t / 1.3) * 0.4
      step(head, ex.tilt + idleTilt, talking && !still ? Math.sin(t * 7.5) * 1.2 * unit : 0, 60, 9, dt)
      // the chest follows the body with a lag: sway and breathing feed the springs
      step(chestL, sway * 0.6, -breath * 3 * unit, 95, 4.2, dt)
      step(chestR, sway * 0.6, -breath * 3 * unit, 88, 4.0, dt)
      step(hair, (head.x - ex.tilt) * 2.2 * unit + sway * 1.4, 0, 22, 3.2, dt)
      if (wave > 0) wave = Math.max(0, wave - dt)
      const waveTarget = wave > 0 ? Math.sin(wave * 9) * 7 : still ? 0 : Math.sin(t / 2.2) * 0.8
      step(hand, waveTarget, 0, 120, 10, dt)

      // bend the mesh
      const cosH = Math.cos((head.x * Math.PI) / 180)
      const sinH = Math.sin((head.x * Math.PI) / 180)
      const cosW = Math.cos((hand.x * Math.PI) / 180)
      const sinW = Math.sin((hand.x * Math.PI) / 180)
      const P = H.pivot
      const hp = rig.hand?.pivot
      for (let q = 0; q < N; q++) {
        const x = rest[q * 2]
        const y = rest[q * 2 + 1]
        let dx = sway * wSway[q]
        let dy = -breath * 2.2 * unit * wTorso[q]
        if (wHead[q] > 0) {
          const rx = x - P.x
          const ry = y - P.y
          dx += (P.x + rx * cosH - ry * sinH - x) * wHead[q]
          dy += (P.y + rx * sinH + ry * cosH - y + head.y) * wHead[q]
        }
        if (wHair[q] > 0) dx += hair.x * wHair[q] * hairLag[q] * 3
        if (wChestL[q] > 0) {
          dx += chestL.x * wChestL[q]
          dy += chestL.y * wChestL[q]
        }
        if (wChestR[q] > 0) {
          dx += chestR.x * wChestR[q]
          dy += chestR.y * wChestR[q]
        }
        if (hp && wHand[q] > 0) {
          const rx = x - hp.x
          const ry = y - hp.y
          dx += (hp.x + rx * cosW - ry * sinW - x) * wHand[q]
          dy += (hp.y + rx * sinW + ry * cosW - y) * wHand[q]
        }
        if (wBrow[q] > 0 && browNow !== 0) {
          dx += up.x * browNow * 7 * wBrow[q]
          dy += up.y * browNow * 7 * wBrow[q]
        }
        pos[q * 2] = x + dx
        pos[q * 2 + 1] = y + dy
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos)

      // draw
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cw = Math.round(canvas.clientWidth * dpr)
      const chh = Math.round(canvas.clientHeight * dpr)
      if (canvas.width !== cw || canvas.height !== chh) {
        canvas.width = cw
        canvas.height = chh
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0)
    }
    raf = requestAnimationFrame(frame)

    const io = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting)
    })
    io.observe(canvas)
    const vis = () => {
      if (!document.hidden) last = performance.now()
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      io.disconnect()
      document.removeEventListener('visibilitychange', vis)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [rig, v.x, v.y, v.w, v.h])

  const onPoke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = v.x + ((e.clientX - r.left) / r.width) * v.w
    const y = v.y + ((e.clientY - r.top) / r.height) * v.h
    const H = rig.head
    const where =
      Math.hypot(x - H.center.x, y - H.center.y) < H.r
        ? 'head'
        : rig.hand && x > rig.hand.box.x0 && x < rig.hand.box.x1 && y > rig.hand.box.y0 && y < rig.hand.box.y1
          ? 'hand'
          : 'body'
    sfx.pop()
    poke(where)
  }

  if (failed)
    return (
      <img
        className={`rig-fallback ${className}`}
        src={rig.src}
        alt={label}
        style={{ aspectRatio: `${v.w} / ${v.h}`, objectFit: 'cover', objectPosition: `${((v.x + v.w / 2) / rig.w) * 100}% ${((v.y + v.h / 2) / rig.h) * 100}%` }}
      />
    )
  return (
    <canvas
      ref={ref}
      className={`rig ${className}`}
      role="img"
      aria-label={label}
      style={{ aspectRatio: `${v.w} / ${v.h}` }}
      onPointerDown={onPoke}
      data-sfx-off
    />
  )
}
