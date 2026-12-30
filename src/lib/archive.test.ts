import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { openDatabase, type Db } from '../db/db'
import { CHESS960, MATE, ME, OLD_DRAW, RUY, RUY_UUID } from '../test/fixtures'
import { Archive } from './archive'
import type { ApiGame } from './chesscomApi'
import type { MonthRef } from './types'

const DATA: Record<string, ApiGame[]> = { '2026-12': [CHESS960, MATE, RUY], '2024-2': [], '2024-1': [OLD_DRAW] }
const NOW = Date.UTC(2026, 11, 30)

let db: Db
let month: ReturnType<typeof vi.fn<(u: string, r: MonthRef, s?: AbortSignal) => Promise<ApiGame[]>>>
let count = 0
const make = (now = NOW) =>
  new Archive(
    db,
    {
      archives: async () => [{ year: 2026, month: 12 }, { year: 2024, month: 2 }, { year: 2024, month: 1 }],
      month,
    },
    () => now,
  )

beforeEach(async () => {
  db = await openDatabase(`test-${count++}`)
  month = vi.fn(async (_u, r) => DATA[`${r.year}-${r.month}`]!)
})

describe('load', () => {
  test('downloads a finished month once and the current month every time', async () => {
    for (let i = 0; i < 2; i++) await make().load(ME, { year: 2024, month: 1 })
    expect(month).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 2; i++) await make().load(ME, { year: 2026, month: 12 })
    expect(month).toHaveBeenCalledTimes(3)
  })

  test('does not freeze a month in the first day after it ends', async () => {
    const dec = { year: 2026, month: 12 }
    expect((await make(Date.UTC(2027, 0, 1, 12)).load(ME, dec)).complete).toBe(false)
    expect((await make(Date.UTC(2027, 0, 2, 12)).load(ME, dec)).complete).toBe(true)
  })

  test('stores standard games and notes the skipped variants', async () => {
    const record = await make().load(ME, { year: 2026, month: 12 })
    expect(record.gameIds).toEqual(['live:190000000100', 'live:190000000174'])
    expect(record.skipped).toMatchObject([{ rules: 'chess960' }])
    expect(await db.count('games')).toBe(2)
  })
})

describe('find', () => {
  test('searches newest to oldest with progress and stops at the match', async () => {
    const seen: string[] = []
    const game = await make().find(ME, { type: 'number', kind: null, id: '500001' }, (p) =>
      seen.push(`${p.month.year}-${p.month.month} ${p.index}/${p.total}`),
    )
    expect(game.id).toBe('daily:500001')
    expect(seen).toEqual(['2026-12 1/3', '2024-2 2/3', '2024-1 3/3'])
  })

  test('needs no requests for a game that is already stored', async () => {
    await make().load(ME, { year: 2026, month: 12 })
    month.mockClear()
    await make().find(ME, { type: 'uuid', uuid: RUY_UUID }, () => {})
    expect(month).not.toHaveBeenCalled()
  })

  test('does not match part of an id or the wrong kind of game', async () => {
    const find = (id: string, kind: 'live' | null) => make().find(ME, { type: 'number', kind, id }, () => {})
    await expect(find('00001', null)).rejects.toMatchObject({ code: 'not-found' })
    await expect(find('500001', 'live')).rejects.toMatchObject({ code: 'not-found' })
  })

  test('says when the game exists but is a variant', async () => {
    await expect(
      make().find(ME, { type: 'number', kind: 'live', id: '190000000960' }, () => {}),
    ).rejects.toMatchObject({ code: 'variant' })
  })
})
