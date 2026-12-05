/**
 * Maths question engine. Pure: all randomness is passed in, so a seed repeats a
 * round. Fractions are written "n/d"; the screen draws them stacked.
 */
import { t } from '../i18n'

export type Level = 'easy'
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

const num = (value: number): Choice => ({ text: String(value), value })
const fraction = (n: number, d: number): Choice => ({ text: `${n}/${d}`, value: n / d })
const decimal = (value: number): Choice => {
  const rounded = Math.round(value * 1000) / 1000
  return { text: String(rounded), value: rounded }
}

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

function roman(n: number): string {
  const ones = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']
  return 'X'.repeat(Math.floor(n / 10)) + ones[n % 10]
}

function rounding(random: Random, to: 10 | 100): Draft {
  const n = draw(() => int(random, to === 10 ? 11 : 101, 999), (v) => v % to !== 0)
  const answer = Math.round(n / to) * to
  const down = Math.floor(n / to) * to
  const wrongWay = answer === down ? down + to : down
  const wrongPlace = Math.round(n / (to === 10 ? 100 : 10)) * (to === 10 ? 100 : 10)
  return numeric([n], { n }, answer, [wrongWay, wrongPlace, n], to)
}

/** True when adding the two numbers carries in at least one column. */
const carries = (a: number, b: number): boolean => (a % 10) + (b % 10) > 9 || (Math.floor(a / 10) % 10) + (Math.floor(b / 10) % 10) > 9
/** True when subtracting b from a needs an exchange in at least one column. */
const exchanges = (a: number, b: number): boolean => a % 10 < b % 10 || Math.floor(a / 10) % 10 < Math.floor(b / 10) % 10

/** Digit-by-digit sum or difference with the carry or exchange forgotten. */
function columnwise(a: number, b: number, op: (x: number, y: number) => number): number {
  return [100, 10, 1].reduce((total, place) => total + op(Math.floor(a / place) % 10, Math.floor(b / place) % 10) * place, 0)
}

function table(random: Random): number {
  return random() < CORE_TABLE_CHANCE ? pick(random, CORE_TABLES) : int(random, 2, 12)
}

const BUILDERS: Record<QuestionKind, (random: Random) => Draft> = {
  placeValue: (random) => {
    const n = draw(() => int(random, 100, 999), (v) => !String(v).includes('0'))
    const place = pick(random, [1, 10, 100])
    const digit = Math.floor(n / place) % 10
    return numeric([n, place], { n, digit: digitName(n, place) }, digit * place, [digit, digit * 10, digit * 100, digit * 1000])
  },
  round10: (random) => rounding(random, 10),
  round100: (random) => rounding(random, 100),
  roman: (random) => {
    const n = int(random, 1, 20)
    // Reading IV as VI (and the reverse) is the usual slip: two either side.
    return numeric([n], { numeral: roman(n) }, n, [n + 2, n - 2, n + 5].filter((v) => v > 0))
  },
  add: (random) => {
    const [a, b] = draw(
      () => [int(random, 100, 899), int(random, 100, 899)],
      ([x, y]) => x + y <= 999 && carries(x, y),
    )
    const forgotten = columnwise(a, b, (x, y) => (x + y) % 10)
    return numeric([a, b], { a, b }, a + b, [forgotten, a + b - 10, a + b + 100], 10)
  },
  subtract: (random) => {
    const [a, b] = draw(
      () => [int(random, 101, 999), int(random, 100, 998)],
      ([x, y]) => x > y && exchanges(x, y),
    )
    const smallerFromLarger = columnwise(a, b, (x, y) => Math.abs(x - y))
    return numeric([a, b], { a, b }, a - b, [smallerFromLarger, a - b + 10, a - b + 100], 10)
  },
  multiply: (random) => {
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
  equivalent: (random) => {
    const d = int(random, 2, 6)
    const n = int(random, 1, d - 1)
    const k = int(random, 2, 4)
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
}

/** The digit asked about, as written; named by position when it appears twice. */
function digitName(n: number, place: number): string {
  const digit = String(Math.floor(n / place) % 10)
  const repeated = String(n).split(digit).length > 2
  return repeated ? `${digit} ${t(`maths.places.${place}`)}` : digit
}

const KINDS: Record<Topic, readonly QuestionKind[]> = {
  number: ['placeValue', 'round10', 'round100', 'roman'],
  addSubtract: ['add', 'subtract'],
  multiplyDivide: ['multiply', 'divide'],
  fractions: ['addFractions', 'subtractFractions', 'equivalent', 'tenths'],
  measures: ['perimeterRectangle', 'perimeterSquare', 'perimeterTriangle'],
}

const key = (value: number): number => Math.round(value * 1e6)

/** Three wrong choices that differ in value from the answer and each other. */
function wrongChoices(draft: Draft): Choice[] {
  const seen = new Set([key(draft.answer.value)])
  const wrong: Choice[] = []
  const offer = (choice: Choice): void => {
    if (wrong.length >= CHOICE_COUNT - 1 || choice.value < 0 || seen.has(key(choice.value))) return
    seen.add(key(choice.value))
    wrong.push(choice)
  }
  draft.mistakes.forEach(offer)
  for (let i = 1; wrong.length < CHOICE_COUNT - 1; i += 1) offer(draft.nearby(i))
  return wrong
}

export function generateQuestion(level: Level, topic: Topic, random: Random): Question {
  const kind = pick(random, KINDS[topic])
  const draft = BUILDERS[kind](random)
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
    hint: t(`maths.hints.${kind}`, draft.hintParams ?? draft.params),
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
