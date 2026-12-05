/**
 * Maths question engine. Pure: all randomness is passed in, so a seed repeats a
 * round. Fractions are written "n/d"; the screen draws them stacked.
 */
import { t } from '../i18n'

export type Level = 'easy' | 'medium' | 'hard'
export type Topic = 'number' | 'addSubtract' | 'multiplyDivide' | 'fractions' | 'measures'
export const TOPICS: readonly Topic[] = ['number', 'addSubtract', 'multiplyDivide', 'fractions', 'measures']

export type QuestionKind =
  | 'placeValue'
  | 'round10'
  | 'round100'
  | 'roman'
  | 'add'
  | 'subtract'
  | 'multiply'
  | 'divide'
  | 'addFractions'
  | 'subtractFractions'
  | 'equivalent'
  | 'tenths'
  | 'perimeterRectangle'
  | 'perimeterSquare'
  | 'perimeterTriangle'
  | 'round1000'
  | 'roundWhole'
  | 'roundLarge'
  | 'negative'
  | 'factor'
  | 'square'
  | 'cube'
  | 'prime'
  | 'order'
  | 'addThousands'
  | 'addDecimal'
  | 'subtractDecimal'
  | 'times10'
  | 'times1000'
  | 'divide10'
  | 'divide1000'
  | 'remainder'
  | 'hundredths'
  | 'largerThan'
  | 'percentOf'
  | 'addUnlike'
  | 'subtractUnlike'
  | 'mixed'
  | 'perimeterSquares'
  | 'areaRectangle'
  | 'areaCut'
  | 'areaTriangle'
  | 'volume'

export interface Choice {
  readonly text: string
  /** Numeric value, so that equal answers (1/2 and 2/4) are never both offered. */
  readonly value: number
}

export interface Question {
  readonly topic: Topic
  readonly level: Level
  readonly kind: QuestionKind
  /** The numbers the question was built from. */
  readonly args: readonly number[]
  readonly prompt: string
  readonly choices: readonly Choice[]
  readonly answerIndex: number
  readonly hint: string
}

type Random = () => number

interface Draft {
  readonly args: readonly number[]
  readonly params: Record<string, string | number>
  /** Only when the hint's numbers differ from the prompt's. */
  readonly hintParams?: Record<string, string | number>
  /** Only when one kind needs a different hint at some level. */
  readonly hintKey?: string
  readonly allowNegative?: boolean
  readonly answer: Choice
  /** Likely mistakes, most telling first. */
  readonly mistakes: readonly Choice[]
  /** Nearby wrong answer number `i` (1, 2, ...), used when mistakes run out. */
  readonly nearby: (i: number) => Choice
}

const CHOICE_COUNT = 4
const CORE_TABLES = [2, 3, 4, 5, 8, 10]
const CORE_TABLE_CHANCE = 0.7
/** Tables from easiest to hardest to count up in. */
const EASE_ORDER = [10, 2, 5, 11, 3, 4, 8, 9, 6, 7, 12]
const MAX_ROMAN_PER_ROUND = 2

const int = (random: Random, min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)]

/** Redraws until `ok`. The conditions used here pass often, so this ends quickly. */
function draw<T>(make: () => T, ok: (value: T) => boolean): T {
  for (let i = 0; i < 1000; i += 1) {
    const value = make()
    if (ok(value)) return value
  }
  throw new Error('No suitable question numbers found')
}

/** Commas from 10,000 up, as printed in school books. */
const fmt = (n: number): string => (Number.isInteger(n) && Math.abs(n) >= 10000 ? n.toLocaleString('en-GB') : String(n))

const num = (value: number): Choice => ({ text: fmt(value), value })
const fraction = (n: number, d: number): Choice => ({ text: `${n}/${d}`, value: n / d })
const decimal = (value: number): Choice => {
  const rounded = Math.round(value * 1000) / 1000
  return { text: String(rounded), value: rounded }
}
const mixedNumber = (whole: number, n: number, d: number): Choice => ({ text: `${whole} ${n}/${d}`, value: whole + n / d })

/** A numeric draft: wrong answers fall back to steps either side of the right one. */
function numeric(args: readonly number[], params: Draft['params'], answer: number, mistakes: readonly number[], step = 1): Draft {
  return {
    args,
    params,
    answer: num(answer),
    mistakes: mistakes.map(num),
    nearby: (i) => num(answer + (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * step),
  }
}

const ROMAN: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
]

