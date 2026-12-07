import './OrderRow.css'

type OrderRowProps = {
  label: string // "4th of 5"
  up: boolean
  down: boolean
  message?: string
  onMove: (direction: 'up' | 'down') => void
}

// Order in a sheet: the place, then ↑ ↓ at the right, each off where it can't go. A step's
// act at once (spec 113); a milestone's change the form until Save (spec 115).
export function OrderRow({ label, up, down, message, onMove }: OrderRowProps) {
  return (
    <div className="order-row">
      <div>
        <span className="order-row-label">Order</span>
        <p>{label}</p>
      </div>
      <button type="button" aria-label="Move up" disabled={!up} onClick={() => onMove('up')}>
        ↑
      </button>
      <button type="button" aria-label="Move down" disabled={!down} onClick={() => onMove('down')}>
        ↓
      </button>
      {message && (
        <p className="order-row-message" role="alert">
          {message}
        </p>
      )}
    </div>
  )
}
