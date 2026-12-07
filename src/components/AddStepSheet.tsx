import { useId, useRef, useState } from 'react'
import { emptyTaskDraft, taskReady, type TaskDraft } from '../domain/add.ts'
import './sheet.css'
import { TaskForm } from './TaskForm.tsx'
import { useBackdropClose } from './useBackdropClose.ts'
import { useModalDialog } from './useModalDialog.ts'

type AddStepSheetProps = {
  open: boolean
  goalLabel: string
  today: string
  onSave: (draft: TaskDraft) => void
  onClose: () => void
}

// Add as "Add step" (spec 113): no tabs, no goal to pick, When starting on Later. It stays open
// after Save for the next one. The fields live inside only while it's open, so each opening
// starts empty.
export function AddStepSheet({ open, goalLabel, today, onSave, onClose }: AddStepSheetProps) {
  const dialog = useModalDialog(open)
  const backdropClose = useBackdropClose(onClose)
  const titleId = useId()

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={titleId} onClose={onClose} {...backdropClose}>
      <header className="sheet-header">
        <h2 id={titleId}>Add step</h2>
        <button type="button" className="sheet-close" onClick={onClose}>
          Close
        </button>
      </header>
      {open && <StepForm goalLabel={goalLabel} today={today} onSave={onSave} />}
    </dialog>
  )
}

function StepForm({ goalLabel, today, onSave }: Omit<AddStepSheetProps, 'open' | 'onClose'>) {
  const [draft, setDraft] = useState(() => emptyTaskDraft('later'))
  const [message, setMessage] = useState<string>()
  const form = useRef<HTMLDivElement>(null)

  // What's cleared; When and its day stay, for the next step.
  function save() {
    onSave(draft)
    setDraft((saved) => ({ ...emptyTaskDraft(saved.placement), day: saved.day }))
    setMessage('Step added.')
    form.current?.querySelector<HTMLInputElement>('[data-autofocus]')?.focus()
  }

  return (
    <div ref={form}>
      <p className="edit-form-note">{`For ${goalLabel}. The sheet stays open for the next one.`}</p>
      <TaskForm
        forStep
        draft={draft}
        goals={[]}
        today={today}
        canSave={taskReady(draft)}
        message={message}
        onChange={(changes) => {
          setMessage(undefined)
          setDraft((before) => ({ ...before, ...changes }))
        }}
        onSave={save}
      />
    </div>
  )
}
