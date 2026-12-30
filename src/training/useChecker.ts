import { useCallback, useEffect, useRef } from 'react'
import { UciEngine, type Engine } from '../engine/engine'

/** One engine for the whole session, started early so that the first answer is judged quickly. */
export function useEngine(): () => Promise<Engine> {
  const running = useRef<Promise<UciEngine> | null>(null)
  const get = useCallback(() => {
    if (!running.current) {
      const start = UciEngine.start()
      running.current = start
      // After a failure the next answer gets a fresh engine.
      start.catch(() => { if (running.current === start) running.current = null })
    }
    return running.current
  }, [])
  const stop = useCallback(() => {
    void running.current?.then((e) => e.dispose(), () => undefined)
    running.current = null
  }, [])

  useEffect(() => {
    get().catch(() => undefined)
    return stop
  }, [get, stop])

  return useCallback(async () => {
    const engine = await get()
    return {
      analyse: async (...args: Parameters<Engine['analyse']>) => {
        try {
          return await engine.analyse(...args)
        } catch (error) {
          stop()
          throw error
        }
      },
      dispose: stop,
    }
  }, [get, stop])
}
