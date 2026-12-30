import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { PIECE_VALUE } from '../config/labels'
import { REVIEW_CONFIG } from '../config/review'
import type { PositionEval } from '../engine/types'
import type { MoveReview } from '../labels/classify'
import { exchangeValue, immediateGain, materialLeftHanging } from '../labels/exchange'
import { winChance } from '../labels/winChance'
import type { ParsedGame } from '../lib/pgn'
import { isBad, linesFor, playMoves } from './lines'

const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const COUNT = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p']

export type ReasonType =
  | 'allowed-mate' | 'missed-mate' | 'hung-piece' | 'allowed-fork' | 'lost-material' | 'missed-material' | 'missed-fork' | 'drew'

export interface Reason {
  type: ReasonType
  text: string
}

/**
 * One or two sentences about a move, each checked on the board or in the engine's lines.
 * Returns null when nothing could be checked: the screen then only offers the lines.
 */
export function explain(
  game: ParsedGame,
  positions: (PositionEval | null)[],
  ply: number,
  review: MoveReview,
): string | null {
  const move = game.moves[ply - 1]!
  const before = positions[ply - 1]
  const after = positions[ply]
  if (!before || !after) return null
  if (review.label === 'great') return explainGreat(move, before)
  if (review.label === 'brilliant')
    return `Offers material worth ${materialLeftHanging(move)} pawns by choice.`
  return findReason(game, positions, ply, review)?.text ?? null
}

/** Why a bad move was bad. The type is the first thing that applies. */
export function findReason(
  game: ParsedGame,
  positions: (PositionEval | null)[],
  ply: number,
  review: MoveReview,
): Reason | null {
  const move = game.moves[ply - 1]!
  const before = positions[ply - 1]
  const after = positions[ply]
  if (!before || !after || !isBad(review)) return null

  if (after.terminal === 'stalemate') return { type: 'drew', text: 'This is stalemate, so the game is drawn.' }
  if (after.terminal === 'draw') return { type: 'drew', text: 'This ends the game as a draw.' }

  const lines = linesFor(game, positions, ply)
  const reply = lines.punish?.moves ?? []
  const better = lines.better?.moves ?? []

  const mates: Reason[] = []
  const mate = (type: ReasonType, text: string) => mates.push({ type, text })
  const against = after.lines[0]?.score
  if (against && 'mate' in against && against.mate > 0 && reply[0])
    mate('allowed-mate', against.mate === 1 ? `Allows checkmate with ${reply[0].san}.` : `Allows mate in ${against.mate}, starting with ${reply[0].san}.`)
  const had = before.lines[0]?.score
  if (had && 'mate' in had && had.mate > 0 && better[0])
    mate('missed-mate', had.mate === 1 ? `Misses checkmate with ${better[0].san}.` : `Misses mate in ${had.mate}, starting with ${better[0].san}.`)
  if (mates[0]) return { type: mates[0].type, text: mates.map((m) => m.text).join(' ') }

  const lost = settle([move, ...reply], move.color)
  const kept = settle(better, move.color)
  const loss = () => explainLoss(move, reply, lost, kept)
  const gain = () => explainGain(better, lost, kept)
  return review.label === 'miss' ? gain() ?? loss() : loss() ?? gain()
}

function explainGreat(move: Move, before: PositionEval): string | null {
  const second = before.lines[1]
  const other = second && playMoves(move.before, second.pv, 1)[0]
  if (!second || !other) return null
  return `The next best move, ${other.san}, would leave a ${Math.round(winChance(second.score) * 100)}% win chance.`
}

function explainLoss(move: Move, reply: Move[], lost: Material | null, kept: Material | null): Reason | null {
  const first = reply[0]
  if (!first || !lost || lost.net > -REVIEW_CONFIG.minMaterial) return null
  // Only a reason if the better move would have avoided it.
  if (!kept || kept.net - lost.net < REVIEW_CONFIG.minMaterial) return null

  const taken = first.captured
  if (
    taken && taken !== 'p' && immediateGain(move) === 0 &&
    lost.net <= 1 - PIECE_VALUE[taken] && !canRecapture(first)
  )
    return {
      type: 'hung-piece',
      text: first.to === move.to
        ? `Puts the ${NAME[taken]} on ${first.to}, where ${first.san} takes it for free.`
        : `Leaves the ${NAME[taken]} on ${first.to} to be taken for free by ${first.san}.`,
    }

  const text = `${side(move.color)} loses ${exchangeText(lost.lost, lost.won)} in the line that follows.`
  const fork = findFork(reply)
  return fork ? { type: 'allowed-fork', text: `${fork} ${text}` } : { type: 'lost-material', text }
}

