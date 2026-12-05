import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Task } from '../api/types.ts'
import { offers, type SheetContext } from '../domain/taskSheet.ts'
import { aTask } from '../test/tasks.ts'
import { TaskSheet } from './TaskSheet.tsx'

const TODAY = '2026-11-11'
const context: SheetContext = { today: TODAY, weekStatus: 'open', swapSources: [] }
const session = aTask('lift', { title: 'Lift', goalId: 'g1', goalLabel: 'Be strong', plannedDay: TODAY })
const haircut = aTask('haircut', { title: 'Haircut', plannedDay: TODAY, placedByHand: true })
const bike = aTask('bike', { title: 'Fix the bike tire' })

function show(task: Task, more: Partial<SheetContext> = {}) {
  const handlers = {
    onTick: vi.fn(),
    onSave: vi.fn(),
    onSwap: vi.fn(),
    onDrop: vi.fn(),
    onDelete: vi.fn(),
    onOpenGoal: vi.fn(),
    onClose: vi.fn(),
  }
  render(<TaskSheet open task={task} offer={offers(task, { ...context, ...more })} {...handlers} />)
  return handlers
}

describe('TaskSheet', () => {
  it('shows what the offer says: heading, link, When, the actions', () => {
    show(session, { swapSources: [bike] })

    expect(screen.getByRole('heading', { name: 'Goal session' })).toBeTruthy()
    expect(screen.getByRole('button', { name: "From Be strong's weekly target ›" })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'On a day' })).toHaveProperty('checked', true)
    expect(screen.getByRole('button', { name: 'Swap' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Not this time' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Delete (made by mistake)' })).toBeNull()
  })

  it('turns Save on once something changed, and saves the fields', async () => {
    const { onSave } = show(haircut)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toHaveProperty('disabled', true)

    await userEvent.clear(screen.getByRole('textbox', { name: 'Name' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Haircut at Ray’s')
    await userEvent.click(save)

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Haircut at Ray’s', when: 'day', day: TODAY }))
  })

  it('In the bank asks for a due date instead of a day and time', async () => {
    const { onSave } = show(haircut)

    await userEvent.click(screen.getByRole('radio', { name: 'In the bank' }))

    expect(screen.queryByLabelText('Day')).toBeNull()
    expect(screen.getByLabelText('Due by (optional)')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ when: 'bank' }))
  })

  it('a swap is picked from the list, at once', async () => {
    const { onSwap, onSave } = show(session, { swapSources: [bike] })

    await userEvent.click(screen.getByRole('button', { name: 'Swap' }))
    await userEvent.click(screen.getByRole('button', { name: 'Fix the bike tire' }))

    expect(onSwap).toHaveBeenCalledWith(bike)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('a task you added offers Not doing it and Delete', async () => {
    const { onDrop, onDelete } = show(haircut)

    await userEvent.click(screen.getByRole('button', { name: 'Not doing it' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete (made by mistake)' }))

    expect(onDrop).toHaveBeenCalled()
    expect(onDelete).toHaveBeenCalled()
  })

  it('a past day: the circle and the note, nothing to save', async () => {
    const { onTick } = show({ ...haircut, plannedDay: '2026-11-10' })

    expect(screen.getByText('This day has passed. Tick it off if you did it.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.queryByText('When')).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done: Haircut' }))
    expect(onTick).toHaveBeenCalled()
  })

  it("a day that hasn't come: the circle can't tick", () => {
    show({ ...haircut, plannedDay: '2026-11-13' })

    expect(screen.getByRole('checkbox', { name: 'Done: Haircut' })).toHaveProperty('disabled', true)
  })

  it('a time is set by or at, and cleared to none', async () => {
    const { onSave } = show(haircut)

    await userEvent.type(screen.getByLabelText('Time (optional)'), '16:30')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'By or at' }), 'by')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ timeOfDay: { kind: 'by', time: '16:30' } }))
  })
})
