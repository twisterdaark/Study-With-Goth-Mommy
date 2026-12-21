import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SCENES, Scene, sceneArt } from '../../components/Scene'
import type { SceneId } from '../settings'

const ALL: SceneId[] = ['library', 'cathedral', 'attic', 'graveyard', 'parlour', 'beach']

describe('study rooms', () => {
  it('lists every room once, the beach included', () => {
    expect(SCENES.map((s) => s.id).sort()).toEqual([...ALL].sort())
  })
  it('gives every room its own painting', () => {
    const art = ALL.map(sceneArt)
    expect(new Set(art).size).toBe(ALL.length)
  })
  it.each(ALL)('draws %s with its painting and some motion', (id) => {
    const html = renderToStaticMarkup(<Scene id={id} />)
    expect(html).toContain('<image')
    expect(html).toMatch(/class="(flame|fire|glow|beam|fog|wash)/)
  })
  it('freezes a still scene and thins a lite one', () => {
    expect(renderToStaticMarkup(<Scene id="beach" still />)).toContain('scene scene-beach still')
    const full = renderToStaticMarkup(<Scene id="graveyard" />).length
    const lite = renderToStaticMarkup(<Scene id="graveyard" lite />).length
    expect(lite).toBeLessThan(full)
  })
})
