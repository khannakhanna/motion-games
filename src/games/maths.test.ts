import { describe, expect, it } from 'vitest'
import enRaw from '../i18n/en.json?raw'
import type { AnyMiniGame, FrameInput, Joint, JointName, Player } from '../core/types'
import { type Collider, type World, worldFor } from '../game/physics'
import { type Point, type Zone, MENU, PLAY_AGAIN, layoutGameOver, layoutInGameMenu } from '../app/zones'
import { type Session, NO_CONTROLS, stepSession } from '../app/session'
import { GAMES } from './registry'
import { type MathsState, mathsGame } from './maths'
import { levelZones, roundLayout, topicZones } from '../maths/layout'
import { startRound } from '../maths/round'
import { TOPICS } from '../maths/questions'

const en = JSON.parse(enRaw) as Record<string, unknown>
const DT = 0.1
/** 14 frames of 0.1 s = 1.4 s, past every hold time (1.2 s). */
const HOLD = 14
const W = worldFor(1920, 1080)
/** Seeded mulberry32, so rounds get distinct questions and every run is the same. */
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
const rnd = mulberry32(2026)
const SIZES: Array<[number, number]> = [
  [360, 640],
  [640, 360],
  [390, 844],
  [844, 390],
  [1024, 768],
  [768, 1024],
  [1920, 1080],
  [1080, 1920],
]

// ---------- helpers: a child with one visible hand (the right wrist) ----------

function person(hand: Point | null): Player {
  const j = (x: number, y: number): Joint => ({ x, y, score: 0.9 })
  const joints: Partial<Record<JointName, Joint>> = {
    leftShoulder: j(530, 400),
    rightShoulder: j(430, 400),
    leftHip: j(520, 600),
    rightHip: j(440, 600),
  }
  const hands: Collider[] = []
  if (hand) {
    joints.rightWrist = j(hand.x, hand.y)
    hands.push({ x: hand.x, y: hand.y, vx: 0, vy: 0, r: 20 })
  }
  return { id: 1, color: '#ffffff', joints, colliders: [], hands, head: null }
}

interface Ctx {
  world: World
  state: MathsState
  finished: boolean
  prev: MathsState
  input: FrameInput | null
}

function startCtx(world: World = W): Ctx {
  const state = mathsGame.start(world, rnd)
  return { world, state, finished: false, prev: state, input: null }
}

function tick(ctx: Ctx, hand: Point | null): void {
  const input: FrameInput = { players: [person(hand)], dt: DT, now: 0 }
  const r = mathsGame.step(ctx.state, input, ctx.world, rnd)
  ctx.prev = ctx.state
  ctx.input = input
  ctx.state = r.state
  ctx.finished = r.finished
}

function holdFor(ctx: Ctx, hand: Point, frames = HOLD): void {
  for (let i = 0; i < frames; i++) tick(ctx, hand)
}

const centre = (z: Zone): Point => ({ x: z.x + z.w / 2, y: z.y + z.h / 2 })
const contains = (z: Zone, p: Point) => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h

/** A point that lies in none of the given zones. */
function outside(world: World, zones: readonly Zone[]): Point {
  for (let fx = 0.02; fx < 1; fx += 0.04) {
    for (let fy = 0.02; fy < 1; fy += 0.04) {
      const p = { x: world.width * fx, y: world.height * fy }
      if (!zones.some((z: Zone) => contains(z, p))) return p
    }
  }
  throw new Error('no free point')
}

const roundZones = (world: World): Zone[] => {
  const L = roundLayout(world)
  return [...L.tiles, L.box]
}

function chooseLevel(ctx: Ctx, level: string): void {
  const zones = levelZones(ctx.world)
  tick(ctx, outside(ctx.world, zones))
  holdFor(ctx, centre(zones.find((z: Zone) => z.id === level) as Zone))
}

function chooseTopic(ctx: Ctx, topic: string): void {
  const zones = topicZones(ctx.world)
  tick(ctx, outside(ctx.world, zones))
  holdFor(ctx, centre(zones.find((z: Zone) => z.id === topic) as Zone))
}

/** Picks a level and a topic, which starts a round. */
function startRoundOn(ctx: Ctx, level: string, topic: string): void {
  chooseLevel(ctx, level)
  chooseTopic(ctx, topic)
}

/** Grab tile i (hand outside first, then the hold), then drop it in the box. */
function attempt(ctx: Ctx, i: number): void {
  const L = roundLayout(ctx.world)
  tick(ctx, outside(ctx.world, roundZones(ctx.world)))
  holdFor(ctx, centre(L.tiles[i]))
  holdFor(ctx, centre(L.box))
}

