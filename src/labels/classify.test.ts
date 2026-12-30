import { Chess } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { LABEL_CONFIG } from '../config/labels'
import type { PositionEval, Score } from '../engine/types'
import { parsePgn } from '../lib/pgn'
import { isBook } from './book'
import { baseLabel, chooseLabel, playerAccuracy, reviewMoves, type MoveFacts } from './classify'
import { isSacrifice, materialLeftHanging } from './exchange'
import { moveAccuracy, winChance, winForMover } from './winChance'

const at = (score: Score, best = 'a1a1', second: Score = score): PositionEval => ({
  terminal: null,
  lines: [{ score, depth: 12, pv: [best] }, { score: second, depth: 12, pv: ['a1a2'] }],
})
const flip = (s: Score): Score => ('cp' in s ? { cp: -s.cp } : { mate: -s.mate })

/** Reviews the last move of a game. Scores are from the mover's side; the UCI flip is done here. */
function last(pgn: string, before: Score, after: Score | PositionEval, o: { best?: string; second?: Score; prev?: Score } = {}) {
  const game = parsePgn(pgn)
  const n = game.moves.length
  const positions: (PositionEval | null)[] = Array.from({ length: n + 1 }, () => null)
  if (o.prev) positions[n - 2] = at(flip(o.prev))
  positions[n - 1] = at(before, o.best, o.second ?? before)
  positions[n] = 'terminal' in after ? after : at(flip(after))
  return reviewMoves(game, positions).at(-1)!
}

// Two quiet positions out of book, with White and then Black to have just moved.
const WHITE = '1. a4 h5 2. h4 a5 3. Na3'
const BLACK = `${WHITE} Nh6`

describe('win chance', () => {
  test('is the logistic curve, with mates at the ends', () => {
    expect(winChance({ cp: 0 })).toBe(0.5)
    expect(winChance({ cp: 200 })).toBeCloseTo(0.6762, 4)
    expect(winChance({ cp: 200 }) + winChance({ cp: -200 })).toBeCloseTo(1)
    expect(winChance({ mate: 4 })).toBe(1)
    expect(winChance({ mate: -4 })).toBe(0)
  })
  test('after a move the score belongs to the opponent', () => {
    expect(winForMover(at({ cp: -300 }))).toBeGreaterThan(0.7)
    expect(winForMover(at({ mate: -2 }))).toBe(1)
    expect(winForMover({ lines: [], terminal: 'checkmate' })).toBe(1)
    expect(winForMover({ lines: [], terminal: 'stalemate' })).toBe(0.5)
  })
})

describe.each([['White', WHITE], ['Black', BLACK]])('required cases for %s', (_side, pgn) => {
  test('+200 to +100 loses about 0.085: Inaccuracy', () => {
    const r = last(pgn, { cp: 200 }, { cp: 100 })
    expect(r.loss).toBeCloseTo(0.085, 3)
    expect(r.label).toBe('inaccuracy')
  })
  test('+700 to +600 loses about 0.028: Good', () => {
    const r = last(pgn, { cp: 700 }, { cp: 600 })
    expect(r.loss).toBeCloseTo(0.028, 3)
    expect(r.label).toBe('good')
  })
  test('mate scores', () => {
    expect(last(pgn, { mate: 3 }, { mate: 4 }).label).toBe('best')
    expect(last(pgn, { mate: 3 }, { cp: 0 })).toMatchObject({ label: 'blunder', loss: 0.5 })
    expect(last(pgn, { cp: 0 }, { mate: -2 })).toMatchObject({ label: 'blunder', loss: 0.5 })
    expect(last(pgn, { mate: -3 }, { mate: -1 }).loss).toBe(0)
  })
  test('the engine move never loses anything, whatever the next search says', () => {
    const best = parsePgn(pgn).moves.at(-1)!.lan
    const r = last(pgn, { cp: 200 }, { cp: 100 }, { best })
    expect(r).toMatchObject({ loss: 0, label: 'best' })
    expect(r.accuracy).toBeCloseTo(100, 3)
  })
})

