import { describe, expect, it } from 'vitest'
import { EXPRESSIONS } from '../face'
import { GIRL_IDS } from '../girls'
import { LOOKS, lookFor, mixHex, paletteOf, tintSkin } from '../looks'
import { BUST, FULL } from '../rigs'

describe('looks', () => {
  it('gives every girl her own look and a plain look', () => {
    for (const g of GIRL_IDS) {
      expect(lookFor(g, 'goth').id).toBe(g)
      expect(lookFor(g, 'plain').id).toBe(`${g}-plain`)
      expect(lookFor(g, 'plain').extras).toContain('glasses')
    }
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
    expect(tintSkin('#ffffff', LOOKS.gyaru)).toBe(LOOKS.gyaru.skin)
    expect(tintSkin('#808080', LOOKS.goth)).toBe('#808080')
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
  it('has a face for every mood', () => {
    for (const e of Object.values(EXPRESSIONS)) expect(e.eyes).toBeTruthy()
  })
  it('places look anchors inside each picture', () => {
    for (const r of [BUST, FULL]) {
      for (const p of [r.look.c, r.look.lobe, r.look.pendant, r.look.clip]) {
        expect(p.x).toBeGreaterThan(0)
        expect(p.x).toBeLessThan(r.w)
        expect(p.y).toBeGreaterThan(0)
        expect(p.y).toBeLessThan(r.h)
      }
    }
  })
})
