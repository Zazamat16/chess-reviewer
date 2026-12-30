import { describe, expect, test } from 'vitest'
import { idFromApiUrl, parseGameRef } from './gameRef'

const uuid = '8929e775-0456-11f2-85d9-c8405601000f'

describe('parseGameRef', () => {
  test.each([
    ['191295616174', null, '191295616174'],
    ['  191295616174\n', null, '191295616174'],
    ['https://www.chess.com/game/live/191295616174', 'live', '191295616174'],
    ['https://www.chess.com/game/live/191295616174?username=someone&move=12', 'live', '191295616174'],
    ['https://www.chess.com/game/191295616174', null, '191295616174'],
    ['chess.com/game/daily/500001', 'daily', '500001'],
    ['https://www.chess.com/analysis/game/live/191295616174/analysis?tab=review', 'live', '191295616174'],
    ['https://www.chess.com/live/game/191295616174', 'live', '191295616174'],
    ['Check out this game! https://www.chess.com/game/live/191295616174 wow', 'live', '191295616174'],
  ])('%s', (input, kind, id) => {
    expect(parseGameRef(input)).toEqual({ type: 'number', kind, id })
  })

  test('reads the uuid form used by PGN Link tags', () => {
    expect(parseGameRef(`https://www.chess.com/game/live/${uuid}`)).toEqual({ type: 'uuid', uuid })
    expect(parseGameRef(uuid.toUpperCase())).toEqual({ type: 'uuid', uuid })
  })

  test.each([
    '', 'hello', '12', 'https://lichess.org/abcd1234', 'https://notchess.com/game/live/191295616174',
    'https://www.chess.com/member/191295616174', 'https://www.chess.com/puzzles/problem/123456',
  ])('rejects %j', (input) => {
    expect(parseGameRef(input)).toBeNull()
  })
})

test('idFromApiUrl takes the number at the end of the url', () => {
  expect(idFromApiUrl('https://www.chess.com/game/live/191295616174')).toEqual({ kind: 'live', id: '191295616174' })
  expect(idFromApiUrl('https://www.chess.com/game/daily/5')).toEqual({ kind: 'daily', id: '5' })
  expect(idFromApiUrl('https://www.chess.com/')).toBeNull()
})
