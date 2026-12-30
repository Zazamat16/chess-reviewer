import { describe, expect, test } from 'vitest'
import { formatScore, parseInfo, pickLines, toWhite, type Info } from './uci'

describe('parseInfo', () => {
  test('reads a MultiPV line', () => {
    const line = 'info depth 14 seldepth 20 multipv 2 score cp -31 nodes 90210 nps 300000 hashfull 12 time 300 pv e7e5 g1f3 b8c6'
    expect(parseInfo(line)).toEqual({ depth: 14, multipv: 2, score: { cp: -31 }, pv: ['e7e5', 'g1f3', 'b8c6'] })
    expect(parseInfo(line, 1)!.pv).toEqual(['e7e5'])
  })
  test('reads mates and promotions', () => {
    expect(parseInfo('info depth 5 multipv 1 score mate -2 pv e7e8q')).toMatchObject({ score: { mate: -2 }, pv: ['e7e8q'] })
  })
  test.each([
    'info depth 10 seldepth 12 multipv 1 score cp 50 lowerbound nodes 1 pv e2e4',
    'info depth 10 currmove e2e4 currmovenumber 1',
    'info string NNUE evaluation enabled',
    'bestmove e2e4 ponder e7e5',
  ])('ignores %s', (line) => expect(parseInfo(line)).toBeNull())
})

describe('pickLines', () => {
  const info = (depth: number, multipv: number, cp: number): Info => ({ depth, multipv, score: { cp }, pv: ['a2a3'] })
  test('never mixes depths', () => {
    const lines = pickLines([info(9, 1, 10), info(9, 2, 5), info(10, 1, 80)], 2)
    expect(lines.map((l) => [l.depth, l.score])).toEqual([[9, { cp: 10 }], [9, { cp: 5 }]])
  })
  test('uses the last report of a depth, and one line when there is only one move', () => {
    expect(pickLines([info(9, 1, 10), info(9, 1, 20)], 1)).toMatchObject([{ score: { cp: 20 } }])
    expect(pickLines([info(9, 1, 10)], 2)).toHaveLength(1)
    expect(pickLines([], 2)).toEqual([])
  })
})

test('toWhite flips only for Black', () => {
  expect(toWhite({ cp: 120 }, 'w')).toEqual({ cp: 120 })
  expect(toWhite({ cp: 120 }, 'b')).toEqual({ cp: -120 })
  expect(toWhite({ mate: 1 }, 'b')).toEqual({ mate: -1 })
  expect(toWhite({ cp: 0 }, 'b')).toEqual({ cp: 0 })
})

test('formatScore', () => {
  expect([{ cp: 135 }, { cp: -7 }, { cp: 0 }, { mate: 3 }, { mate: -1 }].map(formatScore))
    .toEqual(['+1.35', '−0.07', '0.00', '+M3', '−M1'])
})
