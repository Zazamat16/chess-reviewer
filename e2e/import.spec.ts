import { expect, test } from '@playwright/test'
import { CHESS960, RUY_PGN } from '../src/test/fixtures'
import { layoutProblems, mockApi, signIn } from './helpers'

// Requests made through a service worker bypass page.route and would reach the real
// chess.com. pwa.spec.ts covers the service worker.
test.use({ serviceWorkers: 'block' })

const shot = (name: string) => ({ path: `test-results/shots/${test.info().project.name}-${name}.png` })

test('first run, game list and stepping through a game', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await mockApi(page)
  await page.goto('./')
  await page.screenshot(shot('welcome'))
  expect(await layoutProblems(page)).toEqual([])
  await signIn(page)

  const rows = page.locator('.games li')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Won')
  await expect(rows.nth(0)).toContainText('Rival_One')
  await expect(rows.nth(0)).toContainText('3 min')
  await expect(rows.nth(2)).toContainText('Drew')
  await expect(page.getByText('1 variant game hidden')).toBeVisible()
  await page.screenshot(shot('games'))
  expect(await layoutProblems(page)).toEqual([])

  await rows.nth(0).getByRole('link').click()
  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-bottom', 'w')
  await expect(page.getByRole('button', { name: 'Previous move' })).toBeDisabled()
  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(board).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/4P3/)
  await expect(page.locator('.clock').nth(1)).toHaveText('2:59')
  await page.getByRole('button', { name: 'Last position' }).click()
  await expect(board).toHaveAttribute('data-fen', /^r2q1rk1\/1bppnpp1/)
  await expect(page.getByRole('button', { name: 'Rxb4' })).toBeInViewport()
  await page.getByRole('button', { name: 'd4', exact: true }).click()
  await expect(page.getByRole('button', { name: 'd4', exact: true })).toHaveAttribute('aria-current', 'step')
  await page.waitForTimeout(300)
  await page.screenshot(shot('game'))
  expect(await layoutProblems(page)).toEqual([])

  // Everything must fit without scrolling the page.
  await expect(page.getByRole('button', { name: 'Next move' })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(rows).toHaveCount(3)
  expect(errors).toEqual([])
})

test('shows the board from my side when I had Black', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('link', { name: /Rival_Two/ }).click()
  await expect(page.getByTestId('board')).toHaveAttribute('data-bottom', 'b')
  await page.getByRole('button', { name: 'Flip board' }).click()
  await expect(page.getByTestId('board')).toHaveAttribute('data-bottom', 'w')
})

test('finds a game by link in an old month and shows progress', async ({ page }) => {
  await mockApi(page, 250)
  await signIn(page)
  await page.getByRole('link', { name: 'Add game' }).click()
  await page.getByLabel('Game link').fill('https://www.chess.com/game/daily/500001?move=3')
  await page.getByRole('button', { name: 'Open game' }).click()
  await expect(page.getByText(/Searching .* \(\d of 3\)/)).toBeVisible()
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page.getByText('Rival_Three')).toBeVisible()
})

test('explains a missing game, a variant and nonsense', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('link', { name: 'Add game' }).click()
  for (const [text, message] of [
    ['999999999', /Not found\. I searched all 3 months/],
    [CHESS960.url, /standard chess only/],
    ['hello there', /isn't a chess\.com game link/],
    ['1. e4 e5 2. Ke5', /couldn't be read/],
  ] as const) {
    await page.getByLabel('Game link').fill(text)
    await page.getByRole('button', { name: 'Open game' }).click()
    await expect(page.getByRole('alert')).toHaveText(message)
  }
  await page.screenshot(shot('add'))
  expect(await layoutProblems(page)).toEqual([])
})

test('a search can be cancelled', async ({ page }) => {
  await mockApi(page, 500)
  await signIn(page)
  await page.getByRole('link', { name: 'Add game' }).click()
  await page.getByLabel('Game link').fill('999999999')
  await page.getByRole('button', { name: 'Open game' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Open game' })).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('opens a pasted PGN and keeps it after a reload', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('link', { name: 'Add game' }).click()
  await page.getByLabel('Game link').fill(RUY_PGN)
  await page.getByRole('button', { name: 'Open game' }).click()
  await expect(page.getByTestId('board')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('board')).toBeVisible()
})

test('downloads finished months only once', async ({ page }) => {
  const asked = await mockApi(page)
  await signIn(page)
  await expect(page.locator('.games li')).toHaveCount(3)
  await page.reload()
  await expect(page.locator('.games li')).toHaveCount(3)
  await expect(page.getByText('Loading games')).toHaveCount(0)
  expect(asked.filter((u) => u.endsWith('/archives')).length).toBeGreaterThan(2)
  expect(asked.filter((u) => u.endsWith('2026/12'))).not.toHaveLength(1)
  expect(asked.filter((u) => u.endsWith('2024/01'))).toHaveLength(1)
})

test('an unknown username is refused', async ({ page }) => {
  await mockApi(page)
  await page.goto('./')
  await page.getByLabel('chess.com username').fill('nobody_here')
  await page.getByRole('button', { name: 'Show my games' }).click()
  await expect(page.getByRole('alert')).toHaveText('chess.com has no player called "nobody_here".')
})

test('keeps working when chess.com cannot be reached', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await expect(page.locator('.games li')).toHaveCount(3)
  await page.unroute('https://api.chess.com/**')
  await page.route('https://api.chess.com/**', (r) => r.abort())
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Showing saved games')
  await expect(page.locator('.games li')).toHaveCount(3)
})
