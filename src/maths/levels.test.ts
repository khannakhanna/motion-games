import { describe, expect, it } from 'vitest'
import { type Question, TOPICS, type Topic, generateQuestion, generateRound } from './questions'

const SEEDS = 2000
const LONG = 60000

type MathLevel = 'medium' | 'hard'
const LEVELS: MathLevel[] = ['medium', 'hard']

/** Seeded PRNG (mulberry32) so every run sees the same questions. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const KINDS: Record<MathLevel, Record<Topic, string[]>> = {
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

const ARG_COUNT: Record<string, number> = {
  round1000: 1,
  roundWhole: 1,
  negative: 2,
  roman: 1,
  factor: 1,
  square: 1,
  add: 2,
  subtract: 2,
  addThousands: 2,
  multiply: 2,
  times10: 2,
  divide10: 2,
  equivalent: 3,
  hundredths: 1,
  largerThan: 2,
  percentOf: 2,
  perimeterSquares: 2,
  areaRectangle: 2,
  prime: 2,
  cube: 1,
  order: 3,
  roundLarge: 2,
  addDecimal: 2,
  subtractDecimal: 2,
  times1000: 2,
  divide1000: 2,
  remainder: 2,
  addUnlike: 4,
  subtractUnlike: 4,
  mixed: 2,
  areaCut: 3,
  areaTriangle: 2,
  volume: 3,
}

const MAX = Number.MAX_SAFE_INTEGER
const round6 = (x: number) => Math.round(x * 1e6) / 1e6
const inRange = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi
const isOneDecimal = (x: number) => Math.abs(x * 10 - Math.round(x * 10)) < 1e-9

function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false
  return true
}

/** Digit at position i (0 = units). */
const digitAt = (x: number, i: number) => Math.floor(x / 10 ** i) % 10

/** Some column of a 4-digit addition carries. */
function hasCarry(a: number, b: number): boolean {
  let carry = 0
  let any = false
  for (let i = 0; i < 4; i++) {
    const s = digitAt(a, i) + digitAt(b, i) + carry
    if (s >= 10) any = true
    carry = s >= 10 ? 1 : 0
  }
  return any
}

/** Some column of a 4-digit subtraction needs an exchange. */
function needsExchange(a: number, b: number): boolean {
  let borrow = 0
  let any = false
  for (let i = 0; i < 4; i++) {
    const d = digitAt(a, i) - digitAt(b, i) - borrow
    if (d < 0) {
      any = true
      borrow = 1
    } else borrow = 0
  }
  return any
}

/** Number as written in prompts: commas from 10000 up, "-" for negatives. */
function fmt(n: number): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(n)
  if (Number.isInteger(abs) && abs >= 10000) return sign + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return String(n)
}

const ROMAN_TABLE: Array<[number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

function toRoman(n: number): string {
  let rest = n
  let out = ''
  for (const [value, symbol] of ROMAN_TABLE) {
    while (rest >= value) {
      out += symbol
      rest -= value
    }
  }
  return out
}

function romanToInt(text: string): number {
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
  let total = 0
  for (let i = 0; i < text.length; i++) {
    const v = values[text[i]]
    const next = values[text[i + 1]] ?? 0
    total += v < next ? -v : v
  }
  return total
}

/** The value a choice's text shows, or null if it shows none. Commas are ignored. */
function parseChoiceText(text: string): number | null {
  const t = text.replace(/,/g, '').trim()
  const mixed = /^(\d+) (\d+)\/(\d+)$/.exec(t)
  if (mixed) return round6(Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]))
  const frac = /^(-?\d+)\/(\d+)$/.exec(t)
  if (frac) return round6(Number(frac[1]) / Number(frac[2]))
  if (/^[IVXLCDM]+$/.test(t)) return romanToInt(t)
  const num = /-?\d+(?:\.\d+)?/.exec(t)
  return num ? round6(Number(num[0])) : null
}

