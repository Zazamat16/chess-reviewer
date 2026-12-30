import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** A new version waits for a tap, so an update never interrupts a review. */
export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  useEffect(() => {
    // A Home Screen app can stay open for days, so check whenever it comes back.
    const check = () => {
      if (document.visibilityState === 'visible')
        void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined)
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  if (!needRefresh) return null
  return (
    <div className="toast" role="status">
      <span>A new version is ready.</span>
      <button onClick={() => setNeedRefresh(false)}>Later</button>
      <button className="strong" onClick={() => void updateServiceWorker(true)}>Update</button>
    </div>
  )
}
