import { ENGINE_ID, LEVELS } from '../config/engine'
import { doneCount, isComplete } from '../engine/review'
import type { PositionEval, ReviewRecord } from '../engine/types'
import { formatScore, toWhite } from '../engine/uci'
import type { MoveReview } from '../labels/classify'
import { LABEL_NAME } from '../labels/names'
import type { useReview } from '../engine/useReview'
import { useServices } from '../services'

const TERMINAL = { checkmate: 'Checkmate', stalemate: 'Stalemate', draw: 'Draw' } as const

export function ReviewPanel({ review, fen, ply, move, accuracy }: {
  review: ReturnType<typeof useReview>
  fen: string
  ply: number
  /** Label of the move that led to this position. */
  move: MoveReview | null
  accuracy: { w: number | null; b: number | null }
}) {
  const { level } = useServices().settings
  const { record, loaded, running, error, start, cancel } = review
  if (!loaded) return <div className="review" />

  const evaluation = record?.positions[ply] ?? null
  const go = () => void start(level)

  return (
    <div className="review">
      {running && record ? (
        <Progress record={record} onCancel={cancel} />
      ) : running ? (
        <div className="review-row"><span className="dim" role="status">Starting the engine…</span><button onClick={cancel}>Cancel</button></div>
      ) : (
        <Idle record={record} level={level} onStart={go} evaluation={evaluation} fen={fen} move={move} accuracy={accuracy} />
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function Progress({ record, onCancel }: { record: ReviewRecord; onCancel: () => void }) {
  const done = doneCount(record)
  const total = record.positions.length
  const seconds = Math.ceil(((total - done) * LEVELS[record.level].movetimeMs) / 1000)
  return (
    <div className="review-row">
      <div className="grow" role="status">
        <span>Analysing {done} of {total}</span>
        <span className="dim"> · about {seconds} s left</span>
        <progress max={total} value={done} aria-label="Review progress" />
      </div>
      <button onClick={onCancel}>Cancel</button>
    </div>
  )
}

function Idle(props: {
  record: ReviewRecord | null
  level: ReviewRecord['level']
  evaluation: PositionEval | null
  fen: string
  move: MoveReview | null
  accuracy: { w: number | null; b: number | null }
  onStart: () => void
}) {
  const { record, level, evaluation, fen, move, accuracy, onStart } = props
  const current = record?.engine === ENGINE_ID && record.level === level
  if (record && isComplete(record))
    return (
      <div className="review-row">
        <div className="grow">
          {move ? <MoveSummary move={move} /> : <AccuracySummary {...accuracy} />}
          <Evaluation evaluation={evaluation} fen={fen} />
        </div>
        {!current && <button onClick={onStart}>Redo as {LEVELS[level].label}</button>}
      </div>
    )
  const resuming = record && current && doneCount(record) > 0
  return (
    <button className="primary wide-flat" onClick={onStart}>
      {resuming ? `Continue review (${doneCount(record)} of ${record.positions.length})` : 'Review game'}
    </button>
  )
}

const percent = (win: number) => `${Math.round(win * 100)}%`

function MoveSummary({ move }: { move: MoveReview }) {
  return (
    <div data-testid="move-label">
      <strong className={`tag ${move.label}`}>{LABEL_NAME[move.label]}</strong>
      <span className="dim">
        {/* With no loss, a small difference is only noise between two searches. */}
        {' '}· win chance {move.loss > 0 && `${percent(move.winBefore)} → `}{percent(move.winAfter)}
      </span>
    </div>
  )
}

function AccuracySummary({ w, b }: { w: number | null; b: number | null }) {
  if (w === null || b === null) return null
  return (
    <div data-testid="accuracy">
      <strong>White {w.toFixed(0)}% · Black {b.toFixed(0)}%</strong>
      <span className="dim"> accuracy (estimate)</span>
    </div>
  )
}

function Evaluation({ evaluation, fen }: { evaluation: PositionEval | null; fen: string }) {
  if (!evaluation) return null
  if (evaluation.terminal) return <div data-testid="evaluation">{TERMINAL[evaluation.terminal]}</div>
  const best = evaluation.lines[0]
  if (!best) return null
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w'
  return (
    <div data-testid="evaluation">
      <strong>{formatScore(toWhite(best.score, turn))}</strong>
      <span className="dim"> for White · depth {best.depth}</span>
    </div>
  )
}