/** Correct value recomputed from kind and args. NaN for kinds checked by property instead. */
function expectedValue(q: Question): number {
  const a = q.args
  const [x, y, z] = a
  switch (q.kind) {
    case 'round1000':
      return Math.floor(x / 1000 + 0.5) * 1000
    case 'roundWhole':
      return Math.floor(x + 0.5)
    case 'negative':
      return x - y
    case 'roman':
      return x
    case 'square':
      return x * x
    case 'add':
    case 'addThousands':
      return x + y
    case 'subtract':
      return x - y
    case 'multiply':
    case 'times10':
    case 'times1000':
      return x * y
    case 'divide10':
    case 'divide1000':
    case 'equivalent':
      return x / y
    case 'hundredths':
      return x / 100
    case 'percentOf':
      return (x * y) / 100
    case 'perimeterSquares':
      return 2 * x * (y + 1)
    case 'areaRectangle':
      return x * y
    case 'cube':
      return x ** 3
    case 'order':
      return x + y * z
    case 'roundLarge':
      return Math.floor(x / y + 0.5) * y
    case 'addDecimal':
      return round6(x + y)
    case 'subtractDecimal':
      return round6(x - y)
    case 'remainder':
      return x % y
    case 'addUnlike':
      return x / y + a[2] / a[3]
    case 'subtractUnlike':
      return x / y - a[2] / a[3]
    case 'areaCut':
      return x * y - z * z
    case 'areaTriangle':
      return (x * y) / 2
    case 'volume':
      return x * y * z
    default:
      return Number.NaN
  }
}

/** Checks the correct answer: by recomputation, or by the kind's property. Returns an error or null. */
function answerError(q: Question): string | null {
  const correct = q.choices[q.answerIndex]
  const cv = round6(correct.value)
  const others = q.choices.filter((_, i) => i !== q.answerIndex)
  switch (q.kind) {
    case 'factor': {
      const n = q.args[0]
      if (!Number.isInteger(cv) || cv === 1 || cv === n || n % cv !== 0) return `factor: ${cv} is not a factor of ${n}`
      if (others.some((c) => Number.isInteger(c.value) && c.value !== 0 && n % c.value === 0))
        return `factor: another choice also divides ${n}`
      return null
    }
    case 'prime': {
      const [lo, hi] = q.args
      if (!isPrime(cv)) return `prime: correct ${cv} is not prime`
      if (others.some((c) => isPrime(c.value))) return 'prime: another choice is also prime'
      if (q.choices.some((c) => !inRange(c.value, lo, hi))) return `prime: a choice is outside ${lo}..${hi}`
      return null
    }
    case 'largerThan': {
      const ref = q.args[0] / q.args[1]
      const larger = q.choices.map((c, i) => ({ i, v: c.value })).filter((c) => c.v > ref)
      if (larger.length !== 1 || larger[0].i !== q.answerIndex) return `largerThan: ${larger.length} choices are larger`
      if (q.choices.some((c) => !/^\d+\/\d+$/.test(c.text))) return 'largerThan: a choice is not a fraction'
      return null
    }
    case 'mixed': {
      if (cv !== round6(q.args[0] / q.args[1])) return `mixed: correct ${cv} is not ${q.args[0]}/${q.args[1]}`
      if (q.choices.some((c) => !/^\d+ \d+\/\d+$/.test(c.text))) return 'mixed: a choice is not a mixed number'
      return null
    }
    default: {
      const exp = round6(expectedValue(q))
      if (cv !== exp) return `${q.kind}: correct ${cv}, expected ${exp} for args ${q.args}`
      const same = q.choices.filter((c) => round6(c.value) === exp).length
      return same === 1 ? null : `${q.kind}: ${same} choices equal the correct value`
    }
  }
}

/** Every number in args shows in the prompt (formatted), except roman's numeral and equivalent's k. */
function promptError(q: Question): string | null {
  if (q.kind === 'roman') return q.prompt.includes(toRoman(q.args[0])) ? null : `roman numeral missing: ${q.prompt}`
  const shown = q.kind === 'equivalent' ? q.args.slice(0, 2) : q.args
  const missing = shown.filter((v) => !q.prompt.includes(fmt(v)))
  return missing.length === 0 ? null : `args ${missing.join(',')} not in prompt: ${q.prompt}`
}

