import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown } from '../../components/Markdown'
import { plain } from '../../components/board/Diagram'
import { ankiField } from '../anki'
import { dropMathSigns, escapeMoney } from '../money'
import { speakable } from '../voice'

const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>)
const formulas = (md: string) => html(md).match(/class="katex"/g)?.length ?? 0
const words = (md: string) => html(md).replace(/<math[\s\S]*?<\/math>/g, '').replace(/<[^>]+>/g, '')

const HURDLE =
  'A company requires a hurdle rate of 15%. A proposed program costs $200,000 and is expected to generate $26,000 of additional annual profit. Using $\\text{ROI} = \\frac{\\text{return}}{\\text{investment}}$, what should management do?'

describe('money next to formulas', () => {
  it('keeps the hurdle rate question readable', () => {
    expect(words(HURDLE)).toContain('costs $200,000 and is expected to generate $26,000 of additional annual profit. Using ')
    expect(formulas(HURDLE)).toBe(1)
  })
  it.each([
    'It costs $5 and $10.',
    'Between $5-$10 a day',
    'Revenue of $1.2M, costs of $0.9M',
    'She has $10 + $5 = $15',
    'Pay $200 (about €180) or $250',
    'From 5$ to 10$',
    'It is 5$-10$ now',
    'Only $40 left',
    'السعر $200 والتكلفة $150',
    'Each unit earns $26,000/$200,000',
  ])('shows money as money: %s', (t) => {
    expect(formulas(t)).toBe(0)
    expect(words(t)).toBe(t)
  })
  it.each(['$x^2$', '$2x + 3 = 7$', '$200{,}000$', '$E = mc^2$ holds', '$ x + 1 $', '$5 \\text{ and } 6$', '$\\frac{net income}{total assets}$', '$3 \\times 10^8$ m/s', '$n$', '$[0, 1)$', '$30$'])(
    'keeps formulas: %s',
    (t) => {
      expect(formulas(t)).toBe(1)
      expect(escapeMoney(t)).toBe(t)
    },
  )
  it('tells them apart in one line', () => {
    const t = 'Price $p$ rises from $5 to $8 when $q = 10 - p$ falls by $3.'
    expect(formulas(t)).toBe(2)
    expect(words('Fee is $40 when $x = 3$')).toContain('Fee is $40 when ')
    expect(formulas('Fee is $40 when $x = 3$')).toBe(1)
  })
  it('leaves code, display math and signs that are already escaped', () => {
    for (const t of ['`$5 and $6`', '$$a + b$$', 'costs \\$5 and \\$6']) expect(escapeMoney(t)).toBe(t)
    expect(html('$$Profit = $26,000$$')).not.toContain('katex-error')
    expect(html('$\\$200{,}000 \\times 0.13$')).not.toContain('katex-error')
  })
  it('reads, prints and draws money too', () => {
    expect(speakable('It costs $200,000 and earns $26,000.')).toBe('It costs $200,000 and earns $26,000.')
    expect(ankiField('Costs $200,000 and earns $26,000 with $r$')).toBe('Costs $200,000 and earns $26,000 with \\(r\\)')
    expect(dropMathSigns('$x$ costs $5 or $6')).toBe('x costs $5 or $6')
    expect(plain('Invest $200,000 at $r$')).toBe('Invest $200,000 at r')
  })
})
