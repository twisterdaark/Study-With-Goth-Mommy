import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { drawFace, EXPRESSIONS, type Expression, type Eyes, type Face, faceKey, type Lips } from '../lib/face'
import { type Framing, rigOf } from '../lib/art'
import { drawAccessories, type Look, lookOf, mixPalette, type Palette, paletteOf, rgb, useLook, wornOn } from '../lib/looks'
import { useWorn } from '../lib/rewards'
import type { Pt, Rig } from '../lib/rigs'
import { getSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { companionNow, type Mood, type MouthShape, mouthNow, poke, setMood } from '../lib/voice'

// Goth Mommy, alive: the picture is laid on a fine mesh that bends (breathing, swaying, head tilt, hair, a waving
// hand, and springy chest physics), and her eyes and lips are redrawn on top for blinks, expressions and talking.

// The look (hair, skin, outfit colours and accessories) comes from the tutor you picked (src/lib/looks.ts); the face
// drawings (src/lib/face.ts) follow her mood.

// ---------- the WebGL mesh ----------

const VS = `attribute vec2 a_pos; attribute vec2 a_uv; uniform vec4 u_view; varying vec2 v_uv;
void main(){ vec2 p=(a_pos-u_view.xy)/u_view.zw; gl_Position=vec4(p.x*2.0-1.0, 1.0-p.y*2.0, 0.0, 1.0); v_uv=a_uv; }`
// Recolours her by region masks (hair, skin, outfit, lace, lips, eyes, jewellery, and fabric over her neckline), each
// region mapped through a colour ramp by how light the original picture is there, so shading and line art survive.
// Then the face drawings and the look's accessories go on top. u_gain lets two looks cross-fade (drawn twice, added).
const FS = `precision mediump float; varying vec2 v_uv;
uniform sampler2D u_base; uniform sampler2D u_face; uniform sampler2D u_mask; uniform sampler2D u_acc;
uniform vec4 u_box; uniform vec4 u_accBox; uniform vec2 u_size; uniform float u_gain; uniform float u_on;
uniform vec3 u_h[12]; uniform vec4 u_hr; uniform vec4 u_split; uniform vec3 u_skin;
uniform vec3 u_c[15]; uniform vec3 u_metal[3]; uniform vec4 u_br; uniform vec4 u_lr; uniform vec4 u_on1; uniform vec4 u_on2;
vec3 ramp(float t, vec3 a, vec3 b, vec3 c){ return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0); }
float nrm(float l, vec4 r){ return pow(clamp((l - r.x) / (r.y - r.x), 0.0, 1.0), r.z); }
void main(){
 vec4 c = texture2D(u_base, v_uv);
 if (u_on > 0.5 && c.a > 0.004) {
  vec3 col = c.rgb / c.a;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 m1 = texture2D(u_mask, vec2(v_uv.x / 3.0, v_uv.y)).rgb;
  vec3 m2 = texture2D(u_mask, vec2((v_uv.x + 1.0) / 3.0, v_uv.y)).rgb;
  vec3 m3 = texture2D(u_mask, vec2((v_uv.x + 2.0) / 3.0, v_uv.y)).rgb;
  float guard = smoothstep(0.3, 0.9, c.a);
  vec3 o = mix(col, col * u_skin, m1.g);
  float pur = clamp((col.b - col.g - 0.05) * 6.0, 0.0, 1.0);
  float th = nrm(l, u_hr);
  float ts = clamp((l - 0.05) / 0.3, 0.0, 1.0);
  vec3 ha = mix(ramp(th, u_h[0], u_h[1], u_h[2]), ramp(ts, u_h[3], u_h[4], u_h[5]), pur);
  vec3 hb = mix(ramp(th, u_h[6], u_h[7], u_h[8]), ramp(ts, u_h[9], u_h[10], u_h[11]), pur);
  float side = u_hr.w * smoothstep(-u_split.w, u_split.w, dot(v_uv * u_size, u_split.xy) - u_split.z);
  o = mix(o, mix(ha, hb, side), m1.r * guard * u_on1.x);
  o = mix(o, ramp(nrm(l, u_br), u_c[0], u_c[1], u_c[2]), m1.b * guard * u_on1.y);
  o = mix(o, ramp(nrm(l, u_lr), u_c[3], u_c[4], u_c[5]), m2.r * guard * u_on1.z);
  o = mix(o, ramp(m3.b, u_c[6], u_c[7], u_c[8]), m3.g * u_on1.w);
  o = mix(o, ramp(clamp(l / 0.3, 0.0, 1.0), u_c[9], u_c[10], u_c[11]), m2.g * u_on2.x);
  float iris = clamp((col.b - col.g - 0.06) * 8.0, 0.0, 1.0);
  o = mix(o, ramp(clamp((l - 0.05) / 0.65, 0.0, 1.0), u_c[12], u_c[13], u_c[14]), m2.b * iris * u_on2.y);
  o = mix(o, ramp(clamp((l - 0.2) / 0.5, 0.0, 1.0), u_metal[0], u_metal[1], u_metal[2]), m3.r * u_on2.z);
  c = vec4(o * c.a, c.a);
 }
 vec2 p = v_uv * u_size;
 vec2 q = (p - u_box.xy) / u_box.zw;
 if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) { vec4 f = texture2D(u_face, q); c = f + c * (1.0 - f.a); }
 vec2 r = (p - u_accBox.xy) / u_accBox.zw;
 if (r.x > 0.0 && r.y > 0.0 && r.x < 1.0 && r.y < 1.0) { vec4 a = texture2D(u_acc, r); c = a + c * (1.0 - a.a); }
 gl_FragColor = c * u_gain;
}`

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

// ---------- looks as shader uniforms ----------

interface LookGL {
  on: number
  h: Float32Array
  hr: number[]
  split: number[]
  skin: number[]
  c: Float32Array
  metal: Float32Array
  br: number[]
  lr: number[]
  on1: number[]
  on2: number[]
}
const flat = (hexes: (string | undefined)[], n: number) => {
  const out = new Float32Array(n * 3)
  hexes.forEach((h, i) => h && out.set(rgb(h), i * 3))
  return out
}
function packLook(look: Look, rig: Rig): LookGL {
  const h = look.hair
  const h2 = look.hair2 ?? h
  const [a, b] = rig.look.split
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len } // points to the right of a→b
  const none = ['#000000', '#000000', '#000000']
  return {
    on: look.recolor ? 1 : 0,
    h: flat([...(h?.ramp ?? none), ...(h?.streak ?? none), ...(h2?.ramp ?? none), ...(h2?.streak ?? none)], 12),
    hr: [h?.range[0] ?? 0, h?.range[1] ?? 1, h?.range[2] ?? 1, look.hair2 ? 1 : 0],
    split: [n.x, n.y, n.x * a.x + n.y * a.y, 6],
    skin: look.skin ? rgb(look.skin) : [1, 1, 1],
    c: flat([...(look.body?.ramp ?? none), ...(look.lace?.ramp ?? none), ...(look.cover ?? none), ...(look.lips ?? none), ...(look.iris ?? none)], 15),
    metal: flat(look.metal ?? none, 3),
    br: [...(look.body?.range ?? [0, 1, 1]), 0],
    lr: [...(look.lace?.range ?? [0, 1, 1]), 0],
    on1: [h ? 1 : 0, look.body ? 1 : 0, look.lace ? 1 : 0, look.cover ? 1 : 0],
    on2: [look.lips ? 1 : 0, look.iris ? 1 : 0, look.metal ? 1 : 0, 0],
  }
}

