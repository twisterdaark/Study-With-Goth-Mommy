// Every tutor picture set: a close-up (bust) and a full-body picture, each with its rig (src/lib/rigs.ts).
// Each set is its own drawing, not a recolour, so a look picks its set by `art`.
import { BUST, FULL, type Rig } from '../rigs'
import * as egirl from './egirl'
import * as gothPlain from './goth-plain'
import * as gyaru from './gyaru'
import * as latina from './latina'

export type ArtId = 'goth' | 'goth-plain' | 'egirl' | 'gyaru' | 'latina'
export type Framing = 'bust' | 'full'

export const ART: Record<ArtId, Record<Framing, Rig>> = {
  goth: { bust: BUST, full: FULL },
  'goth-plain': { bust: gothPlain.bust, full: gothPlain.full },
  egirl: { bust: egirl.bust, full: egirl.full },
  gyaru: { bust: gyaru.bust, full: gyaru.full },
  latina: { bust: latina.bust, full: latina.full },
}

export const rigOf = (art: ArtId, framing: Framing): Rig => ART[art][framing]

/** Drawings that are finished and rigged. A girl whose own drawing isn't ready yet isn't offered (she'd only be a copy
 *  of Mommy); a look whose drawing isn't ready falls back to the girl's own. */
export const READY: Record<ArtId, boolean> = { goth: true, 'goth-plain': true, egirl: false, gyaru: false, latina: false }
