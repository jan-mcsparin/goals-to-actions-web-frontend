import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { GoalEditDraft } from '../domain/goalEdit.ts'
import { EditGoalSheet } from './EditGoalSheet.tsx'
import { unlabelledControls } from '../test/labels.ts'

const DRAFT: GoalEditDraft = {
  label: 'Be strong',
  measurableLine: 'Bench 175, squat 350, deadlift 400',
  aspirationId: 'asp-fit',
  baseline: 'Bench 145',
  deadline: '2027-03-01',
}

const CHOICES = [
  { id: 'asp-calm', label: 'Be calm' },
  { id: 'asp-fit', label: 'Be fit' },
]

function renderSheet(type: 'building' | 'oneOff' = 'building', initial = DRAFT) {
  const onSave = vi.fn(async () => {})
  const onClose = vi.fn()
  render(
    <EditGoalSheet
      open
      type={type}
      initial={initial}
      aspirations={CHOICES}
      deadlineMin="2026-10-05"
      onSave={onSave}
      onClose={onClose}
    />,
  )
  return { onSave, onClose }
}

describe('EditGoalSheet', () => {
  it('starts from the goal and saves what was changed', async () => {
    const user = userEvent.setup()
    const { onSave } = renderSheet()
    expect(unlabelledControls(document.body)).toEqual([]) // #122

    expect(screen.getByRole('heading', { name: 'Edit goal' })).toBeDefined()
    const name = screen.getByLabelText('Goal')
    await user.clear(name)
    await user.type(name, 'Be stronger')
    await user.selectOptions(screen.getByLabelText('What’s this for?'), 'asp-calm')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledWith({ ...DRAFT, label: 'Be stronger', aspirationId: 'asp-calm' })
  })

  it('offers None, and says the type can’t change', () => {
    renderSheet()

    expect(screen.getByRole('option', { name: 'None' })).toBeDefined()
    expect(screen.getByText(/^Building goal\. To change the type/)).toBeDefined()
    expect(screen.getByLabelText('Deadline (optional)').getAttribute('min')).toBe('2026-10-05')
  })

  it('asks a one-off goal Done when, and not where it started', () => {
    renderSheet('oneOff')

    expect(screen.getByLabelText('Done when')).toBeDefined()
    expect(screen.queryByLabelText('Where you started')).toBeNull()
  })

  it('can’t save without a name', async () => {
    const user = userEvent.setup()
    renderSheet()

    await user.clear(screen.getByLabelText('Goal'))

    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('closes on Cancel', async () => {
    const user = userEvent.setup()
    const { onClose, onSave } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })
})
