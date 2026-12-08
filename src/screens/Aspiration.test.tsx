import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteAspiration, getAspiration, getWeek, turnOnRecurringItem, updateAspiration } from '../api/client.ts'
import { resetStore, store } from '../api/mockStore.ts'
import { planStore } from '../storage/planStore.ts'
import { Aspiration } from './Aspiration.tsx'
import { Aspirations } from './Aspirations.tsx'
import { Upkeep } from './Upkeep.tsx'
import { unlabelledControls } from '../test/labels.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    getAspiration: vi.fn(actual.getAspiration),
    updateAspiration: vi.fn(actual.updateAspiration),
    turnOnRecurringItem: vi.fn(actual.turnOnRecurringItem),
    deleteAspiration: vi.fn(actual.deleteAspiration),
  }
})

const TODAY = '2026-11-11'

// For the tests that wait out a message: timeouts are faked too, and still
// run on their own so RTL's polling works.
function fakeTimeouts() {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
}

// Wednesday 11 Nov 2026, 9 a.m. local time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
})

function renderPage(aspirationId = 'asp-fit') {
  const onBack = vi.fn()
  const onOpenGoal = vi.fn()
  const onRetired = vi.fn()
  const onAddGoal = vi.fn()
  const onAddRecurring = vi.fn()
  render(
    <Aspiration
      aspirationId={aspirationId}
      today={TODAY}
      onBack={onBack}
      onOpenGoal={onOpenGoal}
      onRetired={onRetired}
      onAddGoal={onAddGoal}
      onAddRecurring={onAddRecurring}
    />,
  )
  return { onBack, onOpenGoal, onRetired, onAddGoal, onAddRecurring }
}

