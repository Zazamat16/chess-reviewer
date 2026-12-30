import { Chess, type Move } from 'chess.js'
import { PIECE_VALUE } from '../config/labels'

const promotionGain = (move: Move) => (move.promotion ? PIECE_VALUE[move.promotion] - PIECE_VALUE.p : 0)

/** What a move wins at once: the piece it takes, plus the value added by promoting. */
export function immediateGain(move: Move): number {
  return (move.captured ? PIECE_VALUE[move.captured] : 0) + promotionGain(move)
}

function capturesOn(chess: Chess, square: string): Move[] {
  return chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)
}

function gainOf(chess: Chess, capture: Move): number {
  chess.move(capture)
  const reply = bestExchange(chess, capture.to, false)
  chess.undo()
  return immediateGain(capture) - reply
}

/**
 * Static exchange evaluation: the most the side to move can win by starting captures on
 * one square, when either side may stop. Uses legal moves only, so pinned attackers and
 * defenders, and attackers lined up behind each other, are handled.
 */
function bestExchange(chess: Chess, square: string, tryAll: boolean): number {
  const captures = capturesOn(chess, square)
  if (captures.length === 0) return 0
  // Recapturing with the cheapest piece is best. The first capture tries every attacker.
  captures.sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece] || promotionGain(b) - promotionGain(a))
  const tried = tryAll ? captures : captures.slice(0, 1)
  return Math.max(0, ...tried.map((c) => gainOf(chess, c)))
}

export function exchangeValue(fen: string, square: string): number {
  return bestExchange(new Chess(fen), square, true)
}

/**
 * The largest net loss, in pawns, that `move` allows by leaving a piece (not a pawn) to be
 * taken. What the move itself won is subtracted, so an even trade is not a sacrifice.
 */
export function materialLeftHanging(move: Move): number {
  const chess = new Chess(move.after)
  const targets = new Set(
    chess.moves({ verbose: true }).flatMap((m) => (m.captured && m.captured !== 'p' ? [m.to] : [])),
  )
  const won = immediateGain(move)
  return Math.max(0, ...[...targets].map((square) => bestExchange(chess, square, true) - won))
}

/**
 * True when the move gives up at least `min` pawns of material by choice. If every other
 * legal move would lose about as much, the piece was already lost and nothing was sacrificed.
 */
export function isSacrifice(move: Move, min: number): boolean {
  const given = materialLeftHanging(move)
  if (given < min) return false
  return new Chess(move.before)
    .moves({ verbose: true })
    .some((other) => other.lan !== move.lan && given - materialLeftHanging(other) >= min)
}
