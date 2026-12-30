// Renders public/favicon.svg to the PNG sizes iOS and the manifest need.
// Run with: bun scripts/make-icons.ts
import { readFileSync } from 'node:fs'
import { webkit } from '@playwright/test'

const svg = readFileSync('public/favicon.svg', 'utf8')
const browser = await webkit.launch()
for (const [file, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]] as const) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.screenshot({ path: `public/${file}.png` })
  await page.close()
}
await browser.close()
