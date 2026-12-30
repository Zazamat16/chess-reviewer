export type Level = 'fast' | 'normal' | 'deep'

export const LEVELS: Record<Level, { label: string; movetimeMs: number }> = {
  fast: { label: 'Fast', movetimeMs: 300 },
  normal: { label: 'Normal', movetimeMs: 700 },
  deep: { label: 'Deep', movetimeMs: 2000 },
}
export const DEFAULT_LEVEL: Level = 'normal'

/** Saved with every review, so results from different engines are never mixed. */
export const ENGINE_ID = 'stockfish-19.0.2-lite-single'
export const ENGINE_FILE = 'engine/stockfish-19-lite-single.js'
export const HASH_MB = 32
export const MULTI_PV = 2
/** How many moves of each line to keep. */
export const PV_MOVES = 16
