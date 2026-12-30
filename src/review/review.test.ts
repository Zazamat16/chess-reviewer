import { describe, expect, test } from 'vitest'
import type { PositionEval, Score } from '../engine/types'
import { reviewMoves, type Label, type MoveReview } from '../labels/classify'
import { parsePgn } from '../lib/pgn'
import { explain, findFork, settle } from './explain'
import { linesFor, playMoves, scoreAt } from './lines'
import { countLabels, keyMoments, whiteWinChances } from './summary'

const at = (score: Score, pv: string): PositionEval => ({ terminal: null, lines: [{ score, depth: 12, pv: pv.split(' ') }] })

/** Explains the last move of a game. Scores are for the side to move in each position. */
function why(pgn: string, before: PositionEval, after: PositionEval) {
  const game = parsePgn(pgn)
  const n = game.moves.length
  const positions = [...Array.from({ length: n - 1 }, () => null), before, after]
  const review = reviewMoves(game, positions).at(-1)!
  return { label: review.label, text: explain(game, positions, n, review) }
}

describe('explanations', () => {
  test('a piece put where it can be taken for free', () => {
    expect(why('1. e4 e5 2. Nf3 a6 3. Nd4', at({ cp: 50 }, 'b1c3 b8c6'), at({ cp: 350 }, 'e5d4 d1e2'))).toEqual({
      label: 'blunder', text: 'Puts the knight on d4, where exd4 takes it for free.',
    })
  })
  test('a piece left to be taken, for Black', () => {
    expect(why('1. e4 a6 2. d4 Nc6 3. a3 Nb4 4. h3 h6', at({ cp: 0 }, 'b4c6 g1f3'), at({ cp: 400 }, 'a3b4 e7e6')).text)
      .toBe('Leaves the knight on b4 to be taken for free by axb4.')
  })
  test('not called free when it can be recaptured', () => {
    expect(why('1. e4 c6 2. a4 Nf6 3. a5 Nd5', at({ cp: 50 }, 'd7d5 g1f3'), at({ cp: 250 }, 'e4d5 c6d5 b1c3 e7e6')).text)
      .toBe('Black loses a knight for a pawn in the line that follows.')
  })
  test('mates, allowed and missed', () => {
    expect(why('1. f3 e5 2. g4', at({ cp: -60 }, 'b1c3 d7d5'), at({ mate: 1 }, 'd8h4')).text).toBe('Allows checkmate with Qh4#.')
    expect(why('1. f3 e5 2. g4 a6', at({ mate: 1 }, 'd8h4'), at({ cp: 50 }, 'b1c3 d7d5')).text).toBe('Misses checkmate with Qh4#.')
  })
  test('a win that was missed', () => {
    // 3.Nd4 hangs the knight and Black does not take it.
    expect(why('1. e4 e5 2. Nf3 a6 3. Nd4 h6', at({ cp: 400 }, 'e5d4 d1e2'), at({ cp: 0 }, 'd4f3 b8c6')).text)
      .toBe('The better line with exd4 wins a knight.')
  })
  test('says nothing when no reason can be checked', () => {
    expect(why('1. a4 h5 2. h4 a5 3. Na3', at({ cp: 100 }, 'b1c3 b8c6'), at({ cp: 100 }, 'b8c6 g1f3'))).toEqual({ label: 'mistake', text: null })
    // The knight falls in both lines, so losing it is not what made the move worse.
    expect(why('1. e4 e5 2. Nf3 a6 3. Nd4 h6 4. a3', at({ cp: 0 }, 'h2h3 e5d4'), at({ cp: 200 }, 'e5d4 d1e2')).text).toBeNull()
  })
})

describe('forks', () => {
  const line = (fen: string, pv: string) => findFork(playMoves(fen, pv.split(' ')))
  test('found when the piece then takes a target', () => {
    expect(line('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7 e8d7 c7a8')).toBe('Nc7+ forks the king on e8 and the rook on a8.')
    expect(line('4k3/8/8/8/1n6/8/8/R3K3 b - - 0 1', 'b4c2 e1d1 c2a1')).toBe('Nc2+ forks the king on e1 and the rook on a1.')
  })
  test('not when the forking piece can be taken, or never takes anything', () => {
    expect(line('r2qk3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7 d8c7 e1e2')).toBeNull()
    expect(line('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7 e8d7 c7d5')).toBeNull()
  })
})

test('material is counted at the last quiet position, not in mid-exchange', () => {
  const { moves } = parsePgn('1. e4 d5 2. exd5 Qxd5')
  expect(settle(moves.slice(0, 3), 'w')).toMatchObject({ net: 0 })
  expect(settle(moves, 'w')).toMatchObject({ net: 0, won: { p: 0 }, lost: { p: 0 } })
})

test('promotion counts as the new piece for a pawn', () => {
  const moves = playMoves('7k/P7/8/8/8/8/8/K7 w - - 0 1', ['a7a8q', 'h8h7'])
  expect(settle(moves, 'w')).toMatchObject({ net: 8, won: { q: 1 }, lost: { p: 1 } })
})

test('lines start from the right positions and stop at illegal moves', () => {
  const game = parsePgn('1. e4 e5')
  const { better, punish } = linesFor(game, [null, at({ cp: 0 }, 'c7c5 g1f3 a1a8'), at({ cp: 30 }, 'g1f3')], 2)
  expect(better).toMatchObject({ basePly: 1 })
  expect(better!.moves.map((m) => m.san)).toEqual(['c5', 'Nf3'])
  expect(better!.fens[0]).toBe(game.fens[1])
  expect(punish).toMatchObject({ basePly: 2, fens: [game.fens[2], expect.any(String)] })
  expect(linesFor(game, [null, null, null], 0)).toEqual({ better: null, punish: null })
})

test('scores along a line', () => {
  expect([0, 1, 2].map((n) => scoreAt({ cp: 40 }, n))).toEqual([{ cp: 40 }, { cp: -40 }, { cp: 40 }])
  expect([0, 1, 2, 3].map((n) => scoreAt({ mate: 2 }, n))).toEqual([{ mate: 2 }, { mate: -1 }, { mate: 1 }, { mate: 0 }])
  expect([0, 1, 2].map((n) => scoreAt({ mate: -2 }, n))).toEqual([{ mate: -2 }, { mate: 2 }, { mate: -1 }])
})

describe('summary', () => {
  const r = (label: Label, loss: number): MoveReview => ({ label, loss, winBefore: 0.5, winAfter: 0.5 - loss, accuracy: 0 })
  test('key moments are the largest losses, in playing order', () => {
    const reviews = [r('book', 0.09), r('mistake', 0.15), r('forced', 0.9), r('blunder', 0.4), r('inaccuracy', 0.06), r('miss', 0.3), null]
    expect(keyMoments(reviews)).toEqual([2, 4, 6])
    expect(keyMoments([r('good', 0.05), r('best', 0)])).toEqual([])
  })
  test('counts per player, and win chances from the White side', () => {
    const game = parsePgn('1. e4 e5 2. Nf3')
    expect(countLabels(game, [r('book', 0), r('best', 0), r('book', 0)])).toEqual({ w: { book: 2 }, b: { best: 1 } })
    const chances = whiteWinChances(game, [at({ cp: 200 }, 'e2e4'), at({ cp: 200 }, 'e7e5'), null, { terminal: 'checkmate', lines: [] }])
    expect(chances[0]).toBeCloseTo(0.676, 3)
    expect(chances[1]).toBeCloseTo(0.324, 3)
    expect(chances.slice(2)).toEqual([null, 1])
  })
})