function roman(n: number): string {
  let rest = n
  return ROMAN.reduce((text, [value, letters]) => {
    const times = Math.floor(rest / value)
    rest -= times * value
    return text + letters.repeat(times)
  }, '')
}

/** Round n to the nearest `to`; wrong answers go the wrong way or use the wrong place. */
function rounded(args: readonly number[], n: number, to: number, wrongTo: number, params: Draft['params']): Draft {
  const answer = Math.round(n / to) * to
  const down = Math.floor(n / to) * to
  const wrongWay = answer === down ? down + to : down
  return numeric(args, params, answer, [wrongWay, Math.round(n / wrongTo) * wrongTo, n], to)
}

function rounding(random: Random, to: 10 | 100 | 1000): Draft {
  const [min, max] = { 10: [11, 999], 100: [101, 999], 1000: [1001, 9999] }[to]
  const n = draw(() => int(random, min, max), (v) => v % to !== 0)
  return rounded([n], n, to, to === 10 ? 100 : to / 10, { n: fmt(n) })
}

/** True when adding the two numbers carries in at least one column. */
const carries = (a: number, b: number): boolean => (a % 10) + (b % 10) > 9 || (Math.floor(a / 10) % 10) + (Math.floor(b / 10) % 10) > 9
/** True when subtracting b from a needs an exchange in at least one column. */
const exchanges = (a: number, b: number): boolean => a % 10 < b % 10 || Math.floor(a / 10) % 10 < Math.floor(b / 10) % 10

const columns = (a: number, b: number, test: (x: number, y: number) => boolean): boolean =>
  [1, 10, 100, 1000].some((place) => test(Math.floor(a / place) % 10, Math.floor(b / place) % 10))
const carries4 = (a: number, b: number): boolean => columns(a, b, (x, y) => x + y > 9)
const exchanges4 = (a: number, b: number): boolean => columns(a, b, (x, y) => x < y)

/** Digit-by-digit sum or difference with the carry or exchange forgotten. */
function columnwise(a: number, b: number, op: (x: number, y: number) => number): number {
  return [1000, 100, 10, 1].reduce((total, place) => total + op(Math.floor(a / place) % 10, Math.floor(b / place) % 10) * place, 0)
}

function table(random: Random): number {
  return random() < CORE_TABLE_CHANCE ? pick(random, CORE_TABLES) : int(random, 2, 12)
}

/** A question made of two whole numbers and one answer. */
const sum = (a: number, b: number, answer: number, mistakes: readonly number[], step = 1): Draft =>
  numeric([a, b], { a: fmt(a), b: fmt(b) }, answer, mistakes, step)

const isPrime = (n: number): boolean => n > 1 && Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).every((f) => n % f !== 0)
const range = (min: number, max: number): number[] => Array.from({ length: max - min + 1 }, (_, i) => min + i)

