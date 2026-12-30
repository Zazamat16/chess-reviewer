import { useCallback, useEffect, useRef, useState } from 'react'
import type { Level } from '../config/engine'
import type { Db } from '../db/db'
import { isAbort, messageOf } from '../lib/errors'
import type { ParsedGame } from '../lib/pgn'
import { UciEngine } from './engine'
import { runReview } from './review'
import type { ReviewRecord } from './types'
import { keepAwake } from './wakeLock'

export function useReview(db: Db, gameId: string, game: ParsedGame) {
  const [record, setRecord] = useState<ReviewRecord | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)

  useEffect(() => {
    let live = true
    db.get('reviews', gameId)
      .then((saved) => live && setRecord((now) => now ?? saved ?? null))
      .catch((e: unknown) => live && setError(messageOf(e)))
      .finally(() => live && setLoaded(true))
    return () => {
      live = false
      stop.current?.abort()
    }
  }, [db, gameId])

  const start = useCallback(
    async (level: Level) => {
      stop.current?.abort()
      const control = new AbortController()
      stop.current = control
      setRunning(true)
      setError('')
      const letSleep = keepAwake()
      try {
        await runReview({
          db, gameId, game, level,
          createEngine: () => UciEngine.start(),
          onUpdate: (r) => !control.signal.aborted && setRecord(r),
          signal: control.signal,
        })
      } catch (e) {
        if (!isAbort(e) && !control.signal.aborted) setError(messageOf(e))
      } finally {
        letSleep()
        if (stop.current === control) setRunning(false)
      }
    },
    [db, game, gameId],
  )

  const cancel = useCallback(() => stop.current?.abort(), [])
  return { record, loaded, running, error, start, cancel }
}
