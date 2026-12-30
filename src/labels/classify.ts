import { Chess, type Move } from 'chess.js'
import { LABEL_CONFIG as C } from '../config/labels'
import type { PositionEval } from '../engine/types'
import type { ParsedGame } from '../lib/pgn'
import type { Colour } from '../lib/types'
import { isBook } from './book'
import { isSacrifice } from './exchange'
import { moveAccuracy, winChance, winForMover, winForSideToMove } from './winChance'

export type BaseLabel = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'
export type Label = 'book' | 'forced' | 'brilliant' | 'great' | 'miss' | BaseLabel

export interface MoveReview {
  label: Label
  /** Win chances for the player who moved, 0 to 1. */
  winBefore: number
  winAfter: number
  loss: number
  accuracy: number
}

export interface MoveFacts {
  isBook: boolean
  legalMoves: number
  playedBest: boolean
  loss: number
  winAfter: number
  /** Win chance of the engine's second choice, null when there was none. */
  secondBest: number | null
  bestWin: number
  isRecapture: boolean
  /** Loss of the opponent's move just before, null for the first move. */
  opponentLoss: number | null
  /** Whether material was given up by choice. A function, because it is the only slow check. */
  isSacrifice: () => boolean
}

// Rounding can turn a loss of exactly 0.10 into 0.1000000001.
const EPS = 1e-9
const atMost = (a: number, b: number) => a <= b + EPS
const atLeast = (a: number, b: number) => a >= b - EPS

export function baseLabel(loss: number): BaseLabel {
  const max = C.maxLoss
  if (atMost(loss, max.best)) return 'best'
  if (atMost(loss, max.excellent)) return 'excellent'
  if (atMost(loss, max.good)) return 'good'
  if (atMost(loss, max.inaccuracy)) return 'inaccuracy'
  if (atMost(loss, max.mistake)) return 'mistake'
  return 'blunder'
}

/** Special labels in order, then the base label. */
export function chooseLabel(f: MoveFacts): Label {
  if (f.isBook && atMost(f.loss, C.book.maxLoss)) return 'book'
  if (f.legalMoves === 1) return 'forced'

  const b = C.brilliant
  if (
    atMost(f.loss, b.maxLoss) &&
    atLeast(f.winAfter, b.minWinAfter) &&
    (f.secondBest === null || f.secondBest < b.secondBestBelow) &&
    f.isSacrifice()
  )
    return 'brilliant'

  if (f.playedBest && !f.isRecapture && f.secondBest !== null && atLeast(f.bestWin - f.secondBest, C.great.minGapToSecond))
    return 'great'

  const m = C.miss
  if (
    f.opponentLoss !== null &&
    atLeast(f.opponentLoss, m.minOpponentLoss) &&
    atLeast(f.loss, m.minLoss) &&
    atLeast(f.winAfter, m.minWinAfter)
  )
    return 'miss'

  return baseLabel(f.loss)
}

/** Win chances and loss for one move. `before` is scored for the mover, `after` for the opponent. */
export function measure(move: Move, before: PositionEval, after: PositionEval) {
  const winBefore = winForSideToMove(before)
  const measured = winForMover(after)
  if (winBefore === null || measured === null) return null
  const playedBest = before.lines[0]?.pv[0] === move.lan
  const loss = playedBest ? 0 : Math.max(0, winBefore - measured)
  return { winBefore, winAfter: measured, playedBest, loss }
}

/** One entry per move, null where the analysis is not finished. */
export function reviewMoves(game: ParsedGame, positions: (PositionEval | null)[]): (MoveReview | null)[] {
  const measures = game.moves.map((move, i) => {
    const before = positions[i]
    const after = positions[i + 1]
    return before && after ? measure(move, before, after) : null
  })
  return game.moves.map((move, i) => {
    const m = measures[i]
    const before = positions[i]
    if (!m || !before) return null
    const second = before.lines[1]
    const previous = game.moves[i - 1]
    const label = chooseLabel({
      ...m,
      isBook: isBook(move.after),
      legalMoves: new Chess(move.before).moves().length,
      secondBest: second ? winChance(second.score) : null,
      bestWin: m.winBefore,
      isRecapture: Boolean(move.captured && previous?.captured && previous.to === move.to),
      opponentLoss: measures[i - 1]?.loss ?? null,
      isSacrifice: () => isSacrifice(move, C.brilliant.minSacrifice),
    })
    // Uses the loss rather than the raw difference, so the engine's own move always scores 100.
    return { label, winBefore: m.winBefore, winAfter: m.winAfter, loss: m.loss, accuracy: moveAccuracy(m.loss, 0) }
  })
}

/** Average move accuracy of one player, null when they have no reviewed moves. */
export function playerAccuracy(game: ParsedGame, reviews: (MoveReview | null)[], colour: Colour): number | null {
  const own = reviews.flatMap((r, i) => (r && game.moves[i]!.color === colour ? [r.accuracy] : []))
  return own.length ? own.reduce((a, b) => a + b, 0) / own.length : null
}
