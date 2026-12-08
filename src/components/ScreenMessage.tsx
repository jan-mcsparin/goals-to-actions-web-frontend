// A screen's save or load message, pinned just above the tab bar so it's seen
// wherever the page is scrolled. Tapping it lets it go, after doing what the
// message offers if it offers something (Undo, or opening the day it names);
// when it goes on its own is up to useFleetingMessage.
import './ScreenMessage.css'

type ScreenMessageProps = {
  message?: string
  // What a tap does before the message goes, if anything.
  onTap?: () => void
  onDismiss: () => void
}

export function ScreenMessage({ message, onTap, onDismiss }: ScreenMessageProps) {
  if (!message) return null
  return (
    <div className="screen-message" role="status">
      <button
        type="button"
        onClick={() => {
          onTap?.()
          onDismiss()
        }}
      >
        {message}
      </button>
    </div>
  )
}
