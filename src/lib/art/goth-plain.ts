// Plain Mommy: the same drawing as her goth picture, edited into her cosy everyday look (plum sweater, gold glasses,
// soft lips), so everything sits exactly where it does on Mommy's own picture.
import bustSrc from '../../assets/art/goth-plain-bust-cut.webp'
import { BUST, FULL, type Rig } from '../rigs'

export const bust: Rig = {
  ...BUST,
  src: bustSrc,
  skin: '#e8b8ae',
  skinShade: '#d9a39a',
  lid: '#b07e80',
}
/** No full-body picture of her plain look yet: her goth one stands in on the home screen. */
export const full: Rig = FULL
