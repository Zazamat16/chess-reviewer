import type { Page } from '@playwright/test'
import { CHESS960, MATE, ME, OLD_DRAW, RUY } from '../src/test/fixtures'

export { ME }

/** Answers chess.com requests from fixtures and records what was asked for. */
export async function mockApi(page: Page, delay = 0): Promise<string[]> {
  const asked: string[] = []
  const base = `https://api.chess.com/pub/player/${ME.toLowerCase()}/games`
  const months: Record<string, unknown[]> = { '2026/12': [CHESS960, MATE, RUY], '2024/02': [], '2024/01': [OLD_DRAW] }
  await page.route('https://api.chess.com/**', async (route) => {
    const url = route.request().url()
    asked.push(url)
    if (delay) await new Promise((r) => setTimeout(r, delay))
    const headers = { 'access-control-allow-origin': '*' }
    if (url === `${base}/archives`)
      return route.fulfill({ headers, json: { archives: Object.keys(months).reverse().map((m) => `${base}/${m}`) } })
    const games = months[url.slice(base.length + 1)]
    return games
      ? route.fulfill({ headers, json: { games } })
      : route.fulfill({ status: 404, headers, json: { code: 0, message: 'not found' } })
  })
  return asked
}

export async function signIn(page: Page): Promise<void> {
  await page.goto('./')
  await page.getByLabel('chess.com username').fill(ME)
  await page.getByRole('button', { name: 'Show my games' }).click()
  await page.getByRole('heading', { name: 'Games' }).waitFor()
}

/** Things that are easy to break on a phone: sideways scroll and tiny buttons. */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth}px wide`)
    for (const el of document.querySelectorAll<HTMLElement>('button, a, input, textarea')) {
      const r = el.getBoundingClientRect()
      if (r.width && (r.width < 44 || r.height < 44)) out.push(`${el.ariaLabel ?? el.textContent}: ${r.width}x${r.height}`)
    }
    return out
  })
}