/** Commas from 10000 up, none below; no bare 5+ digit runs; no unicode minus. */
function formatError(text: string): string | null {
  for (const group of text.match(/\d{1,3}(?:,\d{3})+/g) ?? []) {
    if (Number(group.replace(/,/g, '')) < 10000) return `comma on a number under 10000: ${group}`
  }
  const bare = text.match(/(?<![\d,.])\d{5,}(?![\d,.])/g) ?? []
  if (bare.length > 0) return `number ${bare[0]} needs commas`
  if (/(^|[\s(])−\d/.test(text)) return 'unicode minus used as a negative sign instead of "-"'
  return null
}

/** The level's Easy-to-Hard limits from the spec. Returns a description of the first breach, or null. */
function limitViolation(level: MathLevel, q: Question): string | null {
  const a = q.args
  if (a.length !== ARG_COUNT[q.kind]) return `${q.kind}: ${a.length} args`
  const [x, y, z] = a
  switch (q.kind) {
    case 'round1000':
      return inRange(x, 1001, 9999) && x % 1000 !== 0 ? null : `round1000 n=${x}`
    case 'roundWhole':
      return x >= 1.1 && x <= 99.9 && isOneDecimal(x) && !Number.isInteger(x) ? null : `roundWhole x=${x}`
    case 'negative':
      return inRange(x, 1, 10) && inRange(y, x + 1, x + 10) ? null : `negative ${x},${y}`
    case 'roman':
      return level === 'medium'
        ? inRange(x, 21, 100) ? null : `roman ${x}`
        : inRange(x, 101, 1000) ? null : `roman ${x}`
    case 'factor':
      return inRange(x, 12, 60) && !isPrime(x) ? null : `factor n=${x}`
    case 'square':
      return inRange(x, 2, 12) ? null : `square ${x}`
    case 'add':
      return inRange(x, 1000, 8999) && inRange(y, 1000, 8999) && x + y <= 9999 && hasCarry(x, y)
        ? null
        : `add ${x},${y}`
    case 'subtract':
      return inRange(x, 1000, 9999) && inRange(y, 1000, 9999) && x > y && needsExchange(x, y)
        ? null
        : `subtract ${x},${y}`
    case 'addThousands': {
      const [lo, hi] = level === 'medium' ? [11000, 89000] : [100000, 899000]
      return [x, y].every((v) => v % 1000 === 0 && v >= lo && v <= hi) ? null : `addThousands ${x},${y}`
    }
    case 'multiply':
      return level === 'medium'
        ? inRange(x, 12, 999) && inRange(y, 2, 9) ? null : `multiply ${x}x${y}`
        : inRange(x, 11, 30) && inRange(y, 11, 30) ? null : `multiply ${x}x${y}`
    case 'times10':
      return inRange(x, 2, 999) && (y === 10 || y === 100) ? null : `times10 ${x},${y}`
    case 'divide10':
      return (y === 10 || y === 100) && x % y === 0 && inRange(x / y, 2, 999) ? null : `divide10 ${x},${y}`
    case 'equivalent':
      return inRange(y, 2, 10) && inRange(x, 1, y - 1) && inRange(z, 2, 5) ? null : `equivalent ${x},${y},${z}`
    case 'hundredths':
      return inRange(x, 1, 99) ? null : `hundredths ${x}`
    case 'largerThan':
      return inRange(x, 1, MAX) && inRange(y, 2, MAX) ? null : `largerThan ${x},${y}`
    case 'percentOf': {
      const pcts = level === 'medium' ? [10, 25, 50] : [5, 10, 20, 25, 30, 50, 75]
      return pcts.includes(x) && inRange(y, 1, MAX) && (x * y) % 100 === 0 ? null : `percentOf ${x},${y}`
    }
    case 'perimeterSquares':
      return inRange(x, 2, 12) && inRange(y, 2, 4) ? null : `perimeterSquares ${x},${y}`
    case 'areaRectangle':
      return inRange(y, 1, MAX) && x > y ? null : `areaRectangle ${x},${y}`
    case 'prime':
      return inRange(x, 10, 80) && y === x + 10 ? null : `prime ${x},${y}`
    case 'cube':
      return inRange(x, 2, 10) ? null : `cube ${x}`
    case 'order':
      return [x, y, z].every((v) => inRange(v, 2, 12)) ? null : `order ${x},${y},${z}`
    case 'roundLarge':
      return inRange(x, 100000, 9999999) && [1000, 10000, 100000].includes(y) && x % y !== 0
        ? null
        : `roundLarge ${x},${y}`
    case 'addDecimal':
    case 'subtractDecimal': {
      const ok = [x, y].every((v) => v >= 1.1 && v <= 99.9 && isOneDecimal(v))
      if (!ok) return `${q.kind} decimals ${x},${y}`
      if (q.kind === 'subtractDecimal' && !(x > y)) return `subtractDecimal ${x},${y}`
      return null
    }
    case 'times1000':
      return inRange(x, 2, 999) && y === 1000 ? null : `times1000 ${x},${y}`
    case 'divide1000':
      return y === 1000 && x % 1000 === 0 && inRange(x / 1000, 2, 999) ? null : `divide1000 ${x},${y}`
    case 'remainder':
      return inRange(y, 3, 12) && inRange(x, 20, 150) && x % y !== 0 ? null : `remainder ${x},${y}`
    case 'addUnlike':
    case 'subtractUnlike': {
      const [n1, d1, n2, d2] = a
      if (!(n1 >= 1 && n2 >= 1 && d1 >= 2 && d2 > d1 && d2 % d1 === 0)) return `${q.kind} ${a}`
      if (q.kind === 'addUnlike') return n1 / d1 + n2 / d2 < 1 ? null : `addUnlike ${a}`
      return n1 / d1 - n2 / d2 > 0 ? null : `subtractUnlike ${a}`
    }
    case 'mixed':
      return x > y && y >= 2 && x % y !== 0 ? null : `mixed ${x},${y}`
    case 'areaCut':
      return inRange(x, 1, MAX) && inRange(y, 1, MAX) && inRange(z, 1, MAX) && z < x && z < y
        ? null
        : `areaCut ${a}`
    case 'areaTriangle':
      return inRange(x, 1, MAX) && inRange(y, 1, MAX) && (x * y) % 2 === 0 ? null : `areaTriangle ${x},${y}`
    case 'volume':
      return inRange(x, 1, MAX) && inRange(y, 1, MAX) && inRange(z, 1, MAX) ? null : `volume ${a}`
    default:
      return `unknown kind ${q.kind}`
  }
}

const cache = new Map<string, Question[]>()
function allQuestions(level: MathLevel, topic: Topic): Question[] {
  const key = `${level}:${topic}`
  let list = cache.get(key)
  if (!list) {
    list = Array.from({ length: SEEDS }, (_, i) => generateQuestion(level, topic, mulberry32(i + 1)))
    cache.set(key, list)
  }
  return list
}

for (const level of LEVELS) {
  describe(`maths question engine (${level})`, () => {
    it('F07.1: every question has a prompt, hint, 4 choices and one correct answer', () => {
      for (const topic of TOPICS) {
        for (const q of allQuestions(level, topic)) {
          expect(q.prompt.trim().length, `${q.kind} prompt`).toBeGreaterThan(0)
          expect(q.hint.trim().length, `${q.kind} hint`).toBeGreaterThan(0)
          expect(q.choices, `${q.kind} choices`).toHaveLength(4)
          expect(q.answerIndex, `${q.kind} answerIndex`).toBeGreaterThanOrEqual(0)
          expect(q.answerIndex, `${q.kind} answerIndex`).toBeLessThan(4)
          expect(answerError(q), `${q.kind} ${q.args} ${q.prompt}`).toBeNull()
        }
      }
    }, LONG)

    it('F07.2: choices differ in value and text; no negative values except kind negative', () => {
      for (const topic of TOPICS) {
        for (const q of allQuestions(level, topic)) {
          const values = new Set(q.choices.map((c) => round6(c.value)))
          const texts = new Set(q.choices.map((c) => c.text))
          expect(values.size, `${q.kind} ${q.prompt}`).toBe(4)
          expect(texts.size, `${q.kind} ${q.prompt}`).toBe(4)
          if (q.kind !== 'negative') {
            for (const c of q.choices) expect(c.value, `${q.kind} ${q.prompt}`).toBeGreaterThanOrEqual(0)
          }
        }
      }
    }, LONG)

    it('F07.3: the same seed gives the same questions', () => {
      for (const topic of TOPICS) {
        for (let seed = 1; seed <= 50; seed++) {
          const first = JSON.stringify(generateQuestion(level, topic, mulberry32(seed)))
          expect(JSON.stringify(generateQuestion(level, topic, mulberry32(seed)))).toBe(first)
          const round = JSON.stringify(generateRound(level, topic, 10, mulberry32(seed)))
          expect(JSON.stringify(generateRound(level, topic, 10, mulberry32(seed)))).toBe(round)
        }
      }
    }, LONG)

    it('F07.4: no prompt repeats within a round of 10', () => {
      for (const topic of TOPICS) {
        for (let seed = 1; seed <= 200; seed++) {
          const round = generateRound(level, topic, 10, mulberry32(seed))
          expect(round).toHaveLength(10)
          expect(new Set(round.map((q) => q.prompt)).size, `${topic} seed ${seed}`).toBe(10)
        }
      }
    }, LONG)

    it('F07.5: the correct value is right, prompts show the args, and choice texts match their values', () => {
      for (const topic of TOPICS) {
        for (const q of allQuestions(level, topic)) {
          expect(q.topic).toBe(topic)
          expect(q.level).toBe(level)
          expect(promptError(q)).toBeNull()
          for (const c of q.choices) {
            expect(parseChoiceText(c.text), `${q.kind} choice "${c.text}"`).toBe(round6(c.value))
          }
        }
      }
    }, LONG)

    it('number formatting: commas from 10000, none below; "-" for negatives', () => {
      for (const topic of TOPICS) {
        for (const q of allQuestions(level, topic)) {
          const texts = [q.prompt, q.hint, ...q.choices.map((c) => c.text)]
          for (const text of texts) expect(formatError(text), `${q.kind}: ${text}`).toBeNull()
        }
      }
    }, LONG)

    it('every topic produces exactly its kinds', () => {
      for (const topic of TOPICS) {
        const seen = new Set(allQuestions(level, topic).map((q) => q.kind))
        expect([...seen].sort(), topic).toEqual([...KINDS[level][topic]].sort())
      }
    }, LONG)

    it('every question respects the level limits', () => {
      for (const topic of TOPICS) {
        const violations = allQuestions(level, topic)
          .map((q) => limitViolation(level, q))
          .filter((v): v is string => v !== null)
        expect(violations.slice(0, 5), topic).toEqual([])
      }
    }, LONG)

    it('the correct answer position varies', () => {
      for (const topic of TOPICS) {
        const positions = new Set(allQuestions(level, topic).map((q) => q.answerIndex))
        expect(positions.size, topic).toBe(4)
      }
    }, LONG)

    it('prompts and hints are English text, with no keys, placeholders or school-year wording', () => {
      for (const topic of TOPICS) {
        for (const q of allQuestions(level, topic)) {
          for (const text of [q.prompt, q.hint, ...q.choices.map((c) => c.text)]) {
            expect(text, text).not.toMatch(/maths\./)
            expect(text, text).not.toMatch(/[{}]/)
            expect(text, text).not.toMatch(/year\s*\d|year group|school/i)
          }
          expect(q.prompt, q.prompt).toMatch(/[A-Za-z]/)
          expect(q.hint, q.hint).toMatch(/[A-Za-z]/)
        }
      }
    }, LONG)

    it('at most 2 roman questions in a round of 10 number questions, and roman still appears', () => {
      let maxRoman = 0
      let roundsWithRoman = 0
      for (let seed = 1; seed <= 500; seed++) {
        const count = generateRound(level, 'number', 10, mulberry32(seed)).filter((q) => q.kind === 'roman').length
        maxRoman = Math.max(maxRoman, count)
        if (count > 0) roundsWithRoman++
      }
      expect(maxRoman).toBeLessThanOrEqual(2)
      expect(roundsWithRoman).toBeGreaterThan(0)
    }, LONG)
  })
}
