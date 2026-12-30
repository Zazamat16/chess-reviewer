import type { Line, Score } from './types'

export interface Info extends Line {
  multipv: number
}

/** Reads one "info" line. Returns null for lines without a usable, exact score. */
export function parseInfo(text: string, maxMoves = Infinity): Info | null {
  if (!text.startsWith('info ')) return null
  // A bound means the search has not settled on a value yet.
  if (/ (?:lower|upper)bound\b/.test(text)) return null
  const depth = / depth (\d+)/.exec(text)
  const score = / score (cp|mate) (-?\d+)/.exec(text)
  const pv = / pv (.+)$/.exec(text)
  if (!depth || !score || !pv) return null
  const value = Number(score[2])
  return {
    depth: Number(depth[1]),
    multipv: Number(/ multipv (\d+)/.exec(text)?.[1] ?? 1),
    score: score[1] === 'cp' ? { cp: value } : { mate: value },
    pv: pv[1]!.trim().split(/\s+/).slice(0, maxMoves),
  }
}

/**
 * Picks the deepest depth that has all the wanted lines. Comparing lines from
 * different depths would make the gap between best and second best meaningless.
 */
export function pickLines(infos: Info[], wanted: number): Line[] {
  const byDepth = new Map<number, Map<number, Info>>()
  for (const info of infos) {
    if (!byDepth.has(info.depth)) byDepth.set(info.depth, new Map())
    byDepth.get(info.depth)!.set(info.multipv, info)
  }
  const depths = [...byDepth.keys()].sort((a, b) => b - a)
  const has = (depth: number, n: number) =>
    Array.from({ length: n }, (_, i) => i + 1).every((i) => byDepth.get(depth)!.has(i))
  for (let n = wanted; n >= 1; n--) {
    const depth = depths.find((d) => has(d, n))
    if (depth !== undefined)
      return Array.from({ length: n }, (_, i) => {
        const { score, pv } = byDepth.get(depth)!.get(i + 1)!
        return { score, depth, pv }
      })
  }
  return []
}

/** Converts a side-to-move score to White's point of view, for display. */
export function toWhite(score: Score, turn: 'w' | 'b'): Score {
  if (turn === 'w') return score
  // `0 - x` rather than `-x`, which would turn 0 into -0.
  return 'cp' in score ? { cp: 0 - score.cp } : { mate: 0 - score.mate }
}

export function formatScore(score: Score): string {
  if ('mate' in score) return `${score.mate < 0 ? '−' : '+'}M${Math.abs(score.mate)}`
  const pawns = Math.abs(score.cp / 100).toFixed(2)
  return score.cp === 0 ? '0.00' : `${score.cp < 0 ? '−' : '+'}${pawns}`
}
