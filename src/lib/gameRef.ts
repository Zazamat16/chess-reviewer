import type { GameKind } from './types'

export type GameRef =
  | { type: 'number'; kind: GameKind | null; id: string }
  | { type: 'uuid'; uuid: string }

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i

/** Reads a chess.com game link or a bare id. Returns null when the text is neither. */
export function parseGameRef(input: string): GameRef | null {
  const text = input.trim()
  if (/^\d{4,}$/.test(text)) return { type: 'number', kind: null, id: text }
  if (new RegExp(`^${UUID.source}$`, 'i').test(text)) return { type: 'uuid', uuid: text.toLowerCase() }

  // The iOS share sheet can add words around the link.
  const link = /(?:^|[^a-z0-9.@-])((?:[a-z0-9-]+\.)*chess\.com\/[^\s"'<>\])]+)/i.exec(text)?.[1]
  if (!link) return null
  const path = link.replace(/[?#].*$/, '')
  if (!/\/(?:game|live|daily)(?:\/|$)/i.test(path)) return null

  const uuid = UUID.exec(path)?.[0]
  if (uuid) return { type: 'uuid', uuid: uuid.toLowerCase() }
  const id = /\/(\d{4,})(?=\/|$)/.exec(path)?.[1]
  if (!id) return null
  const kind = /\/daily\//i.test(path) ? 'daily' : /\/live\//i.test(path) ? 'live' : null
  return { type: 'number', kind, id }
}

/** Splits the API's `url` field, e.g. https://www.chess.com/game/live/123 */
export function idFromApiUrl(url: string): { kind: GameKind; id: string } | null {
  const id = /\/(\d+)\/?$/.exec(url)?.[1]
  if (!id) return null
  return { kind: /\/daily\//.test(url) ? 'daily' : 'live', id }
}
