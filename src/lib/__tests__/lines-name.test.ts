import { describe, expect, it } from 'vitest'
import { noName } from '../lines'

describe('names in lines', () => {
  it('fills the name in', () => {
    expect(noName('Hi, {you}. What’s up?', 'Sam')).toBe('Hi, Sam. What’s up?')
    expect(noName('Nice{you,}!', 'Sam')).toBe('Nice, Sam!')
  })
  it('drops the name and its comma when there is none', () => {
    expect(noName('Mm, there you are, {you}. Talk to me.', '')).toBe('Mm, there you are. Talk to me.')
    expect(noName('Hey, {you}. I’m listening.', '')).toBe('Hey. I’m listening.')
    expect(noName('Nice{you,}!', '')).toBe('Nice!')
    expect(noName('{you}, look at this.', '')).toBe('look at this.')
  })
})
