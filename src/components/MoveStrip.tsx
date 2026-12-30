import { useEffect, useRef } from 'react'
import type { Move } from 'chess.js'
import type { Label } from '../labels/classify'
import { Badge } from './Badge'

/** One scrolling row of moves. `offset` is the ply the first move is played from. */
export function MoveStrip({ moves, labels, offset = 0, step, onSelect, className = '' }: {
  moves: Move[]
  labels?: (Label | undefined)[]
  offset?: number
  /** 0 is the position before the first move. */
  step: number
  onSelect: (step: number) => void
  className?: string
}) {
  const box = useRef<HTMLOListElement>(null)

  useEffect(() => {
    // Scroll only the strip: scrollIntoView would also move the page.
    const strip = box.current
    const item = strip?.querySelector<HTMLElement>('[aria-current]')
    if (strip) strip.scrollLeft = item ? item.offsetLeft - strip.clientWidth / 2 + item.offsetWidth / 2 : 0
  }, [step, moves])

  return (
    <ol className={`moves ${className}`} ref={box}>
      {moves.map((move, i) => {
        const ply = offset + i
        const white = ply % 2 === 0
        const label = labels?.[i]
        return (
          <li key={i}>
            {(white || i === 0) && <span className="dim">{Math.floor(ply / 2) + 1}{white ? '.' : '…'}</span>}
            <button aria-current={i + 1 === step ? 'step' : undefined} onClick={() => onSelect(i + 1)}>
              {move.san}{label && <Badge label={label} />}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
