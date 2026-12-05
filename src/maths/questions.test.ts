import { describe, expect, it } from 'vitest'
import { type Question, type QuestionKind, TOPICS, type Topic, generateQuestion, generateRound } from './questions'

const SEEDS = 2000
const LEVEL = 'easy'

/** Small seeded PRNG (mulberry32) so every run sees the same questions. */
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

const KINDS_BY_TOPIC: Record<Topic, QuestionKind[]> = {
  number: ['placeValue', 'round10', 'round100', 'roman'],
  addSubtract: ['add', 'subtract'],
  multiplyDivide: ['multiply', 'divide'],
  fractions: ['addFractions', 'subtractFractions', 'equivalent', 'tenths'],
  measures: ['perimeterRectangle', 'perimeterSquare', 'perimeterTriangle'],
}

const ARG_COUNT: Partial<Record<QuestionKind, number>> = {
  placeValue: 2,
  round10: 1,
  round100: 1,
  roman: 1,
  add: 2,
  subtract: 2,
  multiply: 2,
  divide: 2,
  addFractions: 3,
  subtractFractions: 3,
  equivalent: 3,
  tenths: 1,
  perimeterRectangle: 2,
  perimeterSquare: 1,
  perimeterTriangle: 3,
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6
const inRange = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi

function toRoman(n: number): string {
  const table: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let rest = n
  let out = ''
  for (const [value, symbol] of table) {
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

/** The numeric value a choice's text claims to show, or null if it shows none. */
function parseChoiceText(text: string): number | null {
  const frac = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(text)
  if (frac) return round6(Number(frac[1]) / Number(frac[2]))
  if (/^[IVXLCDM]+$/.test(text.trim())) return romanToInt(text.trim())
  const num = /-?\d+(?:\.\d+)?/.exec(text)
  return num ? round6(Number(num[0])) : null
}

/** The correct value, recomputed from the kind and args alone. */
function expectedValue(q: Question): number {
  const [a0, a1, a2] = q.args
  switch (q.kind) {
    case 'placeValue':
      return (Math.floor(a0 / a1) % 10) * a1
    case 'round10':
      return Math.floor(a0 / 10 + 0.5) * 10
    case 'round100':
      return Math.floor(a0 / 100 + 0.5) * 100
    case 'roman':
      return a0
    case 'add':
      return a0 + a1
    case 'subtract':
      return a0 - a1
    case 'multiply':
      return a0 * a1
    case 'divide':
      return a0 / a1
    case 'addFractions':
      return (a0 + a1) / a2
    case 'subtractFractions':
      return (a0 - a1) / a2
    case 'equivalent':
      return a0 / a1
    case 'tenths':
      return a0 / 10
    case 'perimeterRectangle':
      return 2 * (a0 + a1)
    case 'perimeterSquare':
      return 4 * a0
    case 'perimeterTriangle':
      return a0 + a1 + a2
    default:
      return Number.NaN
  }
}

/** Returns a description of the first Easy-level limit the question breaks, or null. */
function limitViolation(q: Question): string | null {
  if (q.args.length !== ARG_COUNT[q.kind]) return `${q.kind}: wrong arg count ${q.args.length}`
  const [x, y, z] = q.args
  switch (q.kind) {
    case 'placeValue':
      if (!inRange(x, 100, 999)) return `placeValue n=${x}`
      if (![1, 10, 100].includes(y)) return `placeValue place=${y}`
      if (Math.floor(x / y) % 10 === 0) return `placeValue digit is 0 (${x}, ${y})`
      return null
    case 'round10':
      return inRange(x, 11, 999) && x % 10 !== 0 ? null : `round10 n=${x}`
    case 'round100':
      return inRange(x, 101, 999) && x % 100 !== 0 ? null : `round100 n=${x}`
    case 'roman':
      return inRange(x, 1, 20) ? null : `roman n=${x}`
    case 'add': {
      if (!inRange(x, 100, 999) || !inRange(y, 100, 999)) return `add out of 3-digit: ${x}, ${y}`
      if (x + y > 999) return `add sum over 999: ${x}+${y}`
      const carryUnits = (x % 10) + (y % 10) >= 10
      const carryTens = Math.floor(x / 10) % 10 + Math.floor(y / 10) % 10 + (carryUnits ? 1 : 0) >= 10
      return carryUnits || carryTens ? null : `add has no carry: ${x}+${y}`
    }
    case 'subtract': {
      if (!inRange(x, 100, 999) || !inRange(y, 100, 999)) return `subtract out of 3-digit: ${x}, ${y}`
      if (x <= y) return `subtract not a>b: ${x}-${y}`
      const borrowUnits = x % 10 < y % 10
      const borrowTens = Math.floor(x / 10) % 10 - (borrowUnits ? 1 : 0) < Math.floor(y / 10) % 10
      return borrowUnits || borrowTens ? null : `subtract needs no exchange: ${x}-${y}`
    }
    case 'multiply':
      return inRange(x, 2, 12) && inRange(y, 2, 12) ? null : `multiply ${x}x${y}`
    case 'divide':
      if (!inRange(y, 2, 12)) return `divide divisor ${y}`
      return inRange(x / y, 2, 12) ? null : `divide quotient ${x}/${y}`
    case 'addFractions':
      if (!(x >= 1 && y >= 1 && inRange(z, 3, 10) && x + y < z)) return `addFractions ${x},${y},${z}`
      return null
    case 'subtractFractions':
      if (!(inRange(z, 3, 10) && z >= x && x > y && y >= 1)) return `subtractFractions ${x},${y},${z}`
      return null
    case 'equivalent':
      if (!(x >= 1 && y > x && z >= 2)) return `equivalent ${x},${y},${z}`
      return null
    case 'tenths':
      return inRange(x, 1, 9) ? null : `tenths n=${x}`
    case 'perimeterRectangle':
      return inRange(x, 1, Number.MAX_SAFE_INTEGER) && inRange(y, 1, Number.MAX_SAFE_INTEGER) && x > y
        ? null
        : `rectangle ${x}x${y}`
    case 'perimeterSquare':
      return inRange(x, 1, Number.MAX_SAFE_INTEGER) ? null : `square side ${x}`
    case 'perimeterTriangle':
      if (![x, y, z].every((v) => inRange(v, 1, Number.MAX_SAFE_INTEGER))) return `triangle sides ${x},${y},${z}`
      return x + y > z && x + z > y && y + z > x ? null : `triangle inequality ${x},${y},${z}`
    default:
      return `unknown Easy kind ${q.kind}`
  }
}

/** Every number in args must show in the prompt, except the roman numeral and placeValue's digit. */
function promptShowsArgs(q: Question): string | null {
  if (q.kind === 'roman') return q.prompt.includes(toRoman(q.args[0])) ? null : `roman numeral missing: ${q.prompt}`
  if (q.kind === 'placeValue') {
    const digit = String(Math.floor(q.args[0] / q.args[1]) % 10)
    if (!q.prompt.includes(String(q.args[0])) || !q.prompt.includes(digit)) return `placeValue prompt: ${q.prompt}`
    return null
  }
  // equivalent's prompt shows n/d only; k would give the answer away.
  const shown = q.kind === 'equivalent' ? q.args.slice(0, 2) : q.args
  const missing = shown.filter((v) => !q.prompt.includes(String(v)))
  return missing.length === 0 ? null : `args ${missing.join(',')} not in prompt: ${q.prompt}`
}

function allQuestions(topic: Topic): Question[] {
  return Array.from({ length: SEEDS }, (_, i) => generateQuestion(LEVEL, topic, mulberry32(i + 1)))
}

describe('maths question engine (Easy)', () => {
  it('exports the five topics', () => {
    expect([...TOPICS].sort()).toEqual(Object.keys(KINDS_BY_TOPIC).sort())
  }, 60000)

  it('F07.1: every question has a prompt, 4 choices, one correct answer and a hint', () => {
    for (const topic of TOPICS) {
      for (const q of allQuestions(topic)) {
        expect(q.prompt.trim().length, `${topic} prompt`).toBeGreaterThan(0)
        expect(q.hint.trim().length, `${topic} hint`).toBeGreaterThan(0)
        expect(q.choices, `${topic} choices`).toHaveLength(4)
        expect(q.answerIndex).toBeGreaterThanOrEqual(0)
        expect(q.answerIndex).toBeLessThan(4)
        const correct = q.choices.filter((c) => round6(c.value) === round6(expectedValue(q)))
        expect(correct, `${q.kind} ${q.prompt}`).toHaveLength(1)
        expect(round6(q.choices[q.answerIndex].value)).toBe(round6(expectedValue(q)))
      }
    }
  }, 60000)

  it('F07.2: choices differ in value and text, and no value is negative', () => {
    for (const topic of TOPICS) {
      for (const q of allQuestions(topic)) {
        const values = new Set(q.choices.map((c) => round6(c.value)))
        const texts = new Set(q.choices.map((c) => c.text))
        expect(values.size, `${q.kind} ${q.prompt}`).toBe(4)
        expect(texts.size, `${q.kind} ${q.prompt}`).toBe(4)
        for (const c of q.choices) expect(c.value).toBeGreaterThanOrEqual(0)
      }
    }
  }, 60000)

  it('F07.3: the same seed gives the same questions', () => {
    for (const topic of TOPICS) {
      for (let seed = 1; seed <= 50; seed++) {
        const first = JSON.stringify(generateQuestion(LEVEL, topic, mulberry32(seed)))
        const second = JSON.stringify(generateQuestion(LEVEL, topic, mulberry32(seed)))
        expect(second).toBe(first)
        const roundA = JSON.stringify(generateRound(LEVEL, topic, 10, mulberry32(seed)))
        const roundB = JSON.stringify(generateRound(LEVEL, topic, 10, mulberry32(seed)))
        expect(roundB).toBe(roundA)
      }
    }
  }, 60000)

  it('F07.4: no prompt repeats within a round of 10', () => {
    for (const topic of TOPICS) {
      for (let seed = 1; seed <= 200; seed++) {
        const round = generateRound(LEVEL, topic, 10, mulberry32(seed))
        expect(round).toHaveLength(10)
        const prompts = round.map((q) => q.prompt)
        expect(new Set(prompts).size, `${topic} seed ${seed}`).toBe(10)
      }
    }
  }, 60000)

  it('F07.5: the correct value matches an independent recomputation, and prompts show the numbers', () => {
    for (const topic of TOPICS) {
      for (const q of allQuestions(topic)) {
        expect(q.topic).toBe(topic)
        expect(q.level).toBe(LEVEL)
        expect(round6(q.choices[q.answerIndex].value), `${q.kind} ${q.args}`).toBe(round6(expectedValue(q)))
        expect(parseChoiceText(q.choices[q.answerIndex].text), `${q.kind} text ${q.choices[q.answerIndex].text}`).toBe(
          round6(q.choices[q.answerIndex].value),
        )
        expect(promptShowsArgs(q)).toBeNull()
      }
    }
  }, 60000)

  it('F07.5: every choice text matches its value', () => {
    for (const topic of TOPICS) {
      for (const q of allQuestions(topic)) {
        for (const c of q.choices) {
          expect(parseChoiceText(c.text), `${q.kind} choice "${c.text}"`).toBe(round6(c.value))
        }
      }
    }
  }, 60000)

  it('F07.6: wrong choices include likely mistakes often (loose check)', () => {
    const rect = allQuestions('measures').filter((q) => q.kind === 'perimeterRectangle')
    const withArea = rect.filter((q) => q.choices.some((c, i) => i !== q.answerIndex && round6(c.value) === round6(q.args[0] * q.args[1])))
    const withSum = rect.filter((q) => q.choices.some((c, i) => i !== q.answerIndex && round6(c.value) === round6(q.args[0] + q.args[1])))
    expect(withArea.length / rect.length).toBeGreaterThanOrEqual(0.1)
    expect(withSum.length / rect.length).toBeGreaterThanOrEqual(0.1)

    const adds = allQuestions('fractions').filter((q) => q.kind === 'addFractions')
    const halfDenominator = adds.filter((q) =>
      q.choices.some((c, i) => i !== q.answerIndex && round6(c.value) === round6((q.args[0] + q.args[1]) / (2 * q.args[2]))),
    )
    expect(halfDenominator.length / adds.length).toBeGreaterThanOrEqual(0.1)
  }, 60000)

  it('F07.7: each topic produces exactly its kinds', () => {
    for (const topic of TOPICS) {
      const seen = new Set(allQuestions(topic).map((q) => q.kind))
      expect([...seen].sort(), topic).toEqual([...KINDS_BY_TOPIC[topic]].sort())
    }
  }, 60000)

  it('F07.8 to F07.11: every question respects the Easy limits', () => {
    for (const topic of TOPICS) {
      const violations = allQuestions(topic)
        .map((q) => limitViolation(q))
        .filter((v): v is string => v !== null)
      expect(violations.slice(0, 5), topic).toEqual([])
    }
  }, 60000)

  it('F07.8 to F07.11: the correct answer position varies', () => {
    for (const topic of TOPICS) {
      const positions = new Set(allQuestions(topic).map((q) => q.answerIndex))
      expect(positions.size, topic).toBe(4)
    }
  }, 60000)

  it('prompts and hints are English text, with no keys, placeholders or Year 3-6 wording', () => {
    for (const topic of TOPICS) {
      for (const q of allQuestions(topic)) {
        const texts = [q.prompt, q.hint, ...q.choices.map((c) => c.text)]
        for (const text of texts) {
          expect(text, text).not.toMatch(/maths\./)
          expect(text, text).not.toMatch(/[{}]/)
          expect(text, text).not.toMatch(/Year\s*[3-6]/)
        }
        expect(q.prompt, q.prompt).toMatch(/[A-Za-z]/)
        expect(q.hint, q.hint).toMatch(/[A-Za-z]/)
      }
    }
  }, 60000)

  it('perimeter rectangle: length (args[0]) is greater than width (args[1])', () => {
    const bad = allQuestions('measures')
      .filter((q) => q.kind === 'perimeterRectangle' && !(q.args[0] > q.args[1]))
      .map((q) => q.args.join('x'))
    expect(bad.slice(0, 5)).toEqual([])
  }, 60000)

  it('addFractions: the total n1+n2 is always less than d (never a whole)', () => {
    const bad = allQuestions('fractions')
      .filter((q) => q.kind === 'addFractions' && !(q.args[0] + q.args[1] < q.args[2]))
      .map((q) => q.args.join(','))
    expect(bad.slice(0, 5)).toEqual([])
  }, 60000)

  it('multiply: hint counts in the easier number, using the ease order', () => {
    const easeOrder = [10, 2, 5, 11, 3, 4, 8, 9, 6, 7, 12]
    const rank = (n: number) => easeOrder.indexOf(n)
    const bad: string[] = []
    for (const q of allQuestions('multiplyDivide')) {
      if (q.kind !== 'multiply') continue
      const [a, b] = q.args
      const [x, y] = rank(a) <= rank(b) ? [a, b] : [b, a]
      const expected = `Count up in ${x}s, ${y} times.`
      if (q.hint !== expected) bad.push(`${a}x${b}: "${q.hint}" (expected "${expected}")`)
    }
    expect(bad.slice(0, 5)).toEqual([])
  }, 60000)

  it('roman: at most 2 roman questions in a round of 10 number questions, and roman still appears', () => {
    let maxRoman = 0
    let roundsWithRoman = 0
    for (let seed = 1; seed <= 500; seed++) {
      const count = generateRound(LEVEL, 'number', 10, mulberry32(seed)).filter((q) => q.kind === 'roman').length
      maxRoman = Math.max(maxRoman, count)
      if (count > 0) roundsWithRoman++
    }
    expect(maxRoman).toBeLessThanOrEqual(2)
    expect(roundsWithRoman).toBeGreaterThan(0)
  }, 60000)
})
