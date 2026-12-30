import { AppError } from './errors'
import type { MonthRef } from './types'

const BASE = 'https://api.chess.com/pub/player'
const TIMEOUT_MS = 20_000
const MAX_RETRIES = 2
const MAX_WAIT_MS = 30_000

export interface ApiPlayer {
  username: string
  rating?: number
  result: string
}

export interface ApiGame {
  url: string
  uuid?: string
  pgn?: string
  time_control?: string
  time_class?: string
  end_time?: number
  rules: string
  initial_setup?: string
  white: ApiPlayer
  black: ApiPlayer
}

export interface ApiDeps {
  fetch: typeof fetch
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function abortError(): DOMException {
  return new DOMException('Cancelled', 'AbortError')
}

export class ChessComApi {
  private tail: Promise<unknown> = Promise.resolve()

  constructor(private readonly deps: ApiDeps = { fetch: (...a) => fetch(...a), sleep }) {}

  async archives(username: string, signal?: AbortSignal): Promise<MonthRef[]> {
    const data = await this.get(`${BASE}/${slug(username)}/games/archives`, signal, () =>
      new AppError('not-found', `chess.com has no player called "${username}".`),
    )
    const list = (data as { archives?: unknown }).archives
    if (!Array.isArray(list)) throw badData()
    const months: MonthRef[] = []
    for (const url of list) {
      const m = /\/(\d{4})\/(\d{2})$/.exec(String(url))
      if (m) months.push({ year: Number(m[1]), month: Number(m[2]) })
    }
    return months.sort((a, b) => b.year - a.year || b.month - a.month)
  }

  async month(username: string, ref: MonthRef, signal?: AbortSignal): Promise<ApiGame[]> {
    const path = `${ref.year}/${String(ref.month).padStart(2, '0')}`
    const data = await this.get(`${BASE}/${slug(username)}/games/${path}`, signal, () =>
      new AppError('not-found', `chess.com has no games for ${path}.`),
    )
    const games = (data as { games?: unknown }).games
    if (!Array.isArray(games)) throw badData()
    return games as ApiGame[]
  }

  /** chess.com rate-limits parallel requests, so every request waits for the one before it. */
  private get(url: string, signal: AbortSignal | undefined, notFound: () => AppError): Promise<unknown> {
    const run = this.tail.then(() => this.request(url, signal, notFound))
    this.tail = run.catch(() => undefined)
    return run
  }

  private async request(
    url: string,
    signal: AbortSignal | undefined,
    notFound: () => AppError,
  ): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw abortError()
      const timeout = new AbortController()
      const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
      const forward = () => timeout.abort()
      signal?.addEventListener('abort', forward, { once: true })
      try {
        const res = await this.deps.fetch(url, { signal: timeout.signal })
        if (res.status === 404 || res.status === 410) throw notFound()
        if (res.status === 429) {
          if (attempt >= MAX_RETRIES)
            throw new AppError('rate-limited', 'chess.com is limiting requests. Try again in a minute.')
          await this.deps.sleep(retryDelay(res.headers.get('retry-after'), attempt), signal)
          continue
        }
        if (!res.ok) throw new AppError('server', `chess.com returned an error (${res.status}). Try again later.`)
        try {
          return await res.json()
        } catch (error) {
          if (timeout.signal.aborted) throw error
          throw badData()
        }
      } catch (error) {
        if (signal?.aborted) throw abortError()
        if (error instanceof AppError) throw error
        // A browser reports "offline", "blocked" and "no CORS header" identically.
        throw new AppError('network', "Couldn't reach chess.com. Check your connection and try again.")
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', forward)
      }
    }
  }
}

function retryDelay(header: string | null, attempt: number): number {
  const seconds = Number(header)
  const wanted = header && Number.isFinite(seconds) ? seconds * 1000 : 3000 * 2 ** attempt
  return Math.min(Math.max(wanted, 1000), MAX_WAIT_MS)
}

function badData(): AppError {
  return new AppError('bad-data', 'chess.com sent a reply this app does not understand.')
}

function slug(username: string): string {
  return encodeURIComponent(username.trim().toLowerCase())
}
