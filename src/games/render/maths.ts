/** Drawing for the maths game, following the approved mockup. */
import { HOVER_SELECT_MS, type Point, type Zone } from '../../app/zones'
import type { World } from '../../game/physics'
import { t } from '../../i18n'
import { DROP_HOLD_MS, GRAB_HOLD_MS } from '../../maths/grab'
import { BOX_ID, levelZones, roundLayout, topicZones } from '../../maths/layout'
import { ROUND_LENGTH, type RoundState } from '../../maths/round'
import { COLORS, drawHoldFill, drawText, drawTile, font, unit } from '../../render/theme'
import { drawHoldRing, holdProgress } from '../../render/widgets'
import type { MathsState } from '../maths'

const RIGHT = '#5eead4'
const HINT = '#ffd2a8'
const FRACTION = /^(\d+)\/(\d+)([?.,]?)$/

function measure(ctx: CanvasRenderingContext2D, word: string, size: number): number {
  const fraction = FRACTION.exec(word)
  if (!fraction) return ctx.measureText(word).width
  const bar = Math.max(ctx.measureText(fraction[1]).width, ctx.measureText(fraction[2]).width) + size * 0.2
  return bar + ctx.measureText(fraction[3]).width
}

/** One word centred on y; "3/8" is drawn stacked. */
function drawWord(ctx: CanvasRenderingContext2D, word: string, x: number, y: number, size: number): void {
  const fraction = FRACTION.exec(word)
  if (!fraction) {
    ctx.fillText(word, x, y)
    return
  }
  const [, top, bottom, after] = fraction
  const bar = measure(ctx, `${top}/${bottom}`, size)
  const centred = (text: string, dy: number): void =>
    ctx.fillText(text, x + (bar - ctx.measureText(text).width) / 2, y + dy)
  centred(top, -size * 0.56)
  centred(bottom, size * 0.6)
  ctx.fillRect(x, y - size * 0.04, bar, Math.max(2, size * 0.09))
  ctx.fillText(after, x + bar, y)
}

function wrap(ctx: CanvasRenderingContext2D, words: readonly string[], size: number, maxWidth: number): string[][] {
  const space = ctx.measureText(' ').width
  const lines: string[][] = [[]]
  let width = 0
  for (const word of words) {
    const w = measure(ctx, word, size)
    const line = lines[lines.length - 1]
    if (line.length > 0 && width + space + w > maxWidth) {
      lines.push([word])
      width = w
    } else {
      width += (line.length > 0 ? space : 0) + w
      line.push(word)
    }
  }
  return lines
}

/** Centred, wrapped text with stacked fractions, shrunk until it fits `area`. */
function drawFitted(ctx: CanvasRenderingContext2D, text: string, area: Zone, maxSize: number, color: string = COLORS.text): void {
  const words = text.split(' ')
  const maxW = area.w * 0.9
  const lineHeight = (line: readonly string[], size: number): number => size * (line.some((w) => FRACTION.test(w)) ? 2.25 : 1.2)
  ctx.save()
  let size = maxSize
  let lines: string[][] = []
  let total = 0
  for (;;) {
    ctx.font = font(800, size)
    lines = wrap(ctx, words, size, maxW)
    total = lines.reduce((sum, line) => sum + lineHeight(line, size), 0)
    const tooWide = words.some((w) => measure(ctx, w, size) > maxW)
    if ((total <= area.h * 0.94 && !tooWide) || size <= 8) break
    size *= 0.92
  }
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const space = ctx.measureText(' ').width
  let y = area.y + (area.h - total) / 2
  for (const line of lines) {
    const height = lineHeight(line, size)
    const width = line.reduce((sum, w) => sum + measure(ctx, w, size), space * (line.length - 1))
    let x = area.x + (area.w - width) / 2
    for (const word of line) {
      drawWord(ctx, word, x, y + height / 2, size)
      x += measure(ctx, word, size) + space
    }
    y += height
  }
  ctx.restore()
}

function outline(ctx: CanvasRenderingContext2D, r: Zone, radius: number, color: string, width: number, dash: number[] = []): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, radius)
  ctx.setLineDash(dash)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.restore()
}

interface TileLook {
  readonly progress?: number
  readonly border?: string
  readonly alpha?: number
  readonly size?: number
}

function drawChoice(ctx: CanvasRenderingContext2D, area: Zone, text: string, u: number, look: TileLook = {}): void {
  const radius = u * 0.025
  ctx.save()
  ctx.globalAlpha = look.alpha ?? 1
  drawTile(ctx, area, { radius, lift: look.progress ? 1 : 0 })
  drawHoldFill(ctx, area, radius, look.progress ?? 0)
  if (look.border) outline(ctx, area, radius, look.border, u * 0.01)
  drawFitted(ctx, text, area, u * (look.size ?? 0.07))
  ctx.restore()
}

/** The prompt line along the bottom, readable over the camera. */
function drawPrompt(ctx: CanvasRenderingContext2D, key: string, world: World): void {
  const { prompt } = roundLayout(world)
  const u = unit(world)
  const text = t(key)
  ctx.save()
  ctx.font = font(800, u * 0.04)
  const size = u * 0.04 * Math.min(1, prompt.w / ctx.measureText(text).width)
  ctx.restore()
  drawText(ctx, text, prompt.x + prompt.w / 2, prompt.y + prompt.h / 2, { size, align: 'center', baseline: 'middle', outline: true })
}

