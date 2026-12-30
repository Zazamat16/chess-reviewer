import { expect, test } from '@playwright/test'

test('manifest, icons and assets resolve under the repo subpath', async ({ page, request, baseURL }) => {
  const failed: string[] = []
  page.on('response', (r) => r.status() >= 400 && failed.push(r.url()))
  await page.goto('./')
  const href = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifestUrl = new URL(href!, baseURL)
  const manifest = await (await request.get(manifestUrl.href)).json()
  expect(new URL(manifest.start_url, manifestUrl).href).toBe(baseURL)
  expect(new URL(manifest.scope, manifestUrl).href).toBe(baseURL)
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), 'apple-touch-icon.png']) {
    const res = await request.get(new URL(src, manifestUrl).href)
    expect(res.headers()['content-type'], src).toContain('image/png')
  }
  expect(failed).toEqual([])
})

test('the service worker is scoped to the subpath and serves the app offline', async ({ page, context, baseURL }) => {
  await page.goto('./')
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(scope).toBe(baseURL)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Learn from your own games' })).toBeVisible()
})

test('the engine works offline and licences are served', async ({ page, context }) => {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  const result = await page.evaluate(async () => {
    const licence = async (file: string) => (await (await fetch(file)).text()).slice(0, 4000)
    const worker = new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI))
    const best = await new Promise<string>((resolve, reject) => {
      worker.onerror = () => reject(new Error('worker failed'))
      worker.onmessage = (e) => String(e.data).startsWith('bestmove') && resolve(String(e.data))
      worker.postMessage('position startpos')
      worker.postMessage('go depth 8')
    })
    return { best, gpl: await licence('./engine/stockfish-licence.txt'), libs: await licence('./third-party-licenses.txt') }
  })
  expect(result.best).toMatch(/^bestmove [a-h][1-8]/)
  expect(result.gpl).toContain('GNU GENERAL PUBLIC LICENSE')
  expect(result.libs).toContain('chess.js')
})
