import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'games' | 'add' | 'train' | 'practice' | 'patterns' | 'settings' }
  | { name: 'game'; id: string; at: string }
  | { name: 'retry'; id: string; ply: number | null }

const PLAIN = ['add', 'train', 'practice', 'patterns', 'settings'] as const

// Hash routes need no server rewrites, so they work on GitHub Pages and offline.
export function parseRoute(hash: string): Route {
  const [name, id, at = ''] = hash.replace(/^#\/?/, '').split('/')
  const plain = PLAIN.find((p) => p === name)
  if (plain) return { name: plain }
  if ((name === 'game' || name === 'retry') && id) {
    try {
      const key = decodeURIComponent(id)
      return name === 'game' ? { name, id: key, at } : { name, id: key, ply: /^\d+$/.test(at) ? Number(at) : null }
    } catch {
      return { name: 'games' }
    }
  }
  return { name: 'games' }
}

/** `at` is a ply or "summary". */
export const gameHref = (id: string, at = '') => `#/game/${encodeURIComponent(id)}${at && `/${at}`}`
export const retryHref = (id: string, ply?: number) => `#/retry/${encodeURIComponent(id)}${ply ? `/${ply}` : ''}`

/** Notes where in a game the user is before leaving it, so that Back returns to the same place. */
export const rememberPlace = (id: string, at: string) => history.replaceState(history.state, '', gameHref(id, at))

let moved = false

export function goBack(): void {
  if (moved) history.back()
  else location.hash = '#/'
}

function subscribe(onChange: () => void): () => void {
  const listener = () => {
    moved = true
    onChange()
  }
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => location.hash))
}
