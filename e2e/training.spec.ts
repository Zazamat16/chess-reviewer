import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { PositionEval, Score } from '../src/engine/types'
import { parsePgn, recordFromPgn } from '../src/lib/pgn'
import { layoutProblems, ME, mockApi } from './helpers'

test.use({ serviceWorkers: 'block' })
const shot = (name: string) => ({ path: `test-results/shots/${test.info().project.name}-${name}.png` })

const at = (score: Score, ...pvs: string[]): PositionEval => ({
  terminal: null, lines: pvs.map((pv) => ({ score, depth: 14, pv: pv.split(' ') })),
})
/** A finished review in which only move `ply` was bad. */
function reviewed(pgn: string, ply: number, before: PositionEval, after: PositionEval) {
  const game = parsePgn(pgn)
  const record = recordFromPgn(pgn)
  const positions = game.fens.map((_, i) =>
    i === ply - 1 ? before : i === ply ? after : at({ cp: 0 }, game.moves[i]?.lan ?? 'a2a3'))
  return { record, review: { gameId: record.id, engine: 'stockfish-19.0.2-lite-single', level: 'fast', positions, updatedAt: 1 } }
}
const tags = (white: string, black: string) => `[White "${white}"]\n[Black "${black}"]\n[Opening "Pirc Defense"]\n[Result "1-0"]\n\n`
// 4...h6 leaves the knight on b4 to be taken. 5.h3 misses a promotion.
const KNIGHT = reviewed(`${tags('Rival', ME)}1. e4 a6 2. d4 Nc6 3. a3 Nb4 4. h3 h6`, 8, at({ cp: 0 }, 'b4c6 g1f3'), at({ cp: 400 }, 'a3b4 e7e6'))
const PAWN = reviewed(`${tags(ME, 'Rival')}1. a4 b5 2. axb5 a6 3. bxa6 Bb7 4. axb7 h6 5. h3`, 9, at({ cp: 1200 }, 'b7a8q e7e6'), at({ cp: 100 }, 'a8a1 b7b8q'))
const BACKUP = {
  app: 'chess-reviewer', format: 1, exportedAt: '2026-12-30T12:00:00.000Z', settings: { username: ME, level: 'fast' },
  games: [KNIGHT.record, PAWN.record], months: [], reviews: [KNIGHT.review, PAWN.review], puzzles: [],
}

async function load(page: Page) {
  await mockApi(page)
  await page.goto('./')
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(BACKUP)) })
  // The username comes with the file.
  await expect(page.getByRole('heading', { name: 'Games' })).toBeVisible()
}
const square = (page: Page, name: string) => page.locator(`[data-square=${name}][data-column]`)
const stage = (page: Page, name: string) => expect(page.getByTestId('puzzle')).toHaveAttribute('data-stage', name, { timeout: 20_000 })

test('a session: wrong, retry, promotion, and the schedule afterwards', async ({ page }) => {
  await load(page)
  await page.getByRole('link', { name: 'Training' }).click()
  await expect(page.getByTestId('counts')).toContainText(/Ready now\s*2/)
  expect(await layoutProblems(page)).toEqual([])
  await page.screenshot(shot('training'))
  await page.getByRole('link', { name: 'Practise 2' }).click()

  // The worse mistake comes first: the missed promotion, from White's side.
  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-bottom', 'w')
  await expect(page.locator('.board svg marker')).toHaveCount(0)
  await square(page, 'b7').tap()
  await page.screenshot(shot('puzzle'))
  await square(page, 'a8').tap()
  await page.screenshot(shot('promotion'))
  expect(await layoutProblems(page)).toEqual([])
  await page.getByRole('button', { name: 'Queen' }).tap()
  await stage(page, 'right')
  await expect(page.getByTestId('puzzle')).toContainText('bxa8=Q is the best move')
  await page.waitForTimeout(300)
  await page.screenshot(shot('solved'))
  await page.getByRole('button', { name: 'Next' }).click()

  // The real engine refutes a move that the review never looked at.
  await expect(board).toHaveAttribute('data-bottom', 'b')
  await square(page, 'b4').tap()
  await square(page, 'c2').tap()
  await stage(page, 'wrong')
  await expect(page.getByTestId('puzzle')).toContainText('Nxc2+ is not good enough')
  await page.getByRole('button', { name: 'Try again' }).click()
  await stage(page, 'ask')
  await page.waitForTimeout(400) // The piece slides back first.
  const from = (await square(page, 'b4').boundingBox())!
  const to = (await square(page, 'c6').boundingBox())!
  await page.mouse.move(from.x + 15, from.y + 15)
  await page.mouse.down()
  // At the speed of a quick flick. The board needs a frame to see where the piece is.
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + 15 + ((to.x - from.x) * i) / 10, from.y + 15 + ((to.y - from.y) * i) / 10)
    await page.waitForTimeout(12)
  }
  await page.mouse.up()
  await stage(page, 'right')
  await expect(page.getByTestId('puzzle')).toContainText('Leaves the knight on b4 to be taken for free by axb4.')
  await page.getByRole('button', { name: 'Next' }).click()
  // Solving it on the second try does not count.
  await expect(page.getByTestId('result')).toHaveText('1 of 2 solved first time')
  await page.screenshot(shot('result'))
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByTestId('counts')).toContainText(/Ready now\s*0\s*Coming back\s*2/)
  await expect(page.getByText('due tomorrow')).toBeVisible()
})

