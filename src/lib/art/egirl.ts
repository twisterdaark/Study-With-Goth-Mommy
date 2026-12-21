// Kiki's own pictures and where things are on them, for the animation rig: black hair with pink streaks in two short
// pigtails, pink cat-ear headphones, a heart choker, a black heart-cutout crop top, an oversized pink hoodie, a black
// skirt with a chain, tights and pink platform boots. Both pictures sit on Mommy's canvases (eye midpoint and eye line
// where hers are; full body from the top of her head to her soles), so every view frames her the way it frames Mommy.
// Her cat ears stand well above her hair, so the close-up is drawn a little smaller (unit 0.77) to keep the ear tips
// at y 106, as high as the other girls' hair: no portrait cuts them flat, and the head circle carries them as she turns.
import bustSrc from '../../assets/art/egirl-bust-cut.webp'
import fullSrc from '../../assets/art/egirl-full-cut.webp'
import type { Rig } from '../rigs'

export const bust: Rig = {
  src: bustSrc,
  w: 1024,
  h: 1280,
  angle: -27.3,
  unit: 0.77,
  eyeL: { x: 418, y: 424.5, w: 73, h: 24 },
  eyeR: { x: 518.5, y: 372.5, w: 70, h: 26 },
  // a little above the middle of her painted lips, so the cover reaches the up-turned corners of her smile
  mouth: { x: 508, y: 474, w: 105, h: 41 },
  cheekL: { x: 426, y: 458 },
  cheekR: { x: 532, y: 397 },
  // her right brow sits under her bangs; the left one is clear of them
  brow: { x: 420, y: 381, r: 34 },
  faceBox: { x0: 270, y0: 165, x1: 730, y1: 635 },
  skin: '#f2c8b5',
  skinShade: '#e6aa9c',
  lid: '#c47c78',
  // the head circle reaches both cat-ear tips (y 108 and 201) and the tops of her pigtails inside 0.9 r
  head: { pivot: { x: 540, y: 565 }, center: { x: 470, y: 370 }, r: 315 },
  hair: [
    { x0: 0, y0: 430, x1: 240, y1: 1120, lag: 1 },
    { x0: 800, y0: 400, x1: 1024, y1: 1120, lag: 1.2 },
  ],
  chest: { l: { x: 465, y: 835 }, r: { x: 655, y: 832 }, radius: 112 },
  // the whole waving hand, fingertips to the heel of her palm (the sleeve cuff stays put)
  hand: { pivot: { x: 350, y: 705 }, box: { x0: 280, y0: 488, x1: 440, y1: 715 } },
  torsoTop: 600,
  look: {
    c: { x: 471, y: 397 },
    ear: 150,
    earDrop: 35,
    top: 220,
    lobe: { x: 618, y: 390 },
    pendant: { x: 537, y: 569, r: 20 },
    clip: { x: 400, y: 300 },
    split: [
      { x: 455, y: 150 },
      { x: 560, y: 1110 },
    ],
  },
}

// The full body with the open smile of her close-up, all-pink platform boots and the book with the crescent moon (the
// same book her plain full body holds).
export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -25.6,
  unit: 0.432,
  eyeL: { x: 475.4, y: 189.5, w: 71, h: 28 },
  eyeR: { x: 532.3, y: 161.8, w: 76, h: 29 },
  mouth: { x: 523.5, y: 217.5, w: 104, h: 52 },
  cheekL: { x: 480, y: 206 },
  cheekR: { x: 547, y: 172 },
  faceBox: { x0: 395, y0: 10, x1: 635, y1: 270 },
  skin: '#f2c4b3',
  skinShade: '#e6aca0',
  lid: '#c48080',
  head: { pivot: { x: 530, y: 268 }, center: { x: 505, y: 150 }, r: 185 },
  // her left pigtail only: under the right one are her sleeve and the book, which stay rigid
  hair: [{ x0: 368, y0: 150, x1: 400, y1: 290, lag: 1 }],
  chest: { l: { x: 450, y: 405 }, r: { x: 570, y: 400 }, radius: 62 },
  hand: { pivot: { x: 300, y: 392 }, box: { x0: 220, y0: 285, x1: 318, y1: 398 } },
  torsoTop: 290,
  look: {
    c: { x: 503.4, y: 175.6 },
    ear: 84,
    earDrop: 20,
    top: 123,
    lobe: { x: 586, y: 174 },
    pendant: { x: 537, y: 273, r: 10 },
    clip: { x: 470, y: 105 },
    split: [
      { x: 495, y: 20 },
      { x: 525, y: 268 },
    ],
  },
}

export const ready = true
