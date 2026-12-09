import { useId, useState } from 'react'
import type { ReplanLink } from '../domain/replan.ts'
import './sheet.css'
import './WrapUpSheet.css'
import './ReplanSheet.css'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type ReplanSheetProps = {
  open: boolean
  link: ReplanLink
  // From tomorrow / Include today: this week, while tomorrow is one of its days.
  offersToday: boolean
  onReplan: (includeToday: boolean) => void
  onClose: () => void
}

const WHAT_STAYS =
  'Anything you put on a day yourself, fixed days like trash day, and anything done stay where they are. Nothing missed is added back.'

// What re-planning does, and, for this week, which days (screens e1, e2; spec 123).
export function ReplanSheet({ open, link, offersToday, onReplan, onClose }: ReplanSheetProps) {
  const dialog = useModalDialog(open)
  const titleId = useId()
  const choiceName = useId()
  const [includeToday, setIncludeToday] = useState(false)
  // However it closes, it opens again on From tomorrow.
  function close() {
    setIncludeToday(false)
    onClose()
  }
  const backdropClose = useBackdropClose(close)
  const thisWeek = link === 'thisWeek'

  return (
    <dialog ref={dialog} className="sheet wrap-up-sheet" aria-labelledby={titleId} onClose={close} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>{thisWeek ? 'Re-plan the rest of this week?' : 'Re-plan next week?'}</h2>
      </header>
      <div className="wrap-up">
        <p>
          {thisWeek
            ? 'Places the goal sessions and recurring tasks the app put on the days left again, the same way it plans a week.'
            : 'Places the goal sessions and recurring tasks the app put on next week again, the same way it plans a week.'}
        </p>
        <p className="wrap-up-detail">{WHAT_STAYS}</p>
        {offersToday && (
          <div className="replan-when" role="radiogroup" aria-labelledby={titleId}>
            {/* Native radios: arrow keys move the choice. */}
            {[
              { value: false, label: 'From tomorrow' },
              { value: true, label: 'Include today' },
            ].map((choice) => (
              <label key={choice.label}>
                <input
                  type="radio"
                  name={choiceName}
                  checked={includeToday === choice.value}
                  onChange={() => setIncludeToday(choice.value)}
                />
                {choice.label}
              </label>
            ))}
          </div>
        )}
        <button
          type="button"
          className="wrap-up-confirm"
          onClick={() => {
            // No choice on Sunday: the only day left is today.
            onReplan(offersToday ? includeToday : true)
            setIncludeToday(false)
          }}
        >
          Re-plan
        </button>
        <button type="button" className="wrap-up-cancel" onClick={close}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
