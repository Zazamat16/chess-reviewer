import { saveMonth, type Db } from '../db/db'
import type { ApiGame, ChessComApi } from './chesscomApi'
import { AppError } from './errors'
import { convertApiGame } from './gameRecord'
import type { GameRef } from './gameRef'
import type { GameRecord, MonthRecord, MonthRef } from './types'

/** chess.com may take a while to add the last games of a month, so wait before freezing it. */
const SETTLE_MS = 24 * 60 * 60 * 1000

export interface Progress {
  month: MonthRef
  index: number
  total: number
}

type Source = Pick<ChessComApi, 'archives' | 'month'>

export class Archive {
  constructor(
    private readonly db: Db,
    private readonly api: Source,
    private readonly now: () => number = Date.now,
  ) {}

  months(username: string, signal?: AbortSignal): Promise<MonthRef[]> {
    return this.api.archives(username, signal)
  }

  /** Returns a month from the cache if it is finished, otherwise downloads it. */
  async load(username: string, ref: MonthRef, signal?: AbortSignal): Promise<MonthRecord> {
    const key = monthKey(username, ref)
    const cached = await this.db.get('months', key)
    if (cached?.complete) return cached

    const fetchedAt = this.now()
    const { games, ...rest } = digest(await this.api.month(username, ref, signal))
    const record: MonthRecord = {
      key,
      fetchedAt,
      complete: fetchedAt >= Date.UTC(ref.year, ref.month, 1) + SETTLE_MS,
      ...rest,
    }
    await saveMonth(this.db, record, games)
    return record
  }

  /**
   * The API cannot look a game up by id, so walk the player's months from newest
   * to oldest. Throws `not-found` or `variant` with a message for the user.
   */
  async find(
    username: string,
    ref: GameRef,
    onProgress: (p: Progress) => void,
    signal?: AbortSignal,
  ): Promise<GameRecord> {
    const stored = await this.fromStorage(username, ref)
    if (stored) return stored

    const months = await this.months(username, signal)
    for (const [i, month] of months.entries()) {
      onProgress({ month, index: i + 1, total: months.length })
      const id = matchIn(await this.load(username, month, signal), ref)
      const game = id && (await this.db.get('games', id))
      if (game) return game
    }
    throw new AppError(
      'not-found',
      `Not found. I searched all ${months.length} months of ${username}'s games. ` +
        `Only finished games played by ${username} can be found this way; for any other game, paste its PGN.`,
    )
  }

  private async fromStorage(username: string, ref: GameRef): Promise<GameRecord | null> {
    const prefix = `${username.trim().toLowerCase()}/`
    const months = await this.db.getAll('months', IDBKeyRange.bound(prefix, `${prefix}\uffff`))
    for (const month of months) {
      const id = matchIn(month, ref)
      const game = id && (await this.db.get('games', id))
      if (game) return game
    }
    return null
  }
}

export function monthKey(username: string, ref: MonthRef): string {
  return `${username.trim().toLowerCase()}/${ref.year}-${String(ref.month).padStart(2, '0')}`
}

function digest(list: ApiGame[]) {
  const games: GameRecord[] = []
  const out: Pick<MonthRecord, 'gameIds' | 'uuids' | 'skipped'> = { gameIds: [], uuids: {}, skipped: [] }
  for (const api of list) {
    const converted = convertApiGame(api)
    if (!converted) continue
    if ('skipped' in converted) {
      out.skipped.push(converted.skipped)
      continue
    }
    games.push(converted.game)
    out.gameIds.push(converted.game.id)
    if (api.uuid) out.uuids[api.uuid.toLowerCase()] = converted.game.id
  }
  return { games, ...out }
}

function matchIn(month: MonthRecord, ref: GameRef): string | null {
  const matches = (id: string) =>
    ref.type === 'number' && (ref.kind ? id === `${ref.kind}:${ref.id}` : id.endsWith(`:${ref.id}`))
  const skipped = month.skipped.find((s) => (ref.type === 'uuid' ? s.uuid === ref.uuid : matches(s.id)))
  if (skipped)
    throw new AppError('variant', `Found it, but this app reviews standard chess only (that game: ${skipped.rules}).`)
  if (ref.type === 'uuid') return month.uuids[ref.uuid] ?? null
  return month.gameIds.find(matches) ?? null
}
