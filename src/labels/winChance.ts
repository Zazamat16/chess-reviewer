import { LABEL_CONFIG } from '../config/labels'
import type { PositionEval, Score } from '../engine/types'

/** Win chance (0 to 1) for whoever the score belongs to. */
export function winChance(score: Score): number {
  if ('mate' in score) return score.mate > 0 ? 1 : 0
  return 1 / (1 + Math.exp(-LABEL_CONFIG.winCurve * score.cp))
}

/** Win chance for the side to move, using the best line. */
export function winForSideToMove(position: PositionEval): number | null {
  if (position.terminal) return position.terminal === 'checkmate' ? 0 : 0.5
  const best = position.lines[0]
  return best ? winChance(best.score) : null
}

/**
 * Win chance for the player who has just moved. The engine scores the new position
 * for the side to move, which is now the opponent, so it has to be turned around.
 */
export function winForMover(after: PositionEval): number | null {
  const opponent = winForSideToMove(after)
  return opponent === null ? null : 1 - opponent
}

/** Accuracy of one move, 0 to 100, from win chances of 0 to 1. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const { scale, decay, offset } = LABEL_CONFIG.accuracy
  const value = scale * Math.exp(-decay * (winBefore - winAfter) * 100) - offset
  return Math.min(100, Math.max(0, value))
}