function shuffled<T>(random: Random, items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = int(random, 0, i)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** A number with one decimal place that is not whole. */
const oneDecimal = (random: Random): number => draw(() => int(random, 11, 999), (v) => v % 10 !== 0) / 10

function percentOf(random: Random, level: Level): Draft {
  const pct = pick(random, level === 'medium' ? [10, 25, 50] : [5, 10, 20, 25, 30, 50, 75])
  // Smallest number with a whole result for each percentage, times a multiplier.
  const unit = { 5: 20, 10: 10, 20: 5, 25: 4, 30: 10, 50: 2, 75: 4 }[pct]!
  const n = unit * int(random, 2, 40)
  const answer = (pct * n) / 100
  return numeric([pct, n], { a: pct, b: n }, answer, [n - answer, n / 10, pct, answer * 2])
}

/** Two fractions whose second denominator is a multiple of the first, total below 1. */
function unlike(random: Random, subtract: boolean): Draft {
  const [d1, k, n1, n2] = draw(
    () => {
      const d = int(random, 2, 6)
      const times = int(random, 2, 3)
      return [d, times, int(random, 1, d - 1), int(random, 1, d * times - 1)]
    },
    ([d, times, a, b]) => (subtract ? a * times > b : a * times + b < d * times),
  )
  const d2 = d1 * k
  const top = subtract ? n1 * k - n2 : n1 * k + n2
  const straight = subtract ? Math.abs(n1 - n2) : n1 + n2
  return {
    args: [n1, d1, n2, d2],
    params: { a: `${n1}/${d1}`, b: `${n2}/${d2}` },
    answer: fraction(top, d2),
    // Working straight across without making the denominators match.
    mistakes: [fraction(straight, d1 + d2), fraction(straight, d2), fraction(straight, d1)],
    nearby: (i) => fraction(top + i, d2),
  }
}

const BUILDERS: Record<QuestionKind, (random: Random, level: Level) => Draft> = {
  placeValue: (random) => {
    const n = draw(() => int(random, 100, 999), (v) => !String(v).includes('0'))
    const place = pick(random, [1, 10, 100])
    const digit = Math.floor(n / place) % 10
    return numeric([n, place], { n, digit: digitName(n, place) }, digit * place, [digit, digit * 10, digit * 100, digit * 1000])
  },
  round10: (random) => rounding(random, 10),
  round100: (random) => rounding(random, 100),
  roman: (random, level) => {
    const [min, max] = { easy: [1, 20], medium: [21, 100], hard: [101, 1000] }[level]
    const n = int(random, min, max)
    // Reading IV as VI (and the reverse) is the usual slip: two either side.
    const offsets = level === 'easy' ? [2, -2, 5] : level === 'medium' ? [2, -2, 20] : [20, -20, 100]
    const draft = numeric([n], { numeral: roman(n) }, n, offsets.map((o) => n + o).filter((v) => v > 0))
    return level === 'easy' ? draft : { ...draft, hintKey: 'romanLarge' }
  },
  add: (random, level) => {
    if (level === 'medium') {
      const [a, b] = draw(
        () => [int(random, 1000, 8999), int(random, 1000, 8999)],
        ([x, y]) => x + y <= 9999 && carries4(x, y),
      )
      return sum(a, b, a + b, [columnwise(a, b, (x, y) => (x + y) % 10), a + b - 100, a + b + 1000], 10)
    }
    const [a, b] = draw(
      () => [int(random, 100, 899), int(random, 100, 899)],
      ([x, y]) => x + y <= 999 && carries(x, y),
    )
    const forgotten = columnwise(a, b, (x, y) => (x + y) % 10)
    return numeric([a, b], { a, b }, a + b, [forgotten, a + b - 10, a + b + 100], 10)
  },
  subtract: (random, level) => {
    if (level === 'medium') {
      const [a, b] = draw(
        () => [int(random, 1001, 9999), int(random, 1000, 9998)],
        ([x, y]) => x > y && exchanges4(x, y),
      )
      return sum(a, b, a - b, [columnwise(a, b, (x, y) => Math.abs(x - y)), a - b + 100, a - b + 1000], 10)
    }
    const [a, b] = draw(
      () => [int(random, 101, 999), int(random, 100, 998)],
      ([x, y]) => x > y && exchanges(x, y),
    )
    const smallerFromLarger = columnwise(a, b, (x, y) => Math.abs(x - y))
    return numeric([a, b], { a, b }, a - b, [smallerFromLarger, a - b + 10, a - b + 100], 10)
  },
  multiply: (random, level) => {
    if (level !== 'easy') {
      const a = level === 'medium' ? int(random, 12, 999) : int(random, 11, 30)
      const b = level === 'medium' ? int(random, 2, 9) : int(random, 11, 30)
      return {
        ...sum(a, b, a * b, [a * (b - 1), a * b - 10, a * b + 100, a + b], 10),
        hintKey: level === 'medium' ? 'multiplyLong' : 'multiplyTeens',
      }
    }
    const [a, b] = [table(random), int(random, 2, 12)]
    const [step, times] = EASE_ORDER.indexOf(a) <= EASE_ORDER.indexOf(b) ? [a, b] : [b, a]
    return {
      ...numeric([a, b], { a, b }, a * b, [a * (b + 1), a * (b - 1), a + b], a),
      hintParams: { a: step, b: times },
    }
  },
  divide: (random) => {
    const [divisor, quotient] = [table(random), int(random, 2, 12)]
    const a = divisor * quotient
    return numeric([a, divisor], { a, b: divisor }, quotient, [quotient + 1, quotient - 1, a - divisor])
  },
  addFractions: (random) => {
    const d = int(random, 3, 10)
    // Totals stay below a whole, so the answer is never written like 4/4.
    const n1 = int(random, 1, d - 2)
    const n2 = int(random, 1, d - 1 - n1)
    const sum = n1 + n2
    return {
      args: [n1, n2, d],
      params: { a: `${n1}/${d}`, b: `${n2}/${d}` },
      answer: fraction(sum, d),
      mistakes: [fraction(sum, d * 2), fraction(Math.abs(n1 - n2), d), fraction(sum + 1, d)],
      nearby: (i) => fraction(sum + 1 + i, d),
    }
  },
  subtractFractions: (random) => {
    const d = int(random, 3, 10)
    const n1 = int(random, 2, d)
    const n2 = int(random, 1, n1 - 1)
    const left = n1 - n2
    return {
      args: [n1, n2, d],
      params: { a: `${n1}/${d}`, b: `${n2}/${d}` },
      answer: fraction(left, d),
      mistakes: [fraction(n1 + n2, d), fraction(left, d * 2), fraction(left + 1, d)],
      nearby: (i) => fraction(left + 1 + i, d),
    }
  },
  equivalent: (random, level) => {
    const d = int(random, 2, level === 'easy' ? 6 : 10)
    const n = int(random, 1, d - 1)
    const k = int(random, 2, level === 'easy' ? 4 : 5)
    return {
      args: [n, d, k],
      params: { a: `${n}/${d}` },
      answer: fraction(n * k, d * k),
      // Adding the same number to top and bottom, or scaling only one of them.
      mistakes: [fraction(n + k, d + k), fraction(n * k, d), fraction(n, d * k)],
      nearby: (i) => fraction(n * k + i, d * k),
    }
  },
  tenths: (random) => {
    const n = int(random, 1, 9)
    return {
      args: [n],
      params: { a: `${n}/10` },
      answer: decimal(n / 10),
      mistakes: [decimal(n / 100), decimal(n), decimal(10 + n / 10)],
      nearby: (i) => decimal((n + i) / 10),
    }
  },
  perimeterRectangle: (random) => {
    const [w, h] = draw(
      () => [int(random, 2, 12), int(random, 2, 12)],
      // Length first, and always the longer side.
      ([x, y]) => x > y,
    )
    return numeric([w, h], { a: w, b: h }, 2 * (w + h), [w * h, w + h, 2 * w + h], 2)
  },
  perimeterSquare: (random) => {
    const side = int(random, 2, 12)
    return numeric([side], { a: side }, 4 * side, [side * side, 2 * side, 3 * side], 2)
  },
  perimeterTriangle: (random) => {
    const [a, b, c] = draw(
      () => [int(random, 3, 12), int(random, 3, 12), int(random, 3, 12)],
      ([x, y, z]) => x + y > z && x + z > y && y + z > x,
    )
    return numeric([a, b, c], { a, b, c }, a + b + c, [a + b, 2 * (a + b), a + b + c + 2])
  },
  round1000: (random) => rounding(random, 1000),
  roundWhole: (random) => {
    const x = oneDecimal(random)
    return rounded([x], x, 1, 10, { n: x })
  },
  roundLarge: (random) => {
    const to = pick(random, [1000, 10000, 100000])
    const n = draw(() => int(random, 100000, 9999999), (v) => v % to !== 0)
    return rounded([n, to], n, to, to === 1000 ? 10000 : to / 10, { n: fmt(n), to: fmt(to) })
  },
  negative: (random) => {
    const a = int(random, 1, 10)
    const b = int(random, a + 1, a + 10)
    return { ...sum(a, b, a - b, [b - a, -(a + b), a - b - 1]), allowNegative: true }
  },
  factor: (random) => {
    const n = draw(() => int(random, 12, 60), (v) => !isPrime(v))
    const factor = pick(random, range(2, n - 1).filter((f) => n % f === 0))
    // Multiples are the usual mix-up with factors.
    const others = shuffled(random, range(2, n - 1).filter((v) => n % v !== 0))
    return numeric([n], { n }, factor, [n * 2, ...others])
  },
  square: (random) => {
    const a = int(random, 2, 12)
    return numeric([a], { a }, a * a, [a * 2, a * (a + 1), a + 2])
  },
  cube: (random) => {
    const a = int(random, 2, 10)
    return numeric([a], { a }, a ** 3, [a * 3, a * a, a ** 3 + a])
  },
  prime: (random) => {
    const lo = int(random, 10, 80)
    const all = range(lo, lo + 10)
    const answer = pick(random, all.filter(isPrime))
    const composite = shuffled(random, all.filter((v) => !isPrime(v)))
    // Odd composites look most like primes.
    const mistakes = [...composite.filter((v) => v % 2 === 1), ...composite.filter((v) => v % 2 === 0)]
    return numeric([lo, lo + 10], { a: lo, b: lo + 10 }, answer, mistakes)
  },
  order: (random) => {
    const [a, b, c] = [int(random, 2, 12), int(random, 2, 12), int(random, 2, 12)]
    const answer = a + b * c
    return numeric([a, b, c], { a, b, c }, answer, [(a + b) * c, a * b + c, a + b + c])
  },
  addThousands: (random, level) => {
    const [min, max] = level === 'medium' ? [11, 89] : [100, 899]
    const [a, b] = [int(random, min, max) * 1000, int(random, min, max) * 1000]
    return sum(a, b, a + b, [a + b - 10000, a + b + 1000, a + b + 10000], 1000)
  },
  addDecimal: (random) => {
    const [a, b] = [oneDecimal(random), oneDecimal(random)]
    const total = Math.round((a + b) * 10) / 10
    return {
      args: [a, b],
      params: { a, b },
      answer: decimal(total),
      mistakes: [decimal(total - 1), decimal(total + 0.1), decimal(total + 10)],
      nearby: (i) => decimal(total + i / 10),
    }
  },
  subtractDecimal: (random) => {
    const [a, b] = draw(() => [oneDecimal(random), oneDecimal(random)], ([x, y]) => x > y)
    const left = Math.round((a - b) * 10) / 10
    return {
      args: [a, b],
      params: { a, b },
      answer: decimal(left),
      mistakes: [decimal(left + 1), decimal(left + 0.2), decimal(left + 10)],
      nearby: (i) => decimal(left + i / 10),
    }
  },
  times10: (random) => {
    const a = int(random, 2, 999)
    const b = pick(random, [10, 100])
    return sum(a, b, a * b, [a * b * 10, (a * b) / 10, a + b], b)
  },
  times1000: (random) => {
    const a = int(random, 2, 999)
    return sum(a, 1000, a * 1000, [a * 100, a * 10000, a + 1000], 1000)
  },
  divide10: (random) => {
    const b = pick(random, [10, 100])
    const q = int(random, 2, 999)
    return sum(q * b, b, q, [q * 10, q * 100, q + 10])
  },
  divide1000: (random) => {
    const q = int(random, 2, 999)
    return sum(q * 1000, 1000, q, [q * 10, q * 100, q + 10])
  },
  remainder: (random) => {
    const b = int(random, 3, 12)
    const a = draw(() => int(random, 20, 150), (v) => v % b !== 0)
    const r = a % b
    return sum(a, b, r, [Math.floor(a / b), b - r, r + 1])
  },
  hundredths: (random) => {
    const n = int(random, 1, 99)
    return {
      args: [n],
      params: { a: `${n}/100` },
      answer: decimal(n / 100),
      mistakes: [decimal(n / 10), decimal(n / 1000), decimal(n)],
      nearby: (i) => decimal((n + i) / 100),
    }
  },
  largerThan: (random) => {
    const d = int(random, 2, 6)
    const n = int(random, 1, d - 1)
    // Enough parts that three smaller fractions fit underneath n/d.
    const k = Math.max(2, Math.ceil(4 / n))
    const parts = d * k
    const smaller = shuffled(random, range(1, n * k - 1))
    const top = int(random, n * k + 1, parts)
    return {
      args: [n, d],
      params: { a: `${n}/${d}` },
      answer: fraction(top, parts),
      mistakes: smaller.map((v) => fraction(v, parts)),
      nearby: (i) => fraction(i, parts * 10),
    }
  },
  percentOf,
  addUnlike: (random) => unlike(random, false),
  subtractUnlike: (random) => unlike(random, true),
  mixed: (random) => {
    const d = int(random, 2, 8)
    const whole = int(random, 1, 5)
    const rest = int(random, 1, d - 1)
    const n = whole * d + rest
    return {
      args: [n, d],
      params: { a: `${n}/${d}` },
      answer: mixedNumber(whole, rest, d),
      mistakes: [mixedNumber(whole + 1, rest, d), mixedNumber(whole, d - rest, d), mixedNumber(rest, whole, d)],
      nearby: (i) => mixedNumber(whole + 1 + i, rest, d),
    }
  },
  perimeterSquares: (random) => {
    const side = int(random, 2, 12)
    const count = int(random, 2, 4)
    return sum(side, count, 2 * side * (count + 1), [4 * side * count, side * side * count, side * (count + 3)], 2)
  },
  areaRectangle: (random) => {
    const [l, w] = draw(() => [int(random, 3, 20), int(random, 2, 15)], ([x, y]) => x > y)
    return sum(l, w, l * w, [2 * (l + w), l + w, l * w + l])
  },
  areaCut: (random) => {
    const [a, b] = [int(random, 5, 20), int(random, 5, 20)]
    const c = int(random, 2, Math.min(a, b) - 1)
    const area = a * b - c * c
    return numeric([a, b, c], { a, b, c }, area, [a * b, a * b + c * c, a * b - c])
  },
  areaTriangle: (random) => {
    const [base, height] = draw(() => [int(random, 3, 20), int(random, 2, 20)], ([x, y]) => (x * y) % 2 === 0)
    const area = (base * height) / 2
    return sum(base, height, area, [base * height, base + height, area + base])
  },
  volume: (random) => {
    const [l, w, h] = [int(random, 2, 10), int(random, 2, 10), int(random, 2, 10)]
    const v = l * w * h
    return numeric([l, w, h], { a: l, b: w, c: h }, v, [l * w + h, l + w + h, l * w, v + l])
  },
}

/** The digit asked about, as written; named by position when it appears twice. */
function digitName(n: number, place: number): string {
  const digit = String(Math.floor(n / place) % 10)
  const repeated = String(n).split(digit).length > 2
  return repeated ? `${digit} ${t(`maths.places.${place}`)}` : digit
}

const KINDS: Record<Level, Record<Topic, readonly QuestionKind[]>> = {
  easy: {
    number: ['placeValue', 'round10', 'round100', 'roman'],
    addSubtract: ['add', 'subtract'],
    multiplyDivide: ['multiply', 'divide'],
    fractions: ['addFractions', 'subtractFractions', 'equivalent', 'tenths'],
    measures: ['perimeterRectangle', 'perimeterSquare', 'perimeterTriangle'],
  },
  medium: {
    number: ['round1000', 'roundWhole', 'negative', 'roman', 'factor', 'square'],
    addSubtract: ['add', 'subtract', 'addThousands'],
    multiplyDivide: ['multiply', 'times10', 'divide10'],
    fractions: ['equivalent', 'hundredths', 'largerThan', 'percentOf'],
    measures: ['perimeterSquares', 'areaRectangle'],
  },
  hard: {
    number: ['prime', 'cube', 'roman', 'order', 'roundLarge'],
    addSubtract: ['addDecimal', 'subtractDecimal', 'addThousands'],
    multiplyDivide: ['times1000', 'divide1000', 'remainder', 'multiply'],
    fractions: ['addUnlike', 'subtractUnlike', 'mixed', 'percentOf'],
    measures: ['areaCut', 'areaTriangle', 'volume'],
  },
}

const key = (value: number): number => Math.round(value * 1e6)

/** Three wrong choices that differ in value from the answer and each other. */
function wrongChoices(draft: Draft): Choice[] {
  const seen = new Set([key(draft.answer.value)])
  const wrong: Choice[] = []
  const offer = (choice: Choice): void => {
    if (wrong.length >= CHOICE_COUNT - 1 || (choice.value < 0 && !draft.allowNegative) || seen.has(key(choice.value))) return
    seen.add(key(choice.value))
    wrong.push(choice)
  }
  draft.mistakes.forEach(offer)
  for (let i = 1; wrong.length < CHOICE_COUNT - 1; i += 1) offer(draft.nearby(i))
  return wrong
}

export function generateQuestion(level: Level, topic: Topic, random: Random): Question {
  const kind = pick(random, KINDS[level][topic])
  const draft = BUILDERS[kind](random, level)
  const answerIndex = int(random, 0, CHOICE_COUNT - 1)
  const choices = wrongChoices(draft)
  choices.splice(answerIndex, 0, draft.answer)
  return {
    topic,
    level,
    kind,
    args: draft.args,
    prompt: t(`maths.prompts.${kind}`, draft.params),
    choices,
    answerIndex,
    hint: t(`maths.hints.${draft.hintKey ?? kind}`, draft.hintParams ?? draft.params),
  }
}

/** `count` questions with no prompt repeated and only a few Roman numeral ones. */
export function generateRound(level: Level, topic: Topic, count: number, random: Random): Question[] {
  const prompts = new Set<string>()
  let romans = 0
  return Array.from({ length: count }, () => {
    const question = draw(
      () => generateQuestion(level, topic, random),
      (q) => !prompts.has(q.prompt) && (q.kind !== 'roman' || romans < MAX_ROMAN_PER_ROUND),
    )
    if (question.kind === 'roman') romans += 1
    prompts.add(question.prompt)
    return question
  })
}
