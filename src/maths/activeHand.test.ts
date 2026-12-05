import { describe, expect, it } from 'vitest'
import type { Collider } from '../game/physics'
import { worldFor } from '../game/physics'
import type { Joint, JointName, Player } from '../core/types'
import { type ActiveHandState, LOST_PLAYER_MS, initialActiveHand, updateActiveHand } from './activeHand'

const W = worldFor(1920, 1080)
type Pt = { x: number; y: number }

const joint = (x: number, y: number): Joint => ({ x, y, score: 0.9 })
const palm = (p: Pt): Collider => ({ x: p.x, y: p.y, vx: 0, vy: 0, r: 20 })

/**
 * A person centred on x = cx. Hands default to one at each side; pass null to hide one.
 * Follows the pose/players.ts convention: hands lists the visible palms, left then right.
 */
function person(
  id: number,
  cx: number,
  opts: { left?: Pt | null; right?: Pt | null } = {},
): Player {
  const left = opts.left === undefined ? { x: cx + 250, y: 400 } : opts.left
  const right = opts.right === undefined ? { x: cx - 250, y: 400 } : opts.right
  const joints: Partial<Record<JointName, Joint>> = {
    leftShoulder: joint(cx + 50, 400),
    rightShoulder: joint(cx - 50, 400),
    leftHip: joint(cx + 40, 600),
    rightHip: joint(cx - 40, 600),
  }
  const hands: Collider[] = []
  if (left) {
    joints.leftWrist = joint(left.x, left.y)
    hands.push(palm(left))
  }
  if (right) {
    joints.rightWrist = joint(right.x, right.y)
    hands.push(palm(right))
  }
  return { id, color: '#ffffff', joints, colliders: [], hands, head: null }
}

const step = (s: ActiveHandState, players: Player[], dtMs = 33, holding = false) =>
  updateActiveHand(s, players, W, dtMs, holding)

/** Runs `frames` steps with the same players, to let smoothing settle. */
function settle(s: ActiveHandState, players: Player[], frames = 30, dtMs = 33, holding = false): ActiveHandState {
  let out = s
  for (let i = 0; i < frames; i++) out = step(out, players, dtMs, holding)
  return out
}

describe('active child (F09.1 to F09.3)', () => {
  it('F09.1: with no active player, the one nearest the middle becomes active', () => {
    const s = step(initialActiveHand, [person(1, 300), person(2, 1000)])
    expect(s.playerId).toBe(2)
  })

  it('F09.1: a lone player becomes active', () => {
    const s = step(initialActiveHand, [person(5, 1500)])
    expect(s.playerId).toBe(5)
  })

  it('F09.1: with nobody visible, nobody is active and the hand is null', () => {
    const s = step(initialActiveHand, [])
    expect(s.playerId).toBeNull()
    expect(s.hand).toBeNull()
  })

  it('F09.2: stays active while visible, even when another moves nearer the middle', () => {
    let s = step(initialActiveHand, [person(1, 300)])
    expect(s.playerId).toBe(1)
    s = step(s, [person(1, 300), person(2, 960)])
    expect(s.playerId).toBe(1)
    s = settle(s, [person(1, 300), person(2, 960)], 10)
    expect(s.playerId).toBe(1)
  })

  it('F09.3: keeps the active id, with hand null, until absence reaches 2000 ms', () => {
    let s = step(initialActiveHand, [person(1, 300)])
    expect(s.playerId).toBe(1)
    expect(LOST_PLAYER_MS).toBe(2000)
    s = step(s, [person(2, 960)], 1900)
    expect(s.playerId).toBe(1)
    expect(s.hand).toBeNull()
    s = step(s, [person(2, 960)], 200)
    expect(s.playerId).toBe(2)
  })

  it('F09.3: adopts a new id that appears within 0.15 * width of lastCentre at once', () => {
    let s = step(initialActiveHand, [person(1, 300)])
    expect(s.lastCentre?.x).toBe(300)
    // 480 is 180 px from lastCentre x=300, under 0.15 * 1920 = 288.
    s = step(s, [person(9, 480), person(10, 1500)])
    expect(s.playerId).toBe(9)
  })

  it('F09.3: a bystander already visible beside the active child is not adopted early', () => {
    // Player 1 (at the middle) is active; player 2 is visible beside it, 240 px from lastCentre x=960.
    let s = step(initialActiveHand, [person(1, 960), person(2, 1200)])
    expect(s.playerId).toBe(1)
    s = step(s, [person(2, 1200)], 500)
    expect(s.playerId).toBe(1)
    expect(s.hand).toBeNull()
    s = step(s, [person(2, 1200)], 1600)
    expect(s.playerId).toBe(2)
  })

  it('F09.3: a new id near lastCentre is adopted at once even when a bystander is present', () => {
    let s = step(initialActiveHand, [person(1, 960), person(2, 1500)])
    expect(s.playerId).toBe(1)
    // Player 2 was already visible (540 px away); player 3 is new and 260 px from lastCentre x=960.
    s = step(s, [person(2, 1500), person(3, 700)])
    expect(s.playerId).toBe(3)
  })

  it('F09.3: does not adopt a far-away new id early, only after 2000 ms', () => {
    let s = step(initialActiveHand, [person(1, 300)])
    // 1500 is 1200 px from lastCentre x=300, well over 288.
    s = step(s, [person(2, 1500)], 500)
    expect(s.playerId).toBe(1)
    expect(s.hand).toBeNull()
    s = step(s, [person(2, 1500)], 1600)
    expect(s.playerId).toBe(2)
  })
})

