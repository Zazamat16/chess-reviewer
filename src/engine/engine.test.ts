import { afterEach, describe, expect, test, vi } from 'vitest'
import { UciEngine, type WorkerLike } from './engine'

/** Speaks just enough UCI. `go` decides how a search is answered. */
function fakeWorker(go: (say: (line: string) => void) => void) {
  const sent: string[] = []
  const worker: WorkerLike & { sent: string[]; dead: boolean } = {
    sent, dead: false, onmessage: null, onerror: null,
    terminate() { worker.dead = true },
    postMessage(message) {
      sent.push(message)
      const say = (line: string) => worker.onmessage?.({ data: line } as MessageEvent)
      if (message === 'uci') queueMicrotask(() => say('uciok'))
      if (message === 'isready') queueMicrotask(() => say('readyok'))
      if (message.startsWith('go')) queueMicrotask(() => go(say))
    },
  }
  return worker
}
const answer = (say: (l: string) => void) => {
  say('info depth 8 multipv 1 score cp 30 pv e2e4')
  say('info depth 8 multipv 2 score cp 20 pv d2d4')
  say('bestmove e2e4')
}
afterEach(() => vi.useRealTimers())

describe('UciEngine', () => {
  test('sets MultiPV and sends the moves so far', async () => {
    const worker = fakeWorker(answer)
    const engine = await UciEngine.start(() => worker)
    expect(worker.sent).toContain('setoption name MultiPV value 2')
    expect(await engine.analyse(['e2e4', 'e7e5'], 29, 700)).toHaveLength(2)
    expect(worker.sent.slice(-2)).toEqual(['position startpos moves e2e4 e7e5', 'go movetime 700'])
  })

  test('searches again when the app was frozen during a search', async () => {
    vi.useFakeTimers()
    let searches = 0
    const worker = fakeWorker((say) => {
      if (++searches === 1) vi.setSystemTime(Date.now() + 60_000)
      answer(say)
    })
    const engine = await UciEngine.start(() => worker)
    await engine.analyse([], 20, 700)
    expect(searches).toBe(2)
  })

  test('reports a crash and a silent engine', async () => {
    const crashing = fakeWorker(() => crashing.onerror?.({} as ErrorEvent))
    await expect((await UciEngine.start(() => crashing)).analyse([], 20, 1)).rejects.toMatchObject({ code: 'engine' })
    vi.useFakeTimers()
    const engine = await UciEngine.start(() => fakeWorker(() => {}))
    const pending = expect(engine.analyse([], 20, 700)).rejects.toMatchObject({ code: 'engine' })
    await vi.advanceTimersByTimeAsync(16_000)
    await pending
  })

  test('dispose stops the worker and the waiting search', async () => {
    const worker = fakeWorker(() => {})
    const engine = await UciEngine.start(() => worker)
    const pending = engine.analyse([], 20, 700)
    engine.dispose()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(worker.dead).toBe(true)
  })
})
