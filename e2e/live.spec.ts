import { expect, test } from '@playwright/test'
import type { ApiGame } from '../src/lib/chesscomApi'
import { convertApiGame, formatTimeControl, myColour } from '../src/lib/gameRecord'
import { parsePgn } from '../src/lib/pgn'

// Talks to the real chess.com API. Off unless you set LIVE_USERNAME.
const username = process.env.LIVE_USERNAME ?? ''
test.skip(!username, 'set LIVE_USERNAME to run against chess.com')

test('loads real games and finds the oldest one by its id', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('chess.com username').fill(username)
  await page.getByRole('button', { name: 'Show my games' }).click()
  await expect(page.locator('.games li').first()).toBeVisible({ timeout: 20_000 })

  const id = await page.evaluate(async (name) => {
    const base = `https://api.chess.com/pub/player/${name.toLowerCase()}/games/archives`
    const { archives } = await (await fetch(base)).json()
    const { games } = await (await fetch(archives[0])).json()
    return games[0].url.split('/').pop() as string
  }, username)
  await page.getByRole('link', { name: 'Add game' }).click()
  await page.getByLabel('Game link').fill(id)
  await page.getByRole('button', { name: 'Open game' }).click()
  await expect(page.getByTestId('board')).toBeVisible({ timeout: 25_000 })
  expect(decodeURIComponent(page.url())).toContain(id)
})

test('replays every real game to the final position chess.com reports', async ({ page }) => {
  test.skip(test.info().project.name !== 'iphone', 'once is enough')
  await page.goto('./')
  const games = await page.evaluate(async (name) => {
    const base = `https://api.chess.com/pub/player/${name.toLowerCase()}/games/archives`
    const out: unknown[] = []
    for (const url of (await (await fetch(base)).json()).archives) out.push(...(await (await fetch(url)).json()).games)
    return out
  }, username) as (ApiGame & { fen: string })[]

  const problems: string[] = []
  let replayed = 0
  for (const api of games) {
    const result = convertApiGame(api)
    if (!result || 'skipped' in result) {
      console.log('skipped', api.url, JSON.stringify(result))
      continue
    }
    try {
      const parsed = parsePgn(result.game.pgn)
      // En passant squares are written differently by different programs.
      const core = (fen: string) => fen.split(' ').slice(0, 3).join(' ')
      if (core(parsed.fens.at(-1)!) !== core(api.fen)) problems.push(`${api.url} ends elsewhere`)
      if (parsed.clocks.includes(null)) problems.push(`${api.url} is missing clocks`)
      if (!myColour(result.game, username)) problems.push(`${api.url} has no colour for me`)
      if (!formatTimeControl(result.game.timeControl)) problems.push(`${api.url} time control`)
      if (!result.game.opening) problems.push(`${api.url} has no opening name`)
      replayed++
    } catch (e) {
      problems.push(`${api.url}: ${String(e)}`)
    }
  }
  console.log(`replayed ${replayed} of ${games.length}`)
  expect(problems).toEqual([])
})
