/**
 * Where things sit on the maths screens, as in the approved mockup. Follows the
 * stage's shape, not the device. Anything selectable stays in the upper part, so
 * resting hands do not pick it.
 */
import type { Zone } from '../app/zones'
import type { World } from '../game/physics'
import { TOPICS } from './questions'

export const BOX_ID = 'box'
export const LEVEL_IDS = ['easy', 'medium', 'hard'] as const
export const TOPIC_IDS = [...TOPICS, 'mixed'] as const

const portrait = (world: World): boolean => world.height > world.width

/** A zone given as fractions of the stage. */
function zone(world: World, id: string, x: number, y: number, w: number, h: number): Zone {
  return { id, x: x * world.width, y: y * world.height, w: w * world.width, h: h * world.height }
}

export interface RoundLayout {
  readonly status: Zone
  readonly question: Zone
  readonly box: Zone
  /** Ids '0' to '3': the choice each one carries. */
  readonly tiles: readonly Zone[]
  readonly hint: Zone
  readonly prompt: Zone
}

export function roundLayout(world: World): RoundLayout {
  const u = Math.min(world.width, world.height)
  const tall = portrait(world)
  // Beside the Menu corner on tall screens, below it on wide ones.
  const status = tall
    ? { id: 'status', x: u * 0.26, y: u * 0.03, w: u * 0.4, h: u * 0.1 }
    : { id: 'status', x: u * 0.03, y: world.height * 0.145, w: u * 0.2, h: world.height * 0.065 }
  const questionTop = tall ? Math.max(0.1, (u * 0.14) / world.height) : 0.03
  const places = tall
    ? { left: 0.06, right: 0.56, w: 0.38, h: 0.09, rows: [0.35, 0.46] }
    : { left: 0.07, right: 0.75, w: 0.18, h: 0.14, rows: [0.22, 0.39] }
  const tiles = places.rows
    .flatMap((y) => [places.left, places.right].map((x) => ({ x, y })))
    .map((p, i) => zone(world, String(i), p.x, p.y, places.w, places.h))
  return {
    status,
    question: tall
      ? zone(world, 'question', 0.05, questionTop, 0.9, 0.21 - questionTop)
      : zone(world, 'question', 0.27, 0.03, 0.46, 0.15),
    box: tall ? zone(world, BOX_ID, 0.22, 0.22, 0.56, 0.11) : zone(world, BOX_ID, 0.37, 0.24, 0.26, 0.24),
    tiles,
    hint: tall ? zone(world, 'hint', 0.05, 0.57, 0.9, 0.12) : zone(world, 'hint', 0.2, 0.56, 0.6, 0.13),
    prompt: zone(world, 'prompt', 0.05, 0.88, 0.9, 0.08),
  }
}

function grid(world: World, ids: readonly string[], columns: number): Zone[] {
  const tall = portrait(world)
  const area = tall ? zone(world, '', 0.08, 0.18, 0.84, 0.39) : zone(world, '', 0.08, 0.22, 0.84, 0.31)
  const gap = Math.min(world.width, world.height) * 0.025
  const rows = Math.ceil(ids.length / columns)
  const w = (area.w - gap * (columns - 1)) / columns
  const h = (area.h - gap * (rows - 1)) / rows
  return ids.map((id, i) => ({
    id,
    x: area.x + (i % columns) * (w + gap),
    y: area.y + Math.floor(i / columns) * (h + gap),
    w,
    h,
  }))
}

export const levelZones = (world: World): Zone[] => grid(world, LEVEL_IDS, portrait(world) ? 1 : 3)
export const topicZones = (world: World): Zone[] => grid(world, TOPIC_IDS, portrait(world) ? 2 : 3)
