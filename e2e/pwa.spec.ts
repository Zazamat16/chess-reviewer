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
