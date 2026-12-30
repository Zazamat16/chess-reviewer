import openings from '../data/openings.json'
import { positionKey } from './positionKey'

let keys: Set<string> | null = null

export function isBook(fen: string): boolean {
  keys ??= new Set(openings.keys.split(' '))
  return keys.has(positionKey(fen))
}
