import type { Label } from '../labels/classify'
import { LABEL_NAME } from '../labels/names'

// Drawn for this app from standard chess notation (!!, !, ?!, ?, ??) and plain shapes.
const bang = (x: number) => `M${x} 6.5v7M${x} 17.4v.1`
const query = (x: number) => `M${x - 2.4} 9a2.4 2.4 0 1 1 3.7 2c-.9.6-1.3 1.2-1.3 2.4M${x} 17.4v.1`
const GLYPH: Record<Label, string> = {
  brilliant: bang(9) + bang(15),
  great: bang(12),
  best: 'M12 6.6l1.7 3.5 3.8.5-2.8 2.7.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.7 3.8-.5z',
  excellent: 'M5.8 12.6l2.8 2.9 5.6-6.6M12 15.5l5.9-6.6',
  good: 'M7.3 12.5l3.2 3.2 6.2-7',
  book: 'M12 8.4c-1.6-1.2-3.4-1.4-5.4-1.2v8.6c2-.2 3.8 0 5.4 1.2 1.6-1.2 3.4-1.4 5.4-1.2V7.200c-2-.2-3.8 0-5.4 1.200zM12 8.400v8.6',
  forced: 'M7 12h9.500M13 8.300l3.7 3.7-3.7 3.7',
  inaccuracy: query(8.6) + bang(15.6),
  mistake: query(12),
  miss: 'M8.2 8.200l7.6 7.600M15.8 8.200l-7.6 7.6',
  blunder: query(8.2) + query(15.6),
}

export function Badge({ label, decorative = false }: { label: Label; decorative?: boolean }) {
  return (
    <svg
      className={`badge ${label}`} viewBox="0 0 24 24"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': LABEL_NAME[label] })}
    >
      <circle cx="12" cy="12" r="12" />
      <path d={GLYPH[label]} fill={label === 'best' ? 'currentColor' : 'none'} />
    </svg>
  )
}

/** The label of the last move, on the corner of the square it went to. */
export function BoardBadge({ label, square, bottom }: { label: Label; square: string; bottom: 'w' | 'b' }) {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  const column = bottom === 'w' ? file : 7 - file
  const row = bottom === 'w' ? 7 - rank : rank
  // Centred on the square's top right corner, but kept inside the board at its edges.
  const inside = (n: number) => Math.min(94.5, Math.max(5.5, n))
  return (
    <span
      key={square} className="board-badge" data-testid="board-badge" data-square={square}
      style={{ left: `${inside((column + 0.95) * 12.5)}%`, top: `${inside((row + 0.05) * 12.5)}%` }}
    >
      <Badge label={label} />
    </span>
  )
}