describe('hands (F09.4 and F09.5)', () => {
  it('F09.4: other players hands never affect the hand', () => {
    let s = step(initialActiveHand, [person(1, 300, { left: null, right: { x: 50, y: 600 } })])
    // Player 2 sits near the middle with both hands higher than player 1's right hand.
    s = step(s, [
      person(1, 300, { left: null, right: { x: 50, y: 600 } }),
      person(2, 960, { left: { x: 1200, y: 100 }, right: { x: 700, y: 100 } }),
    ])
    expect(s.playerId).toBe(1)
    expect(s.side).toBe('right')
    expect(s.hand).toEqual({ x: 50, y: 600 })
  })

  it('uses the only visible hand when one is missing', () => {
    const left = step(initialActiveHand, [person(1, 960, { right: null, left: { x: 1300, y: 500 } })])
    expect(left.side).toBe('left')
    expect(left.hand).toEqual({ x: 1300, y: 500 })

    const right = step(initialActiveHand, [person(1, 960, { left: null, right: { x: 600, y: 500 } })])
    expect(right.side).toBe('right')
    expect(right.hand).toEqual({ x: 600, y: 500 })
  })

  it('initially uses the higher hand when both are visible', () => {
    const s = step(initialActiveHand, [
      person(1, 960, { left: { x: 1300, y: 700 }, right: { x: 600, y: 500 } }),
    ])
    expect(s.side).toBe('right')
    expect(s.hand).toEqual({ x: 600, y: 500 })
  })

  it('switches hand only when the other is higher by more than 0.05 * height', () => {
    // 0.05 * 1080 = 54 px.
    let s = step(initialActiveHand, [person(1, 960, { left: { x: 1300, y: 500 }, right: { x: 600, y: 700 } })])
    expect(s.side).toBe('left')

    // Right is higher, but only by 40 px: no switch.
    s = step(s, [person(1, 960, { left: { x: 1300, y: 700 }, right: { x: 600, y: 660 } })])
    expect(s.side).toBe('left')

    // Right is now higher by 100 px: switch.
    s = step(s, [person(1, 960, { left: { x: 1300, y: 700 }, right: { x: 600, y: 600 } })])
    expect(s.side).toBe('right')
    expect(s.hand).toEqual({ x: 600, y: 600 })
  })

  it('holding: side does not change and the higher other hand is ignored', () => {
    let s = step(initialActiveHand, [person(1, 960, { left: { x: 1300, y: 500 }, right: { x: 600, y: 700 } })])
    expect(s.side).toBe('left')
    s = step(s, [person(1, 960, { left: { x: 1300, y: 700 }, right: { x: 600, y: 300 } })], 33, true)
    expect(s.side).toBe('left')
    expect(s.hand?.x).toBeGreaterThan(960)
  })

  it('holding: if the held hand is not visible, hand is null and side is kept', () => {
    let s = step(initialActiveHand, [person(1, 960, { left: { x: 1300, y: 500 }, right: { x: 600, y: 700 } })])
    s = step(s, [person(1, 960, { left: null, right: { x: 600, y: 300 } })], 33, true)
    expect(s.side).toBe('left')
    expect(s.hand).toBeNull()
  })
})

describe('hand smoothing (F09.6)', () => {
  const HOLD_LEFT_300 = [person(1, 960, { right: null, left: { x: 300, y: 500 } })]

  it('damps small alternating jitter well below the raw movement', () => {
    let s = settle(initialActiveHand, [person(1, 960, { right: null, left: { x: 900, y: 500 } })])
    const jitter = (i: number) => [person(1, 960, { right: null, left: { x: i % 2 === 0 ? 900 : 906, y: 500 } })]
    // Let the filter settle into the 900/906 alternation first; those frames are not measured.
    for (let i = 0; i < 30; i++) s = step(s, jitter(i), 33)
    const xs: number[] = []
    for (let i = 30; i < 50; i++) {
      s = step(s, jitter(i), 33)
      xs.push(s.hand?.x ?? Number.NaN)
    }
    const range = Math.max(...xs) - Math.min(...xs)
    // Raw jitter is a 6 px range; the smoothed hand must stay under 2 px.
    expect(range).toBeLessThan(2)
  })

  it('follows a large quick move to within 50 px inside 250 ms', () => {
    let s = settle(initialActiveHand, HOLD_LEFT_300)
    expect(s.hand?.x).toBe(300)
    for (let i = 0; i < 10; i++) {
      s = step(s, [person(1, 960, { right: null, left: { x: 900, y: 500 } })], 25)
    }
    // 10 frames x 25 ms = 250 ms.
    expect(Math.abs((s.hand?.x ?? Number.NaN) - 900)).toBeLessThanOrEqual(50)
  })

  it('snaps to the raw position after the hand was unseen', () => {
    let s = settle(initialActiveHand, HOLD_LEFT_300)
    s = step(s, [person(1, 960, { left: null, right: null })])
    expect(s.hand).toBeNull()
    s = step(s, [person(1, 960, { right: null, left: { x: 900, y: 500 } })])
    expect(s.hand).toEqual({ x: 900, y: 500 })
  })

  it('snaps to the raw position when switching hand', () => {
    let s = settle(initialActiveHand, [person(1, 960, { left: { x: 300, y: 500 }, right: { x: 1200, y: 700 } })])
    expect(s.side).toBe('left')
    s = step(s, [person(1, 960, { left: { x: 300, y: 500 }, right: { x: 1200, y: 300 } })])
    expect(s.side).toBe('right')
    expect(s.hand).toEqual({ x: 1200, y: 300 })
  })
})
