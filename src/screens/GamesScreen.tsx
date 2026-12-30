import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { isAbort, messageOf } from '../lib/errors'
import { formatTimeControl, myColour, myResult } from '../lib/gameRecord'
import type { GameRecord, MonthRef } from '../lib/types'
import { gameHref } from '../router'
import { useServices } from '../services'

const PAGE = 30
const RESULT = { win: 'Won', loss: 'Lost', draw: 'Drew', unknown: '–' } as const

export function GamesScreen() {
  const { db, archive, settings } = useServices()
  const { username } = settings
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [skipped, setSkipped] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hasOlder, setHasOlder] = useState(false)
  const queue = useRef<MonthRef[]>([])
  const stop = useRef<AbortController | null>(null)

  const readStored = useCallback(async () => {
    const all = await db.getAll('games')
    const mine = all.filter((g) => g.source === 'pgn' || myColour(g, username))
    mine.sort((a, b) => b.playedAt - a.playedAt)
    setGames(mine)
    return mine.length
  }, [db, username])

  /** Loads months, newest first, until `target` games are stored or there are none left. */
  const fill = useCallback(
    async (target: number, restart: boolean) => {
      stop.current?.abort()
      const control = new AbortController()
      stop.current = control
      setBusy(true)
      setError('')
      try {
        let stored = await readStored()
        if (restart) {
          queue.current = await archive.months(username, control.signal)
          setSkipped(0)
        }
        // On a refresh the newest month is always loaded, however many games are stored.
        let first = restart
        while (queue.current.length > 0 && (first || stored < target)) {
          const record = await archive.load(username, queue.current[0]!, control.signal)
          if (control.signal.aborted) return
          queue.current.shift()
          setSkipped((n) => n + record.skipped.length)
          first = false
          stored = await readStored()
        }
      } catch (e) {
        if (!isAbort(e) && !control.signal.aborted) setError(messageOf(e))
      } finally {
        if (stop.current === control) {
          setBusy(false)
          setHasOlder(queue.current.length > 0)
        }
      }
    },
    [archive, readStored, username],
  )

  useEffect(() => {
    void fill(PAGE, true)
    return () => stop.current?.abort()
  }, [fill])

  function showOlder() {
    const next = limit + PAGE
    setLimit(next)
    if ((games?.length ?? 0) < next && queue.current.length > 0) void fill(next, false)
  }

  const visible = games?.slice(0, limit) ?? []
  const more = hasOlder || (games?.length ?? 0) > limit

  return (
    <main className="screen">
      <header className="bar">
        <h1>Games</h1>
        <button className="round" aria-label="Refresh" disabled={busy} onClick={() => void fill(PAGE, true)}>
          <Icon name="refresh" />
        </button>
      </header>
      {error && <p className="error" role="alert">{error}{visible.length > 0 && ' Showing saved games.'}</p>}
      {games && visible.length === 0 && !busy && !error && (
        <p className="hint">No finished standard games found for {username}.</p>
      )}
      <ul className="games">
        {visible.map((game) => <GameRow key={game.id} game={game} username={username} />)}
      </ul>
      {busy && <p className="hint" role="status">Loading games from chess.com…</p>}
      {!busy && more && <button className="wide" onClick={showOlder}>Show older games</button>}
      {!busy && skipped > 0 && (
        <p className="hint">{skipped} variant {skipped === 1 ? 'game' : 'games'} hidden. Only standard chess can be reviewed.</p>
      )}
    </main>
  )
}

function GameRow({ game, username }: { game: GameRecord; username: string }) {
  const me = myColour(game, username)
  const rival = me === 'b' ? game.white : game.black
  const result = myResult(game.score, me)
  const names = me ? rival.name : `${game.white.name} – ${game.black.name}`
  return (
    <li>
      <a href={gameHref(game.id)} className={`game ${result}`}>
        <span className="result">{me ? RESULT[result] : game.score.replaceAll('1/2', '½')}</span>
        <span className="who">
          <span className="name">
            {me && <span className={`disc ${me}`} role="img" aria-label={me === 'w' ? 'You played White' : 'You played Black'} />}
            <span className="ellipsis">{names}</span>
            {me && rival.rating && <span className="dim">{rival.rating}</span>}
          </span>
          <span className="dim ellipsis">{game.opening || game.ending}</span>
        </span>
        <span className="when">
          <span>{formatTimeControl(game.timeControl)}</span>
          <span className="dim">{formatDate(game.playedAt)}</span>
        </span>
      </a>
    </li>
  )
}

function formatDate(ms: number): string {
  if (!ms) return ''
  const date = new Date(ms)
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: '2-digit' }) })
}
