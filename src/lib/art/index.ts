// Every tutor picture set: a close-up (bust) and a full-body picture, each with its rig (src/lib/rigs.ts).
// Each set is its own drawing, not a recolour, so a look picks its set by `art`. Every module in this folder exports
// `bust`, `full` (null when there's no full-body picture yet: the close-up stands in) and `ready` (false while the
// module only re-uses Mommy's pictures as a placeholder).
import { BUST, FULL, type Rig } from '../rigs'
import * as egirl from './egirl'
import * as egirlPlain from './egirl-plain'
import * as gothPlain from './goth-plain'
import * as gyaru from './gyaru'
import * as gyaruPlain from './gyaru-plain'
import * as latina from './latina'
import * as latinaPlain from './latina-plain'

export type ArtId = 'goth' | 'goth-plain' | 'egirl' | 'egirl-plain' | 'gyaru' | 'gyaru-plain' | 'latina' | 'latina-plain'
export type Framing = 'bust' | 'full'

export interface ArtSet {
  bust: Rig
  /** null: no full-body picture yet, so the close-up is shown instead (see `hasFull`). */
  full: Rig | null
  ready: boolean
}

export const ART: Record<ArtId, ArtSet> = {
  goth: { bust: BUST, full: FULL, ready: true },
  'goth-plain': gothPlain,
  egirl,
  'egirl-plain': egirlPlain,
  gyaru,
  'gyaru-plain': gyaruPlain,
  latina,
  'latina-plain': latinaPlain,
}

/** The rig of a drawing; a full-body request falls back to the close-up when there's no full-body picture. */
export const rigOf = (art: ArtId, framing: Framing): Rig => (framing === 'full' && ART[art].full) || ART[art].bust
export const hasFull = (art: ArtId): boolean => !!ART[art].full

/** Drawings that are finished and rigged. A girl whose own drawing isn't ready yet isn't offered (she'd only be a copy
 *  of Mommy); a look whose drawing isn't ready falls back to the girl's own. */
export const READY = Object.fromEntries(Object.entries(ART).map(([id, a]) => [id, a.ready])) as Record<ArtId, boolean>