/** Runs the pause after an answer, with the hand at `hand` (outside the round zones by default). */
function settle(ctx: Ctx, hand?: Point): void {
  for (let i = 0; i < 200 && !ctx.finished; i++) {
    const phase = ctx.state.round?.phase
    if (phase !== 'correct' && phase !== 'reveal') return
    tick(ctx, hand ?? outside(ctx.world, roundZones(ctx.world)))
  }
}

function correctIndex(ctx: Ctx): number {
  const r = ctx.state.round
  if (!r) throw new Error('no round')
  return r.questions[r.index].answerIndex
}

function playCorrect(ctx: Ctx): void {
  attempt(ctx, correctIndex(ctx))
  settle(ctx)
}

/** Ten right answers, the last tick finishing the round. */
function playFullRound(ctx: Ctx): void {
  for (let i = 0; i < 10 && !ctx.finished; i++) playCorrect(ctx)
}

/** A session whose playing screen holds the state just before the last tick. */
function sessionBeforeLastTick(ctx: Ctx, bests: Record<string, number> = {}): Session {
  return { screen: { kind: 'playing', gameIndex: 0, state: ctx.prev, menuHover: null }, bests }
}

function lookup(path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en)
}

function strings(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (node && typeof node === 'object') return Object.values(node).flatMap(strings)
  return []
}

const overlap = (a: Zone, b: Zone) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (world: World, z: Zone) => z.x >= 0 && z.y >= 0 && z.x + z.w <= world.width && z.y + z.h <= world.height

// ---------- tests ----------

describe('maths game registration (F13.1)', () => {
  it('maths is in GAMES', () => {
    expect(GAMES.map((g: AnyMiniGame) => g.id)).toContain('maths')
  })

  it('has the expected id, title and description keys', () => {
    expect(mathsGame.id).toBe('maths')
    expect(mathsGame.titleKey).toBe('games.maths.title')
    expect(mathsGame.descriptionKey).toBe('games.maths.description')
  })
})

describe('level and topic picking (F12.1 to F12.3)', () => {
  it('F12.1: levels are easy, medium and hard', () => {
    expect(levelZones(W).map((z: Zone) => z.id)).toEqual(['easy', 'medium', 'hard'])
  })

  it('F12.1: the five areas then Mixed are offered', () => {
    expect(topicZones(W).map((z: Zone) => z.id)).toEqual([...TOPICS, 'mixed'])
  })

  it('the game starts on the level screen with nothing chosen', () => {
    const s = mathsGame.start(W, rnd)
    expect(s.screen).toBe('level')
    expect(s.level).toBeNull()
    expect(s.round).toBeNull()
    expect(mathsGame.status(s)).toMatchObject({ score: 0, hideHud: true })
  })

  it('F12.2: holding a level zone for the hover time picks it and shows the topics', () => {
    const ctx = startCtx()
    chooseLevel(ctx, 'hard')
    expect(ctx.state.screen).toBe('topic')
    expect(ctx.state.level).toBe('hard')
  })

  it('F12.2: a short hold on a level does not pick it', () => {
    const ctx = startCtx()
    const zone = levelZones(W)[0]
    tick(ctx, outside(W, levelZones(W)))
    holdFor(ctx, centre(zone), 5)
    expect(ctx.state.screen).toBe('level')
  })

  it('F12.2: holding a topic zone starts the round', () => {
    const ctx = startCtx()
    startRoundOn(ctx, 'easy', 'mixed')
    expect(ctx.state.screen).toBe('round')
    expect(ctx.state.round?.questions).toHaveLength(10)
    expect(ctx.state.round?.index).toBe(0)
  })

  it('F12.3: a hand resting on a level from the start does not pick it', () => {
    const ctx = startCtx()
    holdFor(ctx, centre(levelZones(W)[0]), 20)
    expect(ctx.state.screen).toBe('level')
    tick(ctx, outside(W, levelZones(W)))
    holdFor(ctx, centre(levelZones(W)[0]))
    expect(ctx.state.screen).toBe('topic')
  })

  it('F12.3: a hand left on the level zone does not pick a topic on the next screen', () => {
    const ctx = startCtx()
    chooseLevel(ctx, 'easy')
    holdFor(ctx, centre(levelZones(W)[0]), 20)
    expect(ctx.state.screen).toBe('topic')
    expect(ctx.state.round).toBeNull()
  })

  it('F12.3: a hand resting on a tile at the start of a new question does not grab it', () => {
    const ctx = startCtx()
    startRoundOn(ctx, 'easy', 'number')
    const L = roundLayout(W)
    const correct = correctIndex(ctx)
    attempt(ctx, correct)
    settle(ctx, centre(L.tiles[2]))
    expect(ctx.state.round?.phase).toBe('asking')
    expect(ctx.state.round?.index).toBe(1)
    holdFor(ctx, centre(L.tiles[2]), 20)
    expect(ctx.state.grab.held).toBeNull()
    tick(ctx, outside(W, roundZones(W)))
    holdFor(ctx, centre(L.tiles[2]))
    expect(ctx.state.grab.held).toBe('2')
  })
})

