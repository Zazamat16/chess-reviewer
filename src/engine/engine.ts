import { ENGINE_FILE, HASH_MB, MULTI_PV, PV_MOVES } from '../config/engine'
import { AppError } from '../lib/errors'
import type { Line } from './types'
import { parseInfo, pickLines, type Info } from './uci'

/** The parts of Worker that are used, so tests can supply a fake. */
export interface WorkerLike {
  postMessage(message: string): void
  terminate(): void
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

const START_TIMEOUT_MS = 30_000
const REPLY_GRACE_MS = 15_000

export interface Engine {
  analyse(moves: string[], legalMoves: number, movetimeMs: number): Promise<Line[]>
  dispose(): void
}

export function browserWorker(): WorkerLike {
  return new Worker(new URL(ENGINE_FILE, document.baseURI))
}

export class UciEngine implements Engine {
  private onLine: ((line: string) => void) | null = null
  private fail: ((error: unknown) => void) | null = null
  private closed = false

  private constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (event) => {
      for (const line of String(event.data).split('\n')) this.onLine?.(line.trim())
    }
    worker.onerror = () => this.fail?.(engineError())
  }

  static async start(create: () => WorkerLike = browserWorker): Promise<UciEngine> {
    const engine = new UciEngine(create())
    try {
      await engine.ask(['uci'], (l) => l === 'uciok', START_TIMEOUT_MS)
      await engine.ask(
        [`setoption name Hash value ${HASH_MB}`, `setoption name MultiPV value ${MULTI_PV}`, 'ucinewgame', 'isready'],
        (l) => l === 'readyok',
        START_TIMEOUT_MS,
      )
      return engine
    } catch (error) {
      engine.dispose()
      throw error
    }
  }

  /** `moves` lead from the start to the position, so the engine can see repetitions. */
  async analyse(moves: string[], legalMoves: number, movetimeMs: number): Promise<Line[]> {
    const wanted = Math.min(MULTI_PV, legalMoves)
    const position = moves.length ? `position startpos moves ${moves.join(' ')}` : 'position startpos'
    for (let attempt = 0; ; attempt++) {
      const infos: Info[] = []
      const started = Date.now()
      await this.ask(
        [position, `go movetime ${movetimeMs}`],
        (line) => {
          const info = parseInfo(line, PV_MOVES)
          if (info) infos.push(info)
          return line.startsWith('bestmove')
        },
        movetimeMs + REPLY_GRACE_MS,
      )
      // If iOS froze the app mid-search, the clock ran on while the engine did not,
      // and the answer is far shallower than it should be. Search again.
      const frozen = Date.now() - started > movetimeMs * 2 + 1500
      if (frozen && attempt === 0) continue
      const lines = pickLines(infos, wanted)
      if (lines.length === 0) throw engineError()
      return lines
    }
  }

  dispose(): void {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    this.fail?.(new DOMException('Cancelled', 'AbortError'))
  }

  private ask(commands: string[], done: (line: string) => boolean, timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new DOMException('Cancelled', 'AbortError'))
      const finish = (settle: () => void) => {
        clearTimeout(timer)
        this.onLine = null
        this.fail = null
        settle()
      }
      const timer = setTimeout(() => finish(() => reject(engineError())), timeoutMs)
      this.fail = (error) => finish(() => reject(error))
      this.onLine = (line) => {
        if (done(line)) finish(resolve)
      }
      for (const command of commands) this.worker.postMessage(command)
    })
  }
}

function engineError(): AppError {
  return new AppError('engine', 'The chess engine stopped working. Progress is saved, so you can continue.')
}
