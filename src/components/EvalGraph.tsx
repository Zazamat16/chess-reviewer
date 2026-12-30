import { useId, useRef, type PointerEvent } from 'react'
import type { MoveReview } from '../labels/classify'

const MARKED = new Set(['brilliant', 'miss', 'blunder'])

/** White's win chance through the game. Tap or drag to go to a move. */
export function EvalGraph({ values, labels, ply, onSelect, describe }: {
  values: (number | null)[]
  labels: (MoveReview | null)[]
  ply: number
  onSelect: (ply: number) => void
  describe: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const clip = useId()
  const last = Math.max(1, values.length - 1)
  const x = (i: number) => (i / last) * 100
  // A little room at the top and bottom, so markers are not cut in half.
  const y = (v: number) => 12 + (1 - v) * 76
  const points = values.flatMap((v, i) => (v === null ? [] : [`${x(i)} ${y(v)}`]))

  const pick = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    onSelect(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))))
  }

  return (
    <div
      ref={box} className="graph" data-testid="graph" role="slider" tabIndex={0}
      aria-label="Evaluation graph" aria-valuemin={0} aria-valuemax={last} aria-valuenow={ply} aria-valuetext={describe}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e) }}
      onPointerMove={(e) => { if (e.buttons || e.currentTarget.hasPointerCapture(e.pointerId)) pick(e) }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><clipPath id={clip}><rect width="100" height="100" /></clipPath></defs>
        {points.length > 1 && (
          <g clipPath={`url(#${clip})`}>
            <path className="graph-white" d={`M0 100L${points.join('L')}L100 100Z`} />
            <path className="graph-line" d={`M${points.join('L')}`} />
          </g>
        )}
        <path className="graph-middle" d="M0 50H100" />
        <path className="graph-now" d={`M${x(ply)} 0V100`} />
      </svg>
      {labels.map((r, i) => {
        const v = values[i + 1]
        return r && v != null && MARKED.has(r.label)
          ? <i key={i} className={`graph-dot ${r.label}`} style={{ left: `${x(i + 1)}%`, top: `${y(v)}%` }} />
          : null
      })}
    </div>
  )
}
