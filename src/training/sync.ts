import type { Db } from '../db/db'
import { isComplete } from '../engine/review'
import type { ReviewRecord } from '../engine/types'
import { myColour } from '../lib/gameRecord'
import { parsePgn } from '../lib/pgn'
import type { GameRecord } from '../lib/types'
import { isTrained, makeDigest, RULES } from './digest'
import type { Digest, Puzzle } from './types'

export const puzzleId = (gameId: string, ply: number) => `${gameId}#${ply}`

let queue: Promise<unknown> = Promise.resolve()

/**
 * Brings digests and puzzles up to date with the finished reviews. Only games whose review or
 * rules changed are worked out again. Runs one at a time, however many screens ask for it.
 */
export function syncTraining(db: Db, username: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  const run = queue.then(() => sync(db, username, onProgress))
  queue = run.catch(() => undefined)
  return run
}

async function sync(db: Db, username: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  const [reviews, saved, puzzleIds] = await Promise.all([
    db.getAll('reviews'), db.getAll('digests'), db.getAllKeys('puzzles'),
  ])
  const digests = new Map(saved.map((d) => [d.gameId, d]))
  const known = new Set(puzzleIds)
  const finished = reviews.filter(isComplete)
  const stale = new Set(finished.filter((r) => {
    const d = digests.get(r.gameId)
    return !d || d.reviewedAt !== r.updatedAt || d.rules !== RULES
  }))

  let done = 0
  for (const review of finished) {
    const record = await db.get('games', review.gameId)
    if (!record) continue
    let digest = digests.get(review.gameId)
    if (stale.has(review)) {
      onProgress?.(done++, stale.size)
      // Let the screen draw between games: each takes a noticeable moment on a phone.
      await new Promise((resolve) => setTimeout(resolve, 0))
      try {
        digest = makeDigest(record, parsePgn(record.pgn), review)
      } catch {
        continue // One unreadable game must not stop the rest.
      }
      await save(db, digest, review, record, username)
    } else if (digest && wanted(digest, review, record, username).some((p) => !known.has(p.id))) {
      // The username changed since, so other moves are mine now.
      await save(db, digest, review, record, username)
    }
  }
}

function wanted(digest: Digest, review: ReviewRecord, record: GameRecord, username: string): Omit<Puzzle, 'addedAt' | 'step' | 'dueAt' | 'lastAt' | 'tries' | 'right'>[] {
  const me = myColour(record, username)
  return digest.moves.flatMap((m, i) => {
    const colour = i % 2 ? 'b' as const : 'w' as const
    const before = review.positions[i]
    const after = review.positions[i + 1]
    if (colour !== me || !isTrained(m.label) || !before || !after) return []
    return [{ id: puzzleId(record.id, i + 1), gameId: record.id, ply: i + 1, colour, label: m.label, loss: m.loss, before, after }]
  })
}

async function save(db: Db, digest: Digest, review: ReviewRecord, record: GameRecord, username: string): Promise<void> {
  const tx = db.transaction(['digests', 'puzzles'], 'readwrite')
  const store = tx.objectStore('puzzles')
  const now = Date.now()
  // A deeper review can clear a move. Its puzzle would then have no right answer to find.
  for (const old of await store.index('gameId').getAll(record.id))
    if (!isTrained(digest.moves[old.ply - 1]?.label)) await store.delete(old.id)
  for (const puzzle of wanted(digest, review, record, username)) {
    const old = await store.get(puzzle.id)
    await store.put({ addedAt: now, step: -1, dueAt: now, lastAt: null, tries: 0, right: 0, ...old, ...puzzle })
  }
  await tx.objectStore('digests').put(digest)
  await tx.done
}

/** My puzzles under the current username. */
export async function loadPuzzles(db: Db, username: string): Promise<Puzzle[]> {
  const puzzles = await db.getAll('puzzles')
  const mine = new Map<string, boolean>()
  for (const p of puzzles) {
    const key = p.gameId + p.colour
    if (mine.has(key)) continue
    const record = await db.get('games', p.gameId)
    mine.set(key, Boolean(record && myColour(record, username) === p.colour))
  }
  return puzzles.filter((p) => mine.get(p.gameId + p.colour))
}
