import { expect, test } from 'vitest'
import { RUY_PGN } from '../test/fixtures'
import { readAddInput } from './addInput'

test('tells links, ids and PGN apart', () => {
  expect(readAddInput(RUY_PGN).type).toBe('pgn')
  expect(readAddInput('1. e4 e5 2. Nf3').type).toBe('pgn')
  expect(readAddInput('1.Nf3 d5').type).toBe('pgn')
  expect(readAddInput('191295616174').type).toBe('ref')
  expect(readAddInput('https://www.chess.com/game/live/191295616174').type).toBe('ref')
  expect(readAddInput('hello').type).toBe('unknown')
})
