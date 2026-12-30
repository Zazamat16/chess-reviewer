import { LABEL_CONFIG, PIECE_VALUE } from '../config/labels'
import { REVIEW_CONFIG } from '../config/review'
import { PATTERN_CONFIG } from '../config/training'
import type { ReviewRecord } from '../engine/types'
import { reviewMoves, type Label } from '../labels/classify'
import { positionKey } from '../labels/positionKey'
import type { ParsedGame } from '../lib/pgn'
import type { GameRecord } from '../lib/types'
import { findReason } from '../review/explain'
import type { Digest, Phase } from './types'

/** Raise this when the code behind labels, reasons or phases changes, so saved digests are rebuilt. */
const VERSION = 1
const { openingMoves, endgamePieces } = PATTERN_CONFIG
export const RULES = positionKey(
  JSON.stringify([VERSION, LABEL_CONFIG, PIECE_VALUE, REVIEW_CONFIG, openingMoves, endgamePieces]).replaceAll(' ', '_'),
)

/** The labels that become puzzles and count as mistakes in the patterns. */
const TRAINED = new Set<Label>(['mistake', 'miss', 'blunder'])
export const isTrained = (label: Label | undefined): boolean => label !== undefined && TRAINED.has(label)

export function phaseOf(fen: string, ply: number): Phase {
  const pieces = fen.split(' ')[0]!.match(/[qrbn]/gi)?.length ?? 0
  if (pieces <= endgamePieces) return 'endgame'
  return Math.ceil(ply / 2) <= openingMoves ? 'opening' : 'middlegame'
}

/** Time left when each turn began: the player's previous clock reading, or the starting time. */
export function timesLeft(game: ParsedGame, timeControl: string): (number | null)[] {
  const live = /^(\d+)(?:\+\d+)?$/.exec(timeControl)
  if (!live) return game.moves.map(() => null)
  return game.moves.map((_, i) => (game.clocks[i] == null ? null : i < 2 ? Number(live[1]) : game.clocks[i - 2] ?? null))
}

export function makeDigest(record: GameRecord, game: ParsedGame, review: ReviewRecord): Digest {
  const left = timesLeft(game, record.timeControl)
  const moves = reviewMoves(game, review.positions).map((r, i) => {
    if (!r) throw new Error('The review is not finished')
    return {
      label: r.label,
      loss: r.loss,
      phase: phaseOf(game.fens[i]!, i + 1),
      left: left[i]!,
      type: isTrained(r.label) ? findReason(game, review.positions, i + 1, r)?.type ?? null : null,
    }
  })
  return { gameId: record.id, reviewedAt: review.updatedAt, rules: RULES, moves }
}
