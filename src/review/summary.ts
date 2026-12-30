import { REVIEW_CONFIG } from '../config/review'
import type { PositionEval } from '../engine/types'
import type { Label, MoveReview } from '../labels/classify'
import { winForSideToMove } from '../labels/winChance'
import type { ParsedGame } from '../lib/pgn'
import type { Colour } from '../lib/types'

export type LabelCounts = Record<Colour, Partial<Record<Label, number>>>

export function countLabels(game: ParsedGame, reviews: (MoveReview | null)[]): LabelCounts {
  const counts: LabelCounts = { w: {}, b: {} }
  reviews.forEach((review, i) => {
    if (!review) return
    const own = counts[game.moves[i]!.color]
    own[review.label] = (own[review.label] ?? 0) + 1
  })
  return counts
}

/** Plies of the moves that changed the win chance most, in the order they were played. */
export function keyMoments(reviews: (MoveReview | null)[]): number[] {
  return reviews
    .flatMap((r, i) => (r && r.label !== 'book' && r.label !== 'forced' && r.loss > REVIEW_CONFIG.minMomentLoss ? [{ ply: i + 1, loss: r.loss }] : []))
    .sort((a, b) => b.loss - a.loss || a.ply - b.ply)
    .slice(0, REVIEW_CONFIG.keyMoments)
    .map((m) => m.ply)
    .sort((a, b) => a - b)
}

/** White's win chance in every position, null where it is not known. */
export function whiteWinChances(game: ParsedGame, positions: (PositionEval | null)[]): (number | null)[] {
  return game.fens.map((fen, i) => {
    const position = positions[i]
    const win = position ? winForSideToMove(position) : null
    return win === null ? null : fen.split(' ')[1] === 'w' ? win : 1 - win
  })
}
