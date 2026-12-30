// Lists the licence of every installed package and flags anything that is not on
// the known-compatible list. Run with: bun run licenses
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const COMPATIBLE = new Set([
  'MIT', 'MIT-0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', 'CC-BY-4.0',
  'BlueOak-1.0.0', 'Python-2.0', 'Unlicense', 'MPL-2.0', 'GPL-3.0', 'GPL-3.0-or-later',
  '(MIT OR CC0-1.0)', '(MIT AND CC-BY-3.0)', 'MIT OR Apache-2.0', '(BSD-2-Clause OR MIT OR Apache-2.0)',
])

type Pkg = { name: string; version: string; licence: string }
const found = new Map<string, Pkg>()
const broken: string[] = []

function scan(modules: string): void {
  if (!existsSync(modules)) return
  for (const entry of readdirSync(modules)) {
    if (entry.startsWith('.')) continue
    if (entry.startsWith('@')) {
      for (const sub of readdirSync(join(modules, entry))) read(join(modules, entry, sub))
    } else read(join(modules, entry))
  }
}

function read(dir: string): void {
  const file = join(dir, 'package.json')
  if (!existsSync(file)) {
    // An interrupted install leaves empty folders, which must not pass unnoticed.
    broken.push(dir)
    return
  }
  const json = JSON.parse(readFileSync(file, 'utf8'))
  const raw = json.license ?? json.licenses ?? 'UNKNOWN'
  const licence = typeof raw === 'string' ? raw : JSON.stringify(raw)
  if (json.name) found.set(`${json.name}@${json.version}`, { name: json.name, version: json.version, licence })
  scan(join(dir, 'node_modules'))
}

scan('node_modules')
if (broken.length) {
  console.log(`Incomplete packages, run "bun install --force":\n  ${broken.join('\n  ')}`)
  process.exit(1)
}
const root = JSON.parse(readFileSync('package.json', 'utf8'))
const direct = new Set([...Object.keys(root.dependencies ?? {}), ...Object.keys(root.devDependencies ?? {})])
const all = [...found.values()].sort((a, b) => a.name.localeCompare(b.name))

console.log('Direct dependencies:')
for (const p of all) if (direct.has(p.name)) console.log(`  ${p.name}@${p.version}  ${p.licence}`)

const counts: Record<string, number> = {}
for (const p of all) counts[p.licence] = (counts[p.licence] ?? 0) + 1
console.log(`\nAll ${all.length} installed packages:`, counts)

const review = all.filter((p) => !COMPATIBLE.has(p.licence))
if (review.length) {
  console.log('\nNeeds a manual look:')
  for (const p of review) console.log(`  ${p.name}@${p.version}  ${p.licence}`)
  process.exitCode = 1
} else console.log('\nNothing outside the known-compatible list.')
