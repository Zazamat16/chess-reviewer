/** Keeps the screen on where the browser allows it. Returns a function that lets it sleep again. */
export function keepAwake(): () => void {
  let released = false
  let lock: WakeLockSentinel | null = null

  const request = async () => {
    if (released || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
    try {
      const next = await navigator.wakeLock.request('screen')
      if (released) void next.release()
      else lock = next
    } catch {
      // Refused, for example in Low Power Mode. The review still works and still saves.
    }
  }
  // The system drops the lock whenever the app is hidden.
  const onVisible = () => void request()
  document.addEventListener('visibilitychange', onVisible)
  void request()

  return () => {
    released = true
    document.removeEventListener('visibilitychange', onVisible)
    void lock?.release().catch(() => undefined)
  }
}
