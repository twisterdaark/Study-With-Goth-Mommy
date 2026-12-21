import { describe, expect, it } from 'vitest'
import { ART } from '../art'
import { bend, buildMesh, LIMITS, limitPose, polyDist, type Pose, restPose } from '../rigMesh'
import type { Rig } from '../rigs'

const rigs: [string, Rig][] = Object.entries(ART).flatMap(([id, a]) => [[`${id} close-up`, a.bust] as [string, Rig], ...(a.full ? [[`${id} full body`, a.full] as [string, Rig]] : [])])

/** The smallest and largest area change of any triangle of the mesh in a pose (1 = unchanged, <= 0 = folded). */
function areaRange(rig: Rig, p: Pose) {
  const m = buildMesh(rig)
  const out = new Float32Array(m.rest.length)
  bend(m, rig, limitPose(m, rig, p), out)
  let lo = Infinity
  let hi = 0
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]]
    const area = (P: Float32Array) => (P[b * 2] - P[a * 2]) * (P[c * 2 + 1] - P[a * 2 + 1]) - (P[c * 2] - P[a * 2]) * (P[b * 2 + 1] - P[a * 2 + 1])
    const r = area(out) / area(m.rest)
    lo = Math.min(lo, r)
    hi = Math.max(hi, r)
  }
  return { lo, hi }
}

// every motion at its limit, alone and together, both ways
const extremes = (rig: Rig): Pose[] => {
  const big = 1e3
  const poses: Pose[] = []
  for (const s of [-1, 1]) {
    poses.push({ ...restPose(), head: s * big, nod: s * big })
    poses.push({ ...restPose(), head: s * big, nod: -s * big })
    poses.push({ ...restPose(), hair: s * big, sway: s * big })
    poses.push({ ...restPose(), chestL: { x: 0, y: s * big }, chestR: { x: 0, y: s * big } })
    poses.push({ ...restPose(), chestL: { x: s * big, y: 0 }, chestR: { x: -s * big, y: 0 } })
    poses.push({ ...restPose(), hand: s * big })
    poses.push({ ...restPose(), hand: s * big, head: -s * big, breath: s * big })
    poses.push({ ...restPose(), hand: s * big, head: s * big, breath: -s * big })
    poses.push({ head: s * big, nod: s * big, hair: -s * big, sway: s * big, breath: s * big, chestL: { x: 0, y: big }, chestR: { x: 0, y: big }, hand: -s * big, brow: { x: 0, y: -LIMITS.brow } })
  }
  void rig
  return poses
}

describe('rig mesh', () => {
  it.each(rigs)('%s never folds or tears at the motion limits', (_, rig) => {
    for (const p of extremes(rig)) {
      const { lo, hi } = areaRange(rig, p)
      expect(lo, JSON.stringify(p)).toBeGreaterThan(0.05)
      expect(hi, JSON.stringify(p)).toBeLessThan(9)
    }
  })

  it.each(rigs)('%s: the hand moves as one piece, and only the hand and chest bounce where they should', (_, rig) => {
    const m = buildMesh(rig)
    for (let q = 0; q < m.n; q++) {
      const x = m.rest[q * 2]
      const y = m.rest[q * 2 + 1]
      if (rig.hand?.shape && polyDist(x, y, rig.hand.shape) < -2) {
        // inside the hand: fully waving, no chest, no hair, one head share for the whole hand
        expect(m.wHand[q]).toBe(1)
        expect(m.wChestL[q] + m.wChestR[q] + m.wHair[q]).toBe(0)
      }
      for (const p of rig.rigid ?? []) if (polyDist(x, y, p) < -2) expect(m.wChestL[q] + m.wChestR[q] + m.wHair[q]).toBe(0)
      // nothing on the head bounces with the chest
      if (Math.hypot(x - rig.head.center.x, y - rig.head.center.y) < rig.head.r * 0.9 && y < rig.head.pivot.y - 20) expect(m.wChestL[q] + m.wChestR[q]).toBe(0)
    }
    if (rig.hand?.shape) {
      const inside = [...Array(m.n).keys()].filter((q) => polyDist(m.rest[q * 2], m.rest[q * 2 + 1], rig.hand!.shape!) < -2)
      const heads = new Set(inside.map((q) => m.wHead[q].toFixed(4)))
      expect(heads.size).toBe(1)
    }
  })
})
