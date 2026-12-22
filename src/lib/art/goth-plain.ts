// Plain Mommy: the same drawing as her goth picture, edited into her cosy everyday look (plum sweater, gold glasses,
// soft lips), so everything sits exactly where it does on Mommy's own picture.
import bustSrc from '../../assets/art/goth-plain-bust-cut.webp'
import fullSrc from '../../assets/art/goth-plain-full-cut.webp'
import { BUST, type Rig } from '../rigs'

export const bust: Rig = {
  ...BUST,
  src: bustSrc,
  // sampled round her mouth and eyes, so the skin that hides her painted lips and eyes doesn't show as a pink patch
  skin: '#eac3b6',
  skinShade: '#e2b6aa',
  lid: '#b88a8a',
  // her glasses sit close to the corners of her eyes, so the lid flick stops short of the rims
  lidFlick: 0.25,
}

/** Her plain look head to toe (the version in lace fingerless gloves like her goth full body, standing the same way:
 *  hand raised, the book under her other arm): maroon knit sweater, long plaid skirt, ankle boots, on Mommy's full
 *  canvas. Her face lands within a few pixels of where it is on Mommy's goth full body, so switching looks hardly jumps. */
export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -19.9,
  unit: 0.424,
  // fitted so a blink covers her painted eye and lashes but stays inside the rims of her glasses
  eyeL: { x: 464.8, y: 143.2, w: 62, h: 22 },
  eyeR: { x: 524, y: 121.8, w: 70, h: 20 },
  // a touch wider than her lips so both inked corners of her smile hide under every drawn mouth
  mouth: { x: 507.5, y: 176.6, w: 106, h: 32 },
  cheekL: { x: 468, y: 159 },
  cheekR: { x: 531, y: 139 },
  faceBox: { x0: 390, y0: 10, x1: 630, y1: 250 },
  // sampled round her eyes on this picture (lighter than on her close-up)
  skin: '#ebc4b8',
  skinShade: '#ddb2a7',
  lid: '#c09088',
  head: { pivot: { x: 514, y: 224 }, center: { x: 497, y: 120 }, r: 118 },
  // the outer locks only, beside her raised arm and over her other shoulder
  hair: [
    { x0: 300, y0: 225, x1: 360, y1: 400, lag: 1 },
    { x0: 740, y0: 250, x1: 790, y1: 420, lag: 1.3 },
  ],
  chest: { l: { x: 428, y: 402 }, r: { x: 564, y: 396 }, radius: 75, rx: 62, ry: 58 },
  // the gloved hand from the pinching fingertips to the heel of the palm (the cuff stays with the arm)
  hand: {
    pivot: { x: 258, y: 376 },
    box: { x0: 190, y0: 264, x1: 284, y1: 380 },
    shape: [{ x: 193, y: 277 }, { x: 200, y: 267 }, { x: 212, y: 266 }, { x: 222, y: 266 }, { x: 232, y: 275 }, { x: 242, y: 286 }, { x: 258, y: 305 }, { x: 270, y: 328 }, { x: 278, y: 348 }, { x: 282, y: 366 }, { x: 276, y: 376 }, { x: 258, y: 380 }, { x: 240, y: 377 }, { x: 225, y: 363 }, { x: 210, y: 346 }, { x: 200, y: 330 }, { x: 195, y: 310 }, { x: 191, y: 292 }],
  },
  // her raised arm, and her other arm with the book
  rigid: [
    [{ x: 226, y: 372 }, { x: 290, y: 366 }, { x: 318, y: 385 }, { x: 350, y: 400 }, { x: 372, y: 450 }, { x: 392, y: 545 }, { x: 350, y: 560 }, { x: 270, y: 545 }, { x: 240, y: 480 }, { x: 230, y: 430 }],
    [{ x: 700, y: 430 }, { x: 770, y: 420 }, { x: 790, y: 520 }, { x: 780, y: 590 }, { x: 740, y: 650 }, { x: 710, y: 700 }, { x: 585, y: 705 }, { x: 560, y: 670 }, { x: 525, y: 520 }, { x: 600, y: 480 }, { x: 680, y: 455 }],
  ],
  torsoTop: 242,
  look: {
    c: { x: 494.4, y: 132.5 },
    ear: 70,
    earDrop: 27,
    top: 116,
    lobe: { x: 566, y: 148 },
    pendant: { x: 510, y: 295, r: 14 },
    clip: { x: 566, y: 74 },
    split: [
      { x: 486, y: 12 },
      { x: 514, y: 224 },
    ],
  },
}
export const ready = true