/** The large ring on the controlling hand, with the hold progress around it. */
function drawCursor(ctx: CanvasRenderingContext2D, hand: Point | null, progress: number, u: number): void {
  if (!hand) return
  const r = u * 0.065
  ctx.save()
  ctx.beginPath()
  ctx.arc(hand.x, hand.y, r, 0, Math.PI * 2)
  ctx.lineWidth = u * 0.012
  ctx.strokeStyle = RIGHT
  ctx.stroke()
  ctx.restore()
  drawHoldRing(ctx, hand.x, hand.y, r, progress, u * 0.016)
}

function drawPicker(ctx: CanvasRenderingContext2D, state: MathsState, world: World): void {
  const u = unit(world)
  const level = state.screen === 'level'
  const zones = level ? levelZones(world) : topicZones(world)
  drawChoice(ctx, roundLayout(world).question, t(level ? 'maths.ui.pickLevel' : 'maths.ui.pickTopic'), u, { size: 0.06 })
  for (const area of zones) {
    const label = t(level ? `maths.levels.${area.id}` : `maths.topics.${area.id}`)
    const progress = holdProgress(state.hover, area, HOVER_SELECT_MS)
    drawChoice(ctx, area, label, u, { size: 0.05, progress, border: progress > 0 ? COLORS.accent : undefined })
  }
  drawPrompt(ctx, 'maths.ui.holdChoice', world)
  const hovering = zones.find((z) => z.id === state.hover?.zoneId)
  drawCursor(ctx, state.hand.hand, hovering ? holdProgress(state.hover, hovering, HOVER_SELECT_MS) : 0, u)
}

function promptKey(state: MathsState, round: RoundState): string {
  if (round.phase === 'correct') return 'maths.ui.wellDone'
  if (round.phase === 'reveal') return 'maths.ui.nextSoon'
  if (state.grab.held !== null) return state.grab.hover ? 'maths.ui.keepToAnswer' : 'maths.ui.carry'
  if (state.grab.hover) return 'maths.ui.keepStill'
  return round.wrong.length > 0 ? 'maths.ui.tryAgain' : 'maths.ui.pickUp'
}

function drawRound(ctx: CanvasRenderingContext2D, state: MathsState, round: RoundState, world: World): void {
  const u = unit(world)
  const layout = roundLayout(world)
  const question = round.questions[round.index]
  const answer = question.choices[question.answerIndex].text
  const solved = round.phase === 'correct' || round.phase === 'reveal'
  const held = state.grab.held === null ? null : Number(state.grab.held)

  const { status } = layout
  drawTile(ctx, status, { radius: u * 0.02 })
  const line = (i: number): Zone => ({ ...status, y: status.y + (status.h * i) / 2, h: status.h / 2 })
  drawFitted(ctx, t('maths.ui.question', { n: round.index + 1, total: ROUND_LENGTH }), line(0), u * 0.028)
  drawFitted(ctx, t('maths.ui.score', { score: round.score }), line(1), u * 0.028)

  drawTile(ctx, layout.question, { radius: u * 0.025 })
  drawFitted(ctx, question.prompt, layout.question, u * 0.06)

  const { box } = layout
  const radius = u * 0.025
  const lit = held !== null && state.grab.hover?.zoneId === BOX_ID
  drawTile(ctx, box, { radius, fill: lit ? COLORS.accentTint : undefined })
  if (solved) outline(ctx, box, radius, RIGHT, u * 0.01)
  else outline(ctx, box, radius, lit ? COLORS.accent : COLORS.muted, u * (lit ? 0.01 : 0.006), lit ? [] : [u * 0.025, u * 0.018])
  drawFitted(ctx, solved ? answer : t('maths.ui.dropHere'), box, u * (solved ? 0.08 : 0.05), solved ? RIGHT : COLORS.muted)

  layout.tiles.forEach((area, i) => {
    // The right answer has moved into the box; a held tile is in the hand.
    if (i === held || (round.phase === 'correct' && i === question.answerIndex)) return
    const dimmed = round.wrong.includes(i)
    const isAnswer = round.phase === 'reveal' && i === question.answerIndex
    const progress = state.grab.hover?.zoneId === area.id ? holdProgress(state.grab.hover, area, GRAB_HOLD_MS) : 0
    drawChoice(ctx, area, question.choices[i].text, u, {
      progress,
      alpha: dimmed ? 0.3 : solved && !isAnswer ? 0.4 : 1,
      border: isAnswer ? RIGHT : progress > 0 ? COLORS.accent : undefined,
    })
  })

  const hint = round.phase === 'reveal' ? t('maths.ui.answerIs', { answer }) : round.phase === 'asking' && round.wrong.length > 0 ? question.hint : null
  if (hint) {
    drawTile(ctx, layout.hint, { radius })
    drawFitted(ctx, hint, layout.hint, u * 0.04, HINT)
  }
  drawPrompt(ctx, promptKey(state, round), world)

  if (held !== null && state.grab.position) {
    const size = layout.tiles[held]
    const area = { ...size, x: state.grab.position.x - size.w / 2, y: state.grab.position.y - size.h / 2 }
    drawChoice(ctx, area, question.choices[held].text, u, { border: COLORS.accent })
  }
  const holdMs = held === null ? GRAB_HOLD_MS : DROP_HOLD_MS
  const progress = state.grab.hover ? Math.min(1, state.grab.hover.ms / holdMs) : 0
  drawCursor(ctx, state.hand.hand, progress, u)
}

export function renderMaths(ctx: CanvasRenderingContext2D, state: MathsState, world: World): void {
  if (state.screen === 'round' && state.round) drawRound(ctx, state, state.round, world)
  else drawPicker(ctx, state, world)
}