function explainGain(better: Move[], lost: Material | null, kept: Material | null): Reason | null {
  const first = better[0]
  if (!first || !kept || kept.net < REVIEW_CONFIG.minMaterial) return null
  // If the played move also won something, "wins a knight" could be the same knight.
  if (!lost || lost.net > 0 || kept.net - lost.net < REVIEW_CONFIG.minMaterial) return null
  const text = `The better line with ${first.san} wins ${exchangeText(kept.won, kept.lost)}.`
  const fork = findFork(better)
  return fork ? { type: 'missed-fork', text: `${fork} ${text}` } : { type: 'missed-material', text }
}

const side = (colour: Color) => (colour === 'w' ? 'White' : 'Black')

function canRecapture(capture: Move): boolean {
  return new Chess(capture.after).moves({ verbose: true }).some((m) => m.to === capture.to)
}

type Pieces = Partial<Record<PieceSymbol, number>>
export interface Material {
  /** In pawns, from the point of view of one player. */
  net: number
  won: Pieces
  lost: Pieces
}

/** True when the side to move is not in check and has no capture that wins material. */
function isQuiet(fen: string): boolean {
  const chess = new Chess(fen)
  if (chess.isGameOver()) return true
  if (chess.isCheck()) return false
  const targets = new Set(chess.moves({ verbose: true }).filter((m) => m.captured).map((m) => m.to))
  return [...targets].every((square) => exchangeValue(fen, square) <= 0)
}

/**
 * Material won and lost along a line, counted at its last quiet position, so that a line
 * cut off in the middle of an exchange is not misread. Null when it is never quiet.
 */
export function settle(moves: Move[], colour: Color): Material | null {
  let end = moves.length
  while (end > 0 && !isQuiet(moves[end - 1]!.after)) end--
  if (end === 0) return null
  const won: Pieces = {}
  const lost: Pieces = {}
  let net = 0
  for (const move of moves.slice(0, end)) {
    const mine = move.color === colour
    net += mine ? immediateGain(move) : -immediateGain(move)
    const add = (to: Pieces, piece: PieceSymbol) => { to[piece] = (to[piece] ?? 0) + 1 }
    if (move.captured) add(mine ? won : lost, move.captured)
    if (move.promotion) {
      add(mine ? won : lost, move.promotion)
      add(mine ? lost : won, 'p')
    }
  }
  // Equal trades cancel out.
  for (const piece of ORDER) {
    const same = Math.min(won[piece] ?? 0, lost[piece] ?? 0)
    if (same) {
      won[piece]! -= same
      lost[piece]! -= same
    }
  }
  return { net, won, lost }
}

function exchangeText(more: Pieces, less: Pieces): string {
  const list = (pieces: Pieces) => {
    const parts = ORDER.flatMap((p) => {
      const n = pieces[p] ?? 0
      return n ? [`${COUNT[n] ?? n} ${NAME[p]}${n > 1 ? 's' : ''}`] : []
    })
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? ''
  }
  const back = list(less)
  return back ? `${list(more)} for ${back}` : list(more)
}

/**
 * A fork by the first move of a line: it attacks two or more pieces worth winning, cannot
 * itself be won back, and the same piece really takes one of them on its next move.
 */
export function findFork(line: Move[]): string | null {
  const [move, , next] = line
  if (!move || !next) return null
  const chess = new Chess(move.after)
  const enemy: Color = move.color === 'w' ? 'b' : 'w'
  const piece = move.promotion ?? move.piece
  const targets: { square: Square; type: PieceSymbol }[] = []
  for (const at of chess.board().flat()) {
    if (!at || at.color !== enemy || at.type === 'p') continue
    if (!chess.attackers(at.square, move.color).includes(move.to)) continue
    const undefended = chess.attackers(at.square, enemy).length === 0
    if (at.type === 'k' || PIECE_VALUE[at.type] > PIECE_VALUE[piece] || undefended) targets.push(at)
  }
  if (targets.length < 2 || exchangeValue(move.after, move.to) > 0) return null
  if (next.from !== move.to || !targets.some((t) => t.square === next.to && t.type === next.captured)) return null
  targets.sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type])
  const names = targets.map((t) => `the ${NAME[t.type]} on ${t.square}`)
  return `${move.san} forks ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`
}
