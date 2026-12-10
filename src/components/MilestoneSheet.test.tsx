import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Milestone } from '../api/types.ts'
import type { MilestoneSheetView } from '../domain/milestoneSheet.ts'
import type { MilestoneSheetState } from '../hooks/useMilestoneSheet.ts'
import { MilestoneSheet } from './MilestoneSheet.tsx'
import { unlabelledControls } from '../test/labels.ts'

function milestone(id: string, status: Milestone['status'] = 'upcoming', targetDate: string | null = null): Milestone {
  return { id, position: 0, measurableLine: `Line ${id}`, targetDate, status, result: null }
}

const MILESTONES = [milestone('hit', 'hit', '2026-11-02'), milestone('next', 'upcoming', '2026-11-30'), milestone('undated')]
const RANGE = { min: '2026-10-05', max: '2027-03-01' }
const TODAY = '2026-11-11'

const UNDATED: MilestoneSheetView = { heading: 'Milestone 3 of 4', checkIn: false, orderable: true, readOnly: false }

function renderSheet(
  view: MilestoneSheetView,
  milestoneId: string,
  initial = { measurableLine: `Line ${milestoneId}`, targetDate: '' },
  more: Partial<MilestoneSheetState> = {},
) {
  const onSave = vi.fn(async () => {})
  const onCheckIn = vi.fn()
  const onDelete = vi.fn()
  const sheet: MilestoneSheetState = { view, milestones: MILESTONES, milestoneId, isNew: false, initial, ...more }
  render(
    <MilestoneSheet
      open
      sheet={sheet}
      dateRange={RANGE}
      today={TODAY}
      onCheckIn={onCheckIn}
      onDelete={onDelete}
      onSave={onSave}
      onClose={vi.fn()}
    />,
  )
  return { onSave, onCheckIn, onDelete }
}

describe('MilestoneSheet', () => {
  it('shows Check in first on Next, with the not-yet line, and the date note for a dated one', async () => {
    const user = userEvent.setup()
    const view = { heading: 'Milestone 2 of 4', checkIn: true, notYetLine: "Not yet at the last check-in. It stays Next until it's hit.", orderable: false, readOnly: false }
    const { onCheckIn } = renderSheet(view, 'next', { measurableLine: 'Line next', targetDate: '2026-11-30' }, { checkInTarget: { milestoneId: 'next', measurableLine: 'Line next' } })
    expect(unlabelledControls(document.body)).toEqual([]) // #122

    expect(screen.getByRole('heading', { name: 'Milestone 2 of 4' })).toBeDefined()
    expect(screen.getByText("Not yet at the last check-in. It stays Next until it's hit.")).toBeDefined()
    expect(screen.getByText('Milestones run in date order.')).toBeDefined()
    expect(screen.queryByText('Order')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Check in' }))
    expect(onCheckIn).toHaveBeenCalledWith({ milestoneId: 'next', measurableLine: 'Line next' })
  })

  it('moves an undated one with ↑ ↓ without sending anything, then saves the draft and the place', async () => {
    const user = userEvent.setup()
    const { onSave } = renderSheet(UNDATED, 'undated')

    expect(screen.getByText('No date: choose where it sits on the timeline.')).toBeDefined()
    expect(screen.getByText('3rd of 4')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Move down' })).toHaveProperty('disabled', true)
    await user.click(screen.getByRole('button', { name: 'Move up' }))

    expect(screen.getByText('2nd of 4')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Move up' })).toHaveProperty('disabled', true) // below a hit one
    expect(onSave).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ measurableLine: 'Line undated', targetDate: '' }, 1)
  })

  it('hides Order once a date is typed, sends no place, and shows it again from where it sits when cleared', async () => {
    const user = userEvent.setup()
    const { onSave } = renderSheet(UNDATED, 'undated')
    await user.click(screen.getByRole('button', { name: 'Move up' }))

    fireEvent.change(screen.getByLabelText('Date (optional)'), { target: { value: '2026-12-15' } })
    expect(screen.queryByText('Order')).toBeNull()
    expect(screen.getByText('Milestones run in date order.')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ measurableLine: 'Line undated', targetDate: '2026-12-15' }, undefined)

    fireEvent.change(screen.getByLabelText('Date (optional)'), { target: { value: '' } })
    expect(screen.getByText('3rd of 4')).toBeDefined()
  })

  it('starts a new milestone last, with no Delete', () => {
    renderSheet({ heading: 'New milestone', checkIn: false, orderable: true, readOnly: false }, 'new-id', { measurableLine: '', targetDate: '' }, { isNew: true })

    expect(screen.getByRole('heading', { name: 'New milestone' })).toBeDefined()
    expect(screen.getByText('4th of 5')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Delete milestone' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  })

  it('says why a date outside the goal can’t be saved', () => {
    renderSheet(UNDATED, 'undated')

    fireEvent.change(screen.getByLabelText('Date (optional)'), { target: { value: '2027-04-01' } })

    expect(screen.getByText(/That's after the goal's deadline/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  })

  it('offers only Delete on a goal that is reached or ended', async () => {
    const user = userEvent.setup()
    const { onDelete } = renderSheet({ heading: 'Milestone 2 of 4', checkIn: false, orderable: false, readOnly: true }, 'next')

    expect(screen.queryByLabelText('Measurable line')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Delete milestone' }))
    expect(onDelete).toHaveBeenCalledWith('next')
  })
})
