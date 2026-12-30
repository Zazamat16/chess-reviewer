import { useEffect, useState } from 'react'
import { PATTERN_CONFIG } from '../config/training'
import { messageOf } from '../lib/errors'
import { buildPatterns, enough, rate, standout, type Patterns, type Row } from '../patterns/patterns'
import type { ReasonType } from '../review/explain'
import { useServices } from '../services'
import { syncTraining } from '../training/sync'

const TYPE_NAME: Record<ReasonType, string> = {
  'hung-piece': 'Left a piece to be taken for free',
  'allowed-fork': 'Allowed a fork',
  'lost-material': 'Lost material in another way',
  'allowed-mate': 'Allowed a forced mate',
  'missed-mate': 'Missed a forced mate',
  'missed-fork': 'Missed a fork',
  'missed-material': 'Missed a chance to win material',
  drew: 'Let the game end in a draw',
}
const percent = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function PatternsScreen() {
  const { db, settings } = useServices()
  const [data, setData] = useState<Patterns | null>(null)
  const [status, setStatus] = useState('Loading…')
  const [error, setError] = useState('')
  const [allOpenings, setAllOpenings] = useState(false)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        await syncTraining(db, settings.username, (done, total) => live && setStatus(`Reading review ${done + 1} of ${total}…`))
        const [digests, games] = await Promise.all([db.getAll('digests'), db.getAll('games')])
        if (live) setData(buildPatterns(new Map(games.map((g) => [g.id, g])), digests, settings.username))
      } catch (e) {
        if (live) setError(messageOf(e))
      }
    })()
    return () => { live = false }
  }, [db, settings.username])

  const body = () => {
    if (error) return <p className="error" role="alert">{error}</p>
    if (!data) return <p className="hint" role="status">{status}</p>
    const { all } = data
    if (all.games === 0) return <p className="callout">Review some of your games first. This page adds them up and shows where your mistakes come from.</p>
    const openings = allOpenings ? data.openings : data.openings.slice(0, PATTERN_CONFIG.openingsShown)
    const top = Math.max(...[...data.phases, ...data.clock, ...openings].map(rate))
    const section = { all, top }
    return (
      <>
        <p className="total" data-testid="patterns-total">
          <strong>{percent(rate(all))} of your moves were mistakes</strong>
          <span className="dim"> · {plural(all.mistakes, 'mistake')} in {plural(all.moves, 'move')}, {plural(all.games, 'reviewed game')}</span>
        </p>
        {!enough(all.games) && (
          <p className="callout" data-testid="too-few">
            {plural(all.games, 'game')} is too few to draw conclusions. Review {PATTERN_CONFIG.minGames - all.games} more, and treat the
            numbers below as a first look.
          </p>
        )}
        <Section title="By phase" rows={data.phases} {...section} where={(r) => `the ${r.label.toLowerCase()}`} />
        <Section title="By time left" rows={data.clock} {...section} where={(r) => `turns that began with ${r.label.toLowerCase()} left`}
          note={data.noClock > 0 ? `${plural(data.noClock, 'game')} without a usable clock left out.` : ''} />
        <Section title="By opening" rows={openings} {...section} where={(r) => r.label.replace(' · ', ' as ')} />
        {data.openings.length > PATTERN_CONFIG.openingsShown && (
          <button className="wide-flat" onClick={() => setAllOpenings(!allOpenings)}>
            {allOpenings ? 'Show fewer' : `Show all ${data.openings.length} openings`}
          </button>
        )}
        <section className="pattern">
          <h2>By type</h2>
          <ul>
            {data.types.map((t) => (
              <li key={t.type ?? 'none'} className={t.type ? '' : 'dim'}>
                <span>{t.type ? TYPE_NAME[t.type] : 'Type not detected'}</span>
                <span className="amount">{t.mistakes}</span>
                <span className="dim sample">in {plural(t.games, 'game')}</span>
              </li>
            ))}
          </ul>
        </section>
        <p className="hint">
          Mistakes are your Mistakes, Misses and Blunders. The opening is the first {PATTERN_CONFIG.openingMoves} moves; the endgame starts
          when {PATTERN_CONFIG.endgamePieces} or fewer pieces are left besides kings and pawns. Grey rows have fewer
          than {PATTERN_CONFIG.minGames} games, too few to judge.
        </p>
      </>
    )
  }

  return (
    <main className="screen">
      <header className="bar"><h1>Patterns</h1></header>
      {body()}
    </main>
  )
}

function Section({ title, rows, all, top, where, note = '' }: {
  title: string
  rows: Row[]
  all: Row
  /** Highest rate on the page, so that all bars share one scale. */
  top: number
  where: (row: Row) => string
  note?: string
}) {
  const worst = standout(rows, all)
  return (
    <section className="pattern">
      <h2>{title}</h2>
      {worst && (
        <p className="finding">
          You go wrong most in {where(worst)}: {percent(rate(worst))} of moves, against {percent(rate(all))} overall.
        </p>
      )}
      {rows.length === 0 && <p className="dim">No data yet.</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.key} className={enough(row.games) ? '' : 'few'}>
            <span className="ellipsis">{row.label}</span>
            <span className="amount">{percent(rate(row))}</span>
            <span className="track"><i style={{ width: `${top ? (rate(row) / top) * 100 : 0}%` }} /></span>
            <span className="dim sample">{row.mistakes} of {plural(row.moves, 'move')} · {plural(row.games, 'game')}</span>
          </li>
        ))}
      </ul>
      {note && <p className="dim sample">{note}</p>}
    </section>
  )
}