describe('round play (F12.3 grabs)', () => {
  it('a dimmed (wrong) choice cannot be grabbed', () => {
    const ctx = startCtx()
    startRoundOn(ctx, 'easy', 'number')
    const L = roundLayout(W)
    const wrong = (correctIndex(ctx) + 1) % 4
    attempt(ctx, wrong)
    expect(ctx.state.round?.wrong).toEqual([wrong])
    tick(ctx, outside(W, roundZones(W)))
    holdFor(ctx, centre(L.tiles[wrong]), 20)
    expect(ctx.state.grab.held).toBeNull()
  })

  it('nothing can be grabbed while the phase is not asking', () => {
    const ctx = startCtx()
    startRoundOn(ctx, 'easy', 'number')
    const L = roundLayout(W)
    attempt(ctx, correctIndex(ctx))
    expect(ctx.state.round?.phase).toBe('correct')
    const other = (correctIndex(ctx) + 1) % 4
    // 10 frames = 1.0 s, inside the 1.5 s correct pause; a longer hold would reach the next question.
    holdFor(ctx, centre(L.tiles[other]), 10)
    expect(ctx.state.grab.held).toBeNull()
    expect(ctx.state.round?.phase).toBe('correct')
  })
})

describe('summary and bests (F14)', () => {
  it('F14.1: a finished round gives a gameOver screen with its score and summary outOf 10', () => {
    const ctx = startCtx()
    startRoundOn(ctx, 'easy', 'number')
    playFullRound(ctx)
    expect(ctx.finished).toBe(true)
    expect(mathsGame.status(ctx.state).score).toBe(10)
    expect(mathsGame.summary?.(ctx.state)?.outOf).toBe(10)

    const { session } = stepSession(sessionBeforeLastTick(ctx), [mathsGame], ctx.input as FrameInput, W, NO_CONTROLS, rnd)
    expect(session.screen).toMatchObject({ kind: 'gameOver', score: 10 })
  })

  it('F14.1: every score from 0 to 10 has an encouraging English summary message', () => {
    const base = startCtx().state
    for (let score = 0; score <= 10; score++) {
      const round = { ...startRound('easy', 'number', rnd), score, phase: 'finished' as const, index: 9 }
      const state = { ...base, screen: 'round', level: 'easy', round } as MathsState
      const summary = mathsGame.summary?.(state)
      expect(summary?.outOf, `score ${score}`).toBe(10)
      const text = lookup(summary?.messageKey ?? '')
      expect(typeof text, `score ${score} key ${summary?.messageKey}`).toBe('string')
      expect((text as string).trim().length, `score ${score}`).toBeGreaterThan(0)
    }
  })

  it('F14.2: best scores are kept per level, under maths.easy and maths.hard', () => {
    const easy = startCtx()
    startRoundOn(easy, 'easy', 'number')
    playFullRound(easy)
    expect(mathsGame.bestKey?.(easy.state)).toBe('maths.easy')
    const afterEasy = stepSession(sessionBeforeLastTick(easy), [mathsGame], easy.input as FrameInput, W, NO_CONTROLS, rnd)
    expect(afterEasy.session.bests['maths.easy']).toBe(10)
    expect(afterEasy.session.bests.maths).toBeUndefined()

    // A hard round scoring 9: the first question gets two wrong answers, the rest are right.
    const hard = startCtx()
    startRoundOn(hard, 'hard', 'number')
    expect(mathsGame.bestKey?.(hard.state)).toBe('maths.hard')
    const correct = correctIndex(hard)
    attempt(hard, (correct + 1) % 4)
    attempt(hard, (correct + 2) % 4)
    settle(hard)
    for (let i = 1; i < 10 && !hard.finished; i++) playCorrect(hard)
    expect(hard.finished).toBe(true)
    expect(mathsGame.status(hard.state).score).toBe(9)

    const afterHard = stepSession(
      sessionBeforeLastTick(hard, { 'maths.easy': 10 }),
      [mathsGame],
      hard.input as FrameInput,
      W,
      NO_CONTROLS,
      rnd,
    )
    expect(afterHard.session.bests['maths.hard']).toBe(9)
    expect(afterHard.session.bests['maths.easy']).toBe(10)
  })

  it('F14.3: holding Play again on the gameOver screen starts a countdown', () => {
    const zone = layoutGameOver(W).find((z: Zone) => z.id === PLAY_AGAIN) as Zone
    let session: Session = { screen: { kind: 'gameOver', gameIndex: 0, score: 10, newBest: false, hover: null, focus: 0 }, bests: {} }
    for (let i = 0; i < HOLD; i++) {
      session = stepSession(session, [mathsGame], { players: [person(centre(zone))], dt: DT, now: 0 }, W, NO_CONTROLS, rnd).session
    }
    expect(session.screen.kind).toBe('countdown')
  })

  it('F14.3: holding Menu on the gameOver screen returns to the menu', () => {
    const zone = layoutGameOver(W).find((z: Zone) => z.id === MENU) as Zone
    let session: Session = { screen: { kind: 'gameOver', gameIndex: 0, score: 10, newBest: false, hover: null, focus: 0 }, bests: {} }
    for (let i = 0; i < HOLD; i++) {
      session = stepSession(session, [mathsGame], { players: [person(centre(zone))], dt: DT, now: 0 }, W, NO_CONTROLS, rnd).session
    }
    expect(session.screen.kind).toBe('menu')
  })
})

