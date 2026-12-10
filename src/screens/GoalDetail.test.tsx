import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerQuitDay, checkOffTask, createGoal, deleteGoal, deleteMilestone, getGoal, getWeek, NotFoundError, pauseGoal, planNextWeek, resumeGoal, setWeeklyTarget, updateGoal, updateMilestone, wrapUpWeek } from '../api/client.ts'
import { resetStore, store } from '../api/mockStore.ts'
import { enqueue, queued, resetQueue } from '../api/queue.ts'
import { deadlineMin } from '../domain/goalEdit.ts'
import { planStore } from '../storage/planStore.ts'
import type { GoalOrigin } from '../hooks/useNavigation.ts'
import { GoalDetail } from './GoalDetail.tsx'
import { unlabelledControls } from '../test/labels.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    getGoal: vi.fn(actual.getGoal),
    setWeeklyTarget: vi.fn(actual.setWeeklyTarget),
    answerQuitDay: vi.fn(actual.answerQuitDay),
    deleteMilestone: vi.fn(actual.deleteMilestone),
    deleteGoal: vi.fn(actual.deleteGoal),
    updateGoal: vi.fn(actual.updateGoal),
    pauseGoal: vi.fn(actual.pauseGoal),
    checkOffTask: vi.fn(actual.checkOffTask),
    resumeGoal: vi.fn(actual.resumeGoal),
    updateMilestone: vi.fn(actual.updateMilestone),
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
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

function renderGoal(goalId = 'goal-strong', from: GoalOrigin = { screen: 'aspiration', aspirationId: 'asp-fit' }) {
  const onBack = vi.fn()
  const onOpenAspiration = vi.fn()
  const onNotFound = vi.fn()
  const onKeepGoing = vi.fn()
  const onOpenDay = vi.fn()
  const view = render(
    <GoalDetail
      goalId={goalId}
      from={from}
      today={TODAY}
      onBack={onBack}
      onOpenAspiration={onOpenAspiration}
      onNotFound={onNotFound}
      onKeepGoing={onKeepGoing}
      onOpenDay={onOpenDay}
    />,
  )
  return { ...view, onBack, onOpenAspiration, onNotFound, onKeepGoing, onOpenDay }
}

// Every milestone on the timeline, not the condensed view.
async function showAll() {
  const button = await screen.findByRole('button', { name: /^Show all/ })
  await userEvent.setup().click(button)
}

async function timeline() {
  return screen.findByRole('region', { name: 'Milestones' })
}

