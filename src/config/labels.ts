/**
 * Every number that decides a move label. Win chances and losses run from 0 to 1.
 * Labels are worked out from the saved analysis each time, so a change here also
 * applies to games that were already reviewed.
 */
export const LABEL_CONFIG = {
  /** Steepness of the curve from centipawns to win chance. */
  winCurve: 0.00368208,

  /** Largest loss of win chance for each base label. Anything above `mistake` is a Blunder. */
  maxLoss: { best: 0, excellent: 0.02, good: 0.05, inaccuracy: 0.1, mistake: 0.2 },

  /** A known opening move keeps the Book label only up to this loss, so opening blunders still show. */
  book: { maxLoss: 0.1 },
  brilliant: {
    maxLoss: 0.02,
    /** Net material given up, in pawns. 2 covers a rook for a minor piece, or a piece for a pawn. */
    minSacrifice: 2,
    /** "Not worse than about equal" after the move. */
    minWinAfter: 0.45,
    /** Not brilliant if the second-best move was already winning at least this easily. */
    secondBestBelow: 0.9,
  },
  great: { minGapToSecond: 0.1 },
  miss: { minOpponentLoss: 0.1, minLoss: 0.1, minWinAfter: 0.45 },

  accuracy: { scale: 103.1668, decay: 0.04354, offset: 3.1669 },
} as const

/** Piece values for exchanges, in pawns. */
export const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 } as const
