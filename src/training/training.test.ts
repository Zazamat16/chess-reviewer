import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { exportData, importData, parseBackup } from '../db/backup'
import { openDatabase, saveSettings, type Db } from '../db/db'
import type { PositionEval, ReviewRecord, Score } from '../engine/types'
import { parsePgn, recordFromPgn } from '../lib/pgn'
import type { GameRecord } from '../lib/types'
import { buildPatterns, openingFamily, standout, type Row } from '../patterns/patterns'
import { checkMove } from './check'
import { phaseOf, timesLeft } from './digest'
import { answered, dayAfter, dueQueue, isDue } from './schedule'
import { loadPuzzles, puzzleId, syncTraining } from './sync'
import type { Digest, MoveDigest, Puzzle } from './types'

const at = (score: Score, pv: string, second?: [Score, string]): PositionEval => ({
  terminal: null,
  lines: [{ score, depth: 12, pv: pv.split(' ') }, ...(second ? [{ score: second[0], depth: 12, pv: second[1].split(' ') }] : [])],
})
// Black hangs the knight with 4...h6 and White takes it.
const PGN = '[White "Rival"]\n[Black "Me"]\n[Result "1-0"]\n\n1. e4 a6 2. d4 Nc6 3. a3 Nb4 4. h3 h6 5. axb4'
const game = parsePgn(PGN)
const record = recordFromPgn(PGN)
const quiet = Array.from({ length: 7 }, (_, i) => at({ cp: 0 }, game.moves[i]!.lan))
const review: ReviewRecord = {
  gameId: record.id, engine: 'e', level: 'normal', updatedAt: 5,
  positions: [...quiet, at({ cp: 0 }, 'b4c6 g1f3', [{ cp: -5 }, 'b4d5']), at({ cp: 400 }, 'a3b4 e7e6'), at({ cp: -400 }, 'e7e6')],
}
const NOW = new Date(2026, 11, 30, 21, 0).getTime()

let db: Db
let n = 0
beforeEach(async () => { db = await openDatabase(`training-${n++}`) })
const seed = async () => { await db.put('games', record); await db.put('reviews', review) }

describe('schedule', () => {
  const fresh = { id: 'x', step: -1, dueAt: NOW, lastAt: null, tries: 0, right: 0 } as Puzzle
  test('comes back after 1, 3, 7, 14 and 30 days, then is learned', () => {
    let p = fresh
    let now = NOW
    const gaps: number[] = []
    while (p.dueAt !== null) {
      p = answered(p, true, now)
      if (p.dueAt === null) break
      gaps.push(Math.round((p.dueAt - dayAfter(now, 0)) / 86_400_000))
      now = p.dueAt
    }
    expect(gaps).toEqual([1, 3, 7, 14, 30])
    expect(p).toMatchObject({ tries: 6, right: 6 })
  })
  test('a wrong answer goes back to one day, even for a learned puzzle or before it is due', () => {
    const tomorrow = dayAfter(NOW, 1)
    expect(answered({ ...fresh, step: 3 }, false, NOW)).toMatchObject({ step: 0, dueAt: tomorrow, right: 0 })
    expect(answered({ ...fresh, step: 5, dueAt: null }, false, NOW)).toMatchObject({ step: 0, dueAt: tomorrow })
    const again = answered(answered(fresh, false, NOW), true, tomorrow)
    expect(again).toMatchObject({ step: 1, dueAt: dayAfter(tomorrow, 3) })
  })
  test('practice before the due date does not move a puzzle forward', () => {
    const p = answered(fresh, true, NOW)
    expect(answered(p, true, NOW + 1000)).toMatchObject({ step: p.step, dueAt: p.dueAt, tries: 2 })
  })
  test('a puzzle solved in the evening is due the next morning', () => {
    const p = answered(fresh, true, NOW)
    expect(isDue(p, new Date(2026, 11, 30, 23, 59).getTime())).toBe(false)
    expect(isDue(p, new Date(2026, 11, 31, 7, 0).getTime())).toBe(true)
  })
  test('repeats come before new puzzles, and the worst mistakes lead the new ones', () => {
    const p = (id: string, over: Partial<Puzzle>) => ({ ...fresh, id, loss: 0.2, ...over })
    const queue = dueQueue([
      p('small', { loss: 0.1 }), p('big', { loss: 0.5 }), p('later', { dueAt: NOW + 1 }), p('learned', { dueAt: null }),
      p('repeat', { lastAt: 1, dueAt: 9 }), p('older', { lastAt: 1, dueAt: 3 }),
    ], NOW)
    expect(queue.map((q) => q.id)).toEqual(['older', 'repeat', 'big', 'small'])
  })
})

