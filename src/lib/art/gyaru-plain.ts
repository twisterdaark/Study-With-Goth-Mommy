// Rina's plain look: the same girl in the same art style, in a cream ribbed sweater and round glasses. Her face sits
// exactly where it does on her gyaru picture (same eye midpoint and spacing), so switching looks doesn't jump; the eyes
// and lips are measured on this picture (her eyes sit inside the glasses, her smile is a little more open).
import bustSrc from '../../assets/art/gyaru-plain-bust-cut.webp'
import fullSrc from '../../assets/art/gyaru-plain-full-cut.webp'
import type { Rig } from '../rigs'
import { bust as gyaru } from './gyaru'

export const bust: Rig = {
  ...gyaru,
  src: bustSrc,
  // narrower lids than her gyaru picture so a blink never paints over the rims of her glasses
  eyeL: { x: 412, y: 431, w: 72, h: 27 },
  eyeR: { x: 537, y: 367, w: 80, h: 27 },
  mouth: { x: 523, y: 493, w: 108, h: 46 },
  hand: {
    ...gyaru.hand!,
    wave: 3.5,
    shape: [{ x: 258, y: 565 }, { x: 284, y: 517 }, { x: 322, y: 498 }, { x: 380, y: 527 }, { x: 395, y: 585 }, { x: 432, y: 603 }, { x: 448, y: 632 }, { x: 444, y: 690 }, { x: 432, y: 728 }, { x: 400, y: 750 }, { x: 340, y: 755 }, { x: 305, y: 730 }, { x: 296, y: 680 }, { x: 276, y: 628 }, { x: 258, y: 595 }],
  },
}
/** Her plain look head to toe (the version waving with her hand up, amber eyes like her close-ups): cream sweater,
 *  jeans and black boots, on Mommy's full canvas. Her head is a little bigger on it than on her gyaru full body. */
export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -29.2,
  unit: 0.497,
  // narrow lids, like her plain close-up, so a blink never paints over the rims of her glasses
  eyeL: { x: 473.5, y: 173.5, w: 70, h: 27 },
  eyeR: { x: 537, y: 138, w: 74, h: 28 },
  mouth: { x: 529, y: 205.5, w: 108, h: 46 },
  cheekL: { x: 470, y: 195 },
  cheekR: { x: 552, y: 152 },
  faceBox: { x0: 400, y0: 30, x1: 640, y1: 275 },
  // sampled round her eyes on this picture (the glasses shade them a little)
  skin: '#d89c74',
  skinShade: '#cf926e',
  lid: '#bd7d6c',
  head: { pivot: { x: 535, y: 262 }, center: { x: 505, y: 130 }, r: 130 },
  // the outer locks only, beside her raised arm and her hanging arm
  hair: [
    { x0: 295, y0: 230, x1: 340, y1: 410, lag: 1 },
    { x0: 740, y0: 240, x1: 810, y1: 500, lag: 1.3 },
  ],
  chest: { l: { x: 480, y: 455 }, r: { x: 628, y: 452 }, radius: 82, rx: 72, ry: 66 },
  // the raised hand from the fingertips to the heel of the palm (the bracelets bend a little, the sleeve stays)
  hand: {
    pivot: { x: 268, y: 378 },
    box: { x0: 170, y0: 222, x1: 282, y1: 378 },
    shape: [{ x: 176, y: 230 }, { x: 190, y: 222 }, { x: 240, y: 232 }, { x: 265, y: 262 }, { x: 290, y: 320 }, { x: 290, y: 375 }, { x: 262, y: 385 }, { x: 240, y: 360 }, { x: 195, y: 300 }, { x: 178, y: 260 }],
  },
  // her raised arm, and her other arm
  rigid: [
    [{ x: 180, y: 380 }, { x: 290, y: 370 }, { x: 345, y: 420 }, { x: 330, y: 560 }, { x: 250, y: 620 }, { x: 170, y: 560 }, { x: 165, y: 450 }],
    [{ x: 700, y: 420 }, { x: 780, y: 520 }, { x: 820, y: 900 }, { x: 760, y: 920 }, { x: 690, y: 700 }, { x: 670, y: 520 }],
  ],
  torsoTop: 270,
  look: {
    c: { x: 505, y: 156 },
    ear: 75,
    earDrop: 27,
    top: 112,
    lobe: { x: 584, y: 158 },
    pendant: { x: 548, y: 335, r: 15 },
    clip: { x: 586, y: 102 },
    bow: { x: 432, y: 120 },
    split: [
      { x: 498, y: 15 },
      { x: 535, y: 262 },
    ],
  },
}
export const ready = true
