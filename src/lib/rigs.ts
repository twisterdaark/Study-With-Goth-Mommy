// Where things are on each Goth Mommy picture, for the animation rig (image pixel coordinates).
import bustSrc from '../assets/art/mommy-bust-cut.webp'
import fullSrc from '../assets/art/mommy-full-cut.webp'
import fullMask from '../assets/art/mommy-full-mask.webp'

export interface Pt {
  x: number
  y: number
}
export interface Feature extends Pt {
  /** Width and height of the eye opening or the lips, before scaling by `unit`. */
  w: number
  h: number
}
export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Where her looks attach on a picture: hair dye, headphones, earrings, glasses and so on. */
export interface Anchors {
  /** Middle of her eyes; the head's own axes follow `Rig.angle` from here. */
  c: Pt
  /** Half the distance between her ears, how far below the eye line they sit, and how high the hair goes. */
  ear: number
  earDrop: number
  top: number
  /** Bottom of the ear you can see (earrings hang here). */
  lobe: Pt
  /** The pendant on her necklace, and how big it is. */
  pendant: Pt & { r: number }
  /** A spot on the hair for a hair clip. */
  clip: Pt
  /** Where a worn hair ribbon goes, when the clip spot is taken by something painted (else the clip spot). */
  bow?: Pt
  /** Split-dye line: hair on the left of a→b gets one colour, on the right the other. */
  split: [Pt, Pt]
}

export interface Rig {
  src: string
  /** Region masks for recolouring (made by art/looks/masks.py): three tiles side by side, half size. Only Mommy's
   *  goth drawing has them; the other drawings are never recoloured. */
  mask?: string
  w: number
  h: number
  /** Face tilt in degrees (negative = tipped toward her left shoulder, as drawn). */
  angle: number
  /** Size of the face compared with the close-up portrait (1). */
  unit: number
  eyeL: Feature
  eyeR: Feature
  /** How long the lid line's flick past the outer corner is (1 when not given): shorter when glasses sit close. */
  lidFlick?: number
  mouth: Feature
  cheekL: Pt
  cheekR: Pt
  /** One visible eyebrow that lifts when she's surprised. */
  brow?: Pt & { r: number }
  /** The part of the picture the face drawings cover. */
  faceBox: Box
  skin: string
  skinShade: string
  lid: string
  head: { pivot: Pt; center: Pt; r: number }
  /** Hair that sways: it swings more toward the bottom of each box and fades out within `fade` pixels below it (default
   *  50 at close-up size); a box reaching the bottom of the picture swings right to the edge. */
  hair: (Box & { lag: number; fade?: number })[]
  /** The middle of each side of her chest, and the ellipse that bounces (radii `rx`, `ry`; a circle of `radius` when
   *  they're not given). The bounce is a soft dome, flat in the middle, so the whole shape moves, not just its centre. */
  chest: { l: Pt; r: Pt; radius: number; rx?: number; ry?: number }
  /** The waving hand: it turns at `pivot` (the heel of her palm). `shape` is its outline (fingertips to wrist), the part
   *  that moves as one piece; without it `box` is used. `box` is also where a tap counts as a tap on her hand.
   *  `feather`: how far outside the outline the wave still pulls on her face's side (default 10 px at close-up size;
   *  the other sides get as much as the wave needs); `gap`: how far from the outline her head's turn fades in (default
   *  14); `follow`: how much of her head's turn the hand shares (default 0.5 when the hand is by her face, else 0);
   *  `wave`: how far it may turn, degrees (default LIMITS.waveOut by her face, LIMITS.waveFree clear of it). */
  hand?: { pivot: Pt; box: Box; shape?: Pt[]; feather?: number; gap?: number; follow?: number; wave?: number }
  /** Parts that only breathe and sway with her body, never bounce with her chest or swing with her hair: arms,
   *  sleeves, the other hand, the book. Outlines in picture pixels. */
  rigid?: Pt[][]
  /** Top of the shoulders (breathing moves what's below it). */
  torsoTop: number
  look: Anchors
}

