/** Options for retrying mistakes and for the patterns page. */
export const TRAINING_CONFIG = {
  /** Any move that loses at most this much win chance solves a puzzle. */
  maxLoss: 0.02,
  /**
   * Two searches never agree exactly. A move that seems to lose no more than this is compared again,
   * with both positions searched for the same time, before it is refused.
   */
  recheckLoss: 0.06,
  /** Days until a puzzle comes back after each success in a row. A wrong answer goes back to the first. */
  intervals: [1, 3, 7, 14, 30],
  sessionSize: 10,
  /** Shortest search used to judge a move the review did not look at. */
  minCheckMs: 700,
} as const

export const PATTERN_CONFIG = {
  /** Below this many games the page shows numbers but draws no conclusions. */
  minGames: 10,
  /** A group stands out when its mistake rate is this many times your average. */
  standsOut: 1.25,
  /** ...and it has at least this many mistakes. */
  minMistakes: 5,
  /** Moves up to this number are the opening, unless the board is already empty enough for an endgame. */
  openingMoves: 10,
  /** Endgame: at most this many queens, rooks, bishops and knights left, both sides together. */
  endgamePieces: 6,
  /** Seconds left when the turn began, highest first. */
  clock: [
    { from: 120, label: 'Over 2 min' },
    { from: 60, label: '1–2 min' },
    { from: 30, label: '30–60 s' },
    { from: 10, label: '10–30 s' },
    { from: 0, label: 'Under 10 s' },
  ],
  openingsShown: 8,
} as const
