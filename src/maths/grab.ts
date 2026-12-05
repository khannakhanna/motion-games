/**
 * Grab and drop by holding a hand still: over a tile to pick it up, then over
 * the answer box to put it down. Pure. No fist or pinch is needed.
 */
import { type Hover, type Point, type Zone, updateHover } from '../app/zones'

export const GRAB_HOLD_MS = 1200
export const DROP_HOLD_MS = 1200
export const LOST_HAND_MS = 1500

export interface GrabState {
  /** Id of the tile being carried. */
  readonly held: string | null
  /** The progress ring: on a tile before grabbing, on the answer box after. */
  readonly hover: Hover | null
  readonly unseenMs: number
  /** Where the held tile is. */
  readonly position: Point | null
}

export const initialGrab: GrabState = { held: null, hover: null, unseenMs: 0, position: null }

export interface GrabEvent {
  readonly kind: 'grabbed' | 'dropped' | 'returned'
  readonly tileId: string
}

export interface GrabStep {
  readonly state: GrabState
  readonly event: GrabEvent | null
}

/** `tiles` are only those that may be picked up. */
export function updateGrab(
  state: GrabState,
  hand: Point | null,
  tiles: readonly Zone[],
  box: Zone,
  dtMs: number,
): GrabStep {
  const hands = hand ? [hand] : []
  const { held } = state

  if (held === null) {
    const { hover, selected } = updateHover(state.hover, tiles, hands, dtMs, GRAB_HOLD_MS)
    if (selected === null) return { state: { ...initialGrab, hover }, event: null }
    return {
      state: { ...initialGrab, held: selected, position: hand },
      event: { kind: 'grabbed', tileId: selected },
    }
  }

  if (!hand) {
    const unseenMs = state.unseenMs + dtMs
    if (unseenMs >= LOST_HAND_MS) return { state: initialGrab, event: { kind: 'returned', tileId: held } }
    return { state: { ...state, hover: null, unseenMs }, event: null }
  }

  const { hover, selected } = updateHover(state.hover, [box], hands, dtMs, DROP_HOLD_MS)
  if (selected !== null) return { state: initialGrab, event: { kind: 'dropped', tileId: held } }
  return { state: { held, hover, unseenMs: 0, position: hand }, event: null }
}
