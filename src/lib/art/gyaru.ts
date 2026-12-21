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
  // her long locks down both sides; her cardigan and arms under them stay still (`rigid`)
  hair: [
    { x0: 0, y0: 480, x1: 225, y1: 1280, lag: 1 },
    { x0: 780, y0: 480, x1: 1024, y1: 1280, lag: 1.2 },
  ],
  chest: { l: { x: 452, y: 985 }, r: { x: 700, y: 975 }, radius: 150, rx: 125, ry: 125 },
  // the whole hand, fingertips to the heel of her palm; the heart earring beside her fingers is her head's (a short
  // feather, so the wave doesn't pull it). It turns at the heel of her palm.
  hand: {
    pivot: { x: 345, y: 730 },
    box: { x0: 238, y0: 495, x1: 452, y1: 740 },
    shape: [{ x: 248, y: 556 }, { x: 274, y: 512 }, { x: 318, y: 496 }, { x: 372, y: 514 }, { x: 386, y: 552 }, { x: 389, y: 578 }, { x: 437, y: 604 }, { x: 450, y: 628 }, { x: 444, y: 690 }, { x: 430, y: 725 }, { x: 400, y: 745 }, { x: 330, y: 748 }, { x: 300, y: 725 }, { x: 278, y: 685 }, { x: 262, y: 640 }, { x: 246, y: 590 }],
    feather: 6,
    gap: 20,
    follow: 0.7,
    wave: 3.5,
  },
  // her waving arm and the cardigan under it, and her other arm with its sleeve
  rigid: [
    [{ x: 100, y: 760 }, { x: 330, y: 748 }, { x: 380, y: 800 }, { x: 335, y: 900 }, { x: 300, y: 1280 }, { x: 60, y: 1280 }, { x: 40, y: 900 }],
    [{ x: 840, y: 680 }, { x: 1024, y: 680 }, { x: 1024, y: 1280 }, { x: 800, y: 1280 }, { x: 790, y: 1000 }, { x: 820, y: 880 }],
  ],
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
  // the outer locks only: her sleeves, arms and the book stay still (`rigid`)
  hair: [
    { x0: 300, y0: 190, x1: 370, y1: 420, lag: 1 },
    { x0: 690, y0: 190, x1: 790, y1: 420, lag: 1.3 },
  ],
  chest: { l: { x: 435, y: 400 }, r: { x: 568, y: 400 }, radius: 70, rx: 62, ry: 58 },
  hand: {
    pivot: { x: 282, y: 372 },
    box: { x0: 185, y0: 238, x1: 297, y1: 372 },
    shape: [{ x: 205, y: 285 }, { x: 220, y: 262 }, { x: 250, y: 262 }, { x: 275, y: 300 }, { x: 290, y: 345 }, { x: 295, y: 375 }, { x: 268, y: 378 }, { x: 240, y: 350 }, { x: 212, y: 320 }],
  },
  // her raised arm, and her other arm with the book
  rigid: [
    [{ x: 190, y: 370 }, { x: 300, y: 360 }, { x: 345, y: 420 }, { x: 330, y: 560 }, { x: 250, y: 640 }, { x: 180, y: 600 }, { x: 170, y: 450 }],
    [{ x: 650, y: 290 }, { x: 785, y: 290 }, { x: 790, y: 620 }, { x: 720, y: 720 }, { x: 560, y: 720 }, { x: 540, y: 560 }, { x: 640, y: 430 }],
  ],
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