describe('Aspiration, active', () => {
  it('pins the way back and the "Aspiration" label, then shows the name and why', async () => {
    renderPage()

    const heading = await screen.findByRole('heading', { level: 1, name: 'Be fit' })
    const top = heading.closest('.screen-top') as HTMLElement
    expect(top).not.toBeNull()
    expect(within(top).getByRole('button', { name: 'Back to Aspirations' })).toBeDefined()
    expect(within(top).getByText('Aspiration')).toBeDefined()
    expect(screen.getByText(/^So I can keep skiing/)).toBeDefined()
  })

  it("shows this week's count with days left, and a bar", async () => {
    renderPage()

    const week = await screen.findByRole('region', { name: 'This week' })
    expect(within(week).getByText('1 of 5 · 5 days left')).toBeDefined()
    expect(within(week).getByRole('progressbar')).toHaveProperty('value', 1)
  })

  it('shows a card per active goal with its progress, line and week', async () => {
    renderPage()

    const goals = await screen.findByRole('region', { name: 'Goals' })
    expect(within(goals).getByText('3 active')).toBeDefined()
    const cards = within(goals).getAllByRole('button')
    expect(cards.map((card) => card.querySelector('.goal-card-label')?.textContent)).toEqual([
      'Be strong',
      'Have endurance',
      'Look good',
    ])
    expect(cards[0].textContent).toContain('Milestone 1 of 6')
    expect(cards[0].textContent).toContain('Bench 175, squat 350, deadlift 400')
    expect(cards[0].textContent).toContain('This week: 1 of 3 lifting sessions')
    expect(cards[1].textContent).toContain('This week: 3.1 of 10 miles')
    expect(cards[2].textContent).toContain('No weekly target yet')
  })

  it('opens a goal from its card', async () => {
    const user = userEvent.setup()
    const { onOpenGoal } = renderPage()

    await user.click(await screen.findByRole('button', { name: /^Have endurance/ }))

    expect(onOpenGoal).toHaveBeenCalledWith('goal-endurance')
  })

  it('offers to add a goal for it', async () => {
    const user = userEvent.setup()
    const { onAddGoal } = renderPage()

    await user.click(await screen.findByRole('button', { name: '+ Add a goal for Be fit' }))

    expect(onAddGoal).toHaveBeenCalledTimes(1)
  })

  it('offers to add a recurring item for it', async () => {
    const user = userEvent.setup()
    const { onAddRecurring } = renderPage()

    await user.click(await screen.findByRole('button', { name: '+ Add recurring' }))

    expect(onAddRecurring).toHaveBeenCalledTimes(1)
  })

  it('lists paused goals after the active ones', async () => {
    renderPage('asp-home')

    const goals = await screen.findByRole('region', { name: 'Goals' })
    const cards = within(goals).getAllByRole('button')
    expect(cards.map((card) => card.querySelector('.goal-card-label')?.textContent)).toEqual([
      'Clear out the garage',
      'Cook at home',
    ])
    expect(cards[1].textContent).toContain('Paused')
  })

  it('lists its recurring items with their repeat rule', async () => {
    renderPage()

    const recurring = await screen.findByRole('region', { name: 'Recurring' })
    expect(within(recurring).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'Stretch3 times a week',
      'HockeyEvery Sunday',
    ])
  })

  it('keeps past goals closed until opened, and each opens its goal', async () => {
    const user = userEvent.setup()
    const { onOpenGoal } = renderPage()

    const summary = await screen.findByText('Past goals (1)')
    const details = summary.closest('details')!
    expect(details.open).toBe(false)

    await user.click(summary)
    await user.click(within(details).getByRole('button', { name: /^Run a 5k/ }))

    expect(within(details).getByText('Reached')).toBeDefined()
    expect(onOpenGoal).toHaveBeenCalledWith('goal-5k')
  })

  it('places it in priority, with move up off for the first', async () => {
    renderPage()

    const priority = await screen.findByRole('region', { name: 'Priority' })
    expect(within(priority).getByText('1st of 2 aspirations')).toBeDefined()
    expect(within(priority).getByText('Comes first when goals compete for time')).toBeDefined()
    expect(within(priority).getByRole('button', { name: 'Move up' })).toHaveProperty('disabled', true)
    expect(within(priority).getByRole('button', { name: 'Move down' })).toHaveProperty('disabled', false)
  })

  it('moves down, then back up, turning off the move that no longer applies', async () => {
    const user = userEvent.setup()
    renderPage()
    const priority = await screen.findByRole('region', { name: 'Priority' })
    const up = within(priority).getByRole('button', { name: 'Move up' })
    const down = within(priority).getByRole('button', { name: 'Move down' })

    await user.click(down)

    expect(within(priority).getByText('2nd of 2 aspirations')).toBeDefined()
    expect(within(priority).getByText('Higher ones come first when goals compete for time')).toBeDefined()
    expect(down).toHaveProperty('disabled', true)
    expect(up).toHaveProperty('disabled', false)

    await user.click(up)

    expect(within(priority).getByText('1st of 2 aspirations')).toBeDefined()
    expect(up).toHaveProperty('disabled', true)
  })

  it('edits the name and why in a sheet, pre-filled', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    const name = within(sheet).getByRole('textbox', { name: 'Name' })
    const why = within(sheet).getByRole('textbox', { name: 'Why' })
    expect(name).toHaveProperty('value', 'Be fit')
    expect(why).toHaveProperty('value', 'So I can keep skiing, biking and playing hockey at a high level for decades.')
    expect(why.getAttribute('placeholder')).toBe('What would this give you?')

    await user.clear(name)
    await user.type(name, 'Be fit for life')
    await user.clear(why)
    await user.type(why, 'To ski at 80.')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Be fit for life' })).toBeDefined()
    expect(screen.getByText('To ski at 80.')).toBeDefined()
  })

  it('says a failed save above the tab bar, and lets it go after a few seconds', async () => {
    fakeTimeouts()
    vi.mocked(updateAspiration).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), ' for life')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    const message = await screen.findByRole('status')
    expect(message.className).toBe('screen-message')
    expect(message.textContent).toBe("Couldn't save that. Try again.")

    act(() => vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it("keeps a load failure until it's tapped", async () => {
    fakeTimeouts()
    vi.mocked(getAspiration).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()

    const message = await screen.findByRole('button', { name: "Couldn't load this aspiration. Try again in a moment." })
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByRole('status')).toBeDefined()

    await user.click(message)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('removes the why when it is cleared', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    await user.clear(within(sheet).getByRole('textbox', { name: 'Why' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByText(/^So I can keep skiing/)).toBeNull()
  })

  it("won't save without a name", async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    await user.clear(within(sheet).getByRole('textbox', { name: 'Name' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), '   ')

    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  })

  it('changes nothing on Cancel, and starts fresh the next time', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    let sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Name' }), ' and strong')
    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Edit name and why' }))
    sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Be fit')
  })

  it('leads the Retire sheet with its history, with Pause them chosen', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Retire' }))

    const sheet = screen.getByRole('dialog', { name: 'Retire Be fit?' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    expect(within(sheet).getByText('Since October: 1 goal reached, 3 goals active, 2 recurring items.')).toBeDefined()
    const choices = within(sheet).getByRole('group', { name: 'What should happen to its goals and recurring items?' })
    expect(within(choices).getByRole('radio', { name: /^Pause them/ })).toHaveProperty('checked', true)
    expect(within(choices).getByRole('radio', { name: /^Keep them going/ })).toHaveProperty('checked', false)
    expect(within(sheet).getByText('They leave your days. Resume any of them later.')).toBeDefined()
    expect(within(sheet).getByText('They carry on without an aspiration, under Other goals.')).toBeDefined()
    expect(within(sheet).getByText('Be fit moves to Retired, with its history. You can bring it back anytime.')).toBeDefined()
  })

  it('retires with Pause them, pausing its goals, then hands off', async () => {
    const user = userEvent.setup()
    const { onRetired } = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    await user.click(screen.getByRole('button', { name: 'Retire Be fit' }))

    await vi.waitFor(() => expect(onRetired).toHaveBeenCalled())
    expect(store.goals.find((goal) => goal.id === 'goal-strong')?.status).toBe('paused')
    expect(store.aspirations.find((aspiration) => aspiration.id === 'asp-fit')?.status).toBe('retired')
  })

  it('retires with Keep them going, leaving its goals active with no aspiration', async () => {
    const user = userEvent.setup()
    const { onRetired } = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    await user.click(screen.getByRole('radio', { name: /^Keep them going/ }))
    await user.click(screen.getByRole('button', { name: 'Retire Be fit' }))

    await vi.waitFor(() => expect(onRetired).toHaveBeenCalled())
    const strong = store.goals.find((goal) => goal.id === 'goal-strong')
    expect(strong?.status).toBe('active')
    expect(strong?.aspirationId).toBeNull()
  })

  it('changes nothing on Cancel', async () => {
    const user = userEvent.setup()
    const { onRetired } = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onRetired).not.toHaveBeenCalled()
    expect(store.aspirations.find((aspiration) => aspiration.id === 'asp-fit')?.status).toBe('active')
  })

  it('offers Edit name and why and Retire, with no dialog open', async () => {
    renderPage()

    await screen.findByRole('heading', { level: 1, name: 'Be fit' })
    for (const name of ['Edit name and why', 'Retire']) {
      expect(screen.getByRole('button', { name })).toBeDefined()
    }
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Aspiration, retired', () => {
  it('shows the name, why, when it was retired and its past goals, and only Bring back', async () => {
    renderPage('asp-spanish')

    expect(await screen.findByRole('heading', { level: 1, name: 'Speak Spanish' })).toBeDefined()
    expect(screen.getByText('So I can talk with the family in Valencia.')).toBeDefined()
    expect(screen.getByText('Retired Sep 15')).toBeDefined()
    expect(screen.getByText('Past goals (1)')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Bring back' })).toBeDefined()
    for (const name of ['This week', 'Priority']) expect(screen.queryByRole('region', { name })).toBeNull()
    for (const name of ['Edit name and why', 'Retire', 'Move up', '+ Add a goal for Speak Spanish', '+ Add recurring']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })
})

describe('Aspiration, brought back', () => {
  it('shows the full page again, last in priority', async () => {
    const user = userEvent.setup()
    renderPage('asp-spanish')

    await user.click(await screen.findByRole('button', { name: 'Bring back' }))

    const priority = await screen.findByRole('region', { name: 'Priority' })
    expect(within(priority).getByText('3rd of 3 aspirations')).toBeDefined()
    expect(screen.queryByText('Retired Sep 15')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Bring back' })).toBeNull()
  })
})

describe('Aspiration, not there', () => {
  it('goes back quietly', async () => {
    const { onBack } = renderPage('asp-gone')

    await vi.waitFor(() => expect(onBack).toHaveBeenCalled())
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('Aspiration page, a recurring item', () => {
  function recurringRows(region: HTMLElement) {
    return within(region).getAllByRole('listitem').map((row) => row.textContent)
  }

  async function openStretch() {
    const user = userEvent.setup()
    renderPage()
    const recurring = await screen.findByRole('region', { name: 'Recurring' })
    await user.click(within(recurring).getByRole('button', { name: /Stretch/ }))
    return { user, recurring, sheet: screen.getByRole('dialog', { name: 'Edit recurring item' }) }
  }

  it('opens filled in, as Flexible under this aspiration', async () => {
    const { sheet } = await openStretch()

    expect((within(sheet).getByLabelText('Name') as HTMLInputElement).value).toBe('Stretch')
    expect((within(sheet).getByLabelText('How often') as HTMLSelectElement).value).toBe('flexible:3:week')
    await waitFor(() => expect((within(sheet).getByLabelText('Under an aspiration (optional)') as HTMLSelectElement).value).toBe('asp-fit'))
  })

  it('saves a new repeat and shows it on the row', async () => {
    const { user, recurring, sheet } = await openStretch()

    await user.click(within(sheet).getByRole('button', { name: 'Fixed day' }))
    await user.click(within(sheet).getByRole('button', { name: 'Thu' }))
    await user.click(within(sheet).getByRole('button', { name: 'Mon' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(recurringRows(recurring)).toEqual(['StretchEvery Thursday', 'HockeyEvery Sunday']))
  })

  it('takes it off the page once it moves to Keep life running', async () => {
    const { user, recurring, sheet } = await openStretch()

    await user.selectOptions(within(sheet).getByLabelText('Under an aspiration (optional)'), '')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(recurringRows(recurring)).toEqual(['HockeyEvery Sunday']))
  })

  it('pauses it, keeps it listed as Paused, and resumes it', async () => {
    const { user, recurring, sheet } = await openStretch()

    await user.click(within(sheet).getByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(recurringRows(recurring)).toEqual(['StretchPaused', 'HockeyEvery Sunday']))

    await user.click(within(recurring).getByRole('button', { name: /Stretch/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Resume' }))

    await waitFor(() => expect(recurringRows(recurring)).toEqual(['Stretch3 times a week', 'HockeyEvery Sunday']))
    expect(turnOnRecurringItem).toHaveBeenCalledWith('rec-stretch')
  })

  it('leaves the rows of a retired aspiration closed', async () => {
    const stretch = store.recurringItems.find((item) => item.id === 'rec-stretch')!
    store.recurringItems.push({ ...stretch, id: 'rec-flashcards', name: 'Flashcards', aspirationId: 'asp-spanish', active: false })
    renderPage('asp-spanish')

    const recurring = await screen.findByRole('region', { name: 'Recurring' })
    expect(within(recurring).queryByRole('button')).toBeNull()
  })
})

describe('Aspiration, deleting it', () => {
  async function askToDelete(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Edit name and why' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit name and why' })
    const buttons = within(sheet).getAllByRole('button')
    expect(buttons.at(-1)?.textContent).toBe('Delete aspiration')
    await user.click(within(sheet).getByRole('button', { name: 'Delete aspiration' }))
  }

  it('asks once from the bottom of its edit sheet, then goes to the tab', async () => {
    const user = userEvent.setup()
    const { onBack } = renderPage()

    await askToDelete(user)
    const asking = screen.getByRole('dialog', {
      name: 'Delete “Be fit”? Its goals and recurring items stay, with no aspiration.',
    })
    expect(deleteAspiration).not.toHaveBeenCalled()
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledOnce())
    expect(deleteAspiration).toHaveBeenCalledExactlyOnceWith('asp-fit')
    expect(await planStore().responses.get('aspiration/asp-fit')).toBeUndefined()
  })

  it('leaves its goals under Other goals and its items on Keep life running', async () => {
    const user = userEvent.setup()
    const { onBack } = renderPage()

    await askToDelete(user)
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Be fit”/ })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onBack).toHaveBeenCalled())
    cleanup()

    render(<Aspirations today="2026-11-11" onOpenAspiration={vi.fn()} onOpenGoal={vi.fn()} onOpenUpkeep={vi.fn()} onOpenSettings={vi.fn()} onStart={vi.fn()} />)
    const other = await screen.findByRole('region', { name: 'Other goals' })
    expect(within(other).getByText('Be strong')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Be fit' })).toBeNull()

    render(<Upkeep today={TODAY} onBack={vi.fn()} onAddRecurring={() => {}} />)
    expect(await screen.findByText('Stretch')).toBeDefined()
  })

  it("stays, with a message, when it can't be deleted", async () => {
    vi.mocked(deleteAspiration).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    const { onBack } = renderPage()

    await askToDelete(user)
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Be fit”/ })).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText("Couldn't delete that. Try again.")).toBeDefined()
    expect(onBack).not.toHaveBeenCalled()
  })
})

describe('Aspiration, deleting a recurring item', () => {
  it('takes it off the page, and its open tasks off the week', async () => {
    const user = userEvent.setup()
    renderPage('asp-home')

    await user.click(await screen.findByRole('button', { name: /^Laundry/ }))
    await user.click(within(screen.getByRole('dialog', { name: 'Edit recurring item' })).getByRole('button', { name: 'Delete' }))
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Laundry”/ })).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: /^Laundry/ })).toBeNull())
    expect((await getWeek()).tasks.some((task) => task.title === 'Laundry' && task.state === 'open')).toBe(false)
  })
})
