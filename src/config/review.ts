/** Options for the review screen. */
export const REVIEW_CONFIG = {
  /** Half-moves shown per line. The tail of an engine line is a rough guess, so it is cut. */
  linePlies: 10,
  keyMoments: 3,
  /** A move must lose more than this much win chance to count as a key moment. */
  minMomentLoss: 0.05,
  /** Smallest difference in material, in pawns, that an explanation mentions. */
  minMaterial: 1,
} as const
