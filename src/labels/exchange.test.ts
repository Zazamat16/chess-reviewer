import { Chess } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { exchangeValue, materialLeftHanging } from './exchange'

const play = (fen: string, san: string) => new Chess(fen).move(san)

describe('exchangeValue', () => {
  test.each([
    ['undefended knight', '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd5', 3],
    ['knight defended by a pawn, attacked by a rook', '4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', 'd5', 0],
    ['knight defended by a pawn, attacked by a pawn', '4k3/8/4p3/3n4/4P3/8/8/4K3 w - - 0 1', 'd5', 2],
    ['two rooks in line against one defender', '3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', 'd5', 3],
    ['the only defender is pinned to its king', '3k4/8/3r4/2n5/1P6/8/8/3RK3 w - - 0 1', 'c5', 3],
    ['a pinned attacker cannot take', '4r1k1/8/8/3n4/8/2n5/4N3/4K3 w - - 0 1', 'c3', 0],
    ['nothing attacks it', '4k3/8/8/3n4/8/8/8/4K3 w - - 0 1', 'd5', 0],
  ])('%s', (_name, fen, square, value) => {
    expect(exchangeValue(fen, square)).toBe(value)
  })
})

describe('materialLeftHanging', () => {
  test('an even queen trade gives up nothing', () => {
    expect(materialLeftHanging(play('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'Qxd8+'))).toBe(0)
  })
  test('bishop takes a defended pawn: a piece for a pawn', () => {
    expect(materialLeftHanging(play('5rk1/6pp/8/8/8/3B4/8/4K3 w - - 0 1', 'Bxh7+'))).toBe(2)
  })
  test('pawns left hanging do not count', () => {
    expect(materialLeftHanging(play('4k3/8/8/3r4/8/8/3P4/4K3 w - - 0 1', 'd4'))).toBe(0)
  })
  test('en passant and promotion gains are counted', () => {
    // exd6 e.p. wins a pawn. With the rook on a2 the knight on a1 can be taken: 3 - 1.
    expect(materialLeftHanging(play('4k3/8/8/3pP3/8/8/1r6/N3K3 w - d6 0 1', 'exd6'))).toBe(0)
    expect(materialLeftHanging(play('4k3/8/8/3pP3/8/8/r7/N3K3 w - d6 0 1', 'exd6'))).toBe(2)
    // The new queen is taken at once, but only a pawn was really lost.
    expect(materialLeftHanging(play('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q'))).toBe(1)
  })
})
