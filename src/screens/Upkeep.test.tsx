import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteRecurringItem, dropTask, getUpkeep, updateRecurringItem } from '../api/client.ts'
import { resetStore } from '../api/mockStore.ts'
import { Upkeep } from './Upkeep.tsx'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    deleteRecurringItem: vi.fn(actual.deleteRecurringItem),
    getUpkeep: vi.fn(actual.getUpkeep),
    dropTask: vi.fn(actual.dropTask),
    updateRecurringItem: vi.fn(actual.updateRecurringItem),
  }
})

const WEDNESDAY_DAY = '2026-11-11'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
})

function rows(section: HTMLElement) {
  return within(section)
    .getAllByRole('listitem')
    .map((row) => [row.querySelector('.upkeep-title')?.textContent, row.querySelector('.upkeep-detail')?.textContent])
}

// For the tests that wait out a message: timeouts are faked too, and still
// run on their own so RTL's polling works.
function fakeTimeouts() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
}

describe('Keep life running', () => {
  it('pins the way back, the heading and its one line at the top', async () => {
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    const heading = await screen.findByRole('heading', { level: 1, name: 'Keep life running' })
    const top = heading.closest('.screen-top') as HTMLElement
    expect(within(top).getByRole('button', { name: 'Back to Aspirations' }).textContent).toBe('‹ Aspirations')
    expect(within(top).getByText('The things that have to happen, under no goal.')).toBeDefined()
  })

  it('offers + Add recurring under the recurring items (M9)', async () => {
    const user = userEvent.setup()
    const onAddRecurring = vi.fn()
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={onAddRecurring} />)

    await user.click(await screen.findByRole('button', { name: '+ Add recurring' }))
    expect(onAddRecurring).toHaveBeenCalledOnce()
  })

  it('lists the recurring items with no aspiration and their repeat rule', async () => {
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    expect(rows(await screen.findByRole('region', { name: 'Recurring' }))).toEqual([['Pay rent', 'Monthly on the 1st']])
  })

  it('lists the loose tasks still to do, with where each sits and its due date', async () => {
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    const todo = rows(await screen.findByRole('region', { name: 'To do' }))
    expect(todo).toHaveLength(15)
    expect(todo.slice(0, 3)).toEqual([
      ['Move the car for street sweeping', 'Today'],
      ['Fill out my ballot', 'Today · due Nov 13'],
      ['Groceries', 'Thursday'],
    ])
    expect(todo.slice(-2)).toEqual([
      ['Clean the bathroom', 'Saturday'],
      ['Call the dentist', 'In the bank'],
    ])
    expect(todo.map(([title]) => title)).not.toContain('Plan the week')
    expect(todo.map(([title]) => title)).not.toContain('Laundry')
    expect(todo.map(([title]) => title)).not.toContain('Lift: bench day')
  })

  it('opens recurring items and + Add recurring, and each task opens its sheet, besides the way back', async () => {
    const user = userEvent.setup()
    const onBack = vi.fn()
    render(<Upkeep today={WEDNESDAY_DAY} onBack={onBack} onAddRecurring={() => {}} />)
    const todo = await screen.findByRole('region', { name: 'To do' })

    expect(
      within(screen.getByRole('region', { name: 'Recurring' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Pay rentMonthly on the 1st', '+ Add recurring'])
    expect(within(todo).getAllByRole('button')).toHaveLength(rows(todo).length)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('says so when there is nothing on either side', async () => {
    vi.mocked(getUpkeep).mockResolvedValueOnce({ recurringItems: [], tasks: [] })
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    expect(await screen.findByText('No recurring items.')).toBeDefined()
    expect(screen.getByText('Nothing waiting.')).toBeDefined()
  })

  it('says so calmly when loading fails, and still offers the way back', async () => {
    vi.mocked(getUpkeep).mockRejectedValueOnce(new Error('offline'))
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    const message = await screen.findByRole('status')
    expect(message.className).toBe('screen-message')
    expect(message.textContent).toBe("Couldn't load this page. Try again in a moment.")
    expect(screen.getByRole('button', { name: 'Back to Aspirations' })).toBeDefined()
  })

  it("keeps a load failure until it's tapped", async () => {
    fakeTimeouts()
    vi.mocked(getUpkeep).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)

    const message = await screen.findByRole('button', { name: "Couldn't load this page. Try again in a moment." })
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByRole('status')).toBeDefined()

    await user.click(message)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('Keep life running, a task (M9)', () => {
  async function openDentist(user: ReturnType<typeof userEvent.setup>, onOpenDay = vi.fn()) {
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} onOpenDay={onOpenDay} />)
    const todo = await screen.findByRole('region', { name: 'To do' })
    await user.click(within(todo).getByRole('button', { name: /^Call the dentist/ }))
    return { todo, sheet: screen.getByRole('dialog', { name: 'Added by you' }) }
  }

  function whereOf(todo: HTMLElement, title: string) {
    return rows(todo).find(([shown]) => shown === title)?.[1]
  }

  it('opens the task sheet from its name', async () => {
    const user = userEvent.setup()
    const { sheet } = await openDentist(user)

    expect(within(sheet).getByRole('checkbox', { name: 'Call the dentist' })).toBeDefined()
    expect(within(sheet).getByRole('button', { name: 'Delete (made by mistake)' })).toBeDefined()
  })

  it('puts it on a day at once, and the line saying so opens that day', async () => {
    const user = userEvent.setup()
    const onOpenDay = vi.fn()
    const { todo, sheet } = await openDentist(user, onOpenDay)

    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
    fireEvent.change(within(sheet).getByLabelText('Day'), { target: { value: '2026-11-13' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(whereOf(todo, 'Call the dentist')).toBe('Friday')
    await user.click(screen.getByRole('button', { name: 'Moved to Fri, Nov 13.' }))
    expect(onOpenDay).toHaveBeenCalledWith('2026-11-13')
  })

  it('ticked off in its sheet, it leaves To do', async () => {
    const user = userEvent.setup()
    const { todo, sheet } = await openDentist(user)

    await user.click(within(sheet).getByRole('checkbox', { name: 'Call the dentist' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(whereOf(todo, 'Call the dentist')).toBeUndefined())
  })

  it('Not doing it, once asked, takes it off the list', async () => {
    const user = userEvent.setup()
    const { todo, sheet } = await openDentist(user)

    await user.click(within(sheet).getByRole('button', { name: 'Not doing it' }))
    const asking = screen.getByRole('dialog', { name: /^Not doing “Call the dentist”\?/ })
    await user.click(within(asking).getByRole('button', { name: 'Not doing it' }))

    await waitFor(() => expect(whereOf(todo, 'Call the dentist')).toBeUndefined())
    expect(dropTask).toHaveBeenCalledWith(expect.any(String))
  })
})

describe('Keep life running, a recurring item', () => {
  async function openRent() {
    const user = userEvent.setup()
    render(<Upkeep today={WEDNESDAY_DAY} onBack={() => {}} onAddRecurring={() => {}} />)
    const recurring = await screen.findByRole('region', { name: 'Recurring' })
    await user.click(within(recurring).getByRole('button', { name: /Pay rent/ }))
    return { user, recurring, sheet: screen.getByRole('dialog', { name: 'Edit recurring item' }) }
  }

  it('opens filled in, with Save off until something changes', async () => {
    const { user, sheet } = await openRent()

    expect((within(sheet).getByLabelText('Name') as HTMLInputElement).value).toBe('Pay rent')
    expect((within(sheet).getByLabelText('Day') as HTMLSelectElement).value).toBe('monthly:1')
    const save = within(sheet).getByRole('button', { name: 'Save' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)

    await user.type(within(sheet).getByLabelText('Name'), ' and utilities')

    expect(save.disabled).toBe(false)
  })

  it('saves a new name and shows it on the row', async () => {
    const { user, recurring, sheet } = await openRent()

    await user.type(within(sheet).getByLabelText('Name'), ' and utilities')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(rows(recurring)).toEqual([['Pay rent and utilities', 'Monthly on the 1st']]))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('takes the row off the list once it moves under an aspiration', async () => {
    const { user, recurring, sheet } = await openRent()

    await user.selectOptions(within(sheet).getByLabelText('Under an aspiration (optional)'), await within(sheet).findByRole('option', { name: 'Be fit' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(within(recurring).getByText('No recurring items.')).toBeDefined())
  })

  it('pauses it at once, and keeps it listed as Paused', async () => {
    const { user, recurring, sheet } = await openRent()

    await user.click(within(sheet).getByRole('button', { name: 'Pause' }))

    await waitFor(() => expect(rows(recurring)).toEqual([['Pay rent', 'Paused']]))
  })

  it('keeps the sheet and what was typed when the save fails', async () => {
    vi.mocked(updateRecurringItem).mockRejectedValueOnce(new Error('offline'))
    const { user, sheet } = await openRent()

    await user.type(within(sheet).getByLabelText('Name'), ' and utilities')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await within(sheet).findByText("Couldn't save that. Try again.")).toBeDefined()
    expect((within(sheet).getByLabelText('Name') as HTMLInputElement).value).toBe('Pay rent and utilities')
  })

  it('deletes it, last in the sheet under Pause, after asking once', async () => {
    const { user, recurring, sheet } = await openRent()

    const buttons = within(sheet).getAllByRole('button')
    expect(buttons.slice(-2).map((button) => button.textContent)).toEqual(['Pause', 'Delete'])
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    const asking = screen.getByRole('dialog', {
      name: 'Delete “Pay rent”? Its open tasks go with it; the ones done stay in your history.',
    })
    expect(deleteRecurringItem).not.toHaveBeenCalled()
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(within(recurring).getByText('No recurring items.')).toBeDefined())
    expect(deleteRecurringItem).toHaveBeenCalledExactlyOnceWith('rec-rent')
  })

  it("comes back to its sheet with a message when it can't be deleted", async () => {
    vi.mocked(deleteRecurringItem).mockRejectedValueOnce(new Error('offline'))
    const { user, recurring, sheet } = await openRent()

    await user.click(within(sheet).getByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Pay rent”/ })).getByRole('button', { name: 'Delete' }))

    expect(await within(sheet).findByText("Couldn't delete that. Try again.")).toBeDefined()
    expect(rows(recurring)).toEqual([['Pay rent', 'Monthly on the 1st']])
  })
})
