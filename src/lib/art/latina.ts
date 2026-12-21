// Valeria's own pictures (red off-shoulder blouse, black corset, rose in her hair, gold hoops) and where things are on
// them, for the animation rig. The close-up sits on Mommy's canvas with her eyes where Mommy's are (a touch smaller, so
// her taller hair keeps room above it in every portrait); the full body is the version with her beauty mark and both
// feet, like her close-up.
import bustSrc from '../../assets/art/latina-bust-cut.webp'
import fullSrc from '../../assets/art/latina-full-cut.webp'
import type { Rig } from '../rigs'

export const bust: Rig = {
  src: bustSrc,
  w: 1024,
  h: 1280,
  angle: -27.8,
  unit: 1,
  eyeL: { x: 409, y: 427, w: 70, h: 25 },
  eyeR: { x: 530, y: 362, w: 75, h: 25 },
  mouth: { x: 519, y: 487, w: 104, h: 40 },
  cheekL: { x: 395, y: 470 },
  cheekR: { x: 577, y: 395 },
  brow: { x: 520, y: 310, r: 55 },
  faceBox: { x0: 270, y0: 165, x1: 730, y1: 635 },
  skin: '#d8916a',
  skinShade: '#c97d59',
  lid: '#a45d47',
  head: { pivot: { x: 558, y: 605 }, center: { x: 490, y: 390 }, r: 285 },
  hair: [
    { x0: 0, y0: 480, x1: 50, y1: 1280, lag: 1 },
    { x0: 940, y0: 470, x1: 1024, y1: 1280, lag: 1.2 },
  ],
  chest: { l: { x: 482, y: 955 }, r: { x: 700, y: 958 }, radius: 140 },
  hand: { pivot: { x: 335, y: 800 }, box: { x0: 235, y0: 505, x1: 385, y1: 800 } },
  torsoTop: 615,
  look: {
    c: { x: 471, y: 397 },
    ear: 152,
    earDrop: 58,
    top: 225,
    lobe: { x: 632, y: 398 },
    pendant: { x: 568, y: 755, r: 14 },
    clip: { x: 352, y: 300 },
    split: [
      { x: 435, y: 120 },
      { x: 560, y: 1280 },
    ],
  },
}

export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -20.1,
  unit: 0.443,
  eyeL: { x: 458.5, y: 141, w: 64, h: 25 },
  eyeR: { x: 516, y: 120, w: 70, h: 25 },
  mouth: { x: 502, y: 174, w: 106, h: 40 },
  cheekL: { x: 457, y: 162 },
  cheekR: { x: 540, y: 131 },
  faceBox: { x0: 396, y0: 10, x1: 612, y1: 240 },
  skin: '#d58b67',
  skinShade: '#ca7c5b',
  lid: '#b06650',
  head: { pivot: { x: 520, y: 228 }, center: { x: 495, y: 125 }, r: 120 },
  hair: [
    { x0: 335, y0: 200, x1: 360, y1: 560, lag: 1 },
    { x0: 780, y0: 220, x1: 810, y1: 440, lag: 1.3 },
  ],
  chest: { l: { x: 440, y: 375 }, r: { x: 565, y: 372 }, radius: 72 },
  hand: { pivot: { x: 258, y: 370 }, box: { x0: 185, y0: 262, x1: 270, y1: 372 } },
  torsoTop: 238,
  look: {
    c: { x: 487, y: 131 },
    ear: 67,
    earDrop: 26,
    top: 100,
    lobe: { x: 557, y: 146 },
    pendant: { x: 501, y: 289, r: 6 },
    clip: { x: 425, y: 95 },
    split: [
      { x: 478, y: 20 },
      { x: 515, y: 228 },
    ],
  },
}
export const ready = true