test('base label limits are inclusive', () => {
  expect([0, 0.001, 0.02, 0.021, 0.05, 0.1, 0.1 + 1e-12, 0.11, 0.2, 0.21].map(baseLabel)).toEqual([
    'best', 'excellent', 'excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder',
  ])
})

test('promotion: the engine move is matched including the piece', () => {
  const pgn = '1. a4 b5 2. axb5 a6 3. bxa6 Bb7 4. axb7 h6 5. bxa8='
  expect(last(`${pgn}Q`, { cp: 1500 }, { cp: 1400 }, { best: 'b7a8q' }).loss).toBe(0)
  expect(last(`${pgn}N`, { cp: 1500 }, { cp: 500 }, { best: 'b7a8q' }).loss).toBeGreaterThan(0.1)
})

test('en passant can be the best move', () => {
  expect(last('1. a4 h5 2. a5 b5 3. axb6', { cp: 80 }, { cp: 70 }, { best: 'a5b6' }).label).toBe('best')
})

describe('Book and Forced', () => {
  test('book positions, including by transposition', () => {
    expect(isBook(parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5').fens.at(-1)!)).toBe(true)
    expect(isBook(parsePgn('1. d4 Nf6 2. c4 e6').fens.at(-1)!)).toBe(true)
    expect(isBook(parsePgn('1. c4 e6 2. d4 Nf6').fens.at(-1)!)).toBe(true)
    expect(isBook(parsePgn(WHITE).fens.at(-1)!)).toBe(false)
    expect(last('1. e4', { cp: 30 }, { cp: -50 }).label).toBe('book')
  })
  test('a known opening mistake is not hidden by Book', () => {
    const pgn = '1. f3 e5 2. g4'
    expect(isBook(parsePgn(pgn).fens.at(-1)!)).toBe(true)
    expect(last(pgn, { cp: -80 }, { mate: -1 }).label).toBe('blunder')
    expect(chooseLabel({ ...FACTS, isBook: true, loss: 0.101 })).toBe('mistake')
  })
  test('a single legal move is Forced', () => {
    const pgn = '1. e4 e5 2. Qh5 Ke7 3. Qxe5#'
    expect(last(pgn, { mate: 1 }, { lines: [], terminal: 'checkmate' }, { best: 'h5e5' }).label).not.toBe('forced')
    const facts = { ...FACTS, legalMoves: 1, loss: 0.5 }
    expect(chooseLabel(facts)).toBe('forced')
    expect(chooseLabel({ ...facts, loss: 0.1, isBook: true })).toBe('book')
  })
})

const FACTS: MoveFacts = {
  isBook: false, legalMoves: 30, playedBest: false, loss: 0, winAfter: 0.5, secondBest: 0.5, bestWin: 0.5,
  isRecapture: false, opponentLoss: null, isSacrifice: () => false,
}

describe('Brilliant', () => {
  // Legal's trap: the knight leaves the pin and the queen on d1 can be taken.
  const LEGAL = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5'
  test('a real sacrifice', () => {
    expect(last(LEGAL, { cp: 350 }, { cp: 350 }, { best: 'f3e5', second: { cp: 60 } }).label).toBe('brilliant')
    expect(last(LEGAL, { cp: 360 }, { cp: 350 }, { best: 'c4f7' }).label).toBe('brilliant')
  })
  test('not when the second-best move was already winning easily', () => {
    expect(last(LEGAL, { cp: 900 }, { cp: 900 }, { best: 'f3e5', second: { cp: 700 } }).label).toBe('best')
  })
  test('not when the mover ends up worse', () => {
    expect(last(LEGAL, { cp: -100 }, { cp: -100 }, { best: 'f3e5' }).label).toBe('best')
  })
  test('a piece simply left hanging is not Brilliant', () => {
    // 3.Qxe5+ loses the queen to the knight on c6.
    expect(last('1. e4 e5 2. Qh5 Nc6 3. Qxe5+', { cp: 30 }, { cp: -800 }).label).toBe('blunder')
  })
  test('a queen that is lost anyway is not a sacrifice', () => {
    // From a real game: the queen on e6 is pinned to its king, so taking the rook gives up nothing.
    const move = new Chess('4rk2/pp6/2p1Q3/6Bp/1q4nP/2N2P2/P7/2R1K3 w - - 1 26').move('Qxe8+')
    expect(materialLeftHanging(move)).toBe(4)
    expect(isSacrifice(move, 2)).toBe(false)
  })
  test('an even trade is not Brilliant', () => {
    const pgn = '1. e4 e5 2. d4 exd4 3. Qxd4 h6 4. h3 a6 5. h4 Qf6 6. Qxf6'
    expect(last(pgn, { cp: 60 }, { cp: 60 }, { best: 'd4f6' }).label).toBe('best')
  })
})

describe('Great', () => {
  const great = { ...FACTS, playedBest: true, bestWin: 0.6, secondBest: 0.5 }
  test('the only good move', () => expect(chooseLabel(great)).toBe('great'))
  test('needs the best move, a real gap, and more than a recapture', () => {
    expect(chooseLabel({ ...great, playedBest: false })).toBe('best')
    expect(chooseLabel({ ...great, secondBest: 0.51 })).toBe('best')
    expect(chooseLabel({ ...great, isRecapture: true })).toBe('best')
  })
  test('recaptures are recognised in a game', () => {
    const pgn = '1. a4 d5 2. h4 e5 3. e4 dxe4 4. Nc3 a5 5. Nxe4'
    const o = { best: 'c3e4', second: { cp: -200 } }
    expect(last(pgn, { cp: 50 }, { cp: 50 }, o).label).toBe('great')
    const re = '1. a4 h5 2. e4 d5 3. exd5 Qxd5'
    expect(last(re, { cp: 0 }, { cp: 0 }, { best: 'd8d5', second: { cp: -200 } }).label).toBe('best')
  })
})

describe('Miss', () => {
  test('failing to punish a mistake while still fine', () => {
    // The opponent went from equal to -300; I let it slip back to equal.
    expect(last(WHITE, { cp: 300 }, { cp: 0 }, { prev: { cp: 0 } }).label).toBe('miss')
    expect(last(BLACK, { cp: 300 }, { cp: 0 }, { prev: { cp: 0 } }).label).toBe('miss')
  })
  test('not if the opponent did nothing wrong, or if I am now worse', () => {
    expect(last(WHITE, { cp: 300 }, { cp: 0 }, { prev: { cp: 300 } }).label).toBe('blunder')
    expect(last(WHITE, { cp: 300 }, { cp: -200 }, { prev: { cp: 0 } }).label).toBe('blunder')
  })
})

describe('accuracy', () => {
  test('follows the formula and stays within 0 to 100', () => {
    expect(moveAccuracy(0.5, 0.5)).toBeCloseTo(100, 3)
    expect(moveAccuracy(0.6, 0.5)).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6)
    expect(moveAccuracy(1, 0)).toBe(0)
    expect(moveAccuracy(0.4, 0.9)).toBe(100)
  })
  test('averages each player separately and skips unfinished moves', () => {
    const game = parsePgn(WHITE)
    const reviews = [100, 50, 60, 70, null].map((accuracy) =>
      accuracy === null ? null : { label: 'best' as const, winBefore: 0, winAfter: 0, loss: 0, accuracy })
    expect(playerAccuracy(game, reviews, 'w')).toBe(80)
    expect(playerAccuracy(game, reviews, 'b')).toBe(60)
    expect(playerAccuracy(game, [], 'b')).toBeNull()
  })
})

test('limits rise from best to mistake', () => {
  const limits = Object.values(LABEL_CONFIG.maxLoss)
  expect(limits).toEqual([...limits].sort((a, b) => a - b))
})
