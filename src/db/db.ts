import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { DEFAULT_LEVEL, type Level } from '../config/engine'
import type { ReviewRecord } from '../engine/types'
import type { GameRecord, MonthRecord } from '../lib/types'
import type { Digest, Puzzle } from '../training/types'

export interface Settings {
  username: string
  level: Level
}
export const DEFAULT_SETTINGS: Settings = { username: '', level: DEFAULT_LEVEL }

interface Schema extends DBSchema {
  games: { key: string; value: GameRecord }
  months: { key: string; value: MonthRecord }
  settings: { key: string; value: Partial<Settings> }
  reviews: { key: string; value: ReviewRecord }
  puzzles: { key: string; value: Puzzle; indexes: { gameId: string } }
  /** Worked out from reviews, so never exported. */
  digests: { key: string; value: Digest }
}
export type Db = IDBPDatabase<Schema>

export function openDatabase(name = 'chess-reviewer'): Promise<Db> {
  return openDB<Schema>(name, 3, {
    // Add a step for each version. Never edit an old one: phones already have that data.
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('games', { keyPath: 'id' })
        db.createObjectStore('months', { keyPath: 'key' })
        db.createObjectStore('settings')
      }
      if (from < 2) db.createObjectStore('reviews', { keyPath: 'gameId' })
      if (from < 3) {
        db.createObjectStore('puzzles', { keyPath: 'id' }).createIndex('gameId', 'gameId')
        db.createObjectStore('digests', { keyPath: 'gameId' })
      }
    },
    blocking(_current, _blocked, event) {
      // Another tab has a newer version: let it upgrade.
      ;(event.target as IDBDatabase | null)?.close()
    },
  })
}

let shared: Promise<Db> | null = null
export function database(): Promise<Db> {
  shared ??= openDatabase().catch((error: unknown) => {
    shared = null
    throw error
  })
  return shared
}

export async function loadSettings(db: Db): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.get('settings', 'app')) }
}

export async function saveSettings(db: Db, settings: Settings): Promise<void> {
  await db.put('settings', settings, 'app')
}

/** Writes a month and its games in one transaction, so a crash never leaves half a month. */
export async function saveMonth(db: Db, month: MonthRecord, games: GameRecord[]): Promise<void> {
  const tx = db.transaction(['games', 'months'], 'readwrite')
  await Promise.all([
    ...games.map((g) => tx.objectStore('games').put(g)),
    tx.objectStore('months').put(month),
    tx.done,
  ])
}
