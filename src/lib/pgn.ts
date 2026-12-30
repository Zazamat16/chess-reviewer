import { Chess, type Move } from 'chess.js'
import { AppError } from './errors'
import type { GameRecord, Score } from './types'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export interface ParsedGame {
  headers: Record<string, string>
  moves: Move[]
  /** fens[0] is the start; fens[i] is the position after move i. */
  fens: string[]
  /** Seconds left for the mover after each move, null when the PGN has no clock. */
  clocks: (number | null)[]
}

export function parsePgn(pgn: string): ParsedGame {
  const text = tidy(pgn)
  if (!text) throw new AppError('bad-input', 'Paste a PGN first.')
  if ((text.match(/^\[Event\s/gm) ?? []).length > 1)
    throw new AppError('bad-input', 'That text holds several games. Paste one game at a time.')

  const tag = (name: string) => new RegExp(`^\\[${name}\\s+"([^"]*)"\\]`, 'mi').exec(text)?.[1]
  const variant = tag('Variant')
  if (variant && !/^(standard|chess|from position)$/i.test(variant)) throw variantError(variant)
  const fen = tag('FEN')
  if (fen && !isStandardStart(fen)) throw variantError('a custom starting position')

  const chess = new Chess()
  try {
    chess.loadPgn(text)
  } catch {
    throw new AppError('bad-input', "That PGN couldn't be read. Check that the whole game was copied.")
  }
  const moves = chess.history({ verbose: true })
  if (moves.length === 0) throw new AppError('bad-input', 'That PGN has no moves in it.')

  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]))
  return {
    headers: chess.getHeaders(),
    moves,
    fens: [START_FEN, ...moves.map((m) => m.after)],
    clocks: moves.map((m) => parseClock(comments.get(m.after))),
  }
}

export function recordFromPgn(pgn: string): GameRecord {
  const text = tidy(pgn)
  const { headers, moves, fens } = parsePgn(text)
  const end = new Chess(fens.at(-1))
  let score = asScore(headers.Result)
  if (score === '*') {
    if (end.isCheckmate()) score = end.turn() === 'w' ? '0-1' : '1-0'
    else if (end.isStalemate() || end.isInsufficientMaterial()) score = '1/2-1/2'
    else if (/^\[Result\s+"\*"\]/m.test(text))
      throw new AppError('unfinished', "That game isn't finished yet. Only finished games can be reviewed.")
  }
  const ending = end.isCheckmate() ? 'checkmate' : end.isStalemate() ? 'stalemate' : ''
  const timeControl = known(headers.TimeControl)
  return {
    id: `pgn:${hash(moves.map((m) => m.lan).join(' ') + [headers.White, headers.Black, headers.Date].join('|'))}`,
    source: 'pgn',
    url: null,
    white: { name: known(headers.White) || 'White', rating: asRating(headers.WhiteElo) },
    black: { name: known(headers.Black) || 'Black', rating: asRating(headers.BlackElo) },
    score,
    ending,
    timeControl,
    timeClass: '',
    playedAt: playedAt(headers),
    opening: openingName(headers),
    eco: known(headers.ECO),
    pgn: text,
  }
}

export function openingName(headers: Record<string, string>): string {
  const named = known(headers.Opening)
  if (named) return named
  const path = /\/openings\/([^?#"]+)/.exec(headers.ECOUrl ?? '')?.[1]
  if (!path) return ''
  // The slug goes on to list moves, e.g. "Italian-Game-3...Nf6-4.d3".
  return decodeSafely(path)
    .replace(/-?\d+\..*$/, '')
    .replace(/-/g, ' ')
    .trim()
}

export function isStandardStart(fen: string): boolean {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ') === START_FEN.split(' ').slice(0, 4).join(' ')
}

export function parseClock(comment: string | undefined): number | null {
  const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment ?? '')
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null
}

function variantError(name: string): AppError {
  return new AppError('variant', `This app reviews standard chess only, and that game is ${name}.`)
}

/** iOS can swap straight quotes for curly ones, and copied text may carry odd spaces. */
function tidy(pgn: string): string {
  return pgn
    .replace(/^\uFEFF/, '')
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .trim()
}

function known(value: string | undefined): string {
  return !value || /^[?.\s-]+$/.test(value) ? '' : value
}

function asScore(value: string | undefined): Score {
  return value === '1-0' || value === '0-1' || value === '1/2-1/2' ? value : '*'
}

function asRating(value: string | undefined): number | null {
  const n = Number(value)
  return value && Number.isInteger(n) && n > 0 ? n : null
}

function playedAt(headers: Record<string, string>): number {
  const date = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(headers.UTCDate ?? headers.Date ?? '')
  if (!date) return 0
  const time = /^(\d{2}):(\d{2}):(\d{2})/.exec(headers.UTCTime ?? '') ?? ['', '12', '0', '0']
  return Date.UTC(+date[1]!, +date[2]! - 1, +date[3]!, +time[1]!, +time[2]!, +time[3]!)
}

function decodeSafely(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** FNV-1a, run twice with different seeds. Only used to spot the same PGN pasted again. */
function hash(text: string): string {
  const run = (seed: number) => {
    let h = seed
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
    return (h >>> 0).toString(16).padStart(8, '0')
  }
  return run(0x811c9dc5) + run(0x1234567)
}
