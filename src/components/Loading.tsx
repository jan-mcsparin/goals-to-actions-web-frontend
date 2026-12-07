import './Loading.css'

// What a screen shows while its first read is on the way (#116), in place of a blank page.
// It fades in late, so a screen opening from the phone's kept copy never flashes it.
export function Loading() {
  return <p className="loading">Loading…</p>
}
