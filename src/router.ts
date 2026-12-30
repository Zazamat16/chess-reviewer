import { useSyncExternalStore } from 'react'

export type Route = { name: 'games' } | { name: 'add' } | { name: 'settings' } | { name: 'game'; id: string }

// Hash routes need no server rewrites, so they work on GitHub Pages and offline.
export function parseRoute(hash: string): Route {
  const [name, id] = hash.replace(/^#\/?/, '').split('/')
  if (name === 'add' || name === 'settings') return { name }
  if (name === 'game' && id) {
    try {
      return { name: 'game', id: decodeURIComponent(id) }
    } catch {
      return { name: 'games' }
    }
  }
  return { name: 'games' }
}

export const gameHref = (id: string) => `#/game/${encodeURIComponent(id)}`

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
