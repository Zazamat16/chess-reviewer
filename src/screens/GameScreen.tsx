import { useEffect, useMemo, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { Icon } from '../components/Icon'
import { ReviewPanel } from '../components/ReviewPanel'
import { isComplete } from '../engine/review'
import { useReview } from '../engine/useReview'
import { playerAccuracy, reviewMoves, type MoveReview } from '../labels/classify'
import { LABEL_NAME } from '../labels/names'
import { messageOf } from '../lib/errors'
import { formatTimeControl, myColour } from '../lib/gameRecord'
import { parsePgn, type ParsedGame } from '../lib/pgn'
import type { Colour, GameRecord, PlayerInfo } from '../lib/types'
import { goBack } from '../router'
import { useServices } from '../services'

type Loaded = { record: GameRecord; game: ParsedGame }

export function GameScreen({ id }: { id: string }) {
  const { db } = useServices()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const record = await db.get('games', id)
        if (!live) return
        if (record) setLoaded({ record, game: parsePgn(record.pgn) })
        else setError('This game is not saved on this device.')
      } catch (e) {
        if (live) setError(messageOf(e))
      }
    })()
    return () => {
      live = false
    }
  }, [db, id])

  if (error)
    return (
      <main className="screen">
        <header className="bar"><BackButton /><h1>Game</h1></header>
        <p className="error" role="alert">{error}</p>
      </main>
    )
  return loaded && <GameView {...loaded} />
}

function BackButton() {
  return <button className="round" aria-label="Back" onClick={goBack}><Icon name="back" /></button>
}

