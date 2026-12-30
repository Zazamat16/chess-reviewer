// Builds src/data/openings.json from lichess-org/chess-openings (CC0).
// Run with: bun scripts/build-openings.ts [commit]
import { writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { positionKey } from '../src/labels/positionKey'

const repo = 'lichess-org/chess-openings'
const commit = process.argv[2]
  ?? ((await (await fetch(`https://api.github.com/repos/${repo}/commits/master`)).json()) as { sha: string }).sha

const files = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async (f) => {
  const res = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${f}.tsv`)
  if (!res.ok) throw new Error(`${f}.tsv: ${res.status}`)
  return res.text()
}))

const keys = new Set<string>()
let lines = 0
for (const file of files)
  for (const row of file.trim().split('\n').slice(1)) {
    const pgn = row.split('\t')[2]!
    const chess = new Chess()
    chess.loadPgn(pgn)
    // Positions on the way to a named opening count as book too.
    for (const move of chess.history({ verbose: true })) keys.add(positionKey(move.after))
    lines++
  }
writeFileSync('src/data/openings.json', JSON.stringify({ source: `${repo}@${commit}`, keys: [...keys].sort().join(' ') }) + '\n')
console.log(`${lines} openings, ${keys.size} positions`)
