import { describe, expect, test, vi } from 'vitest'
import { ChessComApi } from './chesscomApi'

const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers })
const noSleep = () => Promise.resolve()

describe('ChessComApi', () => {
  test('lists months newest first', async () => {
    const urls = ['2023/12', '2026/11', '2026/02'].map((m) => `https://api.chess.com/pub/player/x/games/${m}`)
    const fetch = vi.fn(async () => json({ archives: urls }))
    const months = await new ChessComApi({ fetch, sleep: noSleep }).archives('Some_One')
    expect(months.map((m) => `${m.year}-${m.month}`)).toEqual(['2026-11', '2026-2', '2023-12'])
    expect(fetch).toHaveBeenCalledWith('https://api.chess.com/pub/player/some_one/games/archives', expect.anything())
  })

  test('never has two requests in flight, even after a failure', async () => {
    let active = 0
    let peak = 0
    let n = 0
    const fetch = async () => {
      peak = Math.max(peak, ++active)
      await new Promise((r) => setTimeout(r, 2))
      active--
      return ++n === 2 ? json({}, 500) : json({ games: [] })
    }
    const api = new ChessComApi({ fetch, sleep: noSleep })
    const results = await Promise.allSettled([1, 2, 3, 4].map((month) => api.month('x', { year: 2026, month })))
    expect(peak).toBe(1)
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
  })

  test('waits as told on 429, then gives up politely', async () => {
    const sleep = vi.fn(noSleep)
    const ok = vi.fn().mockResolvedValueOnce(json({}, 429, { 'retry-after': '7' })).mockResolvedValueOnce(json({ games: [] }))
    await new ChessComApi({ fetch: ok, sleep }).month('x', { year: 2026, month: 1 })
    expect(sleep).toHaveBeenCalledWith(7000, undefined)
    const always = new ChessComApi({ fetch: async () => json({}, 429), sleep })
    await expect(always.archives('x')).rejects.toMatchObject({ code: 'rate-limited' })
  })

  test('reports each failure clearly', async () => {
    const api = (fetch: typeof globalThis.fetch) => new ChessComApi({ fetch, sleep: noSleep }).archives('ghost')
    await expect(api(async () => json({}, 404))).rejects.toMatchObject({ code: 'not-found' })
    await expect(api(async () => json({}, 503))).rejects.toMatchObject({ code: 'server' })
    await expect(api(async () => new Response('<html>'))).rejects.toMatchObject({ code: 'bad-data' })
    await expect(api(async () => json({ nope: 1 }))).rejects.toMatchObject({ code: 'bad-data' })
    await expect(api(async () => Promise.reject(new TypeError('Load failed')))).rejects.toMatchObject({ code: 'network' })
  })

  test('cancelling rejects with AbortError', async () => {
    const stop = new AbortController()
    const fetch = (_: unknown, init?: RequestInit) =>
      new Promise<Response>((_r, reject) =>
        init!.signal!.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
      )
    const pending = new ChessComApi({ fetch: fetch as typeof globalThis.fetch, sleep: noSleep }).archives('x', stop.signal)
    setTimeout(() => stop.abort(), 2)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})
