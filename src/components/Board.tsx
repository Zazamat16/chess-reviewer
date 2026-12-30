import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { Chessboard, defaultArrowOptions, defaultPieces } from 'react-chessboard'
import type { Label } from '../labels/classify'
import type { Colour } from '../lib/types'
import { BoardBadge } from './Badge'

const ARROWS = { ...defaultArrowOptions, opacity: 0.85 }
const DOT = 'radial-gradient(circle, rgb(20 90 50 / 60%) 17%, transparent 19%)'
const RING = 'radial-gradient(circle, transparent 56%, rgb(20 90 50 / 60%) 58%)'

/** How long the library gets to report a drop before the board acts on its own. */
const DROP_WAIT_MS = 60

type Step = { from: string; to: string }

export function Board({ fen, bottom, move, label, arrow, onMove }: {
  fen: string
  bottom: Colour
  /** The move that led here, highlighted. */
  move?: Step | undefined
  label?: Label | undefined
  arrow?: Step | undefined
  /** Lets the side to move play one move, by tapping or dragging. Gets it in UCI form. */
  onMove?: ((lan: string) => void) | undefined
}) {
  const [picked, setPicked] = useState<{ fen: string; square: string } | null>(null)
  const [promoting, setPromoting] = useState<{ fen: string; from: string; to: string } | null>(null)
  const live = Boolean(onMove)
  const legal = useMemo<Move[]>(() => (live ? new Chess(fen).moves({ verbose: true }) : []), [fen, live])
  // A choice made in another position no longer counts.
  const from = onMove && picked?.fen === fen ? picked.square : null
  const promotion = onMove && promoting?.fen === fen ? promoting : null

  const play = (source: string, target: string): boolean => {
    const options = legal.filter((m) => m.from === source && m.to === target)
    if (!options[0]) return false
    setPicked(null)
    if (options.length > 1) {
      setPromoting({ fen, from: source, to: target })
      return false
    }
    onMove?.(options[0].lan)
    return true
  }
  const tap = (square: string) => {
    if (!onMove || promotion) return
    if (from && play(from, square)) return
    setPicked(square !== from && legal.some((m) => m.from === square) ? { fen, square } : null)
  }

  /**
   * On a busy phone the library can be a few frames behind the finger, and then loses the drop or
   * reports the wrong square. So the board notes itself where the finger went down and up.
   */
  const drag = useRef<{ fen: string; from: string | null; to: string | null; handled: boolean } | null>(null)
  const latest = useRef({ fen, play })
  latest.current = { fen, play }
  const watch = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!live || promotion || !e.isPrimary) return
    const board = e.currentTarget
    const now = { fen, from: squareAt(board, e, bottom), to: null as string | null, handled: false }
    drag.current = now
    const finish = (up: PointerEvent) => {
      window.removeEventListener('pointerup', finish, true)
      window.removeEventListener('pointercancel', finish, true)
      if (up.type === 'pointercancel') return
      now.to = squareAt(board, up, bottom)
      setTimeout(() => {
        const { fen: current, play: act } = latest.current
        if (!now.handled && now.from && now.to && now.from !== now.to && current === now.fen) act(now.from, now.to)
      }, DROP_WAIT_MS)
    }
    window.addEventListener('pointerup', finish, true)
    window.addEventListener('pointercancel', finish, true)
  }
  const drop = (source: string, target: string | null): boolean => {
    const own = drag.current
    if (own) own.handled = true
    const to = own?.from === source && own.to ? own.to : target
    return Boolean(to && play(source, to))
  }

  const styles: Record<string, CSSProperties> = {}
  if (move) {
    const backgroundColor = label ? `color-mix(in srgb, var(--b-${label}) 55%, transparent)` : 'var(--last-move)'
    styles[move.from] = { backgroundColor }
    styles[move.to] = { backgroundColor }
  }
  if (from) {
    styles[from] = { backgroundColor: 'rgb(42 168 102 / 55%)' }
    for (const m of legal.filter((l) => l.from === from))
      styles[m.to] = { ...styles[m.to], backgroundImage: m.captured ? RING : DOT }
  }

  return (
    <div className={live ? 'board live' : 'board'} data-testid="board" data-fen={fen} data-bottom={bottom} onPointerDownCapture={watch}>
      <Chessboard
        options={{
          id: 'game',
          position: fen,
          boardOrientation: bottom === 'w' ? 'white' : 'black',
          allowDragging: live,
          allowDragOffBoard: false,
          dragActivationDistance: 6,
          canDragPiece: ({ square }) => legal.some((m) => m.from === square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => drop(sourceSquare, targetSquare),
          onSquareClick: ({ square }) => tap(square),
          allowDrawingArrows: false,
          animationDurationInMs: 150,
          arrows: arrow ? [{ startSquare: arrow.from, endSquare: arrow.to, color: '#2aa866' }] : [],
          arrowOptions: ARROWS,
          squareStyles: styles,
          lightSquareStyle: { backgroundColor: 'var(--square-light)' },
          darkSquareStyle: { backgroundColor: 'var(--square-dark)' },
          alphaNotationStyle: { fontSize: 10, position: 'absolute', bottom: 0, right: 2, userSelect: 'none' },
          numericNotationStyle: { fontSize: 10, position: 'absolute', top: 0, left: 2, userSelect: 'none' },
          lightSquareNotationStyle: { color: 'var(--square-dark)' },
          darkSquareNotationStyle: { color: 'var(--square-light)' },
        }}
      />
      {label && move && <BoardBadge key={fen} label={label} square={move.to} bottom={bottom} />}
      {promotion && (
        <Promotion
          colour={new Chess(fen).get(promotion.from as Square)!.color}
          onPick={(piece) => { setPromoting(null); onMove?.(promotion.from + promotion.to + piece) }}
          onCancel={() => setPromoting(null)}
        />
      )}
    </div>
  )
}

function squareAt(board: HTMLElement, at: { clientX: number; clientY: number }, bottom: Colour): string | null {
  const r = board.getBoundingClientRect()
  const column = Math.floor(((at.clientX - r.left) / r.width) * 8)
  const row = Math.floor(((at.clientY - r.top) / r.height) * 8)
  if (column < 0 || column > 7 || row < 0 || row > 7) return null
  return bottom === 'w' ? `${'abcdefgh'[column]}${8 - row}` : `${'hgfedcba'[column]}${row + 1}`
}

const CHOICES: [PieceSymbol, string][] = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']]

function Promotion({ colour, onPick, onCancel }: { colour: Colour; onPick: (p: PieceSymbol) => void; onCancel: () => void }) {
  return (
    <div className="promotion" role="dialog" aria-label="Promote to" onClick={onCancel}>
      <div>
        {CHOICES.map(([piece, name]) => {
          const Piece = defaultPieces[`${colour}${piece.toUpperCase()}`]!
          return <button key={piece} aria-label={name} onClick={(e) => { e.stopPropagation(); onPick(piece) }}><Piece /></button>
        })}
      </div>
    </div>
  )
}
