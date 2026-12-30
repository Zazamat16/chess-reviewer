/** iOS gives a Home Screen app its own storage, so data saved in the Safari tab does not carry over. */
export function InstallHint() {
  const nav = navigator as Navigator & { standalone?: boolean }
  if (nav.standalone !== false) return null
  return (
    <p className="callout">
      <strong>Install it first.</strong> Tap Share, then Add to Home Screen, and open it from there. The installed
      app keeps its own data, separate from this Safari tab.
    </p>
  )
}
