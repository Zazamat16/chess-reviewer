import { Chess } from 'chess.js'
import { LEVELS, type Level } from '../config/engine'
import { TRAINING_CONFIG } from '../config/training'
import type { Engine } from '../engine/engine'
import { terminalState } from '../engine/review'
import type { PositionEval } from '../engine/types'
import { winChance, winForMover, winForSideToMove } from '../labels/winChance'
import type { ParsedGame } from '../lib/pgn'
import type { Puzzle } from './types'

export interface Verdict {
  ok: boolean
  /** True for the engine's own first choice. */
  best: boolean
  san: string
  winBefore: number
  winAfter: number
}

/** Judges a move in a puzzle. The engine is only asked about moves the review did not cover. */
export async function checkMove(
  puzzle: Puzzle, game: ParsedGame, lan: string, level: Level, engine: () => Promise<Engine>,
): Promise<Verdict> {
  const base = puzzle.ply - 1
  const chess = new Chess(game.fens[base])
  const { san } = chess.move(lan)
  const winBefore = winForSideToMove(puzzle.before) ?? 0
  const judge = (winAfter: number, best = false, from = winBefore): Verdict => ({
    ok: best || from - winAfter <= TRAINING_CONFIG.maxLoss + 1e-9, best, san, winBefore: from, winAfter,
  })

  const [first, second] = puzzle.before.lines
  if (first?.pv[0] === lan) return judge(winBefore, true)
  if (game.moves[base]!.lan === lan) return { ...judge(winForMover(puzzle.after) ?? 0), ok: false }
  if (second?.pv[0] === lan) return judge(winChance(second.score))

  const terminal = terminalState(chess, false)
  if (terminal) return judge(winForMover({ terminal, lines: [] }) ?? 0)

  const moves = game.moves.slice(0, base).map((m) => m.lan)
  const search = async (played: string[], legal: number): Promise<PositionEval> => ({
    terminal: null,
    lines: await (await engine()).analyse(played, legal, Math.max(TRAINING_CONFIG.minCheckMs, LEVELS[level].movetimeMs)),
  })
  const winAfter = winForMover(await search([...moves, lan], chess.moves().length)) ?? 0
  const verdict = judge(winAfter)
  if (verdict.ok || winBefore - winAfter > TRAINING_CONFIG.recheckLoss) return verdict
  const fresh = winForSideToMove(await search(moves, new Chess(game.fens[base]).moves().length)) ?? winBefore
  const again = judge(winAfter, false, fresh)
  return again.ok ? again : verdict
}
