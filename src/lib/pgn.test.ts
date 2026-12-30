import { describe, expect, test } from 'vitest'
import { RUY_PGN } from '../test/fixtures'
import { AppError } from './errors'
import { openingName, parsePgn, recordFromPgn } from './pgn'

const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof AppError ? e.code : e
  }
  return 'no error'
}

describe('parsePgn', () => {
  test('replays a chess.com game with positions and clocks', () => {
    const game = parsePgn(RUY_PGN)
    expect(game.moves).toHaveLength(27)
    expect(game.fens).toHaveLength(28)
    // The API reported this same final position for the real game.
    expect(game.fens.at(-1)).toBe('r2q1rk1/1bppnpp1/p7/1p1PP2p/1R4n1/5N2/PPB2PPP/RNBQ2K1 b - - 0 14')
    expect(game.clocks[0]).toBeCloseTo(179.6)
    expect(game.clocks[1]).toBeCloseTo(171.9)
    expect(game.clocks.at(-1)).toBe(119)
  })

  test('accepts bare moves, curly quotes and Windows line endings', () => {
    expect(parsePgn('1. e4 e5 2. Nf3').moves).toHaveLength(3)
    expect(parsePgn('1. e4 e5').clocks).toEqual([null, null])
    const mangled = RUY_PGN.replace(/"/g, '\u201D').replace(/\n/g, '\r\n')
    expect(parsePgn(mangled).headers.White).toBe('TestPlayer')
  })

  test('handles en passant and promotion', () => {
    expect(parsePgn('1. e4 a6 2. e5 d5 3. exd6').moves.at(-1)!.isEnPassant()).toBe(true)
    const promo = parsePgn('1. a4 b5 2. axb5 a6 3. bxa6 Bb7 4. axb7 h6 5. bxa8=Q').moves.at(-1)!
    expect(promo.promotion).toBe('q')
  })

  test('explains each kind of bad input', () => {
    expect(code(() => parsePgn('  '))).toBe('bad-input')
    expect(code(() => parsePgn('1. e4 Ke4'))).toBe('bad-input')
    expect(code(() => parsePgn('[Event "x"]\n\n*'))).toBe('bad-input')
    expect(code(() => parsePgn(`${RUY_PGN}\n${RUY_PGN}`))).toBe('bad-input')
    expect(code(() => parsePgn('[Variant "Chess960"]\n\n1. e4 e5 *'))).toBe('variant')
    expect(code(() => parsePgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *'))).toBe('variant')
  })
})

describe('recordFromPgn', () => {
  test('builds a record', () => {
    expect(recordFromPgn(RUY_PGN)).toMatchObject({
      source: 'pgn',
      white: { name: 'TestPlayer', rating: 795 },
      black: { name: 'Rival_One', rating: 786 },
      score: '1-0',
      timeControl: '180',
      opening: 'Ruy Lopez Opening',
      playedAt: Date.UTC(2026, 11, 30, 13, 40, 11),
    })
  })

  test('the same PGN gets the same id, a different one does not', () => {
    expect(recordFromPgn(RUY_PGN).id).toBe(recordFromPgn(`\n${RUY_PGN}  `).id)
    expect(recordFromPgn('1. e4 e5').id).not.toBe(recordFromPgn('1. e4 c5').id)
  })

  test('works out the result of a mate with no Result tag', () => {
    expect(recordFromPgn('1. f3 e5 2. g4 Qh4#')).toMatchObject({ score: '0-1', ending: 'checkmate' })
  })

  test('refuses a game marked as still in progress', () => {
    expect(code(() => recordFromPgn('[Result "*"]\n\n1. e4 e5 *'))).toBe('unfinished')
  })
})

test('openingName drops the move list from chess.com slugs', () => {
  const name = (slug: string) => openingName({ ECOUrl: `https://www.chess.com/openings/${slug}` })
  expect(name('Ruy-Lopez-Opening')).toBe('Ruy Lopez Opening')
  expect(name('Italian-Game-Two-Knights-Defense-4.d3')).toBe('Italian Game Two Knights Defense')
  expect(name('Sicilian-Defense-Open-3...cxd4-4.Nxd4')).toBe('Sicilian Defense Open')
  expect(openingName({})).toBe('')
})
