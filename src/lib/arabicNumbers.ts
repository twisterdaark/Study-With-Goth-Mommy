// Numbers written out in Arabic words, for reading aloud: her own voice is an English one, so digits inside an
// Arabic sentence would otherwise come out in English.

const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const ONES_ARZ = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة']
const TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر']
const TEENS_ARZ = ['عشرة', 'حداشر', 'اتناشر', 'تلتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمنتاشر', 'تسعتاشر']
const TENS = ['', '', 'عشر', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع']
const TENS_ARZ = ['', '', 'عشر', 'تلات', 'أربع', 'خمس', 'ست', 'سبع', 'تمان', 'تسع']
const HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة']
const HUNDREDS_ARZ = ['', 'مية', 'ميتين', 'تلتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنمية', 'تسعمية']

/** 45 as "خمسة وأربعون" (standard) or "خمسة وأربعين" (Egyptian). Up to 999,999,999. */
export function numberWords(n: number, egyptian = false): string {
  const parts: string[] = []
  const scale = (count: number, one: string, two: string, few: string, many: string) => {
    if (!count) return
    if (count === 1) parts.push(one)
    else if (count === 2) parts.push(two)
    else parts.push(`${numberWords(count, egyptian)} ${count <= 10 ? few : many}`)
  }
  scale(Math.floor(n / 1_000_000), 'مليون', egyptian ? 'اتنين مليون' : 'مليونان', egyptian ? 'مليون' : 'ملايين', 'مليون')
  scale(Math.floor((n % 1_000_000) / 1000), 'ألف', egyptian ? 'ألفين' : 'ألفان', 'آلاف', 'ألف')
  const h = Math.floor((n % 1000) / 100)
  const r = n % 100
  if (h) parts.push((egyptian ? HUNDREDS_ARZ : HUNDREDS)[h])
  const ones = egyptian ? ONES_ARZ : ONES
  if (r >= 20) {
    if (r % 10) parts.push(ones[r % 10])
    parts.push((egyptian ? TENS_ARZ : TENS)[Math.floor(r / 10)] + (egyptian ? 'ين' : 'ون'))
  } else if (r >= 10) parts.push((egyptian ? TEENS_ARZ : TEENS)[r - 10])
  else if (r || !parts.length) parts.push(ones[r])
  return parts.join(' و').replace(/مئتان (ألف|مليون)/g, 'مئتا $1')
}

/** The numbers and percent signs of an Arabic line as words. Digits stuck to Latin letters (H2O, x2) stay as they are. */
export function sayNumbers(text: string, egyptian = false): string {
  const western = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/٬/g, ',').replace(/٪/g, '%')
  return western.replace(/(?<![A-Za-z\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(\s?%)?(?![A-Za-z\d])/g, (all, whole: string, part?: string, percent?: string) => {
    const digits = whole.replace(/,/g, '')
    if (digits.length > 9) return all
    // 007 and 3.14 after the point are read digit by digit
    const each = (s: string) => [...s].map((d) => numberWords(Number(d), egyptian)).join(' ')
    const said = /^0\d/.test(digits) ? each(digits) : numberWords(Number(digits), egyptian)
    return `${said}${part ? ` فاصلة ${each(part)}` : ''}${percent ? (egyptian ? ' في المية' : ' بالمئة') : ''}`
  })
}
