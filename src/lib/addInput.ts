import { parseGameRef, type GameRef } from './gameRef'

export type AddInput = { type: 'ref'; ref: GameRef } | { type: 'pgn'; pgn: string } | { type: 'unknown' }

/** PGN is checked first, because chess.com's PGN also contains a link. */
export function readAddInput(text: string): AddInput {
  const looksLikePgn = /^\s*\[\w+\s+["\u201C\u201D]/m.test(text) || /(?:^|\s)1\.\s*(?:[a-h][1-8x]|[KQRBN][a-hx1-8]|O-O)/.test(text)
  if (looksLikePgn) return { type: 'pgn', pgn: text }
  const ref = parseGameRef(text)
  return ref ? { type: 'ref', ref } : { type: 'unknown' }
}
