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
  hair: (Box & { lag: number })[]
  chest: { l: Pt; r: Pt; radius: number }
  hand?: { pivot: Pt; box: Box }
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
  hair: [
    { x0: 0, y0: 465, x1: 260, y1: 1280, lag: 1 },
    { x0: 760, y0: 465, x1: 1024, y1: 1280, lag: 1.2 },
  ],
  chest: { l: { x: 452, y: 995 }, r: { x: 676, y: 993 }, radius: 150 },
  hand: { pivot: { x: 330, y: 865 }, box: { x0: 235, y0: 525, x1: 460, y1: 865 } },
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
  hair: [
    { x0: 200, y0: 120, x1: 365, y1: 720, lag: 1 },
    { x0: 600, y0: 150, x1: 820, y1: 920, lag: 1.3 },
  ],
  chest: { l: { x: 422, y: 362 }, r: { x: 532, y: 358 }, radius: 88 },
  hand: { pivot: { x: 272, y: 440 }, box: { x0: 180, y0: 250, x1: 310, y1: 440 } },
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
