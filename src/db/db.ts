import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { GameRecord, MonthRecord } from '../lib/types'

export interface Settings {
  username: string
}
export const DEFAULT_SETTINGS: Settings = { username: '' }

interface Schema extends DBSchema {
  games: { key: string; value: GameRecord }
  months: { key: string; value: MonthRecord }
  settings: { key: string; value: Settings }
}
export type Db = IDBPDatabase<Schema>

export function openDatabase(name = 'chess-reviewer'): Promise<Db> {
  return openDB<Schema>(name, 1, {
    upgrade(db) {
      db.createObjectStore('games', { keyPath: 'id' })
      db.createObjectStore('months', { keyPath: 'key' })
      db.createObjectStore('settings')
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
