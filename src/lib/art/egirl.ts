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
  // the ends of her pigtails (the head carries the rest); her hoodie sleeves stay still
  hair: [
    { x0: 235, y0: 420, x1: 330, y1: 600, lag: 1 },
    { x0: 600, y0: 400, x1: 700, y1: 590, lag: 1.2 },
  ],
  chest: { l: { x: 462, y: 845 }, r: { x: 662, y: 840 }, radius: 112, rx: 100, ry: 100 },
  // the whole waving hand, fingertips to the heel of her palm (the sleeve cuff stays put)
  hand: {
    pivot: { x: 350, y: 705 },
    box: { x0: 280, y0: 488, x1: 440, y1: 715 },
    shape: [{ x: 290, y: 548 }, { x: 310, y: 503 }, { x: 347, y: 488 }, { x: 400, y: 508 }, { x: 438, y: 582 }, { x: 420, y: 632 }, { x: 404, y: 672 }, { x: 386, y: 702 }, { x: 350, y: 714 }, { x: 322, y: 706 }, { x: 308, y: 665 }, { x: 301, y: 612 }, { x: 288, y: 575 }],
    gap: 40,
    follow: 0.6,
  },
  rigid: [
    [{ x: 100, y: 700 }, { x: 300, y: 690 }, { x: 380, y: 740 }, { x: 385, y: 900 }, { x: 350, y: 1120 }, { x: 90, y: 1120 }],
    [{ x: 720, y: 700 }, { x: 900, y: 690 }, { x: 960, y: 1120 }, { x: 700, y: 1120 }, { x: 690, y: 900 }],
  ],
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
  // both pigtails, fading out just below their tips (her sleeve and the book below them stay still)
  hair: [
    { x0: 368, y0: 150, x1: 420, y1: 255, lag: 1 },
    { x0: 630, y0: 130, x1: 690, y1: 235, lag: 1.3 },
  ],
  chest: { l: { x: 450, y: 405 }, r: { x: 572, y: 400 }, radius: 62, rx: 58, ry: 56 },
  hand: {
    pivot: { x: 300, y: 392 },
    box: { x0: 220, y0: 285, x1: 318, y1: 398 },
    shape: [{ x: 226, y: 300 }, { x: 262, y: 288 }, { x: 285, y: 300 }, { x: 298, y: 340 }, { x: 303, y: 395 }, { x: 285, y: 405 }, { x: 255, y: 385 }, { x: 232, y: 360 }, { x: 225, y: 330 }],
  },
  // her raised arm, and her other arm with the book
  rigid: [
    [{ x: 215, y: 400 }, { x: 330, y: 385 }, { x: 395, y: 335 }, { x: 405, y: 450 }, { x: 330, y: 600 }, { x: 240, y: 760 }, { x: 175, y: 720 }, { x: 180, y: 520 }],
    [{ x: 640, y: 290 }, { x: 720, y: 330 }, { x: 775, y: 560 }, { x: 720, y: 760 }, { x: 520, y: 760 }, { x: 520, y: 560 }, { x: 600, y: 520 }],
  ],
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
