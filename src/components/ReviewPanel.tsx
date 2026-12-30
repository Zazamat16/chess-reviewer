import type { ReactNode } from 'react'
import { ENGINE_ID, LEVELS } from '../config/engine'
import { doneCount } from '../engine/review'
import type { ReviewRecord } from '../engine/types'
import type { useReview } from '../engine/useReview'
import type { MoveReview } from '../labels/classify'
import { LABEL_NAME } from '../labels/names'
import type { MoveLines, Variation } from '../review/lines'
import { useServices } from '../services'
import { Badge } from './Badge'
import { moveNumber, winChange } from './text'

/** The area under the board: running a review, or what is known about the current move. */
export function ReviewPanel({ review, complete, children }: {
  review: ReturnType<typeof useReview>
  complete: boolean
  /** Shown once the whole game is analysed. */
  children: ReactNode
}) {
  const { level } = useServices().settings
  const { record, loaded, running, error, start, cancel } = review
  return (
    <div className="review">
      {!loaded ? null : running ? (
        record ? <Progress record={record} onCancel={cancel} /> : (
          <div className="review-row"><span className="dim grow" role="status">Starting the engine…</span><button onClick={cancel}>Cancel</button></div>
        )
      ) : complete ? children : (
        <button className="primary wide-flat" onClick={() => void start(level)}>
          {record && record.engine === ENGINE_ID && record.level === level && doneCount(record) > 0
            ? `Continue review (${doneCount(record)} of ${record.positions.length})`
            : 'Review game'}
        </button>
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

export function MovePanel({ move, reason, lines, onLine, onRetry }: {
  move: MoveReview
  reason: string | null
  /** Null for moves that were fine. */
  lines: MoveLines | null
  onLine: (line: Variation) => void
  /** Only for my own mistakes. */
  onRetry?: (() => void) | undefined
}) {
  return (
    <>
      <div className="review-row">
        <Badge label={move.label} decorative />
        <div className="grow" data-testid="move-label">
          <strong className={`tag ${move.label}`}>{LABEL_NAME[move.label]}</strong>
          <span className="dim change"> {winChange(move)}</span>
        </div>
        {onRetry && <button className="small" onClick={onRetry}>Retry</button>}
        {lines?.punish && <button className="small" onClick={() => onLine(lines.punish!)}>Punishment</button>}
        {lines?.better && <button className="small better" onClick={() => onLine(lines.better!)}>Better</button>}
      </div>
      {(reason || lines) && (
        <p className="reason" data-testid="reason">
          {reason ?? 'No simple reason found. Play through the lines to compare them.'}
        </p>
      )}
    </>
  )
}

export function LinePanel({ line, played, onClose }: { line: Variation; played: string; onClose: () => void }) {
  const better = line.kind === 'better'
  return (
    <>
      <div className="review-row">
        <strong className="grow" data-testid="line-title">{better ? 'Better line' : 'Punishment'}</strong>
        <button className="small" onClick={onClose}>Back to game</button>
      </div>
      <p className="reason dim">
        {better
          ? `Instead of ${moveNumber(line.basePly + 1)}${played}. Use the arrows to step through.`
          : `After ${moveNumber(line.basePly)}${played}. Use the arrows to step through.`}
      </p>
    </>
  )
}