describe('puzzles from reviews', () => {
  test('only my own mistakes, with the reason type kept', async () => {
    await seed()
    await syncTraining(db, 'me')
    const puzzles = await loadPuzzles(db, 'ME')
    expect(puzzles).toMatchObject([{ id: puzzleId(record.id, 8), colour: 'b', label: 'blunder', step: -1 }])
    expect((await db.get('digests', record.id))!.moves[7]).toMatchObject({ type: 'hung-piece', phase: 'opening' })
    expect(await loadPuzzles(db, 'someone else')).toEqual([])
  })
  test('progress survives another sync and a new review; a cleared move loses its puzzle', async () => {
    await seed()
    await syncTraining(db, 'me')
    const id = puzzleId(record.id, 8)
    await db.put('puzzles', answered((await db.get('puzzles', id))!, true, NOW))
    await syncTraining(db, 'me')
    await db.put('reviews', { ...review, updatedAt: 6 })
    await syncTraining(db, 'me')
    expect(await db.get('puzzles', id)).toMatchObject({ tries: 1, step: 0 })
    await db.put('reviews', { ...review, updatedAt: 7, positions: review.positions.map((p, i) => (i === 8 ? at({ cp: 0 }, 'g1f3') : p)) })
    await syncTraining(db, 'me')
    expect(await db.get('puzzles', id)).toBeUndefined()
  })
  test('changing the username finds the puzzles of the other player', async () => {
    await seed()
    await db.put('reviews', { ...review, positions: review.positions.map((p, i) => (i === 9 ? at({ cp: 100 }, 'e7e6') : p)) })
    await syncTraining(db, 'me')
    expect(await db.count('puzzles')).toBe(1)
    await syncTraining(db, 'rival')
    const mine = await loadPuzzles(db, 'rival')
    expect(mine.every((p) => p.colour === 'w')).toBe(true)
  })
  test('unfinished reviews and unreadable games are skipped', async () => {
    await seed()
    await db.put('games', { ...record, id: 'broken', pgn: 'nonsense' })
    await db.put('reviews', { ...review, gameId: 'broken' })
    await db.put('games', { ...record, id: 'half' })
    await db.put('reviews', { ...review, gameId: 'half', positions: [...review.positions.slice(0, -1), null] })
    await syncTraining(db, 'me')
    expect(await db.getAllKeys('digests')).toEqual([record.id])
  })
})

