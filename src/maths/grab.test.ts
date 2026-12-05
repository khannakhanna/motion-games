import { describe, expect, it } from 'vitest'
import type { Point, Zone } from '../app/zones'
import { DROP_HOLD_MS, GRAB_HOLD_MS, type GrabEvent, type GrabState, LOST_HAND_MS, initialGrab, updateGrab } from './grab'

const BOX: Zone = { id: 'box', x: 1000, y: 600, w: 300, h: 300 }
const TILE_A: Zone = { id: 'a', x: 100, y: 100, w: 200, h: 200 }
const TILE_B: Zone = { id: 'b', x: 400, y: 100, w: 200, h: 200 }
const TILES = [TILE_A, TILE_B]

const OVER_A: Point = { x: 200, y: 200 }
const OVER_B: Point = { x: 500, y: 200 }
const OVER_BOX: Point = { x: 1150, y: 750 }
const EMPTY: Point = { x: 900, y: 300 }
const FRAME_MS = 100

/** Runs `n` frames of FRAME_MS each with the same hand, collecting events. */
function frames(
  start: GrabState,
  hand: Point | null,
  n: number,
  tiles: readonly Zone[] = TILES,
): { state: GrabState; events: GrabEvent[] } {
  const events: GrabEvent[] = []
  let state = start
  for (let i = 0; i < n; i++) {
    const r = updateGrab(state, hand, tiles, BOX, FRAME_MS)
    state = r.state
    if (r.event) events.push(r.event)
  }
  return { state, events }
}

/** A state where tile 'a' is held. 13 frames over it is 1200 ms of hold. */
const HELD_A: GrabState = frames(initialGrab, OVER_A, 13).state

