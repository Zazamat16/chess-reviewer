import type { PositionEval } from '../engine/types'
import type { Label } from '../labels/classify'
import type { Colour } from '../lib/types'
import type { ReasonType } from '../review/explain'

export type Phase = 'opening' | 'middlegame' | 'endgame'

export interface MoveDigest {
  label: Label
  loss: number
  phase: Phase
  /** Seconds left when the turn began, null when the PGN has no clock. */
  left: number | null
  /** Only for mistakes. Null when no type could be detected. */
  type: ReasonType | null
}

/** What training and patterns need from a finished review. Derived, so it can always be rebuilt. */
export interface Digest {
  gameId: string
  /** `updatedAt` of the review it was made from. */
  reviewedAt: number
  /** Changes when thresholds or rules change. */
  rules: string
  /** One per move; index 0 is White's first. */
  moves: MoveDigest[]
}

export interface Puzzle {
  /** `<gameId>#<ply>` */
  id: string
  gameId: string
  /** The mistake is move number `ply` of the game, counting both players from 1. */
  ply: number
  colour: Colour
  label: Label
  loss: number
  /** Saved analysis of the position to solve, and of the one after the mistake. */
  before: PositionEval
  after: PositionEval
  addedAt: number
  /** Successes in a row that counted, minus one. -1 for a new puzzle, 0 after a wrong answer. */
  step: number
  /** Null once it is learned. */
  dueAt: number | null
  lastAt: number | null
  tries: number
  right: number
}
