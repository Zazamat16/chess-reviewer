import { TRAINING_CONFIG } from '../config/training'
import type { Puzzle } from './types'

/** Midnight at the start of the day `days` after `now`, so a puzzle solved in the evening is ready the next morning. */
export function dayAfter(now: number, days: number): number {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime()
}

export const isDue = (p: Puzzle, now: number): boolean => p.dueAt !== null && p.dueAt <= now

/** The puzzle after an answer. Solving it before it is due is practice and does not move it forward. */
export function answered(p: Puzzle, ok: boolean, now: number): Puzzle {
  const { intervals } = TRAINING_CONFIG
  const next = { ...p, tries: p.tries + 1, right: p.right + (ok ? 1 : 0), lastAt: now }
  if (!ok) return { ...next, step: 0, dueAt: dayAfter(now, intervals[0]) }
  if (!isDue(p, now)) return next
  const step = p.step + 1
  const days = intervals[step]
  return { ...next, step, dueAt: days === undefined ? null : dayAfter(now, days) }
}

/** Puzzles to practise now: repeats first, longest waiting first, then new ones, worst mistakes first. */
export function dueQueue(puzzles: Puzzle[], now: number): Puzzle[] {
  const isNew = (p: Puzzle) => p.lastAt === null
  return puzzles
    .filter((p) => isDue(p, now))
    .sort((a, b) => Number(isNew(a)) - Number(isNew(b)) || (isNew(a) ? b.loss - a.loss : a.dueAt! - b.dueAt!) || a.id.localeCompare(b.id))
}