describe('grab and drop (F10)', () => {
  it('starts idle with nothing held or hovered', () => {
    expect(initialGrab.held).toBeNull()
    expect(initialGrab.hover).toBeNull()
    expect(initialGrab.position).toBeNull()
  })

  it('F10.1: a hand over a tile starts a hover at 0 and grows it', () => {
    const first = frames(initialGrab, OVER_A, 1).state
    expect(first.hover).toEqual({ zoneId: 'a', ms: 0 })
    const second = frames(first, OVER_A, 1).state
    expect(second.hover).toEqual({ zoneId: 'a', ms: FRAME_MS })
  })

  it('F10.2: leaving, or losing the hand, resets the hover; returning starts from 0', () => {
    const hovering = frames(initialGrab, OVER_A, 5).state
    expect(hovering.hover).toEqual({ zoneId: 'a', ms: 400 })
    const left = frames(hovering, EMPTY, 1).state
    expect(left.hover).toBeNull()
    expect(frames(hovering, null, 1).state.hover).toBeNull()
    expect(frames(left, OVER_A, 1).state.hover).toEqual({ zoneId: 'a', ms: 0 })
  })

  it('F10.3: holding over a tile for GRAB_HOLD_MS grabs it', () => {
    expect(GRAB_HOLD_MS).toBe(1200)
    const before = frames(initialGrab, OVER_A, 12)
    expect(before.state.held).toBeNull()
    expect(before.events).toEqual([])

    const grab = frames(initialGrab, OVER_A, 13)
    expect(grab.state.held).toBe('a')
    expect(grab.state.hover).toBeNull()
    expect(grab.events).toEqual([{ kind: 'grabbed', tileId: 'a' }])
  })

  it('F10.3: once held, the position equals the hand every frame', () => {
    const p1: Point = { x: 300, y: 250 }
    const p2: Point = { x: 320, y: 260 }
    const s1 = frames(HELD_A, p1, 1)
    expect(s1.state.position).toEqual(p1)
    expect(s1.events).toEqual([])
    const s2 = frames(s1.state, p2, 1)
    expect(s2.state.position).toEqual(p2)
    expect(s2.state.held).toBe('a')
  })

  it('F10.4: while held, a hand inside the box hovers the box and the ring grows', () => {
    const first = frames(HELD_A, OVER_BOX, 1).state
    expect(first.hover).toEqual({ zoneId: 'box', ms: 0 })
    const second = frames(first, OVER_BOX, 1).state
    expect(second.hover).toEqual({ zoneId: 'box', ms: FRAME_MS })
  })

  it('F10.5: holding over the box for DROP_HOLD_MS drops the tile and returns to initialGrab', () => {
    expect(DROP_HOLD_MS).toBe(1200)
    const before = frames(HELD_A, OVER_BOX, 12)
    expect(before.state.held).toBe('a')
    expect(before.events).toEqual([])

    const drop = frames(HELD_A, OVER_BOX, 13)
    expect(drop.events).toEqual([{ kind: 'dropped', tileId: 'a' }])
    expect(drop.state).toEqual(initialGrab)
  })

  it('F10.5: leaving the box resets the drop ring', () => {
    const partway = frames(HELD_A, OVER_BOX, 5).state
    expect(partway.hover).toEqual({ zoneId: 'box', ms: 400 })
    const left = frames(partway, EMPTY, 1).state
    expect(left.held).toBe('a')
    expect(left.hover).toBeNull()
    const back = frames(left, OVER_BOX, 1)
    expect(back.state.hover).toEqual({ zoneId: 'box', ms: 0 })
    expect(back.events).toEqual([])
  })

  it('F10.6: holding somewhere else for a long time does nothing', () => {
    const emptySpace = frames(HELD_A, EMPTY, 100)
    expect(emptySpace.events).toEqual([])
    expect(emptySpace.state.held).toBe('a')
    expect(emptySpace.state.hover).toBeNull()
  })

  it('F10.7: losing the hand while held accumulates unseenMs and keeps the last position', () => {
    expect(LOST_HAND_MS).toBe(1500)
    const moved: Point = { x: 640, y: 420 }
    const withHand = frames(HELD_A, moved, 1).state
    const lost = frames(withHand, null, 3).state
    expect(lost.unseenMs).toBeGreaterThan(0)
    expect(lost.position).toEqual(moved)
    expect(lost.held).toBe('a')
  })

  it('F10.7: losing the hand while over the box resets the box ring', () => {
    const overBox = frames(HELD_A, OVER_BOX, 5).state
    const lost = frames(overBox, null, 1).state
    expect(lost.hover).toBeNull()
  })

  it('F10.7: at LOST_HAND_MS without the hand the tile is returned and state goes to initialGrab', () => {
    const almost = frames(HELD_A, null, 14)
    expect(almost.events).toEqual([])
    expect(almost.state.held).toBe('a')

    const returned = frames(HELD_A, null, 15)
    expect(returned.events).toEqual([{ kind: 'returned', tileId: 'a' }])
    expect(returned.state).toEqual(initialGrab)
  })

  it('F10.7: seeing the hand again resets unseenMs', () => {
    let st = frames(HELD_A, null, 10).state
    expect(st.unseenMs).toBeGreaterThan(0)
    st = frames(st, EMPTY, 1).state
    expect(st.unseenMs).toBe(0)
    const after = frames(st, null, 14)
    expect(after.events).toEqual([])
    expect(after.state.held).toBe('a')
  })

  it('F10.8: while held, passing over or resting on other tiles never grabs or highlights them', () => {
    let st = HELD_A
    for (let i = 0; i < 20; i++) {
      const r = updateGrab(st, OVER_B, TILES, BOX, FRAME_MS)
      expect(r.state.hover).toBeNull()
      expect(r.event).toBeNull()
      st = r.state
    }
    expect(st.held).toBe('a')
  })

  it('a tile that is not in the passed list cannot be hovered or grabbed', () => {
    const r = frames(initialGrab, OVER_A, 20, [TILE_B])
    expect(r.state.hover).toBeNull()
    expect(r.state.held).toBeNull()
    expect(r.events).toEqual([])
  })

  it('an idle hand over the box does nothing', () => {
    const r = frames(initialGrab, OVER_BOX, 30)
    expect(r.state).toEqual(initialGrab)
    expect(r.events).toEqual([])
  })
})
