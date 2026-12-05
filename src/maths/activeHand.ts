/**
 * Which child and which hand control the maths game. Pure: feed it each frame's
 * players. Positions are stage pixels, as everywhere else.
 */
import type { Player } from '../core/types'
import type { World } from '../game/physics'

export const LOST_PLAYER_MS = 2000
/** A new id this close to the lost child (fraction of width) is the same child. */
const SAME_CHILD_DISTANCE = 0.15
/** The other hand must be this much higher (fraction of height) to take over. */
const SWITCH_HEIGHT = 0.05
/** Smoothing time constants: steady for shakes, quick for deliberate moves. */
const SLOW_TAU_MS = 150
const FAST_TAU_MS = 30
/** A move this large (fraction of the shorter side) is fully deliberate. */
const DELIBERATE_MOVE = 0.1

type Point = Readonly<{ x: number; y: number }>
type Side = 'left' | 'right'

export interface ActiveHandState {
  readonly playerId: number | null
  /** How long the active child has been out of view. */
  readonly missingMs: number
  readonly lastCentre: Point | null
  /** Ids of other people seen beside the child: never mistaken for them. */
  readonly others: readonly number[]
  readonly side: Side | null
  /** Smoothed position, or null when the controlling hand is not seen. */
  readonly hand: Point | null
}

export const initialActiveHand: ActiveHandState = { playerId: null, missingMs: 0, lastCentre: null, others: [], side: null, hand: null }

const TORSO = ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'] as const

function centreOf(player: Player): Point | null {
  const points = TORSO.flatMap((name) => player.joints[name] ?? [])
  if (points.length === 0) return player.head
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  }
}

/** `player.hands` lists the visible palms, left before right. */
function handsBySide(player: Player): Partial<Record<Side, Point>> {
  const hasLeft = player.joints.leftWrist !== undefined
  return {
    left: hasLeft ? player.hands[0] : undefined,
    right: player.joints.rightWrist !== undefined ? player.hands[hasLeft ? 1 : 0] : undefined,
  }
}

function nearestMiddle(players: readonly Player[], world: World): Player | undefined {
  const offset = (p: Player): number => Math.abs((centreOf(p)?.x ?? Infinity) - world.width / 2)
  return [...players].sort((a, b) => offset(a) - offset(b))[0]
}

function chooseSide(current: Side | null, hands: Partial<Record<Side, Point>>, world: World, holding: boolean): Side | null {
  // A held tile stays with the hand that grabbed it, seen or not.
  if (holding && current) return current
  const { left, right } = hands
  if (!left || !right) return left ? 'left' : right ? 'right' : current
  if (!current) return left.y <= right.y ? 'left' : 'right'
  const other: Side = current === 'left' ? 'right' : 'left'
  const [mine, theirs] = current === 'left' ? [left, right] : [right, left]
  return mine.y - theirs.y > world.height * SWITCH_HEIGHT ? other : current
}

function smooth(previous: Point, raw: Point, world: World, dtMs: number): Point {
  const distance = Math.hypot(raw.x - previous.x, raw.y - previous.y)
  const urgency = Math.min(1, distance / (Math.min(world.width, world.height) * DELIBERATE_MOVE))
  const tau = SLOW_TAU_MS + (FAST_TAU_MS - SLOW_TAU_MS) * urgency
  const alpha = 1 - Math.exp(-dtMs / tau)
  return { x: previous.x + (raw.x - previous.x) * alpha, y: previous.y + (raw.y - previous.y) * alpha }
}

/** The same child if visible, a re-identified one, or (once they are gone) a new one. */
function findPlayer(state: ActiveHandState, players: readonly Player[], world: World, missingMs: number): Player | undefined {
  if (state.playerId === null) return nearestMiddle(players, world)
  const same = players.find((p) => p.id === state.playerId)
  if (same) return same
  const last = state.lastCentre
  const returned = players.find((p) => {
    if (state.others.includes(p.id)) return false
    const centre = centreOf(p)
    return last && centre && Math.hypot(centre.x - last.x, centre.y - last.y) <= world.width * SAME_CHILD_DISTANCE
  })
  return returned ?? (missingMs >= LOST_PLAYER_MS ? nearestMiddle(players, world) : undefined)
}

export function updateActiveHand(
  state: ActiveHandState,
  players: readonly Player[],
  world: World,
  dtMs: number,
  holding: boolean,
): ActiveHandState {
  const missingMs = state.missingMs + dtMs
  const player = findPlayer(state, players, world, missingMs)
  if (!player) {
    // Still waiting for the lost child; after the limit, forget them.
    return missingMs >= LOST_PLAYER_MS ? initialActiveHand : { ...state, missingMs, hand: null }
  }
  // Only someone chosen because the child was gone for good starts afresh.
  const replaced = state.playerId !== null && player.id !== state.playerId && missingMs >= LOST_PLAYER_MS
  const hands = handsBySide(player)
  const previousSide = replaced ? null : state.side
  const side = chooseSide(previousSide, hands, world, holding)
  const raw = side ? hands[side] : undefined
  const previous = !replaced && side === state.side ? state.hand : null
  const hand = !raw ? null : previous ? smooth(previous, raw, world, dtMs) : { x: raw.x, y: raw.y }
  const others = players.filter((p) => p.id !== player.id).map((p) => p.id)
  return {
    playerId: player.id,
    missingMs: 0,
    lastCentre: centreOf(player) ?? state.lastCentre,
    // Kept after they step out: the tracker never reuses an id.
    others: [...new Set([...(replaced ? [] : state.others), ...others])],
    side,
    hand,
  }
}