describe('checking an answer', () => {
  const puzzle = { ply: 8, colour: 'b', before: review.positions[7], after: review.positions[8] } as Puzzle
  const ask = (lan: string, reply: Score = { cp: 0 }) => {
    const analyse = vi.fn(async () => [{ score: reply, depth: 12, pv: ['g1f3'] }])
    return checkMove(puzzle, game, lan, 'fast', async () => ({ analyse, dispose() {} })).then((v) => ({ v, analyse }))
  }
  test('the first choice and a close second pass without the engine', async () => {
    const best = await ask('b4c6')
    expect(best.v).toMatchObject({ ok: true, best: true, san: 'Nc6' })
    const second = await ask('b4d5')
    expect(second.v).toMatchObject({ ok: true, best: false })
    expect(best.analyse).not.toHaveBeenCalled()
    expect(second.analyse).not.toHaveBeenCalled()
  })
  test('the move from the game fails without the engine', async () => {
    const { v, analyse } = await ask('h7h6')
    expect(v).toMatchObject({ ok: false, san: 'h6' })
    expect(analyse).not.toHaveBeenCalled()
  })
  test('another move is searched from the full move list and judged on its loss', async () => {
    const { v, analyse } = await ask('e7e6', { cp: 20 })
    expect(v.ok).toBe(true) // 20 centipawns is about 0.018
    expect(analyse).toHaveBeenCalledWith([...game.moves.slice(0, 7).map((m) => m.lan), 'e7e6'], expect.any(Number), 700)
    expect((await ask('e7e6', { mate: 3 })).v).toMatchObject({ ok: false, winAfter: 0 })
  })
  test('a near miss is compared again with equal searches', async () => {
    // Loses 0.027 against the saved score. The fresh search decides.
    const near = (fresh: number) => {
      const analyse = vi.fn(async (moves: string[]) => [{ score: { cp: moves.length === 8 ? 30 : fresh }, depth: 12, pv: ['g1f3'] }])
      return checkMove(puzzle, game, 'e7e6', 'fast', async () => ({ analyse, dispose() {} })).then((v) => ({ ok: v.ok, n: analyse.mock.calls.length }))
    }
    expect(await near(-20)).toEqual({ ok: true, n: 2 })
    expect(await near(0)).toEqual({ ok: false, n: 2 })
    const clear = await ask('e7e6', { cp: 100 })
    expect(clear.v.ok).toBe(false)
    expect(clear.analyse).toHaveBeenCalledTimes(1)
  })
  test('mate on the board needs no engine', async () => {
    const fools = parsePgn('1. f3 e5 2. g4 a6')
    const p = { ply: 4, before: at({ cp: 900 }, 'd7d5'), after: at({ cp: 0 }, 'b1c3') } as Puzzle
    const v = await checkMove(p, fools, 'd8h4', 'fast', async () => { throw new Error('not needed') })
    expect(v).toMatchObject({ ok: true, winAfter: 1 })
  })
})

describe('patterns', () => {
  const digest = (id: string, moves: Partial<MoveDigest>[]): Digest => ({
    gameId: id, reviewedAt: 0, rules: '', moves: moves.map((m) => ({ label: 'best', loss: 0, phase: 'opening', left: 100, type: null, ...m })),
  })
  const rec = (id: string, over: Partial<GameRecord> = {}): [string, GameRecord] => [id, { ...record, id, opening: 'Pirc Defense Main Line', ...over }]
  test('counts only my moves, in every grouping', () => {
    const records = new Map([rec('a'), rec('b', { opening: 'Pirc Defense' }), rec('c', { white: { name: 'Me', rating: null }, black: { name: 'X', rating: null } })])
    const p = buildPatterns(records, [
      digest('a', [{ label: 'blunder' }, { label: 'blunder', type: 'hung-piece', left: 5 }, {}, { phase: 'endgame', left: 10 }]),
      digest('b', [{}, { label: 'inaccuracy', left: null }]),
      digest('c', [{ label: 'miss', left: 130 }]),
    ], 'me')
    expect(p.all).toMatchObject({ games: 3, moves: 4, mistakes: 2 })
    expect(p.phases).toMatchObject([{ key: 'phase:opening', games: 3, moves: 3, mistakes: 2 }, { key: 'phase:endgame', moves: 1, mistakes: 0 }])
    expect(p.openings).toMatchObject([{ label: 'Pirc Defense · Black', games: 2, moves: 3, mistakes: 1 }, { label: 'Pirc Defense · White', games: 1 }])
    expect(p.clock.map((r) => [r.label, r.moves])).toEqual([['Over 2 min', 1], ['10–30 s', 1], ['Under 10 s', 1]])
    expect(p.noClock).toBe(1)
    expect(p.types).toEqual([{ type: 'hung-piece', mistakes: 1, games: 1 }, { type: null, mistakes: 1, games: 1 }])
  })
  test('no conclusion from fewer than 10 games, in total or in a group', () => {
    const row = (games: number, moves: number, mistakes: number): Row => ({ key: `${games}`, label: '', games, moves, mistakes })
    const steady = row(30, 700, 35)
    const bad = row(10, 100, 20)
    expect(standout([steady, bad], row(30, 800, 55))).toBe(bad)
    expect(standout([steady, row(9, 100, 20)], row(30, 800, 55))).toBeNull()
    expect(standout([row(9, 700, 35), bad], row(9, 800, 55))).toBeNull()
    expect(standout([steady, row(12, 100, 6)], row(30, 800, 41))).toBeNull() // Not clearly above average.
    expect(standout([steady, row(12, 20, 4)], row(30, 720, 39))).toBeNull() // Too few mistakes.
  })
  test('opening families', () => {
    expect(['Ruy Lopez Opening Berlin Defense', 'Queens Gambit Declined', 'Indian Game Tartakower Defense...', 'Four Knights Game', 'Oddity...'].map(openingFamily))
      .toEqual(['Ruy Lopez Opening', 'Queens Gambit', 'Indian Game', 'Four Knights Game', 'Oddity'])
  })
  test('phases', () => {
    expect(phaseOf(game.fens[0]!, 20)).toBe('opening')
    expect(phaseOf(game.fens[0]!, 21)).toBe('middlegame')
    expect(phaseOf('r2qk3/8/8/8/8/8/8/R2QK1NN w - - 0 1', 5)).toBe('endgame')
  })
  test('time left is what the clock showed when the turn began', () => {
    const clocked = parsePgn('1. e4 {[%clk 0:02:59]} e5 {[%clk 0:02:50]} 2. d4 {[%clk 0:02:40]} d5 {[%clk 0:02:30]}')
    expect(timesLeft(clocked, '180')).toEqual([180, 180, 179, 170])
    expect(timesLeft(clocked, '180+2')[0]).toBe(180)
    expect(timesLeft(clocked, '1/86400')).toEqual([null, null, null, null])
    expect(timesLeft(parsePgn('1. e4 e5'), '180')).toEqual([null, null])
  })
})

