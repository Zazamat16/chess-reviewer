import type { ReactNode } from 'react'
import { ENGINE_ID, LEVELS } from '../config/engine'
import type { ReviewRecord } from '../engine/types'
import type { Label, MoveReview } from '../labels/classify'
import { LABEL_NAME } from '../labels/names'
import type { ParsedGame } from '../lib/pgn'
import type { GameRecord } from '../lib/types'
import { countLabels, keyMoments } from '../review/summary'
import { useServices } from '../services'
import { Badge } from './Badge'
import { moveNumber, winChange } from './text'

const ORDER: Label[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder']

export function Summary({ record, game, labels, accuracy, review, graph, onOpen, onRedo }: {
  record: GameRecord
  game: ParsedGame
  labels: (MoveReview | null)[]
  accuracy: { w: number | null; b: number | null }
  review: ReviewRecord
  graph: ReactNode
  onOpen: (ply: number) => void
  onRedo: () => void
}) {
  const { level } = useServices().settings
  const counts = countLabels(game, labels)
  const moments = keyMoments(labels)
  const depths = review.positions.flatMap((p) => (p?.lines[0] ? [p.lines[0].depth] : [])).sort((a, b) => a - b)
  const current = review.engine === ENGINE_ID && review.level === level
  const percent = (v: number | null) => (v === null ? '–' : `${v.toFixed(0)}%`)

  return (
    <div className="summary" data-testid="summary">
      <section>
        <h2>Evaluation</h2>
        {graph}
      </section>

      <table>
        <thead>
          <tr>
            <th scope="col"><span className="sr">Label</span></th>
            <th scope="col"><span className="name"><span className="disc w" /><span className="ellipsis">{record.white.name}</span></span></th>
            <th scope="col"><span className="name"><span className="disc b" /><span className="ellipsis">{record.black.name}</span></span></th>
          </tr>
        </thead>
        <tbody>
          <tr className="accuracy" data-testid="accuracy">
            <th scope="row">Accuracy <span className="dim">(estimate)</span></th>
            <td>{percent(accuracy.w)}</td>
            <td>{percent(accuracy.b)}</td>
          </tr>
          {ORDER.map((label) => (
            <tr key={label} data-label={label}>
              <th scope="row"><Badge label={label} decorative />{LABEL_NAME[label]}</th>
              {(['w', 'b'] as const).map((c) => (
                <td key={c} className={counts[c][label] ? '' : 'dim'}>{counts[c][label] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <section>
        <h2>Moments that mattered most</h2>
        {moments.length === 0 && <p className="dim">No move changed the win chance by more than 5 points.</p>}
        <ul className="moments">
          {moments.map((ply) => {
            const move = game.moves[ply - 1]!
            const r = labels[ply - 1]!
            return (
              <li key={ply}>
                <button onClick={() => onOpen(ply)}>
                  <Badge label={r.label} />
                  <span className="grow">
                    <strong>{moveNumber(ply)}{move.san}</strong>
                    <span className="dim ellipsis">{(move.color === 'w' ? record.white : record.black).name}</span>
                  </span>
                  <span className="dim">{winChange(r)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <p className="hint">
        {LEVELS[review.level].label} review{depths.length > 0 && ` · typical depth ${depths[depths.length >> 1]}`}. Percentages are win
        chances for the player who moved.
      </p>
      {!current && <button className="wide-flat" onClick={onRedo}>Redo as {LEVELS[level].label}</button>}
    </div>
  )
}
