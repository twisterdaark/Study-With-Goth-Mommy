// Rina's own pictures and where things are on them, for the animation rig: a tanned blonde gyaru with pink streaks,
// star hair clips, a white off-shoulder ruffled dress and a pink cardigan. Both pictures sit on Mommy's canvases (eye
// midpoint, eye spacing and full-body height the same), so every view frames her the way it frames Mommy.
import bustSrc from '../../assets/art/gyaru-bust-cut.webp'
import fullSrc from '../../assets/art/gyaru-full-cut.webp'
import type { Rig } from '../rigs'

export const bust: Rig = {
  src: bustSrc,
  w: 1024,
  h: 1280,
  angle: -26.7,
  unit: 1,
  eyeL: { x: 408, y: 429, w: 80, h: 31 },
  eyeR: { x: 536, y: 363, w: 88, h: 32 },
  mouth: { x: 523, y: 489, w: 108, h: 45 },
  cheekL: { x: 410, y: 478 },
  cheekR: { x: 570, y: 398 },
  brow: { x: 505, y: 322, r: 52 },
  faceBox: { x0: 270, y0: 165, x1: 730, y1: 635 },
  skin: '#dd9d72',
  skinShade: '#d6916a',
  lid: '#c47a70',
  // her hair is big: the head circle reaches its top (y 109) so the whole crown turns with her face
  head: { pivot: { x: 565, y: 615 }, center: { x: 490, y: 400 }, r: 300 },
  hair: [
    { x0: 0, y0: 480, x1: 225, y1: 1280, lag: 1 },
    { x0: 780, y0: 480, x1: 1024, y1: 1280, lag: 1.2 },
  ],
  chest: { l: { x: 460, y: 985 }, r: { x: 690, y: 980 }, radius: 150 },
  // the whole hand, thumb and the heart earring beside her fingers included (cut tighter, the earring or thumb tears);
  // it turns at the heel of her palm, not lower, so a big wave never folds the mesh over her jaw
  hand: { pivot: { x: 345, y: 730 }, box: { x0: 238, y0: 495, x1: 452, y1: 740 } },
  torsoTop: 615,
  look: {
    c: { x: 471, y: 397 },
    ear: 150,
    earDrop: 55,
    top: 225,
    lobe: { x: 635, y: 400 },
    pendant: { x: 556, y: 800, r: 30 },
    clip: { x: 640, y: 300 },
    // her star clips sit on the clip spot, so a ribbon goes on the other side of her head
    bow: { x: 327, y: 318 },
    split: [
      { x: 391, y: 165 },
      { x: 560, y: 1280 },
    ],
  },
}

export const full: Rig | null = {
  src: fullSrc,
  w: 1024,
  h: 1536,
  angle: -21.3,
  unit: 0.426,
  eyeL: { x: 476, y: 148, w: 80, h: 31 },
  eyeR: { x: 535, y: 125, w: 88, h: 32 },
  mouth: { x: 523, y: 183, w: 106, h: 45 },
  cheekL: { x: 475, y: 169 },
  cheekR: { x: 548, y: 141 },
  faceBox: { x0: 395, y0: 10, x1: 625, y1: 250 },
  skin: '#dd9d72',
  skinShade: '#d6916a',
  lid: '#c47a70',
  head: { pivot: { x: 525, y: 235 }, center: { x: 505, y: 125 }, r: 125 },
  // the outer locks only: the book in her arm stays rigid
  hair: [
    { x0: 300, y0: 190, x1: 370, y1: 420, lag: 1 },
    { x0: 690, y0: 190, x1: 790, y1: 420, lag: 1.3 },
  ],
  chest: { l: { x: 435, y: 405 }, r: { x: 568, y: 405 }, radius: 70 },
  hand: { pivot: { x: 282, y: 372 }, box: { x0: 185, y0: 238, x1: 297, y1: 372 } },
  torsoTop: 240,
  look: {
    c: { x: 505, y: 136 },
    ear: 65,
    earDrop: 23,
    top: 96,
    lobe: { x: 576, y: 151 },
    pendant: { x: 505, y: 300, r: 13 },
    clip: { x: 585, y: 95 },
    bow: { x: 447, y: 97 },
    split: [
      { x: 495, y: 20 },
      { x: 522, y: 235 },
    ],
  },
}

export const ready = true
