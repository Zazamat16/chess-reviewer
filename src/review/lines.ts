import { Chess, type Move } from 'chess.js'
import { REVIEW_CONFIG } from '../config/review'
import type { PositionEval, Score } from '../engine/types'
import type { MoveReview } from '../labels/classify'
import type { ParsedGame } from '../lib/pgn'

export interface Variation {
  kind: 'better' | 'punish'
  /** Ply of the game position the line starts from. */
  basePly: number
  /** fens[0] is the base; fens[i] is the position after moves[i - 1]. */
  fens: string[]
  moves: Move[]
  /** For the side to move in the base position. */
  score: Score
}

export interface MoveLines {
  /** What the engine would have played instead. */
  better: Variation | null
  /** The engine's best reply to the move that was played. */
  punish: Variation | null
}

const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])
export const isBad = (review: MoveReview | null | undefined): boolean => Boolean(review && BAD.has(review.label))

/** Turns engine moves into chess.js moves, stopping at the first one that is not legal. */
export function playMoves(fen: string, pv: string[], max: number = REVIEW_CONFIG.linePlies): Move[] {
  const chess = new Chess(fen)
  const out: Move[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move(uci))
    } catch {
      break
    }
  }
  return out
}

function variation(kind: Variation['kind'], basePly: number, fen: string, position: PositionEval | null | undefined): Variation | null {
  const line = position?.lines[0]
  if (!line) return null
  const moves = playMoves(fen, line.pv)
  return moves.length ? { kind, basePly, moves, fens: [fen, ...moves.map((m) => m.after)], score: line.score } : null
}

/** Lines for the move that led to `ply`. */
export function linesFor(game: ParsedGame, positions: (PositionEval | null)[], ply: number): MoveLines {
  if (ply < 1) return { better: null, punish: null }
  return {
    better: variation('better', ply - 1, game.fens[ply - 1]!, positions[ply - 1]),
    punish: variation('punish', ply, game.fens[ply]!, positions[ply]),
  }
}

/** The line's score after `step` moves, for whoever is to move then. Mates count down. */
export function scoreAt(score: Score, step: number): Score {
  const flip = step % 2 === 1
  if ('cp' in score) return { cp: flip ? 0 - score.cp : score.cp }
  const byMover = Math.ceil(step / 2)
  const left = score.mate > 0 ? Math.max(0, score.mate - byMover) : Math.min(0, score.mate + (step - byMover))
  return { mate: flip ? 0 - left : left }
}
