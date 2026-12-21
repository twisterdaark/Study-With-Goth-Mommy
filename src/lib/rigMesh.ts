// The mesh her picture is laid on, and how each part of it moves (src/components/MommyRig.tsx animates it).
// Every vertex gets weights once: how much it turns with her head, sways with her hair, bounces with her chest, waves
// with her hand and breathes with her torso. Each frame `bend` moves the vertices by those weights.
//
// The rules that keep the picture from smearing or tearing:
// - The waving hand is one rigid piece: everything inside its outline (`hand.shape`) moves together, the head never
//   pulls on it, and its own motion stops a few pixels outside the outline (so her face, jaw and earrings stay put).
//   Near her face the wave only rocks outward, away from her cheek, so the hand never squashes into it.
// - The chest bounces inside its own ellipses only, and never on her arms, sleeves, hands or the book (`rigid`), her
//   head or her necklace.
// - Hair sways only inside its boxes, fading out below them, and never on `rigid` parts or the hand.
// - Every motion is clamped to the limits in `LIMITS`, which the tests check can't fold the mesh on any picture.
import type { Box, Pt, Rig } from './rigs'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const near = { x: 0, y: 0 }
/** Signed distance from (x, y) to a polygon: negative inside, positive outside. The nearest point of its outline is
 *  left in `near`. */
export function polyDist(x: number, y: number, poly: Pt[]): number {
  let inside = false
  let best = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]
    const b = poly[i]
    if (b.y > y !== a.y > y && x < ((a.x - b.x) * (y - b.y)) / (a.y - b.y) + b.x) inside = !inside
    const ex = b.x - a.x
    const ey = b.y - a.y
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)))
    const d = Math.hypot(x - a.x - t * ex, y - a.y - t * ey)
    if (d < best) {
      best = d
      near.x = a.x + t * ex
      near.y = a.y + t * ey
    }
  }
  return inside ? -best : best
}

const boxPoly = (b: Box): Pt[] => [
  { x: b.x0, y: b.y0 },
  { x: b.x1, y: b.y0 },
  { x: b.x1, y: b.y1 },
  { x: b.x0, y: b.y1 },
]

/** The most each motion may reach (the springs are clamped to these; the tests bend every picture this far). */
export const LIMITS = {
  /** Head turn, degrees: her moods tip it up to 5 one way (8 in a sleepy yawn) and 3 the other, plus a little idle
   *  sway and the kick of a poke. */
  head: [-6, 10],
  /** Head nod, picture pixels times `Rig.unit` (a yawn lifts it 6, talking bobs it about 1). */
  nod: [-8, 3],
  /** Hair swing, as a fraction of `hairReach` (see RigMesh). */
  hair: 1,
  /** Chest bounce, as a fraction of the chest ellipse's height. */
  chest: 0.075,
  /** Hand wave away from her face, degrees (toward her face it only goes as far as its short feather allows: see
   *  `RigMesh.waveIn`). */
  waveOut: 4.5,
  /** A hand clear of her face waves both ways. */
  waveFree: 6,
  /** Brow lift, picture pixels. */
  brow: 8,
  /** Whole-body sway, picture pixels at the top of the picture. */
  sway: 4,
  /** Breathing, picture pixels. */
  breath: 3.5,
} as const

export interface RigMesh {
  nx: number
  ny: number
  n: number
  rest: Float32Array
  uv: Float32Array
  idx: Uint16Array
  wHead: Float32Array
  wTorso: Float32Array
  wChestL: Float32Array
  wChestR: Float32Array
  wHair: Float32Array
  wHand: Float32Array
  wBrow: Float32Array
  wSway: Float32Array
  /** Half the height of a chest ellipse (picture pixels): the chest bounce is measured in it. */
  chestSize: number
  /** How far the hair may swing at the most (picture pixels). */
  hairReach: number
  /** +1 or -1: the sign of a hand turn that moves her fingertips away from her face. 0: the hand is clear of her face
   *  and may wave both ways. */
  waveAway: number
  /** How far the hand may turn away from her face (or either way, when clear of it) and toward it, degrees. */
  waveOut: number
  waveIn: number
}

