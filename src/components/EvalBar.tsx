import type { Score } from '../engine/types'
import { formatScore } from '../engine/uci'

export interface BarValue {
  /** White's win chance, 0 to 1. */
  white: number
  /** From White's side. Null when the game is over. */
  score: Score | null
  text?: string
}

/** White fills from the left. + means White is better, − means Black is. */
export function EvalBar({ value }: { value: BarValue | null }) {
  const text = value ? value.text ?? (value.score ? formatScore(value.score) : '') : ''
  const whiteAhead = !value || value.white >= 0.5
  return (
    <div className={`eval ${value ? '' : 'empty'}`} data-testid="evaluation" role="img"
      aria-label={value ? `Evaluation ${text}` : 'No evaluation yet'}>
      <div className="eval-white" style={{ width: `${(value?.white ?? 0.5) * 100}%` }} />
      <span className={whiteAhead ? 'eval-text on-white' : 'eval-text on-black'}>{text}</span>
    </div>
  )
}
