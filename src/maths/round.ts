/** A round of questions and its scoring. Pure. No timer to answer and no lives. */
import { type Level, type Question, TOPICS, type Topic, generateRound } from './questions'

export const ROUND_LENGTH = 10
/** How long "Well done" shows before the next question. */
export const CORRECT_SHOW_MS = 1500
/** How long the right answer shows after two wrong tries. */
export const REVEAL_SHOW_MS = 3000
const MAX_WRONG_TRIES = 2

export type RoundTopic = Topic | 'mixed'

export interface RoundState {
  readonly questions: readonly Question[]
  readonly index: number
  readonly score: number
  /** Choices of the current question already tried; the hint shows once there is one. */
  readonly wrong: readonly number[]
  readonly phase: 'asking' | 'correct' | 'reveal' | 'finished'
  /** Time left in the 'correct' or 'reveal' pause. */
  readonly msLeft: number
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Mixed takes an equal share from every area, in a random order. */
function mixedQuestions(level: Level, random: () => number): Question[] {
  const each = ROUND_LENGTH / TOPICS.length
  return shuffled(
    TOPICS.flatMap((topic) => generateRound(level, topic, each, random)),
    random,
  )
}

export function startRound(level: Level, topic: RoundTopic, random: () => number): RoundState {
  const questions = topic === 'mixed' ? mixedQuestions(level, random) : generateRound(level, topic, ROUND_LENGTH, random)
  return { questions, index: 0, score: 0, wrong: [], phase: 'asking', msLeft: 0 }
}

export function answerRound(state: RoundState, choiceIndex: number): RoundState {
  if (state.phase !== 'asking') return state
  const question = state.questions[state.index]
  if (!question.choices[choiceIndex] || state.wrong.includes(choiceIndex)) return state
  if (choiceIndex === question.answerIndex) {
    // Only a first-try answer scores.
    const score = state.score + (state.wrong.length === 0 ? 1 : 0)
    return { ...state, score, phase: 'correct', msLeft: CORRECT_SHOW_MS }
  }
  const wrong = [...state.wrong, choiceIndex]
  if (wrong.length < MAX_WRONG_TRIES) return { ...state, wrong }
  return { ...state, wrong, phase: 'reveal', msLeft: REVEAL_SHOW_MS }
}

export function tickRound(state: RoundState, dtMs: number): RoundState {
  if (state.phase !== 'correct' && state.phase !== 'reveal') return state
  const msLeft = state.msLeft - dtMs
  if (msLeft > 0) return { ...state, msLeft }
  if (state.index + 1 >= state.questions.length) return { ...state, phase: 'finished', msLeft: 0 }
  return { ...state, index: state.index + 1, wrong: [], phase: 'asking', msLeft: 0 }
}