test('retry from a game hides the answer, and Back returns to the same move', async ({ page }) => {
  await load(page)
  await page.locator('.games a').filter({ hasText: 'Rival' }).filter({ has: page.getByLabel('You played Black') }).filter({ hasText: 'Pirc' }).click()
  await page.getByRole('button', { name: 'Last position' }).click()
  await expect(page.locator('.board svg marker')).toHaveCount(1)
  expect(await layoutProblems(page)).toEqual([])
  await page.waitForTimeout(300)
  await page.screenshot(shot('retry-button'))
  await page.getByRole('button', { name: 'Retry' }).click()
  await stage(page, 'ask')
  await expect(page.locator('.board svg marker')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByTestId('puzzle')).toContainText('The best move was Nc6')
  await expect(page.locator('.board svg marker')).toHaveCount(1)
  await page.waitForTimeout(300)
  await page.screenshot(shot('answer'))
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId('move-label')).toContainText('Blunder')
  await page.getByRole('button', { name: 'Summary' }).click()
  await page.getByRole('button', { name: 'Retry 1 mistake' }).click()
  await expect(page.getByRole('heading', { name: 'Puzzle 1 of 1' })).toBeVisible()
})

test('patterns show sample sizes and no conclusion from two games', async ({ page }) => {
  await load(page)
  await page.getByRole('link', { name: 'Patterns' }).click()
  await expect(page.getByTestId('patterns-total')).toContainText('2 mistakes in 9 moves, 2 reviewed games')
  await expect(page.getByTestId('too-few')).toContainText('Review 8 more')
  await expect(page.locator('.finding')).toHaveCount(0)
  await expect(page.locator('.pattern', { hasText: 'By type' })).toContainText('Left a piece to be taken for free')
  expect(await layoutProblems(page)).toEqual([])
  await page.screenshot({ ...shot('patterns'), fullPage: true })
})

test('export gives a file that import accepts, and other files are refused', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await load(page)
  await page.getByRole('link', { name: 'Training' }).click()
  await expect(page.getByTestId('counts')).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Export data' }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: /Save file/ }).click()
  const download = await waiting
  expect(download.suggestedFilename()).toMatch(/^chess-reviewer-\d{4}-\d\d-\d\d\.json$/)
  const text = readFileSync(await download.path(), 'utf8')
  expect(JSON.parse(text)).toMatchObject({ settings: { username: ME }, reviews: [{}, {}], puzzles: [{ tries: 0 }, { tries: 0 }] })
  const choose = (buffer: Buffer) => page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer })
  await choose(Buffer.from(text))
  await expect(page.getByText(/^Imported \d+ games, 2 reviews and 2 puzzles\.$/)).toBeVisible()
  await choose(Buffer.from('{}'))
  await expect(page.getByRole('alert')).toHaveText("That file isn't a Chess Reviewer backup.")
  expect(await layoutProblems(page)).toEqual([])
  await page.screenshot({ ...shot('backup'), fullPage: true })
})
