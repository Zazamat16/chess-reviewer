import { Chess } from 'chess.js'
import { ENGINE_ID, LEVELS, type Level } from '../config/engine'
import type { Db } from '../db/db'
import { AppError } from '../lib/errors'
import type { ParsedGame } from '../lib/pgn'
import type { Engine } from './engine'
import type { ReviewRecord, Terminal } from './types'

export interface ReviewOptions {
  db: Db
  gameId: string
  game: ParsedGame
  level: Level
  createEngine: () => Promise<Engine>
  onUpdate: (record: ReviewRecord) => void
  signal: AbortSignal
}

export function doneCount(record: ReviewRecord): number {
  return record.positions.filter((p) => p !== null).length
}
export function isComplete(record: ReviewRecord): boolean {
  return doneCount(record) === record.positions.length
}

/** Says whether saved work can be continued at this level. */
export function canResume(record: ReviewRecord | undefined, level: Level, positions: number): record is ReviewRecord {
  return record?.engine === ENGINE_ID && record.level === level && record.positions.length === positions
}

/** How the game is over in this position, or null when the engine should look at it. */
export function terminalState(chess: Chess, isLast: boolean): Terminal | null {
  if (chess.isCheckmate()) return 'checkmate'
  if (chess.isStalemate()) return 'stalemate'
  if (chess.isInsufficientMaterial()) return 'draw'
  // Repetition and the 50-move rule only end a game if play really stopped there.
  if (isLast && chess.isDraw()) return 'draw'
  return null
}

/** Analyses every position once, saving after each, and continues any earlier unfinished run. */
export async function runReview(o: ReviewOptions): Promise<ReviewRecord> {
  const total = o.game.fens.length
  const saved = await o.db.get('reviews', o.gameId)
  let record: ReviewRecord = canResume(saved, o.level, total)
    ? saved
    : {
        gameId: o.gameId,
        engine: ENGINE_ID,
        level: o.level,
        positions: Array.from({ length: total }, () => null),
        updatedAt: Date.now(),
      }
  o.onUpdate(record)

  let engine: Engine | null = null
  const stop = () => engine?.dispose()
  o.signal.addEventListener('abort', stop, { once: true })
  const chess = new Chess()
  const played: string[] = []

  const search = async (legal: number) => {
    for (let attempt = 0; ; attempt++) {
      try {
        engine ??= await o.createEngine()
        o.signal.throwIfAborted()
        return await engine.analyse(played, legal, LEVELS[o.level].movetimeMs)
      } catch (error) {
        engine?.dispose()
        engine = null
        // One fresh start gets past a crashed or stuck worker.
        if (o.signal.aborted || attempt > 0 || !(error instanceof AppError)) throw error
      }
    }
  }

  try {
    for (let i = 0; i < total; i++) {
      if (i > 0) {
        const move = o.game.moves[i - 1]!
        chess.move(move.san)
        played.push(move.lan)
      }
      if (record.positions[i]) continue
      o.signal.throwIfAborted()
      const terminal = terminalState(chess, i === total - 1)
      const lines = terminal ? [] : await search(chess.moves().length)
      o.signal.throwIfAborted()
      const positions = record.positions.slice()
      positions[i] = { lines, terminal }
      record = { ...record, positions, updatedAt: Date.now() }
      await o.db.put('reviews', record)
      o.onUpdate(record)
    }
    return record
  } finally {
    o.signal.removeEventListener('abort', stop)
    ;(engine as Engine | null)?.dispose()
  }
}
