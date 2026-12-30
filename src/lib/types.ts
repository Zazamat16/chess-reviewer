export type Colour = 'w' | 'b'
export type GameKind = 'live' | 'daily'
export type Score = '1-0' | '0-1' | '1/2-1/2' | '*'

export interface PlayerInfo {
  name: string
  rating: number | null
}

/** One stored game. Which side is "me" is worked out from settings, never stored. */
export interface GameRecord {
  /** `live:123`, `daily:123` for chess.com games, `pgn:<hash>` for pasted ones. */
  id: string
  source: 'chesscom' | 'pgn'
  url: string | null
  white: PlayerInfo
  black: PlayerInfo
  score: Score
  /** How the game ended, e.g. "checkmate". Empty when unknown. */
  ending: string
  timeControl: string
  timeClass: string
  /** Milliseconds since the epoch, 0 when unknown. */
  playedAt: number
  opening: string
  eco: string
  pgn: string
}

export interface MonthRef {
  year: number
  month: number
}

export interface SkippedGame {
  id: string
  uuid: string
  rules: string
}

export interface MonthRecord {
  /** `<username>/<YYYY-MM>` */
  key: string
  fetchedAt: number
  /** True once the month is over, so it never has to be downloaded again. */
  complete: boolean
  gameIds: string[]
  /** uuid -> game id, because PGN "Link" tags carry a uuid rather than the number. */
  uuids: Record<string, string>
  skipped: SkippedGame[]
}