export const BUST: Rig = {
  src: bustSrc,
  w: 1024,
  h: 1280,
  angle: -27.4,
  unit: 1,
  eyeL: { x: 405, y: 431, w: 56, h: 24 },
  eyeR: { x: 537, y: 363, w: 78, h: 27 },
  mouth: { x: 516, y: 488, w: 100, h: 32 },
  cheekL: { x: 409, y: 479 },
  cheekR: { x: 569, y: 396 },
  brow: { x: 545, y: 317, r: 60 },
  faceBox: { x0: 270, y0: 165, x1: 730, y1: 635 },
  skin: '#e9c6b9',
  skinShade: '#ddb0a8',
  lid: '#a8767a',
  head: { pivot: { x: 560, y: 605 }, center: { x: 490, y: 405 }, r: 285 },
  // the long locks down both sides; the sleeves under them stay still (`rigid`)
  hair: [
    { x0: 0, y0: 465, x1: 200, y1: 1280, lag: 1 },
    { x0: 780, y0: 465, x1: 1024, y1: 1280, lag: 1.2 },
  ],
  chest: { l: { x: 445, y: 975 }, r: { x: 678, y: 970 }, radius: 150, rx: 125, ry: 135 },
  // the hand's outline, fingertips to wrist: it waves as one piece, and her head's turn never pulls on its fingers
  hand: {
    pivot: { x: 330, y: 865 },
    box: { x0: 235, y0: 525, x1: 460, y1: 865 },
    shape: [{ x: 252, y: 560 }, { x: 276, y: 524 }, { x: 322, y: 506 }, { x: 385, y: 532 }, { x: 434, y: 614 }, { x: 402, y: 690 }, { x: 380, y: 745 }, { x: 356, y: 795 }, { x: 350, y: 878 }, { x: 290, y: 880 }, { x: 284, y: 830 }, { x: 298, y: 790 }, { x: 298, y: 705 }, { x: 280, y: 645 }, { x: 254, y: 598 }],
    gap: 44,
    follow: 0.6,
  },
  // her waving arm's sleeve and her other sleeve
  rigid: [
    [{ x: 200, y: 870 }, { x: 355, y: 860 }, { x: 372, y: 950 }, { x: 335, y: 1100 }, { x: 310, y: 1280 }, { x: 90, y: 1280 }, { x: 110, y: 1000 }],
    [{ x: 800, y: 820 }, { x: 900, y: 800 }, { x: 1024, y: 880 }, { x: 1024, y: 1280 }, { x: 780, y: 1280 }, { x: 790, y: 1000 }],
  ],
  torsoTop: 595,
  look: {
    c: { x: 471, y: 397 },
    ear: 153,
    earDrop: 62,
    top: 215,
    lobe: { x: 633, y: 408 },
    pendant: { x: 548, y: 751, r: 30 },
    clip: { x: 618, y: 297 },
    split: [{ x: 391, y: 165 }, { x: 560, y: 1280 }],
  },
}

export const FULL: Rig = {
  src: fullSrc,
  mask: fullMask,
  w: 1024,
  h: 1536,
  angle: -18.7,
  unit: 0.4,
  eyeL: { x: 461, y: 141, w: 56, h: 24 },
  eyeR: { x: 517, y: 122, w: 76, h: 26 },
  mouth: { x: 502, y: 175, w: 86, h: 30 },
  cheekL: { x: 466, y: 158 },
  cheekR: { x: 527, y: 140 },
  faceBox: { x0: 396, y0: 10, x1: 612, y1: 240 },
  skin: '#dbaa99',
  skinShade: '#cf9c8d',
  lid: '#9a6670',
  head: { pivot: { x: 505, y: 215 }, center: { x: 490, y: 120 }, r: 115 },
  // the hair down her left side behind her raised arm, and down her right side behind her arm and the book
  hair: [
    { x0: 175, y0: 150, x1: 300, y1: 900, lag: 1 },
    { x0: 690, y0: 150, x1: 830, y1: 940, lag: 1.3 },
  ],
  chest: { l: { x: 418, y: 362 }, r: { x: 538, y: 358 }, radius: 88, rx: 72, ry: 70 },
  hand: {
    pivot: { x: 272, y: 440 },
    box: { x0: 180, y0: 250, x1: 310, y1: 440 },
    shape: [{ x: 190, y: 255 }, { x: 240, y: 255 }, { x: 275, y: 320 }, { x: 312, y: 390 }, { x: 312, y: 445 }, { x: 255, y: 448 }, { x: 190, y: 330 }],
  },
  // her raised arm, and her other arm with the book
  rigid: [
    [{ x: 175, y: 440 }, { x: 330, y: 400 }, { x: 350, y: 480 }, { x: 330, y: 580 }, { x: 250, y: 600 }, { x: 170, y: 520 }],
    [{ x: 590, y: 300 }, { x: 770, y: 300 }, { x: 810, y: 650 }, { x: 700, y: 700 }, { x: 525, y: 690 }, { x: 515, y: 450 }],
  ],
  torsoTop: 215,
  look: {
    c: { x: 489, y: 131 },
    ear: 64,
    earDrop: 24,
    top: 100,
    lobe: { x: 562, y: 141 },
    pendant: { x: 503, y: 290, r: 13 },
    clip: { x: 551, y: 82 },
    split: [{ x: 480, y: 30 }, { x: 505, y: 215 }],
  },
}
