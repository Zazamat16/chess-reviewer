import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Chess } from 'chess.js'
import { isAbort, messageOf } from '../lib/errors'
import { parsePgn, type ParsedGame } from '../lib/pgn'
import type { GameRecord } from '../lib/types'
import type { PositionEval } from '../engine/types'
import { LABEL_NAME } from '../labels/names'
import { winForMover, winForSideToMove } from '../labels/winChance'
import { explain } from '../review/explain'
import { playMoves } from '../review/lines'
import { gameHref, goBack } from '../router'
import { useServices } from '../services'
import { checkMove, type Verdict } from '../training/check'
import { answered } from '../training/schedule'
import type { Puzzle } from '../training/types'
import { useEngine } from '../training/useChecker'
import { Board } from './Board'
import { Icon } from './Icon'
import { moveNumber } from './text'

type Loaded = { puzzle: Puzzle; record: GameRecord; game: ParsedGame }

/** Works through a list of puzzles, then shows `children` with the result. */
export function Trainer({ puzzles, children }: {
  puzzles: Puzzle[]
  children: (right: number, total: number) => ReactNode
}) {
  const { db } = useServices()
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const engine = useEngine()
  const puzzle = puzzles[index]

  useEffect(() => {
    if (!puzzle) return
    let live = true
    void (async () => {
      try {
        const record = await db.get('games', puzzle.gameId)
        if (live && record) setLoaded({ puzzle, record, game: parsePgn(record.pgn) })
        else if (live) setIndex((i) => i + 1)
      } catch (e) {
        if (live) setError(messageOf(e))
      }
    })()
    return () => { live = false }
  }, [db, puzzle])

  const title = puzzle ? `Puzzle ${index + 1} of ${puzzles.length}` : 'Done'
  return (
    <main className="game-screen training">
      <header className="bar">
        <button className="round" aria-label="Back" onClick={goBack}><Icon name="back" /></button>
        <div className="title"><h1>{title}</h1></div>
        <span className="round" />
      </header>
      {error && <p className="error side" role="alert">{error}</p>}
      {!puzzle ? <div className="screen done">{children(right, puzzles.length)}</div>
        : loaded?.puzzle === puzzle && (
          <Attempt
            key={puzzle.id} {...loaded} engine={engine}
            onFirst={(ok) => ok && setRight((n) => n + 1)}
            onNext={() => setIndex(index + 1)}
          />
        )}
    </main>
  )
}

type Stage =
  | { name: 'ask' }
  | { name: 'checking'; lan: string }
  | { name: 'wrong' | 'right'; lan: string; verdict: Verdict }
  | { name: 'shown' }

function Attempt({ puzzle, record, game, engine, onFirst, onNext }: Loaded & {
  engine: ReturnType<typeof useEngine>
  onFirst: (ok: boolean) => void
  onNext: () => void
}) {
  const { db, settings } = useServices()
  const [stage, setStage] = useState<Stage>({ name: 'ask' })
  const [error, setError] = useState('')
  const counted = useRef(false)
  const base = game.fens[puzzle.ply - 1]!
  const played = game.moves[puzzle.ply - 1]!
  const best = useMemo(() => playMoves(base, puzzle.before.lines[0]?.pv ?? [], 1)[0], [base, puzzle])
  const reason = useMemo(() => {
    const positions: (PositionEval | null)[] = []
    positions[puzzle.ply - 1] = puzzle.before
    positions[puzzle.ply] = puzzle.after
    return explain(game, positions, puzzle.ply, {
      label: puzzle.label, loss: puzzle.loss, accuracy: 0,
      winBefore: winForSideToMove(puzzle.before) ?? 0, winAfter: winForMover(puzzle.after) ?? 0,
    })
  }, [game, puzzle])

  /** Only the first answer counts, however often the move is tried again. */
  const count = async (ok: boolean) => {
    if (counted.current) return
    counted.current = true
    onFirst(ok)
    const tx = db.transaction('puzzles', 'readwrite')
    const now = await tx.store.get(puzzle.id)
    if (now) await tx.store.put(answered(now, ok, Date.now()))
    await tx.done
  }

  const onMove = async (lan: string) => {
    setStage({ name: 'checking', lan })
    setError('')
    try {
      const verdict = await checkMove(puzzle, game, lan, settings.level, engine)
      setStage({ name: verdict.ok ? 'right' : 'wrong', lan, verdict })
      await count(verdict.ok)
    } catch (e) {
      if (isAbort(e)) return
      setStage({ name: 'ask' })
      setError(messageOf(e))
    }
  }
  const show = () => {
    setStage({ name: 'shown' })
    count(false).catch((e: unknown) => setError(messageOf(e)))
  }

  const tried = useMemo(() => {
    if (!('lan' in stage)) return null
    const chess = new Chess(base)
    return chess.move(stage.lan)
  }, [base, stage])
  const previous = game.moves[puzzle.ply - 2]
  const over = stage.name === 'right' || stage.name === 'shown'
  const mover = puzzle.colour === 'w' ? record.white : record.black
  const rival = puzzle.colour === 'w' ? record.black : record.white
  const percent = (v: number) => `${Math.round(v * 100)}%`

  return (
    <>
      <p className="versus ellipsis dim">{mover.name} – {rival.name}{record.opening && ` · ${record.opening}`}</p>
      <Board
        fen={tried ? tried.after : base}
        bottom={puzzle.colour}
        move={tried ?? previous}
        label={stage.name === 'right' ? (stage.verdict.best ? 'best' : 'excellent') : undefined}
        arrow={stage.name === 'shown' ? best : undefined}
        onMove={stage.name === 'ask' ? (lan) => void onMove(lan) : undefined}
      />
      <div className="review puzzle" data-testid="puzzle" data-stage={stage.name} aria-live="polite">
        {stage.name === 'ask' && (
          <>
            <strong>{puzzle.colour === 'w' ? 'White' : 'Black'} to move</strong>
            <p className="reason">You played {moveNumber(puzzle.ply)}{played.san} here. Find a better move.</p>
          </>
        )}
        {stage.name === 'checking' && <strong role="status">Checking {tried?.san}…</strong>}
        {stage.name === 'wrong' && (
          <>
            <strong className="tag blunder">{stage.verdict.san} is not good enough</strong>
            <p className="reason">It takes your win chance from {percent(stage.verdict.winBefore)} to {percent(stage.verdict.winAfter)}.</p>
          </>
        )}
        {stage.name === 'right' && (
          <strong className="tag best">
            {stage.verdict.best ? `Correct: ${stage.verdict.san} is the best move`
              : `Correct: ${stage.verdict.san} works${best ? `. The engine's choice was ${best.san}` : ''}`}
          </strong>
        )}
        {stage.name === 'shown' && best && <strong>The best move was {best.san}</strong>}
        {over && (
          <p className="reason">
            <span className={`tag ${puzzle.label}`}>{moveNumber(puzzle.ply)}{played.san} was a {LABEL_NAME[puzzle.label]}.</span> {reason}
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="footer two">
        {over ? (
          <>
            <a className="button" href={gameHref(record.id, String(puzzle.ply))}>See in game</a>
            <button className="primary" onClick={onNext}>Next</button>
          </>
        ) : (
          <>
            <button disabled={stage.name === 'checking'} onClick={show}>Show answer</button>
            {stage.name === 'wrong' && <button className="primary" onClick={() => setStage({ name: 'ask' })}>Try again</button>}
          </>
        )}
      </div>
    </>
  )
}
