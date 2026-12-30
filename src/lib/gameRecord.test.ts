import { describe, expect, test } from 'vitest'
import { CHESS960, MATE, OLD_DRAW, RUY } from '../test/fixtures'
import { convertApiGame, formatTimeControl, myColour, myResult, outcome } from './gameRecord'

describe('convertApiGame', () => {
  test('keeps standard games', () => {
    expect(convertApiGame(RUY)).toMatchObject({
      game: { id: 'live:190000000174', score: '1-0', ending: 'abandonment', opening: 'Ruy Lopez Opening', eco: 'C60' },
    })
    expect(convertApiGame(OLD_DRAW)).toMatchObject({ game: { id: 'daily:500001', score: '1/2-1/2' } })
  })

  test('skips variants and custom starting positions', () => {
    expect(convertApiGame(CHESS960)).toMatchObject({ skipped: { rules: 'chess960' } })
    expect(convertApiGame({ ...MATE, initial_setup: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' })).toHaveProperty('skipped')
    expect(convertApiGame({ ...MATE, pgn: undefined })).toHaveProperty('skipped')
  })
})

test('outcome reads the two result codes', () => {
  expect(outcome('win', 'resigned')).toEqual({ score: '1-0', ending: 'resignation' })
  expect(outcome('timeout', 'win')).toEqual({ score: '0-1', ending: 'timeout' })
  expect(outcome('stalemate', 'stalemate')).toEqual({ score: '1/2-1/2', ending: 'stalemate' })
})

test('colour and result are from my side, ignoring name case', () => {
  const game = { white: { name: 'TestPlayer', rating: 1 }, black: { name: 'Other', rating: 1 } }
  expect(myColour(game, ' testplayer ')).toBe('w')
  expect(myColour(game, 'OTHER')).toBe('b')
  expect(myColour(game, 'nobody')).toBeNull()
  expect(myColour(game, '')).toBeNull()
  expect(myResult('1-0', 'w')).toBe('win')
  expect(myResult('1-0', 'b')).toBe('loss')
  expect(myResult('0-1', 'b')).toBe('win')
  expect(myResult('1/2-1/2', 'b')).toBe('draw')
  expect(myResult('1-0', null)).toBe('unknown')
})

test.each([
  ['180', '3 min'], ['300', '5 min'], ['180+2', '3+2'], ['600', '10 min'], ['60', '1 min'],
  ['30', '30 sec'], ['90+1', '1½+1'], ['1/86400', '1 day'], ['1/259200', '3 days'], ['-', ''], ['', ''],
])('formatTimeControl(%s)', (tc, text) => {
  expect(formatTimeControl(tc)).toBe(text)
})
