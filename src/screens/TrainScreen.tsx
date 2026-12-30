import { useEffect, useState } from 'react'
import { Trainer } from '../components/Trainer'
import { TRAINING_CONFIG } from '../config/training'
import { messageOf } from '../lib/errors'
import { goBack } from '../router'
import { useServices } from '../services'
import { dayAfter, dueQueue, isDue } from '../training/schedule'
import { loadPuzzles, syncTraining } from '../training/sync'
import type { Puzzle } from '../training/types'

/** My puzzles, after bringing them up to date with the reviews. Null while that runs. */
function usePuzzles(round = 0) {
  const { db, settings } = useServices()
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setPuzzles(null)
    void (async () => {
      try {
        await syncTraining(db, settings.username, (done, total) => live && setStatus(`Reading review ${done + 1} of ${total}…`))
        const list = await loadPuzzles(db, settings.username)
        if (live) setPuzzles(list)
      } catch (e) {
        if (live) setError(messageOf(e))
      }
    })()
    return () => { live = false }
  }, [db, settings.username, round])
  return { puzzles, status, error }
}

export function TrainScreen() {
  const { puzzles, status, error } = usePuzzles()
  const now = Date.now()
  const due = puzzles?.filter((p) => isDue(p, now)).length ?? 0
  const learned = puzzles?.filter((p) => p.dueAt === null).length ?? 0
  const next = Math.min(...(puzzles ?? []).flatMap((p) => (p.dueAt !== null && p.dueAt > now ? [p.dueAt] : [])))
  const size = Math.min(due, TRAINING_CONFIG.sessionSize)

  return (
    <main className="screen">
      <header className="bar"><h1>Training</h1></header>
      {error && <p className="error" role="alert">{error}</p>}
      {!puzzles && !error && <p className="hint" role="status">{status || 'Loading…'}</p>}
      {puzzles && puzzles.length === 0 && (
        <p className="callout">
          Your Mistakes, Misses and Blunders become puzzles here. Open a game and tap Review game to get the first ones.
        </p>
      )}
      {puzzles && puzzles.length > 0 && (
        <>
          <dl className="tiles" data-testid="counts">
            <div><dt>Ready now</dt><dd>{due}</dd></div>
            <div><dt>Coming back</dt><dd>{puzzles.length - due - learned}</dd></div>
            <div><dt>Learned</dt><dd>{learned}</dd></div>
          </dl>
          {due > 0
            ? <a className="button primary" href="#/practice">Practise {size === due ? size : `${size} of ${due}`}</a>
            : <p className="callout">
                {Number.isFinite(next) ? `Nothing to repeat today. The next puzzle is due ${dayName(next, now)}.` : 'You have learned them all. Review more games to get new puzzles.'}
              </p>}
          <p className="hint">
            Each puzzle is a position from your games where you went wrong. When you solve it, it comes back
            after {TRAINING_CONFIG.intervals.slice(0, -1).join(', ')} and {TRAINING_CONFIG.intervals.at(-1)} days. A wrong answer starts it
            again from 1 day.
          </p>
        </>
      )}
    </main>
  )
}

function dayName(at: number, now: number): string {
  if (at === dayAfter(now, 1)) return 'tomorrow'
  return `on ${new Date(at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`
}

/** A session of whatever is due. */
export function PracticeScreen() {
  const [round, setRound] = useState(0)
  return <Session key={round} pick={(all) => dueQueue(all, Date.now()).slice(0, TRAINING_CONFIG.sessionSize)} onAgain={() => setRound(round + 1)} />
}

/** My mistakes in one game, in playing order, or a single one of them. */
export function RetryScreen({ id, ply }: { id: string; ply: number | null }) {
  return <Session pick={(all) => all.filter((p) => p.gameId === id && (ply === null || p.ply === ply)).sort((a, b) => a.ply - b.ply)} />
}

function Session({ pick, onAgain }: { pick: (all: Puzzle[]) => Puzzle[]; onAgain?: () => void }) {
  const { puzzles, status, error } = usePuzzles()
  // Chosen once, so that answers do not change the list under the player.
  const [chosen, setChosen] = useState<{ list: Puzzle[]; left: number } | null>(null)
  if (puzzles && !chosen) {
    const list = pick(puzzles)
    setChosen({ list, left: dueQueue(puzzles, Date.now()).length - list.length })
  }
  if (!chosen)
    return <main className="screen centred">{error ? <p className="error" role="alert">{error}</p> : <p role="status">{status || 'Loading…'}</p>}</main>

  return (
    <Trainer puzzles={chosen.list}>
      {(right, total) => (
        <>
          <h2 data-testid="result">{total ? `${right} of ${total} solved first time` : 'No puzzles here'}</h2>
          <p className="dim">
            {total === 0 ? 'Only your own Mistakes, Misses and Blunders become puzzles.'
              : right === total ? 'These come back later to check that they stuck.' : 'The ones you missed come back tomorrow.'}
          </p>
          {onAgain && chosen.left > 0 && <button className="primary" onClick={onAgain}>Practise more ({chosen.left} left)</button>}
          <button onClick={goBack}>Finish</button>
        </>
      )}
    </Trainer>
  )
}
