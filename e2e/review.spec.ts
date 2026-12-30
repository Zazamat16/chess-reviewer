import { expect, test, type Page } from '@playwright/test'
import type { ReviewRecord } from '../src/engine/types'
import { RUY_PGN } from '../src/test/fixtures'
import { layoutProblems, mockApi, signIn } from './helpers'

test.use({ serviceWorkers: 'block' })
const shot = (name: string) => ({ path: `test-results/shots/${test.info().project.name}-${name}.png` })

async function openPgn(page: Page, pgn: string) {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('link', { name: 'Add game' }).click()
  await page.getByLabel('Game link').fill(pgn)
  await page.getByRole('button', { name: 'Open game' }).click()
  await expect(page.getByTestId('board')).toBeVisible()
}

function savedReview(page: Page): Promise<ReviewRecord> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('chess-reviewer')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const all = open.result.transaction('reviews').objectStore('reviews').getAll()
      all.onsuccess = () => { open.result.close(); resolve(all.result[0]) }
    }
  }))
}

test('the real engine reviews a game, with scores from the right side', async ({ page }) => {
  await openPgn(page, '1. a4 h5 2. f3 e5 3. h3 d6 4. g4 Qh4#')
  await page.getByRole('button', { name: 'Review game' }).click()
  await expect(page.getByText(/Analysing \d of 9/)).toBeVisible()
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 25_000 })
  expect(await layoutProblems(page)).toEqual([])
  await page.screenshot(shot('summary'))
  // 4.g4 threw the game away, so it is a key moment. White has at least that Blunder.
  await expect(page.locator('.moments button', { hasText: '4.g4' })).toBeVisible()
  await expect(page.locator('[data-label=blunder] td').first()).not.toHaveText('0')
  await expect(page.getByTestId('accuracy')).toContainText(/\d+%/)
  await page.getByRole('button', { name: 'Go through the moves' }).click()

  const { positions, level } = await savedReview(page)
  expect(level).toBe('normal')
  expect(positions[0]!.lines).toHaveLength(2)
  expect(positions[0]!.lines[0]!.depth).toBeGreaterThan(8)
  // After 4.g4 it is Black's move and Black mates: positive for the side to move.
  expect(positions[7]!.lines[0]).toMatchObject({ score: { mate: 1 }, pv: ['d8h4'] })
  expect(positions[8]).toEqual({ lines: [], terminal: 'checkmate' })

  // The screen shows the same score from White's side.
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next move' }).click()
  await expect(page.getByTestId('evaluation')).toContainText('−M1')
  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(page.getByTestId('evaluation')).toHaveText('Checkmate')
  await expect(page.getByTestId('move-label')).toContainText('Great')
  await expect(page.getByTestId('board-badge')).toHaveAttribute('data-square', 'h4')
  await page.getByRole('button', { name: 'Previous move' }).click()

  // 4.g4 allows mate in one.
  await expect(page.getByTestId('move-label')).toContainText(/Blunder \d+% → 0%/)
  await expect(page.getByTestId('reason')).toHaveText('Allows checkmate with Qh4#.')
  await expect(page.getByTestId('board-badge').getByRole('img', { name: 'Blunder' })).toBeVisible()
  await expect(page.locator('.board svg marker')).toHaveCount(1)
  expect(await layoutProblems(page)).toEqual([])
  await page.waitForTimeout(300)
  await page.screenshot(shot('labelled'))

  // Both lines can be played through and closed again.
  const board = page.getByTestId('board')
  const fen = await board.getAttribute('data-fen')
  await page.getByRole('button', { name: 'Punishment' }).click()
  await expect(page.locator('.moves button')).toHaveText(['Qh4#'])
  await expect(page.getByTestId('evaluation')).toHaveText('Checkmate')
  await page.getByRole('button', { name: 'Back to game' }).click()
  await expect(board).toHaveAttribute('data-fen', fen!)
  await page.getByRole('button', { name: /^Better:/ }).click()
  await page.getByRole('button', { name: 'Next move' }).click()
  await expect(page.locator('.moves button').nth(1)).toHaveAttribute('aria-current', 'step')
  await page.waitForTimeout(300)
  await page.screenshot(shot('line'))
  await page.getByRole('button', { name: 'First position' }).click()
  await expect(board).toHaveAttribute('data-fen', / w .* 4$/)
  await page.getByRole('button', { name: 'Back to game' }).click()
  await expect(board).toHaveAttribute('data-fen', fen!)

  // The graph goes to the move under the finger.
  await page.getByRole('button', { name: 'Summary' }).click()
  const graph = (await page.getByTestId('graph').boundingBox())!
  await page.touchscreen.tap(graph.x + graph.width * (7 / 8), graph.y + 20)
  await expect(board).toHaveAttribute('data-fen', fen!)
  await page.getByRole('button', { name: 'First position' }).click()
  await expect(page.getByTestId('accuracy')).toContainText(/White \d+% · Black \d+%.*accuracy \(estimate\)/)
})

test('a review can be cancelled, survives a reload and resumes', async ({ page }) => {
  await openPgn(page, RUY_PGN)
  await page.getByRole('button', { name: 'Review game' }).click()
  await expect(page.getByText(/Analysing [3-9] of 28/)).toBeVisible({ timeout: 20_000 })
  await page.screenshot(shot('reviewing'))
  expect(await layoutProblems(page)).toEqual([])
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: /Continue review/ })).toBeVisible()
  const before = (await savedReview(page)).positions
  const done = before.filter(Boolean).length
  expect(done).toBeGreaterThanOrEqual(3)

  await page.reload()
  await page.getByRole('button', { name: `Continue review (${done} of 28)` }).click()
  await expect(page.getByText(`Analysing ${done + 1} of 28`)).toBeVisible({ timeout: 10_000 })
  expect((await savedReview(page)).positions.slice(0, done)).toEqual(before.slice(0, done))
})

test('the depth setting is saved and used', async ({ page }) => {
  await openPgn(page, '1. f3 e5 2. g4 Qh4#')
  await page.goto('./#/settings')
  await page.getByRole('radio', { name: /Fast/ }).check()
  await page.screenshot({ ...shot('settings'), fullPage: true })
  expect(await layoutProblems(page)).toEqual([])
  await page.reload()
  await expect(page.getByRole('radio', { name: /Fast/ })).toBeChecked()
  await page.goto('./#/')
  await page.locator('.games a', { hasText: 'White – Black' }).click()
  await page.getByRole('button', { name: 'Review game' }).click()
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 })
  expect((await savedReview(page)).level).toBe('fast')
  await page.screenshot(shot('reviewed'))
})
