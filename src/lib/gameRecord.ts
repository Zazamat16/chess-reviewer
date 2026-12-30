import type { ApiGame } from './chesscomApi'
import { idFromApiUrl } from './gameRef'
import { isStandardStart, openingName } from './pgn'
import type { Colour, GameRecord, Score, SkippedGame } from './types'

const DRAWS: Record<string, string> = {
  agreed: 'agreement',
  repetition: 'repetition',
  stalemate: 'stalemate',
  insufficient: 'insufficient material',
  '50move': '50-move rule',
  timevsinsufficient: 'timeout, insufficient material',
}
const LOSSES: Record<string, string> = {
  checkmated: 'checkmate',
  resigned: 'resignation',
  timeout: 'timeout',
  abandoned: 'abandonment',
  lose: '',
}

export type Converted = { game: GameRecord } | { skipped: SkippedGame } | null

/** Turns one API game into a stored record. Variants come back as `skipped`. */
export function convertApiGame(api: ApiGame): Converted {
  const ref = idFromApiUrl(api.url)
  if (!ref) return null
  const id = `${ref.kind}:${ref.id}`
  const uuid = (api.uuid ?? '').toLowerCase()
  const customStart = api.initial_setup ? !isStandardStart(api.initial_setup) : false
  if (api.rules !== 'chess' || customStart)
    return { skipped: { id, uuid, rules: api.rules === 'chess' ? 'custom position' : api.rules } }
  if (!api.pgn) return { skipped: { id, uuid, rules: 'no moves recorded' } }

  const headers = readTags(api.pgn)
  const { score, ending } = outcome(api.white.result, api.black.result)
  return {
    game: {
      id,
      source: 'chesscom',
      url: api.url,
      white: { name: api.white.username, rating: api.white.rating ?? null },
      black: { name: api.black.username, rating: api.black.rating ?? null },
      score,
      ending,
      timeControl: api.time_control ?? '',
      timeClass: api.time_class ?? '',
      playedAt: (api.end_time ?? 0) * 1000,
      opening: openingName(headers),
      eco: headers.ECO ?? '',
      pgn: api.pgn,
    },
  }
}

export function outcome(white: string, black: string): { score: Score; ending: string } {
  if (white === 'win') return { score: '1-0', ending: LOSSES[black] ?? black }
  if (black === 'win') return { score: '0-1', ending: LOSSES[white] ?? white }
  return { score: '1/2-1/2', ending: DRAWS[white] ?? DRAWS[black] ?? '' }
}

/** Reads only the tags, which is far faster than replaying the moves of every listed game. */
export function readTags(pgn: string): Record<string, string> {
  const tags: Record<string, string> = {}
  for (const m of pgn.matchAll(/^\[(\w+)\s+"(.*)"\]\s*$/gm)) tags[m[1]!] = m[2]!
  return tags
}

export function myColour(game: Pick<GameRecord, 'white' | 'black'>, username: string): Colour | null {
  const me = username.trim().toLowerCase()
  if (!me) return null
  if (game.white.name.toLowerCase() === me) return 'w'
  if (game.black.name.toLowerCase() === me) return 'b'
  return null
}

export type MyResult = 'win' | 'loss' | 'draw' | 'unknown'

export function myResult(score: Score, colour: Colour | null): MyResult {
  if (score === '1/2-1/2') return 'draw'
  if (score === '*' || !colour) return 'unknown'
  return (score === '1-0') === (colour === 'w') ? 'win' : 'loss'
}

/** "180+2" -> "3+2", "600" -> "10 min", "1/86400" -> "1 day" */
export function formatTimeControl(tc: string): string {
  const daily = /^1\/(\d+)$/.exec(tc)
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400)
    return days === 1 ? '1 day' : `${days} days`
  }
  const live = /^(\d+)(?:\+(\d+))?$/.exec(tc)
  if (!live) return ''
  const base = Number(live[1])
  const inc = Number(live[2] ?? 0)
  const minutes = base % 60 === 0 ? String(base / 60) : base === 30 ? '½' : base === 90 ? '1½' : null
  if (inc) return `${minutes ?? `${base}s`}+${inc}`
  return minutes && base >= 60 ? `${minutes} min` : `${base} sec`
}
