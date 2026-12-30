import { PATTERN_CONFIG } from '../config/training'
import { myColour } from '../lib/gameRecord'
import type { Colour, GameRecord } from '../lib/types'
import type { ReasonType } from '../review/explain'
import { isTrained } from '../training/digest'
import type { Digest, Phase } from '../training/types'

export interface Row {
  key: string
  label: string
  /** Games with at least one of my moves in this group. */
  games: number
  moves: number
  mistakes: number
}

export interface TypeRow {
  type: ReasonType | null
  mistakes: number
  games: number
}

export interface Patterns {
  all: Row
  phases: Row[]
  openings: Row[]
  clock: Row[]
  /** Games left out of `clock` because they have no usable clock. */
  noClock: number
  types: TypeRow[]
}

export const rate = (row: Row): number => (row.moves ? row.mistakes / row.moves : 0)
export const enough = (games: number): boolean => games >= PATTERN_CONFIG.minGames

/** "Ruy Lopez Opening Berlin Defense" -> "Ruy Lopez Opening" */
export function openingFamily(name: string): string {
  return /^.*?\b(?:Opening|Defen[sc]e|Game|Gambit|Attack|System)\b/.exec(name)?.[0] ?? name.replace(/\.+$/, '')
}

const PHASES: [Phase, string][] = [['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']]

export function buildPatterns(records: Map<string, GameRecord>, digests: Digest[], username: string): Patterns {
  const rows = new Map<string, { row: Row; seen: Set<string> }>()
  const add = (key: string, label: string, gameId: string, mistake: boolean) => {
    if (!rows.has(key)) rows.set(key, { row: { key, label, games: 0, moves: 0, mistakes: 0 }, seen: new Set() })
    const { row, seen } = rows.get(key)!
    row.moves++
    if (mistake) row.mistakes++
    seen.add(gameId)
    row.games = seen.size
  }
  const types = new Map<ReasonType | null, { mistakes: number; games: Set<string> }>()
  let noClock = 0

  for (const digest of digests) {
    const record = records.get(digest.gameId)
    const me: Colour | null = record ? myColour(record, username) : null
    if (!record || !me) continue
    const own = digest.moves.filter((_, i) => (i % 2 === 0) === (me === 'w'))
    if (own.length === 0) continue
    if (own.every((m) => m.left === null)) noClock++
    const family = openingFamily(record.opening) || 'Unknown opening'
    for (const m of own) {
      const mistake = isTrained(m.label)
      const put = (key: string, label: string) => add(key, label, digest.gameId, mistake)
      put('all', 'All games')
      put(`phase:${m.phase}`, PHASES.find(([p]) => p === m.phase)![1])
      put(`opening:${me}:${family}`, `${family} · ${me === 'w' ? 'White' : 'Black'}`)
      const slot = m.left === null ? -1 : PATTERN_CONFIG.clock.findIndex((c) => m.left! >= c.from)
      if (slot >= 0) put(`clock:${slot}`, PATTERN_CONFIG.clock[slot]!.label)
      if (mistake) {
        if (!types.has(m.type)) types.set(m.type, { mistakes: 0, games: new Set() })
        const t = types.get(m.type)!
        t.mistakes++
        t.games.add(digest.gameId)
      }
    }
  }

  const pick = (key: string) => rows.get(key)?.row
  const present = (list: (Row | undefined)[]) => list.filter((r) => r !== undefined)
  return {
    all: pick('all') ?? { key: 'all', label: 'All games', games: 0, moves: 0, mistakes: 0 },
    phases: present(PHASES.map(([p]) => pick(`phase:${p}`))),
    openings: [...rows.values()].map((r) => r.row).filter((r) => r.key.startsWith('opening:'))
      .sort((a, b) => b.games - a.games || b.mistakes - a.mistakes || a.label.localeCompare(b.label)),
    clock: present(PATTERN_CONFIG.clock.map((_, i) => pick(`clock:${i}`))),
    noClock,
    types: [...types].map(([type, t]) => ({ type, mistakes: t.mistakes, games: t.games.size }))
      .sort((a, b) => Number(a.type === null) - Number(b.type === null) || b.mistakes - a.mistakes),
  }
}

/** The group with the clearly highest mistake rate, or null when the sample does not support saying so. */
export function standout(rows: Row[], all: Row): Row | null {
  const c = PATTERN_CONFIG
  if (!enough(all.games) || rows.length < 2) return null
  const top = rows
    .filter((r) => enough(r.games) && r.mistakes >= c.minMistakes && rate(r) >= rate(all) * c.standsOut)
    .sort((a, b) => rate(b) - rate(a))[0]
  return top ?? null
}
