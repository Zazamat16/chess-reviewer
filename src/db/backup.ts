import { LEVELS } from '../config/engine'
import type { PositionEval, ReviewRecord, Score } from '../engine/types'
import { doneCount } from '../engine/review'
import { AppError } from '../lib/errors'
import type { GameRecord, MonthRecord, PlayerInfo } from '../lib/types'
import type { Puzzle } from '../training/types'
import { loadSettings, type Db, type Settings } from './db'

const APP = 'chess-reviewer'
const FORMAT = 1

export interface Backup {
  app: typeof APP
  format: number
  exportedAt: string
  settings: Settings
  games: GameRecord[]
  months: MonthRecord[]
  reviews: ReviewRecord[]
  puzzles: Puzzle[]
}

export async function exportData(db: Db, now = new Date()): Promise<Backup> {
  const settings = await loadSettings(db)
  const tx = db.transaction(['games', 'months', 'reviews', 'puzzles'])
  const [games, months, reviews, puzzles] = await Promise.all([
    tx.objectStore('games').getAll(), tx.objectStore('months').getAll(),
    tx.objectStore('reviews').getAll(), tx.objectStore('puzzles').getAll(),
  ])
  return { app: APP, format: FORMAT, exportedAt: now.toISOString(), settings, games, months, reviews, puzzles }
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const orNull = <T>(check: (v: unknown) => v is T) => (v: unknown): v is T | null => v === null || check(v)
const listOf = <T>(check: (v: unknown) => v is T) => (v: unknown): v is T[] => Array.isArray(v) && v.every(check)

const isPlayer = (v: unknown): v is PlayerInfo => isObj(v) && isStr(v.name) && orNull(isNum)(v.rating)
const isGame = (v: unknown): v is GameRecord =>
  isObj(v) && ['id', 'score', 'ending', 'timeControl', 'timeClass', 'opening', 'eco', 'pgn'].every((k) => isStr(v[k])) &&
  isPlayer(v.white) && isPlayer(v.black) && isNum(v.playedAt) && (v.source === 'chesscom' || v.source === 'pgn') &&
  orNull(isStr)(v.url)
const isMonth = (v: unknown): v is MonthRecord =>
  isObj(v) && isStr(v.key) && isNum(v.fetchedAt) && typeof v.complete === 'boolean' && listOf(isStr)(v.gameIds) &&
  isObj(v.uuids) && Object.values(v.uuids).every(isStr) &&
  Array.isArray(v.skipped) && v.skipped.every((s) => isObj(s) && isStr(s.id) && isStr(s.uuid) && isStr(s.rules))
const isScore = (v: unknown): v is Score => isObj(v) && (isNum(v.cp) !== isNum(v.mate))
const isPosition = (v: unknown): v is PositionEval =>
  isObj(v) && (v.terminal === null || v.terminal === 'checkmate' || v.terminal === 'stalemate' || v.terminal === 'draw') &&
  Array.isArray(v.lines) && v.lines.every((l) => isObj(l) && isScore(l.score) && isNum(l.depth) && listOf(isStr)(l.pv)) &&
  // A position that is neither over nor analysed could not be shown.
  (v.terminal !== null || v.lines.length > 0)
const isLevel = (v: unknown) => isStr(v) && Object.hasOwn(LEVELS, v)
const isReview = (v: unknown): v is ReviewRecord =>
  isObj(v) && isStr(v.gameId) && isStr(v.engine) && isLevel(v.level) && isNum(v.updatedAt) && listOf(orNull(isPosition))(v.positions)
const isPuzzle = (v: unknown): v is Puzzle =>
  isObj(v) && isStr(v.gameId) && Number.isInteger(v.ply) && (v.ply as number) > 0 && v.id === `${v.gameId}#${v.ply as number}` &&
  (v.colour === 'w' || v.colour === 'b') && isStr(v.label) && ['mistake', 'miss', 'blunder'].includes(v.label) &&
  isNum(v.loss) && isPosition(v.before) && isPosition(v.after) &&
  Number.isInteger(v.step) && [v.addedAt, v.tries, v.right].every(isNum) && orNull(isNum)(v.dueAt) && orNull(isNum)(v.lastAt)

/** Reads a backup file. `bad` counts records that were damaged and left out. */
export function parseBackup(text: string): { backup: Backup; bad: number } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new AppError('bad-input', "That file isn't a Chess Reviewer backup.")
  }
  if (!isObj(raw) || raw.app !== APP || !isNum(raw.format)) throw new AppError('bad-input', "That file isn't a Chess Reviewer backup.")
  if (raw.format > FORMAT) throw new AppError('bad-input', 'That backup comes from a newer version. Update the app first.')
  const file = raw
  let bad = 0
  const read = <T>(key: string, check: (v: unknown) => v is T): T[] => {
    const list = Array.isArray(file[key]) ? (file[key] as unknown[]) : []
    const good = list.filter(check)
    bad += list.length - good.length
    return good
  }
  const s = isObj(raw.settings) ? raw.settings : {}
  return {
    backup: {
      app: APP,
      format: raw.format,
      exportedAt: isStr(raw.exportedAt) ? raw.exportedAt : '',
      settings: { username: isStr(s.username) ? s.username : '', level: isLevel(s.level) ? (s.level as Settings['level']) : 'normal' },
      games: read('games', isGame),
      months: read('months', isMonth),
      reviews: read('reviews', isReview),
      puzzles: read('puzzles', isPuzzle),
    },
    bad,
  }
}

/**
 * Adds a backup to what is already here, in one transaction. Nothing on the device is lost:
 * where both have a record, the finished review and the more recently practised puzzle win.
 */
export async function importData(db: Db, backup: Backup): Promise<void> {
  const tx = db.transaction(['games', 'months', 'reviews', 'puzzles'], 'readwrite')
  const reviews = tx.objectStore('reviews')
  const puzzles = tx.objectStore('puzzles')
  const months = tx.objectStore('months')
  const games = tx.objectStore('games')
  for (const g of backup.games) if (!(await games.get(g.id))) await games.put(g)
  for (const m of backup.months) {
    const here = await months.get(m.key)
    if (!here || m.fetchedAt > here.fetchedAt) await months.put(m)
  }
  for (const r of backup.reviews) {
    const here = await reviews.get(r.gameId)
    const full = (x: ReviewRecord) => Number(doneCount(x) === x.positions.length)
    if (!here || full(r) - full(here) > 0 || (full(r) === full(here) && r.updatedAt > here.updatedAt)) await reviews.put(r)
  }
  for (const p of backup.puzzles) {
    const here = await puzzles.get(p.id)
    if (!here || (p.lastAt ?? 0) > (here.lastAt ?? 0)) await puzzles.put(p)
  }
  await tx.done
}
