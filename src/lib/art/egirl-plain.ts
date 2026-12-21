// Plain Kiki: the same girl in the same art style, in a grey hoodie, round glasses and plaid pyjama trousers, her cat-ear
// headphones round her neck. Her close-up is the same drawing as her e-girl one (face exactly where it is there, so
// switching looks doesn't jump); the lids stay inside the rims of her glasses. Her full body is the version holding the
// book under her arm like her e-girl full body, so the pose (and the rig) barely changes between the two looks.
import bustSrc from '../../assets/art/egirl-plain-bust-cut.webp'
import fullSrc from '../../assets/art/egirl-plain-full-cut.webp'
import type { Rig } from '../rigs'
import { bust as own } from './egirl'

export const bust: Rig = {
  ...own,
  src: bustSrc,
  skin: '#f2c8b6',
  skinShade: '#e4a89c',
  lid: '#c27c78',
}

export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -28,
  unit: 0.438,
  // both lids are kept a little narrower than her eyes allow, so a blink never paints over the rims of her glasses
  eyeL: { x: 477.2, y: 171, w: 64, h: 25 },
  eyeR: { x: 536, y: 140.2, w: 72, h: 29 },
  mouth: { x: 527, y: 200.5, w: 108, h: 44 },
  cheekL: { x: 482, y: 194 },
  cheekR: { x: 547, y: 157 },
  faceBox: { x0: 395, y0: 5, x1: 635, y1: 255 },
  skin: '#f2c8b6',
  skinShade: '#e4a89c',
  lid: '#c08080',
  head: { pivot: { x: 535, y: 250 }, center: { x: 510, y: 150 }, r: 185 },
  // both pigtails, fading out just below their tips
  hair: [
    { x0: 368, y0: 130, x1: 418, y1: 255, lag: 1 },
    { x0: 615, y0: 100, x1: 680, y1: 200, lag: 1.3 },
  ],
  chest: { l: { x: 446, y: 400 }, r: { x: 585, y: 397 }, radius: 65, rx: 58, ry: 55 },
  hand: {
    pivot: { x: 290, y: 386 },
    box: { x0: 210, y0: 278, x1: 305, y1: 392 },
    shape: [{ x: 215, y: 300 }, { x: 240, y: 286 }, { x: 262, y: 290 }, { x: 285, y: 330 }, { x: 300, y: 375 }, { x: 300, y: 395 }, { x: 270, y: 400 }, { x: 240, y: 380 }, { x: 220, y: 345 }],
  },
  // her raised arm, and her other arm with the book
  rigid: [
    [{ x: 205, y: 395 }, { x: 320, y: 380 }, { x: 385, y: 330 }, { x: 400, y: 450 }, { x: 330, y: 600 }, { x: 230, y: 760 }, { x: 165, y: 720 }, { x: 170, y: 520 }],
    [{ x: 650, y: 300 }, { x: 730, y: 340 }, { x: 790, y: 600 }, { x: 730, y: 780 }, { x: 520, y: 780 }, { x: 520, y: 560 }, { x: 610, y: 520 }],
  ],
  torsoTop: 285,
  look: {
    c: { x: 506.4, y: 155.5 },
    ear: 85,
    earDrop: 20,
    top: 123,
    lobe: { x: 590, y: 151 },
    pendant: { x: 542, y: 250, r: 10 },
    clip: { x: 470, y: 105 },
    split: [
      { x: 500, y: 15 },
      { x: 530, y: 250 },
    ],
  },
}

export const ready = true
