// Plain Valeria: the same drawing as her close-up, edited into her everyday look (black off-shoulder knit sweater,
// round gold glasses, little stud earrings, nude lips), so her face sits exactly where it does on her own picture.
import bustSrc from '../../assets/art/latina-plain-bust-cut.webp'
import fullSrc from '../../assets/art/latina-plain-full-cut.webp'
import type { Rig } from '../rigs'
import { bust as own } from './latina'

export const bust: Rig = {
  ...own,
  src: bustSrc,
  skin: '#d69166',
  skinShade: '#c27656',
  lid: '#a8644c',
}
/** Her plain look head to toe (the smooth-painted version with the beauty mark, nude lips and studs like her plain
 *  close-up, hand raised for the wave): black knit, long black skirt and platform boots, on Mommy's full canvas. */
export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -25.4,
  unit: 0.51,
  eyeL: { x: 448.5, y: 171.5, w: 72, h: 27 },
  eyeR: { x: 518, y: 138.5, w: 80, h: 27 },
  // a touch wider than her lips so the curl at the corner of her painted smile hides under every drawn mouth
  mouth: { x: 506.5, y: 200.5, w: 110, h: 40 },
  cheekL: { x: 441.5, y: 193.5 },
  cheekR: { x: 541, y: 156 },
  faceBox: { x0: 385, y0: 30, x1: 620, y1: 265 },
  skin: '#d08a65',
  skinShade: '#c27858',
  lid: '#a8644c',
  head: { pivot: { x: 522, y: 262 }, center: { x: 487, y: 128 }, r: 128 },
  // the outer locks only, beside her raised arm and down her right side
  hair: [
    { x0: 290, y0: 230, x1: 330, y1: 420, lag: 1 },
    { x0: 740, y0: 240, x1: 790, y1: 520, lag: 1.3 },
  ],
  chest: { l: { x: 470, y: 440 }, r: { x: 600, y: 435 }, radius: 75, rx: 66, ry: 62 },
  hand: {
    pivot: { x: 256, y: 368 },
    box: { x0: 176, y0: 250, x1: 272, y1: 368 },
    shape: [{ x: 184, y: 285 }, { x: 205, y: 258 }, { x: 225, y: 255 }, { x: 255, y: 280 }, { x: 275, y: 330 }, { x: 275, y: 370 }, { x: 255, y: 378 }, { x: 225, y: 355 }, { x: 190, y: 320 }],
  },
  // her raised arm, and her other arm
  rigid: [
    [{ x: 180, y: 370 }, { x: 290, y: 360 }, { x: 345, y: 420 }, { x: 320, y: 560 }, { x: 240, y: 640 }, { x: 160, y: 560 }, { x: 160, y: 450 }],
    [{ x: 690, y: 420 }, { x: 760, y: 520 }, { x: 800, y: 900 }, { x: 740, y: 920 }, { x: 680, y: 700 }, { x: 660, y: 520 }],
  ],
  torsoTop: 268,
  look: {
    c: { x: 483, y: 155 },
    ear: 77.5,
    earDrop: 29.6,
    top: 115,
    lobe: { x: 566, y: 158 },
    pendant: { x: 528, y: 320, r: 14 },
    clip: { x: 425, y: 103 },
    split: [
      { x: 487, y: 12 },
      { x: 521, y: 255 },
    ],
  },
}
export const ready = true