describe('GoalDetail, offline', () => {
  it('opens from what it last showed while the fresh read is on its way', async () => {
    const first = renderGoal()
    await screen.findByRole('heading', { level: 1, name: 'Be strong' })
    await act(async () => {})
    first.unmount()

    vi.mocked(getGoal).mockReturnValueOnce(new Promise(() => {}))
    renderGoal()

    expect(await screen.findByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()
  })
})

describe('GoalDetail, header', () => {
  it('pins back, the type, the label and the measurable line', async () => {
    const user = userEvent.setup()
    const { onBack } = renderGoal()

    const heading = await screen.findByRole('heading', { level: 1, name: 'Be strong' })
    const top = heading.closest('.screen-top') as HTMLElement
    expect(within(top).getByText('Building')).toBeDefined()
    expect(within(top).getByText('Bench 175, squat 350, deadlift 400')).toBeDefined()

    await user.click(within(top).getByRole('button', { name: 'Back to Be fit' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('shows the aspiration once: no link when back already goes there', async () => {
    const user = userEvent.setup()
    const fromAspiration = renderGoal()
    await screen.findByRole('heading', { level: 1, name: 'Be strong' })
    expect(screen.queryByRole('button', { name: 'Be fit ›' })).toBeNull()
    fromAspiration.unmount()

    const { onOpenAspiration } = renderGoal('goal-strong', { screen: 'today' })
    await user.click(await screen.findByRole('button', { name: 'Be fit ›' }))
    expect(onOpenAspiration).toHaveBeenCalledWith('asp-fit')
  })

  it('names back for the tab when opened from there', async () => {
    renderGoal('goal-strong', { screen: 'aspirations' })

    expect(await screen.findByRole('button', { name: 'Back to Aspirations' })).toBeDefined()
  })

  it('marks a paused goal, and has no link for a goal with no aspiration', async () => {
    const paused = renderGoal('goal-cook')
    expect(await screen.findByText('Building · Paused')).toBeDefined()
    paused.unmount()

    renderGoal('goal-passport', { screen: 'aspirations' })
    await screen.findByRole('heading', { level: 1, name: 'Renew my passport' })
    expect(screen.getByText('One-off')).toBeDefined()
    expect(screen.queryByRole('button', { name: /›$/ })).toBeNull()
  })

  it('goes back quietly when the goal isn’t there', async () => {
    const { onNotFound } = renderGoal('goal-gone')

    await vi.waitFor(() => expect(onNotFound).toHaveBeenCalled())
  })
})

describe('GoalDetail, latest', () => {
  it('shows the latest result, and leaves the baseline to the Start row', async () => {
    renderGoal()

    expect(await screen.findByText('Latest: Bench 152, squat 300, deadlift 340 · Nov 6')).toBeDefined()
    expect(screen.queryByText(/^Started at/)).toBeNull()
    expect(within(await timeline()).getByText('Bench 145, squat 275, deadlift 315')).toBeDefined()
  })
})

describe('GoalDetail, timeline', () => {
  it('opens condensed: the latest hit, the not-yet Next, a fold and the goal', async () => {
    renderGoal()

    const section = await timeline()
    expect(within(section).getByText('1 of 6 hit')).toBeDefined()
    expect(within(section).getByText('Start')).toBeDefined()
    expect(within(section).getByText('Bench 150, squat 285, deadlift 325')).toBeDefined()
    const next = within(section).getByText('Bench 155, squat 300, deadlift 345').closest('li') as HTMLElement
    expect(within(next).getByText('Not yet · Next')).toBeDefined()
    expect(within(next).getByText(/^Not yet/)).toBeDefined()
    expect(within(section).getByRole('button', { name: '3 more: Wk 9, No date, No date' })).toBeDefined()
    expect(within(section).queryByText('Bench 165, squat 325, deadlift 370')).toBeNull()
    expect(within(section).getByText('Bench 175, squat 350, deadlift 400')).toBeDefined()
  })

  it('expands from a fold row or Show all, collapses with Show less, and remembers', async () => {
    const user = userEvent.setup()
    const first = renderGoal()

    await user.click(within(await timeline()).getByRole('button', { name: '3 more: Wk 9, No date, No date' }))
    expect(screen.getByText('Bench 165, squat 325, deadlift 370')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Show less' }))
    expect(screen.queryByText('Bench 165, squat 325, deadlift 370')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show all 6' }))
    expect(screen.getByText('Bench 165, squat 325, deadlift 370')).toBeDefined()
    first.unmount()

    renderGoal()
    expect(await screen.findByText('Bench 165, squat 325, deadlift 370')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Show less' })).toBeDefined()
  })

  it('shows every row and no toggle with four milestones or fewer', async () => {
    renderGoal('goal-endurance')

    const section = await timeline()
    expect(within(section).getByText('Run 10k in under 55 minutes')).toBeDefined()
    expect(screen.queryByRole('button', { name: /^Show / })).toBeNull()
  })

  it('lists a one-off goal’s steps with their count', async () => {
    renderGoal('goal-garage', { screen: 'aspirations' })

    const section = await screen.findByRole('region', { name: 'Steps' })
    expect(within(section).getByText('3 of 6 done')).toBeDefined()
  })
})

describe('GoalDetail, target and next check-in', () => {
  it('shows the weekly target and when Next is due', async () => {
    renderGoal()

    const target = await screen.findByRole('region', { name: 'Weekly target' })
    expect(within(target).getByText('3 lifting sessions')).toBeDefined()
    expect(within(target).getByText('This week: 1 of 3 lifting sessions')).toBeDefined()
    const checkIn = screen.getByRole('region', { name: 'Next check-in' })
    expect(within(checkIn).getByText('Bench 155, squat 300, deadlift 345')).toBeDefined()
    expect(within(checkIn).getByText('Wk 5 · Nov 6')).toBeDefined()
  })

  it('says when there’s no target yet, and a one-off goal shows its deadline', async () => {
    const paused = renderGoal('goal-look-good')
    expect(await screen.findByText('No weekly target yet')).toBeDefined()
    paused.unmount()

    renderGoal('goal-garage', { screen: 'aspirations' })
    expect(await screen.findByText('Deadline: Dec 4')).toBeDefined()
  })

  it('says whenever you choose for an undated Next', async () => {
    renderGoal('goal-endurance')

    const checkIn = await screen.findByRole('region', { name: 'Next check-in' })
    expect(within(checkIn).getByText('Whenever you choose')).toBeDefined()
  })
})

describe('GoalDetail, reached', () => {
  it('reads Reached with the date and what’s next, and no check-in', async () => {
    renderGoal('goal-5k')

    expect(await screen.findByText('Reached Oct 10')).toBeDefined()
    expect(screen.getByText('What’s next for Be fit?')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Next check-in' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers to keep it going as a recurring item, named for the goal under its aspiration', async () => {
    const user = userEvent.setup()
    const { onKeepGoing } = renderGoal('goal-5k')

    await user.click(await screen.findByRole('button', { name: 'Keep it going' }))

    expect(onKeepGoing).toHaveBeenCalledWith({ name: 'Run a 5k', fromGoalId: 'goal-5k', aspirationId: 'asp-fit' })
  })

  it('offers nothing to keep going while the goal is current', async () => {
    renderGoal()

    await screen.findByRole('region', { name: 'Weekly target' })
    expect(screen.queryByRole('button', { name: 'Keep it going' })).toBeNull()
  })
})

describe('GoalDetail, weekly target sheet', () => {
  it('opens only from a tap, pre-filled, and shows the new target at once', async () => {
    const user = userEvent.setup()
    renderGoal()

    const target = await screen.findByRole('region', { name: 'Weekly target' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(target).getByRole('button', { name: 'Edit weekly target' }))

    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    const amount = within(sheet).getByRole('textbox', { name: 'How many a week' })
    expect(amount).toHaveProperty('value', '3')
    expect(within(sheet).getByRole('textbox', { name: 'Of what' })).toHaveProperty('value', 'lifting sessions')
    await user.clear(amount)
    await user.type(amount, '4')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(target).getByText('4 lifting sessions')).toBeDefined()
  })

  it('sets a first target, saving only a whole number and a unit', async () => {
    const user = userEvent.setup()
    renderGoal('goal-look-good')

    await user.click(await screen.findByRole('button', { name: 'Set weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    const save = within(sheet).getByRole('button', { name: 'Save' })
    expect(save).toHaveProperty('disabled', true)

    await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '2.5')
    await user.type(within(sheet).getByRole('textbox', { name: 'Of what' }), 'clean meals')
    expect(save).toHaveProperty('disabled', true)

    await user.clear(within(sheet).getByRole('textbox', { name: 'How many a week' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '2')
    await user.click(save)

    expect(await screen.findByText('2 clean meals')).toBeDefined()
  })

  it('sets an amount target: a total, a unit and sessions', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Edit weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    expect(within(sheet).getByRole('radio', { name: 'Count' })).toHaveProperty('checked', true)
    await user.click(within(sheet).getByRole('radio', { name: 'Amount' }))
    expect(within(sheet).queryByRole('textbox', { name: 'How many a week' })).toBeNull()
    const save = within(sheet).getByRole('button', { name: 'Save' })
    expect(save).toHaveProperty('disabled', true)

    await user.type(within(sheet).getByRole('textbox', { name: 'Total' }), '25')
    await user.clear(within(sheet).getByRole('textbox', { name: 'Unit' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'Unit' }), 'miles')
    await user.clear(within(sheet).getByRole('textbox', { name: 'Sessions' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'Sessions' }), '4')
    await user.click(save)

    const target = screen.getByRole('region', { name: 'Weekly target' })
    expect(within(target).getByText('25 miles over 4 sessions')).toBeDefined()
    expect(store.weeklyTargets.at(-1)).toMatchObject({ goalId: 'goal-strong', kind: 'amount', amount: 25, sessions: 4, unit: 'miles' })
  })

  it("reads this week's progress again after a switch from an amount to a count", async () => {
    const user = userEvent.setup()
    await setWeeklyTarget('goal-strong', { kind: 'amount', sessions: 3, amount: 25, unit: 'miles' })
    renderGoal()
    const target = await screen.findByRole('region', { name: 'Weekly target' })
    expect(within(target).getByText('This week: 0 of 25 miles')).toBeDefined()

    await user.click(within(target).getByRole('button', { name: 'Edit weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    await user.click(within(sheet).getByRole('radio', { name: 'Count' }))
    await user.clear(within(sheet).getByRole('textbox', { name: 'How many a week' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '3')
    await user.clear(within(sheet).getByRole('textbox', { name: 'Of what' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'Of what' }), 'runs')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(within(target).queryByText(/of 25 runs/)).toBeNull()
    expect(await within(target).findByText('This week: 1 of 3 runs')).toBeDefined()
  })

  it('opens an amount target as it is', async () => {
    const user = userEvent.setup()
    await setWeeklyTarget('goal-strong', { kind: 'amount', sessions: 4, amount: 12.5, unit: 'miles' })
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Edit weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    expect(within(sheet).getByRole('radio', { name: 'Amount' })).toHaveProperty('checked', true)
    expect(within(sheet).getByRole('textbox', { name: 'Total' })).toHaveProperty('value', '12.5')
    expect(within(sheet).getByRole('textbox', { name: 'Sessions' })).toHaveProperty('value', '4')
  })

  it('keeps the target as it was on Cancel', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Edit weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '0')
    await user.click(within(sheet).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('3 lifting sessions')).toBeDefined()
  })
})

describe('GoalDetail, the milestone sheet', () => {
  function shownLines() {
    return [...document.querySelectorAll('.is-milestone')].map((row) => row.textContent ?? '')
  }

  async function openRow(line: RegExp) {
    const user = userEvent.setup()
    await user.click(within(await timeline()).getByRole('button', { name: line }))
    return { user, sheet: screen.getByRole('dialog') }
  }

  it('adds a milestone as "New milestone", closing once it is saved, and counts it', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: '+ Add milestone' }))
    const sheet = screen.getByRole('dialog', { name: 'New milestone' })
    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    expect(within(sheet).getByText('6th of 7')).toBeDefined()
    await user.type(within(sheet).getByRole('textbox', { name: 'Measurable line' }), 'Bench 172, squat 345, deadlift 395')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(await timeline()).getByText('1 of 7 hit')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Show all 7' }))
    expect(screen.getByText('Bench 172, squat 345, deadlift 395')).toBeDefined()
  })

  it('moves a new undated milestone up to become Next', async () => {
    const user = userEvent.setup()
    renderGoal('goal-endurance')

    await user.click(await screen.findByRole('button', { name: '+ Add milestone' }))
    const sheet = screen.getByRole('dialog', { name: 'New milestone' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Measurable line' }), 'Run 8k')
    await user.click(within(sheet).getByRole('button', { name: 'Move up' }))
    expect(within(sheet).getByText('3rd of 5')).toBeDefined()
    expect(within(sheet).getByRole('button', { name: 'Move up' })).toHaveProperty('disabled', true)
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(screen.getByRole('region', { name: 'Next check-in' })).getByText('Run 8k')).toBeDefined()
  })

  it('puts a milestone given a date in its place, and no other moves', async () => {
    renderGoal()
    await showAll()
    const { user, sheet } = await openRow(/Bench 165/)
    expect(within(sheet).getByRole('heading', { name: 'Milestone 4 of 6' })).toBeDefined()

    fireEvent.change(within(sheet).getByLabelText('Date (optional)'), { target: { value: '2026-11-20' } })
    expect(within(sheet).queryByText('Order')).toBeNull()
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(shownLines().map((line) => line.match(/Bench \d+/)![0])).toEqual(['Bench 150', 'Bench 155', 'Bench 165', 'Bench 160', 'Bench 170'])
  })

  it('moves an undated milestone among the upcoming ones only: ↑ is off below the not-yet one', async () => {
    renderGoal()
    await showAll()
    const { user, sheet } = await openRow(/Bench 165/)

    expect(within(sheet).getByText('4th of 6')).toBeDefined()
    await user.click(within(sheet).getByRole('button', { name: 'Move up' }))
    expect(within(sheet).getByText('3rd of 6')).toBeDefined()
    expect(within(sheet).getByRole('button', { name: 'Move up' })).toHaveProperty('disabled', true)
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(shownLines().map((line) => line.match(/Bench \d+/)![0])).toEqual(['Bench 150', 'Bench 155', 'Bench 165', 'Bench 160', 'Bench 170'])
  })

  it('edits a not-yet milestone: it stays "Not yet · Next", and the card stays', async () => {
    renderGoal()
    const { user, sheet } = await openRow(/Bench 155/)
    expect(within(sheet).getByText("Not yet at the last check-in. It stays Next until it's hit.")).toBeDefined()

    const line = within(sheet).getByRole('textbox', { name: 'Measurable line' })
    await user.clear(line)
    await user.type(line, 'Bench 156, squat 300, deadlift 345')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const row = within(await timeline()).getByRole('button', { name: /Bench 156/ })
    expect(row.textContent).toContain('Not yet · Next')
    expect(screen.getByRole('region', { name: 'Not yet' })).toBeDefined()
  })

  it('lets a hit milestone be corrected: line and date, no Check in, no Order', async () => {
    renderGoal()
    await showAll()
    const { sheet } = await openRow(/Bench 150/)

    expect(within(sheet).getByRole('heading', { name: 'Milestone 1 of 6' })).toBeDefined()
    expect(within(sheet).getByRole('textbox', { name: 'Measurable line' })).toBeDefined()
    expect(within(sheet).getByLabelText('Date (optional)')).toBeDefined()
    expect(within(sheet).queryByRole('button', { name: 'Check in' })).toBeNull()
    expect(within(sheet).queryByText('Order')).toBeNull()
  })

  it('tags Next once on a not-yet row: "Not yet · Next", no second "Next"', async () => {
    renderGoal()
    const row = within(await timeline()).getByRole('button', { name: /Bench 155/ })

    expect(row.textContent).toContain('Not yet · Next')
    expect(row.textContent?.match(/Next/g)).toHaveLength(1)
  })

  it('keeps the sheet and what was typed when the save fails', async () => {
    vi.mocked(updateMilestone).mockRejectedValueOnce(new Error('offline'))
    renderGoal()
    await showAll()
    const { user, sheet } = await openRow(/Bench 160/)
    const line = within(sheet).getByRole('textbox', { name: 'Measurable line' })
    await user.clear(line)
    await user.type(line, 'Bench 161')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await within(sheet).findByText("Couldn't save that. Try again.")).toBeDefined()
    expect(screen.getByRole('dialog')).toBe(sheet)
    expect(within(sheet).getByRole('textbox', { name: 'Measurable line' })).toHaveProperty('value', 'Bench 161')
  })

  it('offers no adding on a reached goal', async () => {
    renderGoal('goal-5k')

    await screen.findByText('Reached Oct 10')
    expect(screen.queryByRole('button', { name: '+ Add milestone' })).toBeNull()
  })
})

describe('GoalDetail, the not-yet card', () => {
  async function notYetCard() {
    return screen.findByRole('region', { name: 'Not yet' })
  }

  it('shows for the mock’s not-yet milestone, leading with the baseline, then its result', async () => {
    renderGoal()

    const card = await notYetCard()
    expect(within(card).getByText('Bench 155, squat 300, deadlift 345')).toBeDefined()
    expect(
      within(card).getByText(
        'You started at “Bench 145, squat 275, deadlift 315”. Now: “Bench 152, squat 300, deadlift 340”.',
      ),
    ).toBeDefined()
  })

  it('keep the date: the card goes and the milestone stays Next', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(within(await notYetCard()).getByRole('button', { name: 'Keep the date' }))

    expect(screen.queryByRole('region', { name: 'Not yet' })).toBeNull()
    const checkIn = screen.getByRole('region', { name: 'Next check-in' })
    expect(within(checkIn).getByText('Bench 155, squat 300, deadlift 345')).toBeDefined()
  })

  it('move the date: the card goes and the next milestone moves by as much', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(within(await notYetCard()).getByRole('button', { name: 'Move the date' }))
    const sheet = screen.getByRole('dialog', { name: 'Move the date' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    const date = within(sheet).getByLabelText('New date')
    expect(date).toHaveProperty('value', '2026-11-06')
    fireEvent.change(date, { target: { value: '2026-11-27' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('region', { name: 'Not yet' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show all 6' }))
    const third = screen.getByText('Bench 160, squat 310, deadlift 355').closest('li') as HTMLElement
    expect(within(third).getByText('Wk 12 · Dec 21')).toBeDefined()
  })

  it('adjust the milestone: a new line, and the card goes', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(within(await notYetCard()).getByRole('button', { name: 'Adjust the milestone' }))
    const sheet = screen.getByRole('dialog', { name: 'Adjust the milestone' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    const line = within(sheet).getByRole('textbox', { name: 'Measurable line' })
    await user.clear(line)
    await user.type(line, 'Bench 153, squat 300, deadlift 345')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('region', { name: 'Not yet' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Next check-in' })).getByText('Bench 153, squat 300, deadlift 345')).toBeDefined()
  })
})

describe('GoalDetail, checking in', () => {
  it('opens only from a tap, titled with the milestone, and a hit moves Next on', async () => {
    const user = userEvent.setup()
    renderGoal()

    const checkIn = await screen.findByRole('region', { name: 'Next check-in' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(checkIn).getByRole('button', { name: 'Check in' }))
    const sheet = screen.getByRole('dialog', { name: 'Bench 155, squat 300, deadlift 345' })
    expect(within(sheet).getByText('How did it go?')).toBeDefined()
    // The result is optional, so the keyboard waits for a tap on it.
    expect(document.activeElement).toBe(within(sheet).getByRole('heading', { name: 'Bench 155, squat 300, deadlift 345' }))
    const result = within(sheet).getByRole('textbox', { name: 'Result (optional)' })
    expect(result.getAttribute('placeholder')).toBeNull()
    await user.type(result, 'Bench 155, squat 305, deadlift 350')
    await user.click(within(sheet).getByRole('button', { name: 'Hit it' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(checkIn).getByText('Milestone hit: Bench 155, squat 300, deadlift 345')).toBeDefined()
    expect(within(checkIn).getByText('Bench 160, squat 310, deadlift 355')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Not yet' })).toBeNull()
    expect(screen.getByText('Latest: Bench 155, squat 305, deadlift 350 · Nov 11')).toBeDefined()
  })

  it('a not yet brings up the card', async () => {
    const user = userEvent.setup()
    renderGoal('goal-endurance')

    await user.click(within(await screen.findByRole('region', { name: 'Next check-in' })).getByRole('button', { name: 'Check in' }))
    const sheet = screen.getByRole('dialog', { name: 'Run 10k in under 55 minutes' })
    await user.type(within(sheet).getByRole('textbox', { name: 'Result (optional)' }), '10k in 57 minutes')
    await user.click(within(sheet).getByRole('button', { name: 'Not yet' }))

    const card = screen.getByRole('region', { name: 'Not yet' })
    expect(within(card).getByText('You started at “5k in 31 minutes”. Now: “10k in 57 minutes”.')).toBeDefined()
  })

  it('after a not yet, the sheet stays open with what comes next (M5)', async () => {
    const user = userEvent.setup()
    renderGoal('goal-endurance')

    await user.click(within(await screen.findByRole('region', { name: 'Next check-in' })).getByRole('button', { name: 'Check in' }))
    const sheet = screen.getByRole('dialog', { name: 'Run 10k in under 55 minutes' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    await user.type(within(sheet).getByRole('textbox', { name: 'Result (optional)' }), '10k in 57 minutes')
    await user.click(within(sheet).getByRole('button', { name: 'Not yet' }))

    expect(screen.getByRole('dialog', { name: 'Run 10k in under 55 minutes' })).toBe(sheet)
    // Focus goes to the heading, so a screen reader starts again from the top of the new content.
    expect(document.activeElement).toBe(within(sheet).getByRole('heading', { name: 'Run 10k in under 55 minutes' }))
    expect(within(sheet).queryByRole('textbox')).toBeNull()
    expect(within(sheet).getByText('You started at “5k in 31 minutes”. Now: “10k in 57 minutes”.')).toBeDefined()
    expect(within(sheet).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Keep the date',
      'Move the date',
      'Adjust the milestone',
    ])

    await user.click(within(sheet).getByRole('button', { name: 'Move the date' }))
    expect(screen.getByRole('dialog', { name: 'Move the date' })).toBeDefined()
    expect(screen.queryByRole('dialog', { name: 'Run 10k in under 55 minutes' })).toBeNull()
  })

  it('keep the date from the sheet closes it, and the card goes (M5)', async () => {
    const user = userEvent.setup()
    renderGoal('goal-endurance')

    await user.click(within(await screen.findByRole('region', { name: 'Next check-in' })).getByRole('button', { name: 'Check in' }))
    const sheet = screen.getByRole('dialog', { name: 'Run 10k in under 55 minutes' })
    await user.click(within(sheet).getByRole('button', { name: 'Not yet' }))
    await user.click(within(sheet).getByRole('button', { name: 'Keep the date' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Not yet' })).toBeNull()
  })

  it('with every milestone hit, hitting the goal itself marks it reached', async () => {
    const user = userEvent.setup()
    renderGoal('goal-look-good')

    for (const line of ['Body fat at 19%', 'Body fat at 17%']) {
      const checkIn = await screen.findByRole('region', { name: 'Next check-in' })
      await user.click(within(checkIn).getByRole('button', { name: 'Check in' }))
      await user.click(within(screen.getByRole('dialog', { name: line })).getByRole('button', { name: 'Hit it' }))
    }
    const checkIn = screen.getByRole('region', { name: 'Next check-in' })
    expect(within(checkIn).getByText('Body fat at 15%')).toBeDefined()
    await user.click(within(checkIn).getByRole('button', { name: 'Check in' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Body fat at 15%' })).getByRole('button', { name: 'Hit it' }))

    expect(await screen.findByText('Reached Nov 11')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Next check-in' })).toBeNull()
  })

  it('never uses words of judgment', async () => {
    const user = userEvent.setup()
    renderGoal()

    await screen.findByRole('region', { name: 'Not yet' })
    await user.click(screen.getByRole('button', { name: 'Show all 6' }))
    expect(document.body.textContent).not.toMatch(/missed|failed|behind|overdue/i)
  })
})

describe('GoalDetail, deleting a milestone', () => {
  it('opens its sheet from any milestone row, with Check in only on Next', async () => {
    const user = userEvent.setup()
    renderGoal()

    const rows = within(await timeline()).getAllByRole('button').filter((button) => button.closest('.is-milestone'))
    expect(rows.length).toBeGreaterThan(1)
    await user.click(rows[0])
    const first = screen.getByRole('dialog', { name: 'Milestone 1 of 6' })
    expect(within(first).queryByRole('button', { name: 'Check in' })).toBeNull()
    expect(within(first).getByRole('textbox', { name: 'Measurable line' })).toBeDefined()
    expect(within(first).getByRole('button', { name: 'Delete milestone' })).toBeDefined()
    await user.click(within(first).getByRole('button', { name: 'Cancel' }))

    const next = rows.find((row) => row.closest('.is-next'))!
    await user.click(next)
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' })).toBeDefined()
  })

  it('asks once, then takes the milestone off the timeline and the count', async () => {
    const user = userEvent.setup()
    renderGoal()
    const region = await timeline()
    const count = within(region).getByText(/ of \d+ hit$/).textContent!
    const total = Number(count.match(/of (\d+)/)![1])

    const next = within(region).getAllByRole('button').find((button) => button.closest('.is-next'))!
    await user.click(next)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete milestone' }))
    const asking = screen.getByRole('dialog', { name: 'Delete this milestone? Its check-ins go with it.' })
    expect(deleteMilestone).not.toHaveBeenCalled()
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    expect(await within(region).findByText(`1 of ${total - 1} hit`)).toBeDefined()
    expect(deleteMilestone).toHaveBeenCalledOnce()
  })

  it("keeps the milestone, with a message, when it can't be deleted", async () => {
    vi.mocked(deleteMilestone).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    renderGoal()
    const region = await timeline()
    const count = within(region).getByText(/ of \d+ hit$/).textContent

    const next = within(region).getAllByRole('button').find((button) => button.closest('.is-next'))!
    await user.click(next)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete milestone' }))
    await user.click(within(screen.getByRole('dialog', { name: /^Delete this milestone/ })).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText("Couldn't delete that. Try again.")).toBeDefined()
    expect(within(region).getByText(count!)).toBeDefined()
  })
})

describe('GoalDetail, deleting the goal', () => {
  async function askToDelete(user: ReturnType<typeof userEvent.setup>) {
    const actions = await screen.findAllByRole('button', { name: /^(Pause|Resume|End goal|Delete goal)$/ })
    expect(actions.at(-1)?.textContent).toBe('Delete goal')
    await user.click(screen.getByRole('button', { name: 'Delete goal' }))
  }

  it('asks once, saying there is no undo, then goes back, its tasks gone from the week', async () => {
    const user = userEvent.setup()
    const { onBack } = renderGoal()

    await askToDelete(user)
    const asking = screen.getByRole('dialog', {
      name: "Delete “Be strong”? Its tasks, milestones and check-ins go with it. There's no undo.",
    })
    expect(deleteGoal).not.toHaveBeenCalled()
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledOnce())
    expect(deleteGoal).toHaveBeenCalledExactlyOnceWith('goal-strong')
    await expect(getGoal('goal-strong')).rejects.toBeInstanceOf(NotFoundError)
    expect((await getWeek()).tasks.some((task) => task.goalId === 'goal-strong')).toBe(false)
    expect(await planStore().responses.get('goal/goal-strong')).toBeUndefined()
  })

  it('is offered on a goal that has ended', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'End goal' }))
    await user.click(within(screen.getByRole('dialog', { name: 'End goal' })).getByRole('button', { name: 'End it for now' }))

    expect(await screen.findByRole('button', { name: 'Delete goal' })).toBeDefined()
  })

  it('sends nothing on Cancel', async () => {
    const user = userEvent.setup()
    const { onBack } = renderGoal()

    await askToDelete(user)
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Be strong”/ })).getByRole('button', { name: 'Cancel' }))

    expect(deleteGoal).not.toHaveBeenCalled()
    expect(onBack).not.toHaveBeenCalled()
  })

  it("stays, with a message, when it can't be deleted", async () => {
    vi.mocked(deleteGoal).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    const { onBack } = renderGoal()

    await askToDelete(user)
    await user.click(within(screen.getByRole('dialog', { name: /^Delete “Be strong”/ })).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText("Couldn't delete that. Try again.")).toBeDefined()
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()
  })
})

describe('GoalDetail, pause and end', () => {
  it('pauses and resumes from the actions', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(await screen.findByText('Building · Paused')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(await screen.findByText('Building')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined()
  })

  it('says what left this week on Pause, and a tap on that undoes it (H7)', async () => {
    const week = await getWeek()
    await planStore().weeks.put(week.week, week)
    const left = week.tasks.filter((task) => task.goalId === 'goal-strong' && task.state === 'open').length
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Pause' }))
    const line = `Paused. Its ${left} sessions left this week. Tap to undo.`
    await user.click(await screen.findByRole('button', { name: line }))

    expect(await screen.findByText('Building')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined()
    expect(resumeGoal).toHaveBeenCalledWith('goal-strong')
  })

  it("doesn't count a session ticked off while it waits to send", async () => {
    const week = await getWeek()
    await planStore().weeks.put(week.week, week)
    const open = week.tasks.filter((task) => task.goalId === 'goal-strong' && task.state === 'open')
    vi.mocked(checkOffTask).mockRejectedValueOnce(new Error('offline'))
    await enqueue({ kind: 'checkOff', id: 'c1', taskId: open[0].id, checkOff: { completedOn: TODAY, completedAt: `${TODAY}T09:00:00` } })
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Pause' }))
    const left = open.length - 1
    expect(await screen.findByText(`Paused. Its ${left === 1 ? 'session' : `${left} sessions`} left this week. Tap to undo.`)).toBeDefined()
  })

  it('ends as reached from a sheet that leads with what was achieved', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'End goal' }))
    const sheet = screen.getByRole('dialog', { name: 'End goal' })
    expect(within(sheet).getByText('Started at: Bench 145, squat 275, deadlift 315')).toBeDefined()
    expect(within(sheet).getByText('Latest: Bench 152, squat 300, deadlift 340 · Nov 6')).toBeDefined()
    expect(within(sheet).getByText('1 of 6 milestones hit')).toBeDefined()
    await user.click(within(sheet).getByRole('button', { name: 'I reached it' }))

    expect(await screen.findByText('Reached Nov 11')).toBeDefined()
    expect(screen.getByText('What’s next for Be fit?')).toBeDefined()
    for (const name of ['Pause', 'End goal', 'Check in', '+ Add milestone']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(within(screen.getByRole('region', { name: 'Milestones' })).getByText('6 of 6 hit')).toBeDefined()
  })

  it('reopens a goal reached by mistake, as it was', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'End goal' }))
    await user.click(within(screen.getByRole('dialog', { name: 'End goal' })).getByRole('button', { name: 'I reached it' }))
    await user.click(await screen.findByRole('button', { name: 'Reopen' }))

    expect(await screen.findByRole('button', { name: 'Check in' })).toBeDefined()
    expect(screen.getByRole('region', { name: 'Not yet' })).toBeDefined()
    expect(within(screen.getByRole('region', { name: 'Milestones' })).getByText('1 of 6 hit')).toBeDefined()
  })

  it('ends for now, reading Not yet with what was achieved, and goes again', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'End goal' }))
    await user.click(within(screen.getByRole('dialog', { name: 'End goal' })).getByRole('button', { name: 'End it for now' }))

    expect(await screen.findByText('Not yet.')).toBeDefined()
    expect(screen.getByText('1 of 6 milestones hit')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/missed|failed|behind|overdue/i)

    await user.click(screen.getByRole('button', { name: 'Go again' }))
    expect(await screen.findByRole('button', { name: 'Check in' })).toBeDefined()
  })

  it('cancel leaves the goal as it was', async () => {
    const user = userEvent.setup()
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'End goal' }))
    await user.click(within(screen.getByRole('dialog', { name: 'End goal' })).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined()
  })
})

describe('GoalDetail, a failed load or save', () => {
  it("keeps a load failure until it's tapped", async () => {
    fakeTimeouts()
    vi.mocked(getGoal).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGoal()

    const message = await screen.findByRole('button', { name: "Couldn't load this goal. Try again in a moment." })
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.getByRole('status')).toBeDefined()

    await user.click(message)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says so above the tab bar, and lets it go after a few seconds', async () => {
    fakeTimeouts()
    vi.mocked(setWeeklyTarget).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGoal()

    const target = await screen.findByRole('region', { name: 'Weekly target' })
    await user.click(within(target).getByRole('button', { name: 'Edit weekly target' }))
    const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
    await user.clear(within(sheet).getByRole('textbox', { name: 'How many a week' }))
    await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '4')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    const message = await screen.findByRole('status')
    expect(message.className).toBe('screen-message')
    expect(message.textContent).toBe("Couldn't save that. Try again.")

    act(() => vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe("GoalDetail, a quitting goal's record", () => {
  let goalId: string

  beforeEach(async () => {
    goalId = (await createGoal({ label: 'Quit sugar', measurableLine: '30 days', type: 'quitting', startDate: '2026-10-20' })).id
    await answerQuitDay(goalId, '2026-11-09', true)
    await answerQuitDay(goalId, '2026-11-10', true)
    vi.mocked(answerQuitDay).mockClear()
    vi.mocked(getGoal).mockClear()
  })

  const record = () => screen.findByRole('region', { name: 'Recent days' })

  it('shows the run and the last days, newest first, a day with no answer as a dash', async () => {
    renderGoal(goalId, { screen: 'aspirations' })
    const days = within(await record()).getAllByRole('button')

    expect(screen.getByText('2 days held · 20 not answered')).toBeDefined()
    expect(screen.queryByText(/^Since/)).toBeNull()
    expect(days).toHaveLength(23)
    expect(days.slice(0, 3).map((day) => day.textContent)).toEqual(['Today–', 'YesterdayHeld', 'Mon, Nov 9Held'])
  })

  it('answers a day two weeks back: it shows at once, and the run comes from the next read', async () => {
    const user = userEvent.setup()
    renderGoal(goalId, { screen: 'aspirations' })
    await user.click(within(await record()).getByRole('button', { name: /^Wed, Oct 28/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Wed, Oct 28' })

    await user.click(within(sheet).getByRole('button', { name: 'Slipped' }))
    await user.click(within(sheet).getByRole('button', { name: 'Strong' }))

    expect(answerQuitDay).toHaveBeenCalledWith(goalId, '2026-10-28', false)
    expect(within(sheet).getByRole('button', { name: 'Strong' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(within(sheet).getByRole('button', { name: 'Done' }))
    expect(within(await record()).getByRole('button', { name: /^Wed, Oct 28/ }).textContent).toBe('Wed, Oct 28SlippedStrong urge')
    expect(await screen.findByText('2 days held · 11 not answered')).toBeDefined()
  })

  it('shows nothing of the kind for a building goal', async () => {
    renderGoal()
    await screen.findByRole('heading', { level: 1, name: 'Be strong' })

    expect(screen.queryByRole('region', { name: 'Recent days' })).toBeNull()
  })
})

describe('GoalDetail, a slipped deadline (spec 036)', () => {
  beforeEach(() => {
    vi.mocked(updateGoal).mockClear()
  })

  async function card() {
    renderGoal('goal-look-good')
    return screen.findByRole('region', { name: 'This one slipped' })
  }

  it('asks first, under the header, saying when the deadline was, with two answers', async () => {
    const slipped = await card()

    expect(within(slipped).getByText('The deadline was Fri, Nov 6.')).toBeDefined()
    expect(within(slipped).getAllByRole('button').map((button) => button.textContent)).toEqual(['Push it back', 'End it for now'])
    const sections = [...document.querySelectorAll('main > section, main > div')]
    expect(sections[0]).toBe(slipped)
    expect(document.body.textContent).not.toMatch(/missed/i)
  })

  it('pushes it back to a day from today on, and the card goes', async () => {
    const user = userEvent.setup()
    const slipped = await card()

    await user.click(within(slipped).getByRole('button', { name: 'Push it back' }))
    const sheet = screen.getByRole('dialog', { name: 'Push it back' })
    expect(unlabelledControls(sheet)).toEqual([]) // #122
    const day = within(sheet).getByLabelText('New deadline')
    expect(day).toHaveProperty('value', '')
    expect(day).toHaveProperty('min', TODAY)
    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    fireEvent.change(day, { target: { value: '2026-11-20' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('region', { name: 'This one slipped' })).toBeNull())
    expect(vi.mocked(updateGoal).mock.calls[0]).toMatchObject(['goal-look-good', { deadline: '2026-11-20' }])
  })

  it('won’t save a deadline typed in the past, which would leave the goal slipped', async () => {
    const user = userEvent.setup()
    const slipped = await card()

    await user.click(within(slipped).getByRole('button', { name: 'Push it back' }))
    const sheet = screen.getByRole('dialog', { name: 'Push it back' })
    fireEvent.change(within(sheet).getByLabelText('New deadline'), { target: { value: '2026-11-10' } })

    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    fireEvent.submit(within(sheet).getByLabelText('New deadline').closest('form')!)
    expect(updateGoal).not.toHaveBeenCalled()
  })

  it('cancels a push back with nothing sent', async () => {
    const user = userEvent.setup()
    const slipped = await card()

    await user.click(within(slipped).getByRole('button', { name: 'Push it back' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Push it back' })).getByRole('button', { name: 'Cancel' }))

    expect(updateGoal).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'This one slipped' })).toBeDefined()
  })

  it('ends the goal for now, with Go again there', async () => {
    const user = userEvent.setup()
    const slipped = await card()

    await user.click(within(slipped).getByRole('button', { name: 'End it for now' }))

    expect(await screen.findByRole('button', { name: 'Go again' })).toBeDefined()
    expect(screen.queryByRole('region', { name: 'This one slipped' })).toBeNull()
  })

  it('keeps the card, with the message, when the push back fails', async () => {
    vi.mocked(updateGoal).mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    const slipped = await card()

    await user.click(within(slipped).getByRole('button', { name: 'Push it back' }))
    const sheet = screen.getByRole('dialog', { name: 'Push it back' })
    fireEvent.change(within(sheet).getByLabelText('New deadline'), { target: { value: '2026-11-20' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect((await screen.findByRole('status')).textContent).toBe("Couldn't save that. Try again.")
    expect(screen.getByRole('region', { name: 'This one slipped' })).toBeDefined()
  })

  it('shows no card on a paused goal past its deadline', async () => {
    await pauseGoal('goal-look-good')
    renderGoal('goal-look-good')

    expect(await screen.findByRole('button', { name: 'Resume' })).toBeDefined()
    expect(screen.queryByRole('region', { name: 'This one slipped' })).toBeNull()
  })
})

describe("GoalDetail, a one-off goal's steps (spec 031)", () => {
  beforeEach(() => {
    resetQueue()
  })

  async function steps() {
    renderGoal('goal-garage', { screen: 'aspirations' })
    return screen.findByRole('region', { name: 'Steps' })
  }

  function stepCheck(section: HTMLElement, title: string) {
    return within(section).getByRole('checkbox', { name: title })
  }

  it('lists each step in the order added, saying where it is, with no timeline or check-in', async () => {
    const section = await steps()

    expect(within(section).getAllByRole('checkbox').map((box) => [box.getAttribute('aria-label'), box.getAttribute('aria-checked')])).toEqual([
      ['Empty the left wall', 'true'],
      ['Sort into keep, donate and dump', 'true'],
      ['Sell the table saw', 'true'],
      ['Haul boxes to the dump', 'false'],
      ['Sort the garage shelves', 'false'],
      ['Put up the shelves', 'false'],
    ])
    expect(within(section).getByText('Fri, Nov 13')).toBeDefined()
    expect(within(section).getByText("In this week's bank")).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Milestones' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Next check-in' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull()
  })

  // Its bank step carried over into the new week, which is this week now (spec 118).
  it("after a Thursday wrap-up, still reads a carried-over step as in this week's bank, and ticks it", async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 9, 0))
    await planNextWeek('2026-11-16')
    await wrapUpWeek('2026-11-09')
    await planStore().weeks.put('2026-11-16', await getWeek())

    const section = await steps()

    await waitFor(() => expect(within(section).getAllByText("In this week's bank").length).toBeGreaterThan(0))
    expect(within(section).queryByText("In next week's bank")).toBeNull()
    const banked = within(section)
      .getAllByRole('checkbox')
      .filter((box) => box.closest('li')?.textContent?.includes("In this week's bank"))
    expect(banked.every((box) => !box.hasAttribute('disabled'))).toBe(true)
  })

  it('ticks and unticks a step at once, and the count follows', async () => {
    const user = userEvent.setup()
    const section = await steps()

    await user.click(stepCheck(section, 'Put up the shelves'))
    expect(stepCheck(section, 'Put up the shelves').getAttribute('aria-checked')).toBe('true')
    expect(within(section).getByText('4 of 6 done')).toBeDefined()

    await user.click(stepCheck(section, 'Put up the shelves'))
    expect(stepCheck(section, 'Put up the shelves').getAttribute('aria-checked')).toBe('false')
    expect(within(section).getByText('3 of 6 done')).toBeDefined()
  })

  async function openStep(section: HTMLElement, title: string, heading: string) {
    await userEvent.setup().click(within(section).getByRole('button', { name: new RegExp(`^${title}`) }))
    return screen.getByRole('dialog', { name: heading })
  }

  it('opens a step in the task sheet: Step 6 of 6, When with Later, and Order (spec 113)', async () => {
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')

    expect(within(sheet).getByRole('radio', { name: 'Later' })).toHaveProperty('checked', true)
    expect(within(sheet).getByText('6th of 6')).toBeDefined()
    expect(within(sheet).getByRole('button', { name: 'Move down' })).toHaveProperty('disabled', true)
    expect(within(sheet).queryByRole('button', { name: 'Swap' })).toBeNull()
    expect(within(sheet).queryByRole('button', { name: /^From / })).toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Not doing it' })).toBeDefined()
    expect(within(sheet).getByRole('button', { name: 'Delete (made by mistake)' })).toBeDefined()
  })

  it('puts a waiting step on a day from its sheet, shown at once', async () => {
    const user = userEvent.setup()
    const { onOpenDay } = renderGoal('goal-garage', { screen: 'aspirations' })
    const section = await screen.findByRole('region', { name: 'Steps' })

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
    const day = within(sheet).getByLabelText('Day')
    expect(day).toHaveProperty('value', TODAY)
    expect(day).toHaveProperty('min', TODAY)
    fireEvent.change(day, { target: { value: '2026-11-13' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(queued()[0]).toMatchObject({ kind: 'place', taskId: 'task-shelves-up', day: '2026-11-13' })
    expect(await within(section).findAllByText('Fri, Nov 13')).toHaveLength(2)
    expect(screen.getByText('Set for Fri, Nov 13.')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Set for Fri, Nov 13.' }))
    expect(onOpenDay).toHaveBeenCalledWith('2026-11-13')
  })

  it("puts a waiting step in this week's bank, and sends one on a day Later", async () => {
    const user = userEvent.setup()
    const section = await steps()

    let sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('radio', { name: 'In the bank' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    sheet = await openStep(section, 'Haul boxes to the dump', 'Step 4 of 6')
    await user.click(within(sheet).getByRole('radio', { name: 'Later' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(queued().map((change) => change.kind)).toEqual(['toBank', 'later'])
    expect(within(section).getAllByText("In this week's bank")).toHaveLength(2)
    expect(within(section).getByText('Not in a week yet')).toBeDefined()
  })

  it("can't tick a step put on a day in a week that hasn't started", async () => {
    const user = userEvent.setup()
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('radio', { name: 'On a day' }))
    fireEvent.change(within(sheet).getByLabelText('Day'), { target: { value: '2026-11-17' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await within(section).findByText('Tue, Nov 17')).toBeDefined()
    expect(stepCheck(section, 'Put up the shelves')).toHaveProperty('disabled', true)
    expect(stepCheck(section, 'Sort the garage shelves')).toHaveProperty('disabled', false)
  })

  it('moves a step up from its sheet, and the sheet says its new place', async () => {
    const user = userEvent.setup()
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('button', { name: 'Move up' }))

    expect(await within(sheet).findByText('5th of 6')).toBeDefined()
    expect(within(section).getAllByRole('checkbox').map((box) => box.getAttribute('aria-label')).slice(4)).toEqual([
      'Put up the shelves',
      'Sort the garage shelves',
    ])
  })

  it('deletes a step once asked', async () => {
    const user = userEvent.setup()
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('button', { name: 'Delete (made by mistake)' }))
    const asking = screen.getByRole('dialog', { name: 'Delete “Put up the shelves”? It goes as if it was never made.' })
    await user.click(within(asking).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(within(section).queryByText('Put up the shelves')).toBeNull())
    expect(within(section).getByText('3 of 5 done')).toBeDefined()
  })

  it('drops a step with Not doing it, once asked', async () => {
    const user = userEvent.setup()
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    await user.click(within(sheet).getByRole('button', { name: 'Not doing it' }))
    const asking = screen.getByRole('dialog', { name: /^Not doing “Put up the shelves”\?/ })
    await user.click(within(asking).getByRole('button', { name: 'Not doing it' }))

    await waitFor(() => expect(within(section).queryByText('Put up the shelves')).toBeNull())
  })

  it('adds steps one after another: Later first, the sheet staying open with What cleared and focused (spec 113)', async () => {
    const user = userEvent.setup()
    const section = await steps()

    await user.click(within(section).getByRole('button', { name: '+ Add step' }))
    const sheet = screen.getByRole('dialog', { name: 'Add step' })
    expect(within(sheet).getByText('For Clear out the garage. The sheet stays open for the next one.')).toBeDefined()
    expect(within(sheet).getByRole('radio', { name: 'Later' })).toHaveProperty('checked', true)
    expect(within(sheet).queryByRole('button', { name: 'Task' })).toBeNull()
    expect(within(sheet).queryByLabelText('Goal')).toBeNull()
    await user.type(within(sheet).getByLabelText('What'), 'Book the movers')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('dialog', { name: 'Add step' })).toBe(sheet)
    expect(within(sheet).getByRole('status').textContent).toBe('Step added.')
    expect(within(sheet).getByLabelText('What')).toHaveProperty('value', '')
    expect(document.activeElement).toBe(within(sheet).getByLabelText('What'))
    expect(within(sheet).getByRole('radio', { name: 'Later' })).toHaveProperty('checked', true)

    await user.click(within(sheet).getByRole('radio', { name: 'In the bank' }))
    await user.type(within(sheet).getByLabelText('What'), 'Buy hooks')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(within(section).getByText('Book the movers')).toBeDefined()
    expect(within(section).getByText('Buy hooks')).toBeDefined()
    expect(within(section).getByText('3 of 8 done')).toBeDefined()
    expect(queued().map((change) => change.kind)).toEqual(['addTask', 'addTask', 'toBank'])
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Add step' })).toBeNull()
  })

  it('reads No steps yet on a one-off goal with none', async () => {
    store.tasks = store.tasks.filter((task) => task.goalId !== 'goal-garage')
    const section = await steps()

    expect(within(section).getByText('No steps yet')).toBeDefined()
  })

  it("shows a paused goal's steps read-only, with no Add step", async () => {
    await pauseGoal('goal-garage')
    const section = await steps()

    expect(stepCheck(section, 'Put up the shelves')).toHaveProperty('disabled', true)
    expect(within(section).queryByRole('button', { name: '+ Add step' })).toBeNull()
  })

  it("keeps Delete on a paused goal's step, and nothing else", async () => {
    await pauseGoal('goal-garage')
    const section = await steps()

    const sheet = await openStep(section, 'Put up the shelves', 'Step 6 of 6')
    expect(within(sheet).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(within(sheet).queryByRole('button', { name: 'Move up' })).toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Delete (made by mistake)' })).toBeDefined()
  })

  it('shows a step ticked on Today done when the page opens', async () => {
    await checkOffTask('task-dump', { completedAt: new Date().toISOString(), completedOn: TODAY })

    const section = await steps()

    expect(stepCheck(section, 'Haul boxes to the dump').getAttribute('aria-checked')).toBe('true')
    expect(within(section).getByText('4 of 6 done')).toBeDefined()
  })
})

describe('GoalDetail, edit goal (#114)', () => {
  beforeEach(() => {
    vi.mocked(updateGoal).mockClear()
  })

  function editSheet() {
    return screen.getByRole('dialog', { name: 'Edit goal' })
  }

  it('opens from Edit in the header, filled in, and saves a rename and a move', async () => {
    const user = userEvent.setup()
    renderGoal('goal-strong', { screen: 'today' })

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))
    const sheet = editSheet()
    expect((within(sheet).getByLabelText('Goal') as HTMLInputElement).value).toBe('Be strong')
    expect((within(sheet).getByLabelText('Where you started') as HTMLInputElement).value).toBe('Bench 145, squat 275, deadlift 315')
    await within(sheet).findByRole('option', { name: 'Keep a calm home' })
    expect(within(sheet).queryByRole('option', { name: /Speak Spanish/ })).toBeNull()

    const name = within(sheet).getByLabelText('Goal')
    await user.clear(name)
    await user.type(name, 'Be stronger')
    await user.selectOptions(within(sheet).getByLabelText('What’s this for?'), 'asp-home')
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Be stronger' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Keep a calm home ›' })).toBeDefined()
    expect(vi.mocked(updateGoal).mock.calls[0]).toMatchObject(['goal-strong', { label: 'Be stronger', aspirationId: 'asp-home' }])
  })

  it('opens from the timeline’s Start and Goal rows', async () => {
    const user = userEvent.setup()
    renderGoal()

    const section = await timeline()
    await user.click(within(section).getByRole('button', { name: /^Start/ }))
    expect(editSheet()).toBeDefined()
    await user.click(within(editSheet()).getByRole('button', { name: 'Cancel' }))

    await user.click(within(section).getByRole('button', { name: /^Bench 175, squat 350, deadlift 400/ }))
    expect(editSheet()).toBeDefined()
  })

  it('checks in on the goal itself from Next check-in, its row opening Edit goal', async () => {
    const user = userEvent.setup()
    renderGoal('goal-look-good')

    for (const line of ['Body fat at 19%', 'Body fat at 17%']) {
      const checkIn = await screen.findByRole('region', { name: 'Next check-in' })
      await user.click(within(checkIn).getByRole('button', { name: 'Check in' }))
      await user.click(within(screen.getByRole('dialog', { name: line })).getByRole('button', { name: 'Hit it' }))
    }
    await user.click(within(await timeline()).getByRole('button', { name: /^Body fat at 15%/ }))

    expect(editSheet()).toBeDefined()
    expect(screen.queryByRole('dialog', { name: 'Body fat at 15%' })).toBeNull()
  })

  it('limits the deadline to the start and every milestone’s date', async () => {
    const user = userEvent.setup()
    renderGoal('goal-endurance')

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))

    const { goal, milestones } = await getGoal('goal-endurance')
    const deadline = within(editSheet()).getByLabelText('Deadline (optional)')
    expect(deadline.getAttribute('min')).toBe(deadlineMin(goal, milestones))
  })

  it('says so in the sheet when the save fails, keeping what was typed', async () => {
    const user = userEvent.setup()
    vi.mocked(updateGoal).mockRejectedValueOnce(new Error('offline'))
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))
    const name = within(editSheet()).getByLabelText('Goal')
    await user.clear(name)
    await user.type(name, 'Be stronger')
    await user.click(within(editSheet()).getByRole('button', { name: 'Save' }))

    expect(await within(editSheet()).findByText("Couldn't save that. Try again.")).toBeDefined()
    expect((within(editSheet()).getByLabelText('Goal') as HTMLInputElement).value).toBe('Be stronger')
    expect(screen.getByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()

    await user.click(within(editSheet()).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Be stronger' })).toBeDefined()
    expect(screen.queryByRole('dialog', { name: 'Edit goal' })).toBeNull()
  })

  it('says so in the sheet when another save is still on its way', async () => {
    const user = userEvent.setup()
    vi.mocked(pauseGoal).mockReturnValueOnce(new Promise(() => {}))
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: 'Edit goal' }))
    await user.click(within(editSheet()).getByRole('button', { name: 'Save' }))

    expect(await within(editSheet()).findByText("Couldn't save that. Try again.")).toBeDefined()
    expect(updateGoal).not.toHaveBeenCalled()
  })

  it('starts each opening without the last failure', async () => {
    const user = userEvent.setup()
    vi.mocked(updateGoal).mockRejectedValueOnce(new Error('offline'))
    renderGoal()

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))
    await user.click(within(editSheet()).getByRole('button', { name: 'Save' }))
    await within(editSheet()).findByText("Couldn't save that. Try again.")
    await user.click(within(editSheet()).getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Edit goal' }))

    expect(within(editSheet()).queryByText("Couldn't save that. Try again.")).toBeNull()
  })

  it('asks a one-off goal Done when, and not where it started', async () => {
    const user = userEvent.setup()
    renderGoal('goal-passport', { screen: 'aspirations' })

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))

    expect(within(editSheet()).getByLabelText('Done when')).toBeDefined()
    expect(within(editSheet()).queryByLabelText('Where you started')).toBeNull()
    expect(within(editSheet()).getByText(/^One-off goal\. To change the type/)).toBeDefined()
  })

  it('edits a reached goal, which can stay under its retired aspiration', async () => {
    const user = userEvent.setup()
    renderGoal('goal-spanish-a2', { screen: 'aspirations' })

    await user.click(await screen.findByRole('button', { name: 'Edit goal' }))

    const select = within(editSheet()).getByLabelText('What’s this for?') as HTMLSelectElement
    await within(editSheet()).findByRole('option', { name: 'Be fit' })
    expect(select.selectedOptions[0].textContent).toBe('Speak Spanish (retired)')
  })
})
