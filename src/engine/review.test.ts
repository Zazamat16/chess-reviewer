import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { loadSettings, openDatabase, type Db } from '../db/db'
import { AppError } from '../lib/errors'
import { parsePgn } from '../lib/pgn'
import type { Engine } from './engine'
import { isComplete, runReview } from './review'
import type { ReviewRecord } from './types'

const MATE = parsePgn('1. f3 e5 2. g4 Qh4#')
const OPENING = parsePgn('1. e4 e5 2. Nf3 Nc6')
let db: Db
let n = 0
beforeEach(async () => { db = await openDatabase(`review-${n++}`) })

function fakeEngine() {
  const engine = {
    analyse: vi.fn<Engine['analyse']>(async () => [{ score: { cp: 1 }, depth: 9, pv: ['a2a3'] }]),
    dispose: vi.fn(),
  }
  return engine
}
const run = (engine: Engine, over: Partial<Parameters<typeof runReview>[0]> = {}) =>
  runReview({
    db, gameId: 'g', game: OPENING, level: 'normal', createEngine: async () => engine,
    onUpdate: () => {}, signal: new AbortController().signal, ...over,
  })

describe('runReview', () => {
  test('analyses each position once and skips the engine at checkmate', async () => {
    const engine = fakeEngine()
    const record = await run(engine, { game: MATE })
    expect(engine.analyse).toHaveBeenCalledTimes(4)
    expect(record.positions.at(-1)).toEqual({ lines: [], terminal: 'checkmate' })
    expect(isComplete(record)).toBe(true)
    expect(engine.dispose).toHaveBeenCalled()
  })

  test('stalemate and an agreed repetition need no engine either', async () => {
    const stalemate = '1. e3 a5 2. Qh5 Ra6 3. Qxa5 h5 4. h4 Rah6 5. Qxc7 f6 6. Qxd7+ Kf7 7. Qxb7 Qd3 8. Qxb8 Qh7 9. Qxc8 Kg6 10. Qe6'
    expect((await run(fakeEngine(), { game: parsePgn(stalemate) })).positions.at(-1)!.terminal).toBe('stalemate')
    const repeat = '1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8'
    expect((await run(fakeEngine(), { gameId: 'r', game: parsePgn(repeat) })).positions.at(-1)!.terminal).toBe('draw')
    const longer = await run(fakeEngine(), { gameId: 'l', game: parsePgn(`${repeat} 5. e4`) })
    expect(longer.positions.every((p) => p!.terminal === null)).toBe(true)
  })

  test('saves after every position and resumes where it was cancelled', async () => {
    const stop = new AbortController()
    const first = fakeEngine()
    const seen: ReviewRecord[] = []
    await expect(run(first, {
      signal: stop.signal,
      onUpdate: (r) => { seen.push(r); if (r.positions[2]) stop.abort() },
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect((await db.get('reviews', 'g'))!.positions.map(Boolean)).toEqual([true, true, true, false, false])

    const second = fakeEngine()
    expect(isComplete(await run(second))).toBe(true)
    expect(second.analyse).toHaveBeenCalledTimes(2)
    expect(second.analyse.mock.calls[0]![0]).toHaveLength(4)
  })

  test('a different level starts again', async () => {
    await run(fakeEngine())
    const deep = fakeEngine()
    await run(deep, { level: 'deep' })
    expect(deep.analyse).toHaveBeenCalledTimes(5)
  })

  test('restarts a crashed engine once, then gives up and keeps the progress', async () => {
    const crash = () => { throw new AppError('engine', 'x') }
    const flaky = fakeEngine()
    flaky.analyse.mockImplementationOnce(crash)
    const createEngine = vi.fn(async () => flaky)
    expect(isComplete(await run(flaky, { createEngine }))).toBe(true)
    expect(createEngine).toHaveBeenCalledTimes(2)

    const dying = fakeEngine()
    dying.analyse.mockResolvedValueOnce([{ score: { cp: 1 }, depth: 1, pv: ['a2a3'] }]).mockImplementation(crash)
    await expect(run(dying, { gameId: 'd' })).rejects.toMatchObject({ code: 'engine' })
    expect((await db.get('reviews', 'd'))!.positions.filter(Boolean)).toHaveLength(1)
  })
})

test('data from the Stage 1 version survives the upgrade', async () => {
  const old = await openDB('old', 1, {
    upgrade(d) {
      d.createObjectStore('games', { keyPath: 'id' })
      d.createObjectStore('months', { keyPath: 'key' })
      d.createObjectStore('settings')
    },
  })
  await old.put('games', { id: 'live:1' })
  await old.put('settings', { username: 'TestPlayer' }, 'app')
  old.close()
  const upgraded = await openDatabase('old')
  expect(await upgraded.count('games')).toBe(1)
  expect(await loadSettings(upgraded)).toEqual({ username: 'TestPlayer', level: 'normal' })
  expect(upgraded.objectStoreNames.contains('reviews')).toBe(true)
})