describe('leaving the game (F13.3)', () => {
  it('holding the in-game Menu corner for 2 s leaves the maths game through stepSession', () => {
    const corner = centre(layoutInGameMenu(W)[0])
    let session: Session = { screen: { kind: 'playing', gameIndex: 0, state: mathsGame.start(W, rnd), menuHover: null }, bests: {} }
    for (let i = 0; i < 10; i++) {
      session = stepSession(session, [mathsGame], { players: [person(corner)], dt: DT, now: 0 }, W, NO_CONTROLS, rnd).session
    }
    expect(session.screen.kind).toBe('playing')
    for (let i = 0; i < 15; i++) {
      session = stepSession(session, [mathsGame], { players: [person(corner)], dt: DT, now: 0 }, W, NO_CONTROLS, rnd).session
    }
    expect(session.screen.kind).toBe('menu')
  })
})

describe('layout (F13.2)', () => {
  for (const [width, height] of SIZES) {
    it(`fits and does not overlap at ${width}x${height}`, () => {
      const world = worldFor(width, height)
      const L = roundLayout(world)
      const menu = layoutInGameMenu(world)[0]
      const roundNamed: Array<[string, Zone]> = [
        ['status', L.status],
        ['question', L.question],
        ['box', L.box],
        ['hint', L.hint],
        ['prompt', L.prompt],
        ['menu', menu],
        ...L.tiles.map((t: Zone, i: number): [string, Zone] => [`tile${i}`, t]),
      ]
      expect(L.tiles.map((t: Zone) => t.id)).toEqual(['0', '1', '2', '3'])
      for (const [name, z] of roundNamed) expect(inside(world, z), `${name} inside`).toBe(true)
      for (let i = 0; i < roundNamed.length; i++) {
        for (let j = i + 1; j < roundNamed.length; j++) {
          const [na, a] = roundNamed[i]
          const [nb, b] = roundNamed[j]
          expect(overlap(a, b), `${na} overlaps ${nb}`).toBe(false)
        }
      }
      for (const t of L.tiles) expect(t.y + t.h, `tile ${t.id} bottom`).toBeLessThanOrEqual(height * 0.6)

      // Level and topic zones are shown on different screens, so each list is checked on its own.
      for (const list of [levelZones(world), topicZones(world)]) {
        for (const z of list) {
          expect(inside(world, z), `${z.id} inside`).toBe(true)
          expect(z.y + z.h, `${z.id} bottom`).toBeLessThanOrEqual(height * 0.6)
          expect(overlap(z, menu), `${z.id} overlaps menu`).toBe(false)
        }
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            expect(overlap(list[i], list[j]), `${list[i].id} overlaps ${list[j].id}`).toBe(false)
          }
        }
      }
    })
  }
})

describe('on-screen text (F12.5)', () => {
  it('no maths text mentions a school year', () => {
    const texts = [...strings(en.maths), ...strings((en.games as Record<string, unknown>).maths)]
    expect(texts.length).toBeGreaterThan(0)
    for (const t of texts) expect(t, t).not.toMatch(/school|year\s*\d|year group/i)
  })
})