/** Size of things on this picture compared with the close-ups (feathers and reaches scale with it). */
const scaleOf = (rig: Rig) => Math.max(0.5, Math.min(1, rig.unit))

/** The chest ellipses' radii. */
export const chestRadii = (rig: Rig) => ({ rx: rig.chest.rx ?? rig.chest.radius, ry: rig.chest.ry ?? rig.chest.radius / 1.1 })

/** Builds the mesh of a picture and works out every vertex's weights. `cell` is the mesh spacing in picture pixels. */
export function buildMesh(rig: Rig, cell = 8): RigMesh {
  const nx = Math.round(rig.w / cell)
  const ny = Math.round(rig.h / cell)
  const n = (nx + 1) * (ny + 1)
  const rest = new Float32Array(n * 2)
  const uv = new Float32Array(n * 2)
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const k = (j * (nx + 1) + i) * 2
      rest[k] = (i / nx) * rig.w
      rest[k + 1] = (j / ny) * rig.h
      uv[k] = i / nx
      uv[k + 1] = j / ny
    }
  const idx = new Uint16Array(nx * ny * 6)
  let m = 0
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      idx.set([a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1], m)
      m += 6
    }

  const u = scaleOf(rig)
  const H = rig.head
  const hand = rig.hand
  const handShape = hand ? (hand.shape ?? boxPoly(hand.box)) : null
  const rigid = rig.rigid ?? []
  const { rx, ry } = chestRadii(rig)
  const pend = rig.look.pendant
  const headCircle = (x: number, y: number) =>
    (1 - smooth(H.r * 0.9, H.r * 1.35, Math.hypot(x - H.center.x, y - H.center.y))) * (1 - smooth(H.pivot.y - 20, H.pivot.y + 40, y))

  // the hand near her face follows half her head's turn (as one piece), so the two never pull far apart
  let follow = 0
  let waveAway = 0
  if (hand && handShape) {
    const near = Math.max(...handShape.map((p) => headCircle(p.x, p.y)))
    follow = hand.follow ?? (near > 0.3 ? 0.5 : 0)
    if (near > 0.3) {
      // a turn of +1 degree moves the fingertips (the far end of the hand from its pivot) along (-ry, rx)
      const tip = handShape.reduce((a, p) => (Math.hypot(p.x - hand.pivot.x, p.y - hand.pivot.y) > Math.hypot(a.x - hand.pivot.x, a.y - hand.pivot.y) ? p : a))
      const mx = -(tip.y - hand.pivot.y)
      const my = tip.x - hand.pivot.x
      waveAway = mx * (H.center.x - tip.x) + my * (H.center.y - tip.y) > 0 ? -1 : 1
    }
  }
  // The wave's reach: the far end of the hand moves tip * angle. Where the hand moves toward something, the strip
  // outside its outline must be about twice that wide or the mesh folds; so it's long where the hand swings into hair
  // or the background, and short (`feather`) on her face's side, where the wave hardly goes.
  const tipDist = hand && handShape ? Math.max(...handShape.map((p) => Math.hypot(p.x - hand.pivot.x, p.y - hand.pivot.y))) : 0
  const waveOut = hand?.wave ?? (waveAway === 0 ? LIMITS.waveFree : LIMITS.waveOut)
  const featherShort = (hand?.feather ?? 10) * u
  const featherLong = Math.max(featherShort, 2.2 * tipDist * ((waveOut * Math.PI) / 180))
  const waveIn = waveAway === 0 ? waveOut : Math.min(waveOut, ((featherShort / (2.2 * Math.max(1, tipDist))) * 180) / Math.PI)
  const handGap = (hand?.gap ?? 14) * u

  const wHead = new Float32Array(n)
  const wTorso = new Float32Array(n)
  const wChestL = new Float32Array(n)
  const wChestR = new Float32Array(n)
  const wHair = new Float32Array(n)
  const wHand = new Float32Array(n)
  const wBrow = new Float32Array(n)
  const wSway = new Float32Array(n)
  const hairLag = Math.max(1, ...rig.hair.map((b) => b.lag))
  const torsoAt = (y: number) => smooth(rig.torsoTop, rig.torsoTop + 90, y) * (1 - smooth(rig.h * 0.8, rig.h, y))
  // the hand breathes and sways as one piece: by her face it stays with her face (no breathing), elsewhere with her
  // wrist; the forearm eases between the two
  const torsoHand = hand && follow === 0 ? torsoAt(hand.pivot.y) : 0
  const swayHand = hand ? 1 - hand.pivot.y / rig.h : 0

  for (let q = 0; q < n; q++) {
    const x = rest[q * 2]
    const y = rest[q * 2 + 1]
    // the hand: rigid inside its outline
    const dHand = handShape ? polyDist(x, y, handShape) : Infinity
    let feather = featherLong
    if (hand && waveAway !== 0 && dHand > 0) {
      // which way the hand swings here when it waves away from her face, against which side of the hand this is
      const mx = -(y - hand.pivot.y) * waveAway
      const my = (x - hand.pivot.x) * waveAway
      const cos = (mx * (x - near.x) + my * (y - near.y)) / (Math.hypot(mx, my) * Math.hypot(x - near.x, y - near.y) || 1)
      feather = featherShort + (featherLong - featherShort) * smooth(-0.2, 0.4, cos)
    }
    const inHand = 1 - smooth(0, feather, dHand)
    const nearHand = 1 - smooth(0, 40 * u, dHand)
    wHand[q] = hand ? inHand : 0
    // rigid parts (arms, sleeves, the book): no chest bounce, no hair sway
    let keep = 0
    for (const p of rigid) keep = Math.max(keep, 1 - smooth(0, 40 * u, polyDist(x, y, p)))
    const free = (1 - keep) * (1 - nearHand)

    // the head: the head circle above her neck; the hand takes `follow` of it, with a short step to her face and a
    // long one down her forearm
    const head = headCircle(x, y)
    const arm = handShape ? 1 - smooth(0, 90 * u, dHand) : 0
    const shared = follow * arm
    wHead[q] = handShape ? shared + Math.max(0, head - shared) * smooth(0, handGap, dHand) : head

    // breathing lifts what's below her shoulders
    wTorso[q] = torsoAt(y) * (1 - arm) + torsoHand * arm
    wSway[q] = (1 - y / rig.h) * (1 - arm) + swayHand * arm

    // the chest: a soft dome in each ellipse, flat in the middle, nothing on the head, the necklace or rigid parts
    const notHead = 1 - head
    const notPendant = smooth(pend.r * 1.5, pend.r * 3.5, Math.hypot(x - pend.x, y - pend.y))
    const dome = (c: Pt) => 1 - smooth(0.3, 1, Math.hypot((x - c.x) / rx, (y - c.y) / ry))
    wChestL[q] = dome(rig.chest.l) * free * notHead * notPendant
    wChestR[q] = dome(rig.chest.r) * free * notHead * notPendant

    // hair: inside its boxes, swinging more toward the ends, fading out below them
    let hw = 0
    for (const b of rig.hair) {
      if (x < b.x0 - 30 || x > b.x1 + 30 || y < b.y0) continue
      const inX = smooth(b.x0 - 30, b.x0 + 20, x) * (1 - smooth(b.x1 - 20, b.x1 + 30, x))
      const down = Math.min(1, (y - b.y0) / (b.y1 - b.y0)) ** 1.4
      const fade = b.fade ?? 60 * u
      const below = b.y1 >= rig.h - 1 ? 1 : 1 - smooth(b.y1, b.y1 + fade, y)
      hw = Math.max(hw, inX * down * below * (b.lag / hairLag))
    }
    wHair[q] = hw * free

    if (rig.brow) {
      const d = Math.hypot(x - rig.brow.x, y - rig.brow.y) / rig.brow.r
      wBrow[q] = d >= 1 ? 0 : (1 - d * d) ** 2
    }
  }
  return {
    nx,
    ny,
    n,
    rest,
    uv,
    idx,
    wHead,
    wTorso,
    wChestL,
    wChestR,
    wHair,
    wHand,
    wBrow,
    wSway,
    chestSize: ry,
    hairReach: 14 * u * hairLag,
    waveAway,
    waveOut,
    waveIn,
  }
}