describe('backup', () => {
  test('everything comes back on another device', async () => {
    await seed()
    await saveSettings(db, { username: 'Me', level: 'deep' })
    await syncTraining(db, 'me')
    const id = puzzleId(record.id, 8)
    await db.put('puzzles', answered((await db.get('puzzles', id))!, true, NOW))
    const { backup, bad } = parseBackup(JSON.stringify(await exportData(db)))
    expect(bad).toBe(0)
    expect(backup.settings).toEqual({ username: 'Me', level: 'deep' })
    const other = await openDatabase(`other-${n++}`)
    await importData(other, backup)
    for (const store of ['games', 'months', 'reviews', 'puzzles'] as const)
      expect(await other.getAll(store)).toEqual(await db.getAll(store))
    await syncTraining(other, 'me')
    expect(await other.get('puzzles', id)).toMatchObject({ tries: 1 })
  })
  test('an older backup never overwrites newer work', async () => {
    await seed()
    await syncTraining(db, 'me')
    const old = await exportData(db)
    const id = puzzleId(record.id, 8)
    await db.put('puzzles', answered((await db.get('puzzles', id))!, false, NOW))
    await db.put('reviews', { ...review, updatedAt: 9 })
    old.reviews[0] = { ...review, updatedAt: 99, positions: review.positions.map(() => null) }
    await importData(db, old)
    expect(await db.get('puzzles', id)).toMatchObject({ tries: 1 })
    expect((await db.get('reviews', record.id))!.updatedAt).toBe(9)
  })
  test('other files are refused and damaged records left out', () => {
    expect(() => parseBackup('hello')).toThrow(/isn't a Chess Reviewer backup/)
    expect(() => parseBackup('{"games":[]}')).toThrow(/isn't a Chess Reviewer backup/)
    expect(() => parseBackup('{"app":"chess-reviewer","format":2}')).toThrow(/newer version/)
    const { backup, bad } = parseBackup(JSON.stringify({ app: 'chess-reviewer', format: 1, games: [record, { id: 1 }], reviews: [{ ...review, level: 'constructor' }], puzzles: 5 }))
    expect(bad).toBe(2)
    expect(backup).toMatchObject({ games: [{ id: record.id }], reviews: [], puzzles: [], settings: { username: '', level: 'normal' } })
  })
})
