import { useEffect, useRef, useState } from 'react'
import { readAddInput } from '../lib/addInput'
import type { Progress } from '../lib/archive'
import { AppError, isAbort, messageOf } from '../lib/errors'
import { recordFromPgn } from '../lib/pgn'
import { gameHref } from '../router'
import { useServices } from '../services'

export function AddScreen() {
  const { db, archive, settings } = useServices()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  async function open() {
    const control = new AbortController()
    stop.current = control
    setBusy(true)
    setError('')
    try {
      const input = readAddInput(text)
      if (input.type === 'unknown')
        throw new AppError('bad-input', "That isn't a chess.com game link, a game ID or a PGN.")
      let id: string
      if (input.type === 'pgn') {
        const record = recordFromPgn(input.pgn)
        await db.put('games', record)
        id = record.id
      } else {
        id = (await archive.find(settings.username, input.ref, setProgress, control.signal)).id
      }
      if (!control.signal.aborted) location.hash = gameHref(id)
    } catch (e) {
      if (!isAbort(e) && !control.signal.aborted) setError(messageOf(e))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  async function paste() {
    try {
      setText(await navigator.clipboard.readText())
      setError('')
    } catch {
      setError("The clipboard couldn't be read. Touch and hold the box, then tap Paste.")
    }
  }

  return (
    <main className="screen">
      <header className="bar"><h1>Add game</h1></header>
      <div className="stack">
        <label htmlFor="game-input">Game link, game ID or PGN</label>
        <textarea
          id="game-input"
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="https://www.chess.com/game/live/…"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={busy}
        />
        {busy ? (
          <>
            <div role="status">
              <p className="hint">
                {progress
                  ? `Searching ${monthName(progress)} (${progress.index} of ${progress.total})`
                  : 'Looking for the game…'}
              </p>
              <progress max={progress?.total ?? 1} value={progress?.index ?? 0} aria-label="Search progress" />
            </div>
            <button onClick={() => stop.current?.abort()}>Cancel</button>
          </>
        ) : (
          <div className="pair">
            <button onClick={() => void paste()}>Paste</button>
            <button className="primary" disabled={!text.trim()} onClick={() => void open()}>Open game</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="hint">
          A link or ID is looked up in {settings.username}'s own finished games. For anyone else's game, paste the PGN.
        </p>
      </div>
    </main>
  )
}

function monthName({ month }: Progress): string {
  return new Date(month.year, month.month - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}