/** Where every part is right now. Angles in degrees, everything else in picture pixels. */
export interface Pose {
  sway: number
  breath: number
  head: number
  nod: number
  hair: number
  chestL: Pt
  chestR: Pt
  hand: number
  brow: Pt
}

export const restPose = (): Pose => ({ sway: 0, breath: 0, head: 0, nod: 0, hair: 0, chestL: { x: 0, y: 0 }, chestR: { x: 0, y: 0 }, hand: 0, brow: { x: 0, y: 0 } })

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const clampVec = (p: Pt, max: number) => {
  const l = Math.hypot(p.x, p.y)
  return l > max ? { x: (p.x / l) * max, y: (p.y / l) * max } : p
}

/** Holds a pose inside `LIMITS` for this mesh. */
export function limitPose(mesh: RigMesh, rig: Rig, p: Pose): Pose {
  const c = LIMITS.chest * mesh.chestSize
  const out = mesh.waveAway >= 0 ? [-mesh.waveIn, mesh.waveOut] : [-mesh.waveOut, mesh.waveIn]
  return {
    sway: clamp(p.sway, -LIMITS.sway, LIMITS.sway),
    breath: clamp(p.breath, -LIMITS.breath, LIMITS.breath),
    head: clamp(p.head, LIMITS.head[0], LIMITS.head[1]),
    nod: clamp(p.nod, LIMITS.nod[0] * rig.unit, LIMITS.nod[1] * rig.unit),
    hair: clamp(p.hair, -mesh.hairReach * LIMITS.hair, mesh.hairReach * LIMITS.hair),
    chestL: clampVec(p.chestL, c),
    chestR: clampVec(p.chestR, c),
    hand: clamp(p.hand, out[0], out[1]),
    brow: clampVec(p.brow, LIMITS.brow),
  }
}

