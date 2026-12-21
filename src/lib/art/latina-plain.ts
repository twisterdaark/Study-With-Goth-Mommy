// Plain Valeria: the same drawing as her close-up, edited into her everyday look (black off-shoulder knit sweater,
// round gold glasses, little stud earrings, nude lips), so her face sits exactly where it does on her own picture.
import bustSrc from '../../assets/art/latina-plain-bust-cut.webp'
import type { Rig } from '../rigs'
import { bust as own } from './latina'

export const bust: Rig = {
  ...own,
  src: bustSrc,
  skin: '#d69166',
  skinShade: '#c27656',
  lid: '#a8644c',
}
/** No full-body picture of her plain look yet: the close-up stands in on the home screen. */
export const full: Rig | null = null
export const ready = true
