// Where things are on each Goth Mommy picture, for the animation rig (image pixel coordinates).
import bustSrc from '../assets/art/mommy-bust-cut.webp'
import fullSrc from '../assets/art/mommy-full-cut.webp'

export interface Pt {
  x: number
  y: number
}
export interface Feature extends Pt {
  /** Width and height of the eye opening or the lips, before scaling by `unit`. */
  w: number
  h: number
}
export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface Rig {
  src: string
  w: number
  h: number
  /** Face tilt in degrees (negative = tipped toward her left shoulder, as drawn). */
  angle: number
  /** Size of the face compared with the close-up portrait (1). */
  unit: number
  eyeL: Feature
  eyeR: Feature
  mouth: Feature
  cheekL: Pt
  cheekR: Pt
  /** One visible eyebrow that lifts when she's surprised. */
  brow?: Pt & { r: number }
  /** The part of the picture the face drawings cover. */
  faceBox: Box
  skin: string
  skinShade: string
  lid: string
  head: { pivot: Pt; center: Pt; r: number }
  hair: (Box & { lag: number })[]
  chest: { l: Pt; r: Pt; radius: number }
  hand?: { pivot: Pt; box: Box }
  /** Top of the shoulders (breathing moves what's below it). */
  torsoTop: number
}

export const BUST: Rig = {
  src: bustSrc,
  w: 1024,
  h: 1115,
  angle: -27.4,
  unit: 1,
  eyeL: { x: 405, y: 266, w: 56, h: 24 },
  eyeR: { x: 537, y: 198, w: 78, h: 27 },
  mouth: { x: 516, y: 323, w: 100, h: 32 },
  cheekL: { x: 409, y: 314 },
  cheekR: { x: 569, y: 231 },
  brow: { x: 545, y: 152, r: 60 },
  faceBox: { x0: 300, y0: 90, x1: 690, y1: 450 },
  skin: '#e9c6b9',
  skinShade: '#ddb0a8',
  lid: '#a8767a',
  head: { pivot: { x: 560, y: 440 }, center: { x: 490, y: 240 }, r: 250 },
  hair: [
    { x0: 0, y0: 300, x1: 260, y1: 1115, lag: 1 },
    { x0: 760, y0: 300, x1: 1024, y1: 1115, lag: 1.2 },
  ],
  chest: { l: { x: 452, y: 830 }, r: { x: 676, y: 828 }, radius: 150 },
  hand: { pivot: { x: 330, y: 700 }, box: { x0: 235, y0: 360, x1: 460, y1: 700 } },
  torsoTop: 430,
}

export const FULL: Rig = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -18.7,
  unit: 0.4,
  eyeL: { x: 461, y: 141, w: 56, h: 24 },
  eyeR: { x: 517, y: 122, w: 76, h: 26 },
  mouth: { x: 502, y: 175, w: 86, h: 30 },
  cheekL: { x: 466, y: 158 },
  cheekR: { x: 527, y: 140 },
  faceBox: { x0: 420, y0: 80, x1: 580, y1: 220 },
  skin: '#dbaa99',
  skinShade: '#cf9c8d',
  lid: '#9a6670',
  head: { pivot: { x: 505, y: 215 }, center: { x: 490, y: 120 }, r: 115 },
  hair: [
    { x0: 200, y0: 120, x1: 365, y1: 720, lag: 1 },
    { x0: 600, y0: 150, x1: 820, y1: 920, lag: 1.3 },
  ],
  chest: { l: { x: 422, y: 362 }, r: { x: 532, y: 358 }, radius: 88 },
  hand: { pivot: { x: 272, y: 440 }, box: { x0: 180, y0: 250, x1: 310, y1: 440 } },
  torsoTop: 215,
}