/** Moves the mesh into a pose (already limited), writing vertex positions into `out`. */
export function bend(mesh: RigMesh, rig: Rig, p: Pose, out: Float32Array) {
  const { rest, wHead, wTorso, wChestL, wChestR, wHair, wHand, wBrow, wSway } = mesh
  const cosH = Math.cos((p.head * Math.PI) / 180)
  const sinH = Math.sin((p.head * Math.PI) / 180)
  const cosW = Math.cos((p.hand * Math.PI) / 180)
  const sinW = Math.sin((p.hand * Math.PI) / 180)
  const P = rig.head.pivot
  const hp = rig.hand?.pivot
  for (let q = 0; q < mesh.n; q++) {
    const x = rest[q * 2]
    const y = rest[q * 2 + 1]
    let dx = p.sway * wSway[q]
    let dy = -p.breath * wTorso[q]
    const h = wHead[q]
    if (h > 0) {
      const rx = x - P.x
      const ry = y - P.y
      dx += (P.x + rx * cosH - ry * sinH - x) * h
      dy += (P.y + rx * sinH + ry * cosH - y + p.nod) * h
    }
    const hw = wHair[q]
    if (hw > 0) dx += p.hair * hw
    const cl = wChestL[q]
    if (cl > 0) {
      dx += p.chestL.x * cl
      dy += p.chestL.y * cl
    }
    const cr = wChestR[q]
    if (cr > 0) {
      dx += p.chestR.x * cr
      dy += p.chestR.y * cr
    }
    const w = wHand[q]
    if (hp && w > 0) {
      const rx = x - hp.x
      const ry = y - hp.y
      dx += (hp.x + rx * cosW - ry * sinW - x) * w
      dy += (hp.y + rx * sinW + ry * cosW - y) * w
    }
    const b = wBrow[q]
    if (b > 0) {
      dx += p.brow.x * b
      dy += p.brow.y * b
    }
    out[q * 2] = x + dx
    out[q * 2 + 1] = y + dy
  }
}
