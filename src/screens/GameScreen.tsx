import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Chessboard, defaultArrowOptions } from 'react-chessboard'
import { BoardBadge } from '../components/Badge'
import { EvalBar, type BarValue } from '../components/EvalBar'
import { EvalGraph } from '../components/EvalGraph'
import { Icon } from '../components/Icon'
import { MoveStrip } from '../components/MoveStrip'
import { LinePanel, MovePanel, ReviewPanel } from '../components/ReviewPanel'
import { Summary } from '../components/Summary'
import { moveNumber } from '../components/text'
import { isComplete } from '../engine/review'
import type { PositionEval, Score, Terminal } from '../engine/types'
import { toWhite } from '../engine/uci'
import { useReview } from '../engine/useReview'
import { playerAccuracy, reviewMoves } from '../labels/classify'
import { winChance } from '../labels/winChance'
import { messageOf } from '../lib/errors'
import { formatTimeControl, myColour } from '../lib/gameRecord'
import { parsePgn, type ParsedGame } from '../lib/pgn'
import type { Colour, GameRecord, PlayerInfo } from '../lib/types'
import { explain } from '../review/explain'
import { isBad, linesFor, scoreAt, type Variation } from '../review/lines'
import { whiteWinChances } from '../review/summary'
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
  // Wait for the whole game: labelling again after every position would slow the engine down.
  const done = review.record && isComplete(review.record) ? review.record : null
  const labels = useMemo(() => (done ? reviewMoves(game, done.positions) : []), [game, done])
  const accuracy = useMemo(
    () => ({ w: playerAccuracy(game, labels, 'w'), b: playerAccuracy(game, labels, 'b') }),
    [game, labels],
  )
  const chances = useMemo(() => (done ? whiteWinChances(game, done.positions) : []), [game, done])
  const [ply, setPly] = useState(0)
  const [bottom, setBottom] = useState<Colour>(myColour(record, settings.username) ?? 'w')
  const [variation, setVariation] = useState<{ line: Variation; step: number } | null>(null)
  const [showSummary, setShowSummary] = useState(false)

  const last = variation ? variation.line.moves.length : game.moves.length
  const at = variation ? variation.step : ply
  const clamp = (n: number) => Math.max(0, Math.min(last, n))
  const go = (to: number) =>
    variation ? setVariation({ ...variation, step: clamp(to) }) : setPly(clamp(to))
  const open = (to: number) => {
    setVariation(null)
    setPly(to)
    setShowSummary(false)
  }

  // Show the summary when a review finishes while the game is open.
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !review.running && done) {
      setVariation(null)
      setShowSummary(true)
    }
    wasRunning.current = review.running
  }, [review.running, done])

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (showSummary) return
    if (e.key === 'ArrowLeft') go(at - 1)
    if (e.key === 'ArrowRight') go(at + 1)
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  const label = labels[ply - 1] ?? null
  const lines = useMemo(() => (done && isBad(label) ? linesFor(game, done.positions, ply) : null), [done, game, label, ply])
  const reason = useMemo(() => (done && label ? explain(game, done.positions, ply, label) : null), [done, game, label, ply])

  const graph = (
    <EvalGraph
      values={chances} labels={labels} ply={ply} onSelect={open}
      describe={ply ? `${moveNumber(ply)}${game.moves[ply - 1]!.san}` : 'Start'}
    />
  )
  const title = (
    <div className="title">
      <h1 className="ellipsis">{record.opening || 'Game'}</h1>
      <p className="dim ellipsis">
        {[record.score.replaceAll('1/2', '½').replace('-', '–'), record.ending, formatTimeControl(record.timeControl)]
          .filter(Boolean).join(' · ')}
      </p>
    </div>
  )

  if (showSummary && done)
    return (
      <main className="game-screen">
        <header className="bar">
          <button className="round" aria-label="Back to the board" onClick={() => setShowSummary(false)}><Icon name="back" /></button>
          {title}
          <span className="round" />
        </header>
        <Summary
          record={record} game={game} labels={labels} accuracy={accuracy} review={done} graph={graph} onOpen={open}
          onRedo={() => { setShowSummary(false); void review.start(settings.level) }}
        />
        <div className="footer"><button className="primary wide-flat" onClick={() => setShowSummary(false)}>Go through the moves</button></div>
      </main>
    )

  const fen = variation ? variation.line.fens[variation.step]! : game.fens[ply]!
  const move = variation ? variation.line.moves[variation.step - 1] : game.moves[ply - 1]
  const top: Colour = bottom === 'w' ? 'b' : 'w'
  const player = (c: Colour) => (c === 'w' ? record.white : record.black)
  const highlight = {
    backgroundColor: label && !variation ? `color-mix(in srgb, var(--b-${label.label}) 55%, transparent)` : 'var(--last-move)',
  }
  // On the game itself the arrow shows what to play instead. At the start of a line it shows its first move.
  const hint = variation ? (variation.step === 0 ? variation.line.moves[0] : undefined) : lines?.better?.moves[0]

  return (
    <main className="game-screen">
      <header className="bar">
        <BackButton />
        {title}
        {done && <button className="round" aria-label="Summary" onClick={() => setShowSummary(true)}><Icon name="summary" /></button>}
        <button className="round" aria-label="Flip board" onClick={() => setBottom(top)}><Icon name="flip" /></button>
      </header>
      <EvalBar value={variation ? lineValue(variation.line, variation.step) : gameValue(review.record?.positions[ply], fen)} />
      <PlayerBar player={player(top)} colour={top} clock={clockAt(record, game, top, ply)} />
      <div className="board" data-testid="board" data-fen={fen} data-bottom={bottom}>
        <Chessboard
          options={{
            id: 'game',
            position: fen,
            boardOrientation: bottom === 'w' ? 'white' : 'black',
            allowDragging: false,
            allowDrawingArrows: false,
            animationDurationInMs: 150,
            arrows: hint ? [{ startSquare: hint.from, endSquare: hint.to, color: '#2aa866' }] : [],
            arrowOptions: ARROWS,
            squareStyles: move ? { [move.from]: highlight, [move.to]: highlight } : {},
            lightSquareStyle: { backgroundColor: 'var(--square-light)' },
            darkSquareStyle: { backgroundColor: 'var(--square-dark)' },
            alphaNotationStyle: { fontSize: 10, position: 'absolute', bottom: 0, right: 2, userSelect: 'none' },
            numericNotationStyle: { fontSize: 10, position: 'absolute', top: 0, left: 2, userSelect: 'none' },
            lightSquareNotationStyle: { color: 'var(--square-dark)' },
            darkSquareNotationStyle: { color: 'var(--square-light)' },
          }}
        />
        {label && move && !variation && <BoardBadge key={ply} label={label.label} square={move.to} bottom={bottom} />}
      </div>
      <PlayerBar player={player(bottom)} colour={bottom} clock={clockAt(record, game, bottom, ply)} />
      <ReviewPanel review={review} complete={done !== null}>
        {variation ? (
          <LinePanel line={variation.line} played={game.moves[ply - 1]!.san} onClose={() => setVariation(null)} />
        ) : label ? (
          <MovePanel move={label} reason={reason} lines={lines} onLine={(line) => setVariation({ line, step: 1 })} />
        ) : (
          <div className="review-row">
            <div className="grow" data-testid="accuracy">
              <strong>White {accuracy.w?.toFixed(0) ?? '–'}% · Black {accuracy.b?.toFixed(0) ?? '–'}%</strong>
              <span className="dim change">accuracy (estimate)</span>
            </div>
            <button className="small" onClick={() => setShowSummary(true)}>See summary</button>
          </div>
        )}
      </ReviewPanel>
      {done && <div className="board-graph">{graph}</div>}
      {variation ? (
        <MoveStrip key="line" className="line" moves={variation.line.moves} offset={variation.line.basePly} step={variation.step} onSelect={go} />
      ) : (
        <MoveStrip key="game" moves={game.moves} labels={labels.map((r) => r?.label)} step={ply} onSelect={go} />
      )}
      <nav className="controls" aria-label="Moves">
        <button aria-label="First position" disabled={at === 0} onClick={() => go(0)}><Icon name="first" /></button>
        <button aria-label="Previous move" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="prev" /></button>
        <button aria-label="Next move" disabled={at === last} onClick={() => go(at + 1)}><Icon name="next" /></button>
        <button aria-label="Last position" disabled={at === last} onClick={() => go(last)}><Icon name="last" /></button>
      </nav>
    </main>
  )
}

const ARROWS = { ...defaultArrowOptions, opacity: 0.85 }

function finished(terminal: Terminal, turn: Colour): BarValue {
  if (terminal !== 'checkmate') return { white: 0.5, score: null, text: terminal === 'stalemate' ? 'Stalemate' : 'Draw' }
  return { white: turn === 'w' ? 0 : 1, score: null, text: 'Checkmate' }
}

function barValue(score: Score, turn: Colour): BarValue {
  const white = toWhite(score, turn)
  return { white: winChance(white), score: white }
}

const turnOf = (fen: string): Colour => (fen.split(' ')[1] === 'b' ? 'b' : 'w')

function gameValue(position: PositionEval | null | undefined, fen: string): BarValue | null {
  if (position?.terminal) return finished(position.terminal, turnOf(fen))
  const best = position?.lines[0]
  return best ? barValue(best.score, turnOf(fen)) : null
}

/** A line keeps the score of its first position, because the engine expects both sides to follow it. */
function lineValue(line: Variation, step: number): BarValue {
  const fen = line.fens[step]!
  if (line.moves[step - 1]?.san.endsWith('#')) return finished('checkmate', turnOf(fen))
  return barValue(scoreAt(line.score, step), turnOf(fen))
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
