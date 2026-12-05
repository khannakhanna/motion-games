import { type Hover, type Point, type Zone, tappedZone, updateHover } from '../app/zones'
import type { FrameInput, MiniGame, StepResult } from '../core/types'
import type { World } from '../game/physics'
import { type ActiveHandState, initialActiveHand, updateActiveHand } from '../maths/activeHand'
import { type GrabState, initialGrab, updateGrab } from '../maths/grab'
import { levelZones, roundLayout, topicZones } from '../maths/layout'
import type { Level } from '../maths/questions'
import { ROUND_LENGTH, type RoundState, type RoundTopic, answerRound, startRound, tickRound } from '../maths/round'
import { renderMaths } from './render/maths'

export interface MathsState {
  readonly screen: 'level' | 'topic' | 'round'
  readonly level: Level | null
  readonly round: RoundState | null
  readonly hand: ActiveHandState
  readonly grab: GrabState
  /** Hold progress on the level and topic screens. */
  readonly hover: Hover | null
  /**
   * Set once the hand has been seen away from everything selectable, so a hold
   * never carries over from the screen or question before.
   */
  readonly armed: boolean
}

const isClear = (hand: Point | null, zones: readonly Zone[]): boolean => hand !== null && tappedZone(zones, [hand]) === null

function stepPicker(state: MathsState, input: FrameInput, world: World, random: () => number): StepResult<MathsState> {
  const zones = state.screen === 'level' ? levelZones(world) : topicZones(world)
  const point = state.hand.hand
  const armed = state.armed || isClear(point, zones)
  const { hover, selected } = updateHover(state.hover, zones, armed && point ? [point] : [], input.dt * 1000)
  if (selected === null) return { state: { ...state, armed, hover }, events: [], finished: false }
  const next = { ...state, hover: null, armed: false }
  const chosen: MathsState =
    state.screen === 'level'
      ? { ...next, screen: 'topic', level: selected as Level }
      : { ...next, screen: 'round', round: startRound(state.level!, selected as RoundTopic, random) }
  return { state: chosen, events: [], finished: false }
}

function stepRound(state: MathsState, input: FrameInput, world: World): StepResult<MathsState> {
  const dtMs = input.dt * 1000
  let round = tickRound(state.round!, dtMs)
  const finished = round.phase === 'finished'
  if (round.phase !== 'asking') {
    return { state: { ...state, round, grab: initialGrab, armed: false }, events: [], finished }
  }
  const layout = roundLayout(world)
  const newQuestion = round.index !== state.round!.index
  const pickable = layout.tiles.filter((tile) => !round.wrong.includes(Number(tile.id)))
  const armed = (!newQuestion && state.armed) || isClear(state.hand.hand, pickable)
  const grabbed = updateGrab(newQuestion ? initialGrab : state.grab, state.hand.hand, armed ? pickable : [], layout.box, dtMs)
  const events: string[] = []
  if (grabbed.event?.kind === 'grabbed') events.push('grab')
  if (grabbed.event?.kind === 'dropped') {
    const tried = round.wrong.length
    round = answerRound(round, Number(grabbed.event.tileId))
    events.push(round.wrong.length > tried ? 'wrong' : 'correct')
  }
  return { state: { ...state, round, grab: grabbed.state, armed }, events, finished: false }
}

function step(state: MathsState, input: FrameInput, world: World, random: () => number): StepResult<MathsState> {
  const hand = updateActiveHand(state.hand, input.players, world, input.dt * 1000, state.grab.held !== null)
  const current = { ...state, hand }
  return current.screen === 'round' ? stepRound(current, input, world) : stepPicker(current, input, world, random)
}

function messageFor(score: number): string {
  if (score >= 9) return 'maths.results.brilliant'
  if (score >= 6) return 'maths.results.great'
  if (score >= 3) return 'maths.results.good'
  return 'maths.results.keepGoing'
}

export const mathsGame: MiniGame<MathsState> = {
  id: 'maths',
  titleKey: 'games.maths.title',
  descriptionKey: 'games.maths.description',
  mood: 'calm',
  start: () => ({
    screen: 'level',
    level: null,
    round: null,
    hand: initialActiveHand,
    grab: initialGrab,
    hover: null,
    armed: false,
  }),
  step,
  render: renderMaths,
  status: (state) => ({ score: state.round?.score ?? 0, hideHud: true }),
  bestKey: (state) => `maths.${state.level}`,
  summary: (state) => ({ outOf: ROUND_LENGTH, messageKey: messageFor(state.round?.score ?? 0) }),
}
