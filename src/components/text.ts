import type { MoveReview } from '../labels/classify'

const percent = (v: number) => `${Math.round(v * 100)}%`

/** With no loss, a small difference is only noise between two searches, so it is left out. */
export const winChange = (r: MoveReview) => (r.loss > 0 ? `${percent(r.winBefore)} → ${percent(r.winAfter)}` : percent(r.winAfter))

/** "7." for White's seventh move, "7…" for Black's. */
export const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`
