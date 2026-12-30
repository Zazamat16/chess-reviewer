import type { Level } from '../config/engine'

/**
 * A UCI score, always from the point of view of the side to move in that position.
 * `mate: 3` means the side to move mates in 3, `mate: -3` that it is mated in 3.
 */
export type Score = { cp: number } | { mate: number }

export interface Line {
  score: Score
  depth: number
  /** Moves in UCI form, e.g. e2e4 or e7e8q. */
  pv: string[]
}

export type Terminal = 'checkmate' | 'stalemate' | 'draw'

export interface PositionEval {
  /** Best line first. Empty when the game is over in this position. */
  lines: Line[]
  /** Set when the game ended here and the engine was not asked. */
  terminal: Terminal | null
}

export interface ReviewRecord {
  gameId: string
  engine: string
  level: Level
  /** One entry per position, index 0 being the start. null means not analysed yet. */
  positions: (PositionEval | null)[]
  updatedAt: number
}
