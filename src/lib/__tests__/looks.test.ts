import { ART, READY, hasFull, rigOf } from '../art'
import { describe, expect, it } from 'vitest'
import { EXPRESSIONS } from '../face'
import { GIRL_IDS } from '../girls'
import { LOOKS, lookFor, mixHex, paletteOf, tintSkin, wornOn } from '../looks'
import { ACCESSORIES } from '../rewards'
import { BUST, FULL } from '../rigs'

describe('looks', () => {
  it('draws every girl in her own picture, not a recolour', () => {
    for (const g of GIRL_IDS) expect(LOOKS[g].art).toBe(g)
    for (const l of Object.values(LOOKS)) expect(l.recolor).toBe(false)
  })
  it('gives every girl her own look and a plain look, once her drawing is ready', () => {
    for (const g of GIRL_IDS) {
      expect(LOOKS[g].id).toBe(g)
      expect(LOOKS[`${g}-plain`].plain).toBe(true)
      if (!READY[g]) {
        // not drawn yet: Mommy stands in, never a copy of her under another name
        expect(lookFor(g, 'goth').id).toBe('goth')
        continue
      }
      expect(lookFor(g, 'goth').id).toBe(g)
      const p = lookFor(g, 'plain')
      // a plain look only shows once it has its own drawing
      expect(p.id === `${g}-plain` ? READY[p.art] && p.art !== LOOKS[g].art : p.id === g).toBe(true)
    }
    expect(lookFor('goth', 'plain').id).toBe('goth-plain')
  })
  it('only ever adds clothing: every recoloured look covers the neckline opening', () => {
    for (const l of Object.values(LOOKS)) if (l.recolor) expect(l.cover).toBeDefined()
  })
  it("leaves Mommy's own look untouched", () => {
    const p = paletteOf(BUST, LOOKS.goth)
    expect(p.skin).toBe(BUST.skin)
    expect(p.lid).toBe(BUST.lid)
  })
  it('tints skin the way the shader does (a plain multiply)', () => {
    expect(tintSkin('#ffffff', { ...LOOKS.gyaru, recolor: true, skin: '#eed2bc' })).toBe('#eed2bc')
    expect(tintSkin('#808080', LOOKS.goth)).toBe('#808080')
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
  it('has a face for every mood', () => {
    for (const e of Object.values(EXPRESSIONS)) expect(e.eyes).toBeTruthy()
  })
  it('places look anchors inside each picture', () => {
    const rigs = Object.values(ART).flatMap((a) => (a.full ? [a.bust, a.full] : [a.bust]))
    for (const r of [BUST, FULL, ...rigs]) {
      for (const p of [r.look.c, r.look.lobe, r.look.pendant, r.look.clip]) {
        expect(p.x).toBeGreaterThan(0)
        expect(p.x).toBeLessThan(r.w)
        expect(p.y).toBeGreaterThan(0)
        expect(p.y).toBeLessThan(r.h)
      }
    }
  })
  it('shows the close-up when a look has no full-body picture', () => {
    for (const [id, a] of Object.entries(ART) as [keyof typeof ART, (typeof ART)[keyof typeof ART]][]) {
      expect(hasFull(id)).toBe(!!a.full)
      expect(rigOf(id, 'full')).toBe(a.full ?? a.bust)
    }
    expect(hasFull('goth')).toBe(true)
  })
  it('gives each plain look its own drawing, with no glasses drawn on top', () => {
    for (const g of GIRL_IDS) {
      expect(LOOKS[`${g}-plain`].art).toBe(`${g}-plain`)
      expect(LOOKS[`${g}-plain`].extras).not.toContain('glasses')
    }
  })
  it('puts on every reward she is asked to wear, except a second copy of something painted on her', () => {
    for (const l of Object.values(LOOKS)) {
      const on = wornOn(l, ACCESSORIES)
      expect(on).toContain('hair-ribbon')
      expect(on).toContain('beret')
      // her plain looks have glasses painted on; Kiki has her own choker, and cat-ear headphones in her e-girl look
      expect(on.includes('glasses')).toBe(!l.plain)
      expect(on.includes('choker')).toBe(l.girl !== 'egirl')
      expect(on.includes('cat-ears-headband')).toBe(l.id !== 'egirl')
    }
    expect(wornOn(LOOKS.goth, [])).toEqual([])
  })
})