function GameView({ record, game }: Loaded) {
  const { db, settings } = useServices()
  const review = useReview(db, record.id, game)
  const labels = useMemo(
    // Wait for the whole game: labelling again after every position would slow the engine down.
    () => (review.record && isComplete(review.record) ? reviewMoves(game, review.record.positions) : []),
    [game, review.record],
  )
  const accuracy = useMemo(
    () => ({ w: playerAccuracy(game, labels, 'w'), b: playerAccuracy(game, labels, 'b') }),
    [game, labels],
  )
  const [ply, setPly] = useState(0)
  const [bottom, setBottom] = useState<Colour>(myColour(record, settings.username) ?? 'w')
  const last = game.moves.length
  const go = (to: number) => setPly(Math.max(0, Math.min(last, to)))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      if (e.key === 'ArrowRight') setPly((p) => Math.min(last, p + 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [last])

  const move = ply > 0 ? game.moves[ply - 1] : undefined
  const top: Colour = bottom === 'w' ? 'b' : 'w'
  const player = (c: Colour) => (c === 'w' ? record.white : record.black)
  const highlight = { backgroundColor: 'var(--last-move)' }

  return (
    <main className="game-screen">
      <header className="bar">
        <BackButton />
        <div className="title">
          <h1 className="ellipsis">{record.opening || 'Game'}</h1>
          <p className="dim ellipsis">
            {[record.score.replaceAll('1/2', '½').replace('-', '–'), record.ending, formatTimeControl(record.timeControl)]
              .filter(Boolean).join(' · ')}
          </p>
        </div>
        <button className="round" aria-label="Flip board" onClick={() => setBottom(top)}><Icon name="flip" /></button>
      </header>
      <PlayerBar player={player(top)} colour={top} clock={clockAt(record, game, top, ply)} />
      <div className="board" data-testid="board" data-fen={game.fens[ply]} data-bottom={bottom}>
        <Chessboard
          options={{
            id: 'game',
            position: game.fens[ply],
            boardOrientation: bottom === 'w' ? 'white' : 'black',
            allowDragging: false,
            allowDrawingArrows: false,
            animationDurationInMs: 150,
            squareStyles: move ? { [move.from]: highlight, [move.to]: highlight } : {},
            lightSquareStyle: { backgroundColor: 'var(--square-light)' },
            darkSquareStyle: { backgroundColor: 'var(--square-dark)' },
            alphaNotationStyle: { fontSize: 10, position: 'absolute', bottom: 0, right: 2, userSelect: 'none' },
            numericNotationStyle: { fontSize: 10, position: 'absolute', top: 0, left: 2, userSelect: 'none' },
            lightSquareNotationStyle: { color: 'var(--square-dark)' },
            darkSquareNotationStyle: { color: 'var(--square-light)' },
          }}
        />
      </div>
      <PlayerBar player={player(bottom)} colour={bottom} clock={clockAt(record, game, bottom, ply)} />
      <ReviewPanel review={review} fen={game.fens[ply]!} ply={ply} move={labels[ply - 1] ?? null} accuracy={accuracy} />
      <MoveList game={game} labels={labels} ply={ply} onSelect={go} />
      <nav className="controls" aria-label="Moves">
        <button aria-label="First position" disabled={ply === 0} onClick={() => go(0)}><Icon name="first" /></button>
        <button aria-label="Previous move" disabled={ply === 0} onClick={() => go(ply - 1)}><Icon name="prev" /></button>
        <button aria-label="Next move" disabled={ply === last} onClick={() => go(ply + 1)}><Icon name="next" /></button>
        <button aria-label="Last position" disabled={ply === last} onClick={() => go(last)}><Icon name="last" /></button>
      </nav>
    </main>
  )
}

function PlayerBar({ player, colour, clock }: { player: PlayerInfo; colour: Colour; clock: string }) {
  return (
    <div className="player">
      <span className={`disc ${colour}`} role="img" aria-label={colour === 'w' ? 'White' : 'Black'} />
      <span className="ellipsis">{player.name}</span>
      {player.rating && <span className="dim">{player.rating}</span>}
      {clock && <span className="clock">{clock}</span>}
    </div>
  )
}

function MoveList({ game, labels, ply, onSelect }: {
  game: ParsedGame
  labels: (MoveReview | null)[]
  ply: number
  onSelect: (ply: number) => void
}) {
  const box = useRef<HTMLOListElement>(null)
  const rows = useMemo(
    () => Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, i) => [i * 2 + 1, i * 2 + 2]),
    [game],
  )

  useEffect(() => {
    // Scroll only the list: scrollIntoView would also move the page.
    const list = box.current
    const item = list?.querySelector<HTMLElement>('[aria-current]')
    if (!list) return
    list.scrollTop = item ? item.offsetTop - list.clientHeight / 2 + item.offsetHeight / 2 : 0
  }, [ply])

  return (
    <ol className="moves" ref={box}>
      {rows.map((plies, i) => (
        <li key={i}>
          <span className="dim">{i + 1}.</span>
          {plies.map((p) => {
            const move = game.moves[p - 1]
            const label = labels[p - 1]?.label
            return move ? (
              <button key={p} aria-current={p === ply ? 'step' : undefined} onClick={() => onSelect(p)}>
                {move.san}
                {label && <span className={`dot ${label}`} role="img" aria-label={LABEL_NAME[label]} />}
              </button>
            ) : <span key={p} />
          })}
        </li>
      ))}
    </ol>
  )
}

/** The time a player had left at a position: their last clock tag, or the starting time. */
function clockAt(record: GameRecord, game: ParsedGame, colour: Colour, ply: number): string {
  for (let i = ply - 1; i >= 0; i--) {
    const clock = game.clocks[i]
    if (game.moves[i]!.color === colour && clock != null) return formatClock(clock)
  }
  const start = /^(\d+)(?:\+\d+)?$/.exec(record.timeControl)?.[1]
  return start && game.clocks.some((c) => c != null) ? formatClock(Number(start)) : ''
}

function formatClock(seconds: number): string {
  if (seconds < 20) return `0:${seconds.toFixed(1).padStart(4, '0')}`
  const s = Math.floor(seconds)
  const mmss = `${Math.floor((s % 3600) / 60)}:${String(s % 60).padStart(2, '0')}`
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mmss.padStart(5, '0')}` : mmss
}