/** The part of the picture accessories are drawn in. */
const accBox = (rig: Rig) => ({ x0: rig.faceBox.x0, y0: 0, x1: rig.faceBox.x1, y1: Math.round(rig.look.pendant.y + rig.look.pendant.r * 2.4) })

// Test hooks (dev builds only): set her mood, force a mouth shape, stop blinking, freeze time.
const debug = { mouth: null as { shape: MouthShape; open: number } | null, noBlink: false, t: null as number | null, pause: false }
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__rig = { setMood, debug }

const SLEEPY_YAWN_MS = 7000
const IDLE_YAWN_MS = 45000

export interface RigView {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Animated tutor. `view` picks the part of the picture to show (picture pixels); the canvas keeps that aspect ratio
 * and fills its container's width. She wears the look of the tutor picked in Settings unless `look` is given, and
 * follows the companion's mood unless `mood` is given (then she ignores talking and taps, like a portrait).
 */
/**
 * Her animated picture. `rig` is 'bust' (close-up) or 'full' (full body) to show the tutor you picked in her own
 * drawing (or the drawing of `look`, when given), or a specific rig.
 */
export function MommyRig(props: { rig: Rig | Framing; view?: RigView; className?: string; label?: string; look?: Look; mood?: Mood }) {
  const current = useLook()
  const r = typeof props.rig === 'string' ? rigOf((props.look ?? current).art, props.rig) : props.rig
  return <RigCanvas key={r.src} {...props} rig={r} />
}

function RigCanvas({
  rig,
  view,
  className = '',
  label = 'Your tutor',
  look,
  mood: fixedMood,
}: {
  rig: Rig
  view?: RigView
  className?: string
  label?: string
  look?: Look
  mood?: Mood
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const v = view ?? { x: 0, y: 0, w: rig.w, h: rig.h }
  // read live inside the draw loop, so changing them doesn't rebuild the WebGL scene
  const lookRef = useRef(look)
  const moodRef = useRef(fixedMood)
  // the rewards you asked her to wear (drawn with her accessories)
  const worn = useWorn()
  const wornRef = useRef(worn)
  useLayoutEffect(() => {
    lookRef.current = look
    moodRef.current = fixedMood
    wornRef.current = worn
  }, [look, fixedMood, worn])
  const patRef = useRef(0)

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
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
    } catch {
      setFailed(true)
      return
    }
    gl.useProgram(prog)
    const U = (name: string) => gl.getUniformLocation(prog, name)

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

    // textures: 0 picture, 1 face drawings, 2 region masks, 3 accessories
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
    const blank = new Uint8Array(4)
    const baseTex = tex(0)
    const faceTex = tex(1)
    const maskTex = tex(2)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3))
    const fb = rig.faceBox
    const face = document.createElement('canvas')
    face.width = fb.x1 - fb.x0
    face.height = fb.y1 - fb.y0
    const fctx = face.getContext('2d')!
    const AB = accBox(rig)
    gl.uniform1i(U('u_base'), 0)
    gl.uniform1i(U('u_face'), 1)
    gl.uniform1i(U('u_mask'), 2)
    gl.uniform1i(U('u_acc'), 3)
    gl.uniform4f(U('u_box'), fb.x0, fb.y0, face.width, face.height)
    gl.uniform4f(U('u_accBox'), AB.x0, AB.y0, AB.x1 - AB.x0, AB.y1 - AB.y0)
    gl.uniform2f(U('u_size'), rig.w, rig.h)
    gl.uniform4f(U('u_view'), v.x, v.y, v.w, v.h)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

    let ready = false
    let masked = false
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
    const mimg = new Image()
    mimg.onload = () => {
      if (!alive) return
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, maskTex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, mimg)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL)
      masked = true
    }
    if (rig.mask) mimg.src = rig.mask

    // each look's accessories (and what she's wearing for you), drawn into their own texture; redrawn when that changes
    const accTex = new Map<string, WebGLTexture>()
    const accFor = (lk: Look) => {
      const key = `${lk.id}|${wornRef.current.join(',')}`
      let t = accTex.get(key)
      if (t) return t
      for (const [k, old] of accTex) {
        if (k.startsWith(`${lk.id}|`)) {
          gl.deleteTexture(old)
          accTex.delete(k)
        }
      }
      t = tex(3)
      if (lk.extras.length || wornOn(lk, wornRef.current).length) {
        const c = document.createElement('canvas')
        c.width = AB.x1 - AB.x0
        c.height = AB.y1 - AB.y0
        drawAccessories(c.getContext('2d')!, rig, lk, AB, wornRef.current)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blank)
      accTex.set(key, t)
      return t
    }
    const packed = new Map<string, LookGL>()
    const lookGL = (lk: Look) => {
      let p = packed.get(lk.id)
      if (!p) packed.set(lk.id, (p = packLook(lk, rig)))
      return p
    }
    const uOn = U('u_on')
    const uGain = U('u_gain')
    const uH = U('u_h')
    const uHr = U('u_hr')
    const uSplit = U('u_split')
    const uSkin = U('u_skin')
    const uC = U('u_c')
    const uMetal = U('u_metal')
    const uBr = U('u_br')
    const uLr = U('u_lr')
    const uOn1 = U('u_on1')
    const uOn2 = U('u_on2')
    const bindLook = (lk: Look, gain: number) => {
      const p = lookGL(lk)
      gl.uniform1f(uOn, masked ? p.on : 0)
      gl.uniform1f(uGain, gain)
      gl.uniform3fv(uH, p.h)
      gl.uniform4fv(uHr, p.hr)
      gl.uniform4fv(uSplit, p.split)
      gl.uniform3fv(uSkin, p.skin)
      gl.uniform3fv(uC, p.c)
      gl.uniform3fv(uMetal, p.metal)
      gl.uniform4fv(uBr, p.br)
      gl.uniform4fv(uLr, p.lr)
      gl.uniform4fv(uOn1, p.on1)
      gl.uniform4fv(uOn2, p.on2)
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, accFor(lk))
    }

    // which look she wears, and the cross-fade when it changes
    let cur: Look = lookRef.current ?? lookOf()
    let prev: Look = cur
    let fadeAt = -1e9
    const FADE_MS = 450
    const palettes = new Map<string, Palette>()
    const palOf = (lk: Look) => {
      let p = palettes.get(lk.id)
      if (!p) palettes.set(lk.id, (p = paletteOf(rig, lk)))
      return p
    }

    let faceK = ''
    const paintFace = (f: Face, pal: Palette, palKey: string) => {
      const key = faceKey(f, palKey)
      if (key === faceK) return
      faceK = key
      drawFace(fctx, rig, f, pal)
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
    let lastActive = performance.now()
    let yawnAt = -1e9
    let nextYawn = 0
    const YAWN_MS = 2600
    let wave = 0
    let last = performance.now()
    const rad = (rig.angle * Math.PI) / 180
    const up = { x: Math.sin(rad), y: -Math.cos(rad) } // "up" on her face
    const unit = rig.w / 1024

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (!ready || !visible || debug.pause) return
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      const t = now / 1000
      const st = companionNow()
      const s = getSettings()
      const still = !s.animateMommy || matchMedia('(prefers-reduced-motion: reduce)').matches
      const fixed = moodRef.current

      // her look: a quick cross-fade whenever it changes
      const want = lookRef.current ?? lookOf(s)
      if (want.id !== cur.id) {
        prev = now - fadeAt < FADE_MS ? prev : cur
        cur = want
        fadeAt = now
      }
      const fade = Math.min(1, (now - fadeAt) / FADE_MS)

      const moodIn: Mood = fixed ?? st.mood
      if (moodIn !== lastMood) {
        // a happy little bounce when she brightens up
        if ((moodIn === 'happy' || moodIn === 'proud' || moodIn === 'surprised' || moodIn === 'excited' || moodIn === 'love') && !still) {
          chestL.vy -= 190 * unit
          chestR.vy -= 170 * unit
          head.vy -= 60 * unit
        }
        lastMood = moodIn
        moodAt = now
        lastActive = now
        nextYawn = now + 2500
      }
      const m = debug.mouth ?? mouthNow(now)
      const talking = !fixed && (st.speaking || !!debug.mouth)
      if (talking) lastActive = now
      const mood: Mood = fixed ?? (talking ? (st.mood === 'idle' ? 'speaking' : st.mood) : now - moodAt > 6500 ? 'idle' : st.mood)
      let ex: Expression = EXPRESSIONS[mood]
      // a pat on the head makes her blush
      if (now < patRef.current && !talking) ex = EXPRESSIONS.blush
      // yawns: now and then when sleepy, or after a long quiet spell
      if (!talking && !still) {
        if (mood === 'sleepy' && now > nextYawn) {
          yawnAt = now
          nextYawn = now + SLEEPY_YAWN_MS
        }
        if (!fixed && mood === 'idle' && now - lastActive > IDLE_YAWN_MS) {
          yawnAt = now
          lastActive = now
        }
      }
      const yawn = now - yawnAt < YAWN_MS && !talking ? Math.sin(((now - yawnAt) / YAWN_MS) * Math.PI) : 0
      const ft = debug.t ?? (now - moodAt) / 1000

      // blinking
      if (now > nextBlink) {
        blinkUntil = now + 130
        nextBlink = now + 2200 + Math.random() * 4200
        if (Math.random() < 0.18) nextBlink = now + 260 // double blink
      }
      let eyes: Eyes = ex.eyes
      const blinks = eyes === 'open' || eyes === 'half' || eyes === 'smug' || eyes === 'stern' || eyes === 'sparkle' || eyes === 'heart'
      if (now < blinkUntil && blinks && !debug.noBlink) eyes = 'closed'
      if (mood === 'tease' && now - moodAt > 1600 && !talking && !fixed) eyes = 'half'
      let mouth: Lips = talking ? m.shape : (ex.mouth ?? 'rest')
      let open = talking ? m.open : (ex.open ?? 0)
      if (yawn > 0.05) {
        eyes = 'closed'
        mouth = 'yawn'
        open = yawn
      }

      blushNow += (ex.blush - blushNow) * Math.min(1, dt * 3)
      browNow += (ex.brow - browNow) * Math.min(1, dt * 6)
      const pal = fade < 1 ? mixPalette(palOf(prev), palOf(cur), fade) : palOf(cur)
      paintFace(
        { eyes, mouth, open: Math.round(open * 6) / 6, blush: blushNow, fx: ex.fx ?? [], t: ft },
        pal,
        fade < 1 ? `${prev.id}>${cur.id}${Math.round(fade * 8)}` : cur.id,
      )

      // pokes and talking nudges
      if (st.pokes !== lastPokes) {
        lastPokes = st.pokes
        lastActive = now
        if (!still && !fixed) {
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
      const tilt = ex.tilt + yawn * 3
      step(head, tilt + idleTilt, (talking && !still ? Math.sin(t * 7.5) * 1.2 * unit : 0) - yawn * 6 * unit, 60, 9, dt)
      // the chest follows the body with a lag: sway and breathing feed the springs
      step(chestL, sway * 0.6, -breath * 3 * unit, 95, 4.2, dt)
      step(chestR, sway * 0.6, -breath * 3 * unit, 88, 4.0, dt)
      step(hair, (head.x - tilt) * 2.2 * unit + sway * 1.4, 0, 22, 3.2, dt)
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

      // draw: once, or twice added together while one look fades into the next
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
      if (fade < 1) {
        bindLook(prev, 1 - fade)
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0)
      }
      bindLook(cur, fade < 1 ? fade : 1)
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
      // Free the GPU context only once the canvas is really gone: React's development double-run reuses it.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    }
  }, [rig, v.x, v.y, v.w, v.h])

  const portrait = fixedMood !== undefined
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
    // a pat on the top of her head (above her eyes) makes her blush
    if (where === 'head' && y < rig.look.c.y) patRef.current = performance.now() + 2200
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
      style={{ aspectRatio: `${v.w} / ${v.h}`, ...(portrait ? { pointerEvents: 'none' } : {}) }}
      onPointerDown={portrait ? undefined : onPoke}
      data-sfx-off
    />
  )
}
