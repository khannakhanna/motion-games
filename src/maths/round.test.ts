import { describe, expect, it } from 'vitest'
import { type Level, type Question, TOPICS } from './questions'
import {
  CORRECT_SHOW_MS,
  REVEAL_SHOW_MS,
  ROUND_LENGTH,
  type RoundState,
  answerRound,
  startRound,
  tickRound,
} from './round'

/** Seeded PRNG (mulberry32) so every run sees the same round. */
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

const start = (topic: Parameters<typeof startRound>[1], seed = 1, level: Level = 'easy'): RoundState =>
  startRound(level, topic, mulberry32(seed))

/** A wrong choice index for the current question. */
const wrongIndex = (s: RoundState): number => (s.questions[s.index].answerIndex + 1) % 4
const rightIndex = (s: RoundState): number => s.questions[s.index].answerIndex

describe('round and scoring (F11)', () => {
  it('F11.1: a new round has 10 questions, index 0, score 0, no wrong answers, and is asking', () => {
    expect(ROUND_LENGTH).toBe(10)
    const s = start('number')
    expect(s.questions).toHaveLength(10)
    expect(s.index).toBe(0)
    expect(s.score).toBe(0)
    expect(s.wrong).toEqual([])
    expect(s.phase).toBe('asking')
  })

  it('F11.2: a right answer on the first try scores a point and shows the correct phase', () => {
    expect(CORRECT_SHOW_MS).toBe(1500)
    let s = start('number')
    s = answerRound(s, rightIndex(s))
    expect(s.score).toBe(1)
    expect(s.phase).toBe('correct')
    expect(s.msLeft).toBe(CORRECT_SHOW_MS)
  })

  it('F11.2: after CORRECT_SHOW_MS the next question is asking with no wrong answers', () => {
    let s = start('number')
    const first = s.questions[0]
    s = answerRound(s, rightIndex(s))
    s = tickRound(s, CORRECT_SHOW_MS - 1)
    expect(s.phase).toBe('correct')
    expect(s.index).toBe(0)
    s = tickRound(s, 1)
    expect(s.index).toBe(1)
    expect(s.questions[1]).not.toBe(first)
    expect(s.phase).toBe('asking')
    expect(s.wrong).toEqual([])
  })

  it('F11.3: a first wrong answer keeps asking and dims that choice, with no score', () => {
    let s = start('number')
    const w = wrongIndex(s)
    const before = s
    s = answerRound(s, w)
    expect(s.phase).toBe('asking')
    expect(s.wrong).toEqual([w])
    expect(s.score).toBe(0)
    // Answering the same dimmed choice again changes nothing.
    expect(answerRound(s, w)).toEqual(s)
    expect(before.wrong).toEqual([])
  })

  it('F11.3: out-of-range indices change nothing', () => {
    const s = start('number')
    for (const bad of [-1, 4, 7]) expect(answerRound(s, bad)).toEqual(s)
  })

  it('F11.4: a right answer on the second try scores nothing but is correct', () => {
    let s = start('number')
    s = answerRound(s, wrongIndex(s))
    s = answerRound(s, rightIndex(s))
    expect(s.score).toBe(0)
    expect(s.phase).toBe('correct')
  })

  it('F11.5: a second wrong answer reveals the answer and holds for REVEAL_SHOW_MS', () => {
    expect(REVEAL_SHOW_MS).toBe(3000)
    let s = start('number')
    const w1 = wrongIndex(s)
    s = answerRound(s, w1)
    const w2 = (w1 + 1) % 4 === rightIndex(s) ? (w1 + 2) % 4 : (w1 + 1) % 4
    s = answerRound(s, w2)
    expect(s.phase).toBe('reveal')
    expect(s.msLeft).toBe(REVEAL_SHOW_MS)
    expect([...s.wrong].sort()).toEqual([w1, w2].sort())
    expect(s.score).toBe(0)
    s = tickRound(s, REVEAL_SHOW_MS)
    expect(s.index).toBe(1)
    expect(s.phase).toBe('asking')
    expect(s.wrong).toEqual([])
  })

  it('F11.5: answers during correct or reveal are ignored', () => {
    let correct = start('number')
    correct = answerRound(correct, rightIndex(correct))
    expect(answerRound(correct, 0)).toEqual(correct)
    expect(answerRound(correct, rightIndex(correct))).toEqual(correct)

    let reveal = start('number')
    reveal = answerRound(reveal, wrongIndex(reveal))
    const w2 = (wrongIndex(reveal) + 1) % 4 === rightIndex(reveal) ? (rightIndex(reveal) + 1) % 4 : (wrongIndex(reveal) + 1) % 4
    reveal = answerRound(reveal, w2)
    expect(reveal.phase).toBe('reveal')
    expect(answerRound(reveal, rightIndex(reveal))).toEqual(reveal)
  })

  it('F11.6: ticking while asking, however long, changes nothing', () => {
    const s = start('number')
    expect(tickRound(s, 60000)).toEqual(s)
  })

  it('F11.7: after the 10th question the round is finished, keeping index 9 and the score', () => {
    let s = start('number')
    for (let i = 0; i < ROUND_LENGTH; i++) {
      s = answerRound(s, rightIndex(s))
      s = tickRound(s, CORRECT_SHOW_MS)
    }
    expect(s.phase).toBe('finished')
    expect(s.index).toBe(9)
    expect(s.score).toBe(10)
    expect(answerRound(s, 0)).toEqual(s)
    expect(tickRound(s, 60000)).toEqual(s)
  })

  it('F11.7: a reveal on the 10th question also finishes the round', () => {
    let s = start('number')
    for (let i = 0; i < ROUND_LENGTH - 1; i++) {
      s = answerRound(s, rightIndex(s))
      s = tickRound(s, CORRECT_SHOW_MS)
    }
    s = answerRound(s, wrongIndex(s))
    const w2 = (wrongIndex(s) + 1) % 4 === rightIndex(s) ? (rightIndex(s) + 1) % 4 : (wrongIndex(s) + 1) % 4
    s = answerRound(s, w2)
    expect(s.phase).toBe('reveal')
    s = tickRound(s, REVEAL_SHOW_MS)
    expect(s.phase).toBe('finished')
    expect(s.index).toBe(9)
    expect(s.score).toBe(9)
  })

  it('F11.8: a single-topic round contains only that topic', () => {
    for (const topic of TOPICS) {
      const s = start(topic, 3)
      expect(s.questions.every((q: Question) => q.topic === topic), topic).toBe(true)
      expect(s.questions.every((q: Question) => q.level === 'easy')).toBe(true)
    }
  })

  it('F11.8: a mixed round draws from all five areas, at the chosen level, without repeats or extra roman', () => {
    for (const level of ['easy', 'medium'] as const) {
      for (let seed = 1; seed <= 200; seed++) {
        const s = startRound(level, 'mixed', mulberry32(seed))
        expect(s.questions).toHaveLength(ROUND_LENGTH)
        expect(new Set(s.questions.map((q: Question) => q.topic)), `${level} seed ${seed}`).toEqual(new Set(TOPICS))
        expect(s.questions.every((q: Question) => q.level === level)).toBe(true)
        expect(new Set(s.questions.map((q: Question) => q.prompt)).size, `${level} seed ${seed}`).toBe(ROUND_LENGTH)
        expect(s.questions.filter((q: Question) => q.kind === 'roman').length).toBeLessThanOrEqual(2)
      }
    }
  })

  it('F11.8: the same seed gives the same mixed round, and the area order varies across seeds', () => {
    const first = JSON.stringify(startRound('easy', 'mixed', mulberry32(42)))
    expect(JSON.stringify(startRound('easy', 'mixed', mulberry32(42)))).toBe(first)

    const orders = new Set<string>()
    for (let seed = 1; seed <= 50; seed++) {
      orders.add(startRound('easy', 'mixed', mulberry32(seed)).questions.map((q: Question) => q.topic).join(','))
    }
    expect(orders.size).toBeGreaterThan(1)
  })
})
