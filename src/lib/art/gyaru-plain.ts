// Rina's plain look: the same girl in the same art style, in a cream ribbed sweater and round glasses. Her face sits
// exactly where it does on her gyaru picture (same eye midpoint and spacing), so switching looks doesn't jump; the eyes
// and lips are measured on this picture (her eyes sit inside the glasses, her smile is a little more open).
import bustSrc from '../../assets/art/gyaru-plain-bust-cut.webp'
import type { Rig } from '../rigs'
import { bust as gyaru } from './gyaru'

export const bust: Rig = {
  ...gyaru,
  src: bustSrc,
  // narrower lids than her gyaru picture so a blink never paints over the rims of her glasses
  eyeL: { x: 412, y: 431, w: 72, h: 27 },
  eyeR: { x: 537, y: 367, w: 80, h: 27 },
  mouth: { x: 523, y: 493, w: 108, h: 46 },
}
/** No full-body picture of her plain look yet: the close-up stands in on the home screen (never her gyaru outfit). */
export const full: Rig | null = null
export const ready = true
