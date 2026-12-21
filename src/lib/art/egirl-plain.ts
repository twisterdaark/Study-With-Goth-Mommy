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
  hair: [{ x0: 372, y0: 140, x1: 405, y1: 285, lag: 1 }],
  chest: { l: { x: 445, y: 400 }, r: { x: 585, y: 395 }, radius: 65 },
  hand: { pivot: { x: 290, y: 386 }, box: { x0: 210, y0: 278, x1: 305, y1: 392 } },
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
