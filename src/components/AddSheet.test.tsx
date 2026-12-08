import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addRecurringItem, addTask, getChoices } from '../api/client.ts'
import { readBank, readDay } from '../test/plan.ts'
import { resetStore, store } from '../api/mockStore.ts'
import type { AddOrigin, OnSaved } from '../hooks/useAdd.ts'
import { AddSheet } from './AddSheet.tsx'
import { isFixedDay, repeatText } from '../domain/recurring.ts'
import { unlabelledControls } from '../test/labels.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    addTask: vi.fn(actual.addTask),
    addRecurringItem: vi.fn(actual.addRecurringItem),
    getChoices: vi.fn(actual.getChoices),
  }
})

const TODAY = '2026-11-11'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
})

// Opens and closes the sheet the way App does.
type HarnessProps = { opening: AddOrigin; onSaved: OnSaved; onChanged: () => void }

function Harness({ opening, onSaved, onChanged }: HarnessProps) {
  const [origin, setOrigin] = useState<AddOrigin>()
  return (
    <>
      <button type="button" onClick={() => setOrigin(opening)}>
        Open
      </button>
      <AddSheet
        origin={origin}
        today={TODAY}
        onSaved={(...saved) => {
          setOrigin(undefined)
          onSaved(...saved)
        }}
        onChanged={onChanged}
        onClose={() => setOrigin(undefined)}
      />
    </>
  )
}

async function openSheet(placement: AddOrigin['placement'] = 'inBank', opening: Partial<AddOrigin> = {}) {
  const user = userEvent.setup()
  const onSaved = vi.fn()
  const onChanged = vi.fn()
  render(<Harness opening={{ placement, ...opening }} onSaved={onSaved} onChanged={onChanged} />)
  await user.click(screen.getByRole('button', { name: 'Open' }))
  return { user, onSaved, onChanged }
}

describe('AddSheet', () => {
  it('opens titled Add on the Task tab, with What focused and Save disabled', async () => {
    await openSheet()

    expect(screen.getByRole('dialog', { name: 'Add' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Task' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'What' }))
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  })

  it('starts in the bank, or on today when opened for today', async () => {
    await openSheet('inBank')
    expect(screen.getByRole('radio', { name: 'In the bank' })).toHaveProperty('checked', true)
  })

  it('starts on today when opened for today', async () => {
    await openSheet('onToday')
    expect(screen.getByRole('radio', { name: 'On today' })).toHaveProperty('checked', true)
  })

  it('starts on the day and goal the page implies', async () => {
    await openSheet('onADay', { day: '2026-11-13', goalId: 'goal-strong' })

    expect(screen.getByRole('radio', { name: 'On a day' })).toHaveProperty('checked', true)
    expect(screen.getByLabelText('Day')).toHaveProperty('value', '2026-11-13')
    expect(await screen.findByRole('radio', { name: 'Be strong' })).toHaveProperty('checked', true)
  })

  it('offers When as one group of three, in order, with the goal chips after it', async () => {
    await openSheet()

    const when = screen.getByRole('group', { name: 'When' })
    expect(within(when).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent)).toEqual([
      'On today',
      'In the bank',
      'On a day',
    ])
    const goals = screen.getByRole('group', { name: 'For a goal (optional)' })
    expect(when.compareDocumentPosition(goals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(goals).getByRole('radio', { name: 'None' })).toHaveProperty('checked', true)
  })

  it('shows one field for each choice, and a line saying what happens', async () => {
    const { user } = await openSheet()
    expect(screen.getByLabelText('Due by (optional)')).toBeDefined()
    expect(screen.queryByLabelText('Time (optional)')).toBeNull()
    expect(screen.getByText("It waits in this week's bank until you put it on a day.")).toBeDefined()

    await user.click(screen.getByRole('radio', { name: 'On today' }))
    expect(screen.getByLabelText('Time (optional)')).toBeDefined()
    expect(screen.queryByLabelText('Due by (optional)')).toBeNull()
    expect(screen.queryByLabelText('Day')).toBeNull()
    expect(screen.getByText("It goes on today's list.")).toBeDefined()

    await user.click(screen.getByRole('radio', { name: 'On a day' }))
    expect(screen.getByLabelText('Day')).toHaveProperty('min', TODAY)
    expect(screen.getByLabelText('Time (optional)')).toBeDefined()
    expect(screen.queryByLabelText('Due by (optional)')).toBeNull()
    expect(screen.getByText('It stays on that day, and the rest of the day is planned around it.')).toBeDefined()
  })

  it('keeps Save off on a day until there is a day', async () => {
    const { user } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Dentist cleaning')
    await user.click(screen.getByRole('radio', { name: 'On a day' }))

    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    await user.type(screen.getByLabelText('Day'), '2026-12-12')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false)
  })

  it('keeps what was typed in each when switching back and forth', async () => {
    const { user } = await openSheet()
    await user.type(screen.getByLabelText('Due by (optional)'), '2026-11-20')
    await user.click(screen.getByRole('radio', { name: 'On a day' }))
    await user.type(screen.getByLabelText('Day'), '2026-12-12')
    await user.type(screen.getByLabelText('Time (optional)'), '15:00')

    await user.click(screen.getByRole('radio', { name: 'In the bank' }))
    expect(screen.getByLabelText('Due by (optional)')).toHaveProperty('value', '2026-11-20')
    await user.click(screen.getByRole('radio', { name: 'On today' }))
    expect(screen.getByLabelText('Time (optional)')).toHaveProperty('value', '15:00')
    await user.click(screen.getByRole('radio', { name: 'On a day' }))
    expect(screen.getByLabelText('Day')).toHaveProperty('value', '2026-12-12')
  })

  it('saves a task on a day by a time, and says which day', async () => {
    const { user, onSaved } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Dentist cleaning')
    await user.type(screen.getByLabelText('Due by (optional)'), '2026-11-20')
    await user.click(screen.getByRole('radio', { name: 'On a day' }))
    await user.type(screen.getByLabelText('Day'), '2026-12-12')
    await user.type(screen.getByLabelText('Time (optional)'), '15:00')
    await user.selectOptions(screen.getByRole('combobox', { name: 'By or at' }), 'by')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Set for Sat, Dec 12.', undefined, '2026-12-12'))
    expect(vi.mocked(addTask)).toHaveBeenLastCalledWith(
      { title: 'Dentist cleaning', day: '2026-12-12', timeOfDay: { kind: 'by', time: '15:00' } },
      expect.any(String),
    )
  })

  it('says "Added to today." for a task on a day that is today', async () => {
    const { user, onSaved } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Call the vet')
    await user.click(screen.getByRole('radio', { name: 'On a day' }))
    await user.type(screen.getByLabelText('Day'), TODAY)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaved).toHaveBeenCalledWith('Added to today.', undefined, TODAY)
  })

  it("saves a title alone to this week's bank and closes", async () => {
    const { user, onSaved } = await openSheet()

    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Fill out my ballot')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaved).toHaveBeenCalledWith("Added to this week's bank.")
    expect((await readBank()).tasks.map((task) => task.title)).toContain('Fill out my ballot')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('saves the goal and a time on today, and no due date typed for the bank', async () => {
    const { user, onSaved } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Book a gym class')
    await user.type(screen.getByLabelText('Due by (optional)'), '2026-11-13')
    await user.click(await screen.findByRole('radio', { name: 'Be strong' }))
    await user.click(screen.getByRole('radio', { name: 'On today' }))
    await user.type(screen.getByLabelText('Time (optional)'), '18:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaved).toHaveBeenCalledWith('Added to today.', undefined, TODAY)
    const added = (await readDay(TODAY)).tasks.find((task) => task.title === 'Book a gym class')
    expect(added).toMatchObject({ goalId: 'goal-strong', dueDate: null, timeOfDay: { kind: 'at', time: '18:00' }, placedByHand: true })
  })

  it('tells apart goals that share a label by their line', async () => {
    const strong = store.goals.find((goal) => goal.id === 'goal-strong')!
    store.goals.push({ ...strong, id: 'goal-strong-2', measurableLine: 'Bench 200' })
    await openSheet()

    const chips = await screen.findAllByRole('radio', { name: /^Be strong/ })
    expect(chips.map((chip) => chip.closest('label')?.textContent)).toEqual([`Be strong${strong.measurableLine}`, 'Be strongBench 200'])
  })

  it('keeps what was typed when switching tabs, and starts over after closing', async () => {
    const { user } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Fill out my ballot')

    await user.click(screen.getByRole('button', { name: 'Goal' }))
    expect(screen.queryByRole('textbox', { name: 'What' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Task' }))
    expect(screen.getByRole('textbox', { name: 'What' })).toHaveProperty('value', 'Fill out my ballot')

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Open' }))

    expect(screen.getByRole('textbox', { name: 'What' })).toHaveProperty('value', '')
  })

  it("says so under the goal chips when the goals can't load", async () => {
    vi.mocked(getChoices).mockRejectedValueOnce(new Error('offline'))
    await openSheet()

    expect(await screen.findByText("Couldn't load your goals. Try again in a moment.")).toBeDefined()
    expect(screen.getByRole('group', { name: 'For a goal (optional)' }).getAttribute('aria-describedby')).toBe(
      screen.getByText("Couldn't load your goals. Try again in a moment.").id,
    )
  })

  it("saves a task even when it can't be sent, and says where it goes", async () => {
    vi.mocked(addTask).mockRejectedValue(new Error('offline'))
    const { user, onSaved } = await openSheet()
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Fill out my ballot')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaved).toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
    vi.mocked(addTask).mockReset()
  })
})

describe('AddSheet on the Goal tab', () => {
  async function openGoalTab() {
    const opened = await openSheet()
    await opened.user.click(screen.getByRole('button', { name: 'Goal' }))
    return opened
  }

  function aspirationChip(name: string) {
    return within(screen.getByRole('group', { name: 'What’s this for?' })).getByRole('radio', { name })
  }

  it('asks what kind of goal first: three cards that say what each is, leaving focus on the tab', async () => {
    await openGoalTab()

    const kinds = screen.getByRole('group', { name: 'What kind of goal?' })
    const cards = within(kinds).getAllByRole('button')
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['Building', 'Quitting', 'One-off'])
    expect(screen.getByRole('button', { name: 'Building' }).textContent).toContain('Get better at something, week by week: lift more, run faster, save more.')
    expect(screen.getByRole('button', { name: 'Quitting' }).textContent).toContain('Stop a habit and keep it stopped.')
    expect(screen.getByRole('button', { name: 'One-off' }).textContent).toContain('Finish something once: a trip, a project, a move.')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Goal' }))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('keeps the type at the top once picked, with focus on it, so no keyboard comes up', async () => {
    const { user } = await openGoalTab()

    await user.click(screen.getByRole('button', { name: 'Building' }))

    const kinds = screen.getByRole('group', { name: 'Kind of goal' })
    expect(within(kinds).getByRole('button', { name: 'Building' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(within(kinds).getByRole('button', { name: 'Building' }))
    expect(screen.getByText('Get better at something, week by week: lift more, run faster, save more.')).toBeDefined()
  })

  it.each([
    ['Building', 'Run 10k in under 50 minutes', 'How you’ll know you’ve got there', 'A 10k in under 50:00', 'Where are you now? (optional)', '10k in 58 minutes'],
    ['Quitting', 'No phone in bed', 'How you’ll know you’ve got there', 'A month of nights without it', 'How often now? (optional)', 'Most nights'],
    ['One-off', 'Family trip to Yellowstone', 'Done when', 'Home, with the photos', undefined, undefined],
  ])("shows a %s goal's own fields and examples, with no label line", async (type, goal, lineLabel, line, nowLabel, now) => {
    const { user } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: type }))

    expect(screen.getByRole('textbox', { name: 'Goal' }).getAttribute('placeholder')).toBe(goal)
    expect(screen.getByRole('textbox', { name: lineLabel }).getAttribute('placeholder')).toBe(line)
    if (nowLabel) expect(screen.getByRole('textbox', { name: nowLabel }).getAttribute('placeholder')).toBe(now)
    else expect(screen.queryByRole('textbox', { name: /now\?/ })).toBeNull()
    expect(screen.queryByText('Label:')).toBeNull()
  })

  it('needs the goal and how you’ll know', async () => {
    const { user } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: 'Quitting' }))

    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Quit sugar')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    await user.type(screen.getByRole('textbox', { name: 'How you’ll know you’ve got there' }), '30 days without')

    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false)
  })

  it("shows each type's own fields, and the type can be changed", async () => {
    const { user } = await openGoalTab()

    await user.click(screen.getByRole('button', { name: 'Building' }))
    expect(screen.getByRole('group', { name: 'Weekly target' })).toBeDefined()
    expect(screen.getByRole('textbox', { name: 'How many a week' })).toHaveProperty('value', '3')
    expect(screen.getByRole('textbox', { name: 'Of what' }).getAttribute('placeholder')).toBe('runs')
    expect(screen.queryByLabelText('Start date')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Quitting' }))
    expect(screen.getByRole('button', { name: 'Quitting' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('group', { name: 'Weekly target' })).toBeNull()
    expect(screen.getByLabelText('Start date')).toHaveProperty('value', TODAY)

    await user.click(screen.getByRole('button', { name: 'One-off' }))
    expect(screen.queryByLabelText('Start date')).toBeNull()
    expect(screen.getByLabelText('Deadline (optional)')).toBeDefined()
  })

  it('saves a building goal with an amount target', async () => {
    const { user } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: 'Building' }))
    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Run far')
    await user.type(screen.getByRole('textbox', { name: 'How you’ll know you’ve got there' }), 'a half marathon')
    await user.click(screen.getByRole('radio', { name: 'Amount' }))
    await user.type(screen.getByRole('textbox', { name: 'Total' }), '25')
    await user.type(screen.getByRole('textbox', { name: 'Unit' }), 'miles')
    await user.clear(screen.getByRole('textbox', { name: 'Sessions' }))
    await user.type(screen.getByRole('textbox', { name: 'Sessions' }), '4')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const goal = store.goals.find((row) => row.label === 'Run far')!
    expect(store.weeklyTargets.find((target) => target.goalId === goal.id)).toMatchObject({ kind: 'amount', amount: 25, sessions: 4, unit: 'miles' })
  })

  it('saves a building goal with its aspiration, where it is now, 3 a week and a deadline, and opens it', async () => {
    const { user, onSaved } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: 'Building' }))
    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Be strong 2')
    await user.type(screen.getByRole('textbox', { name: 'How you’ll know you’ve got there' }), 'bench 185')

    await user.click(await screen.findByRole('radio', { name: 'Be fit' }))
    await user.type(screen.getByRole('textbox', { name: 'Where are you now? (optional)' }), 'bench 165')
    await user.type(screen.getByRole('textbox', { name: 'Of what' }), 'lifting sessions')
    await user.type(screen.getByLabelText('Deadline (optional)'), '2027-06-01')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const goal = store.goals.find((row) => row.label === 'Be strong 2')!
    expect(goal).toMatchObject({ measurableLine: 'bench 185', aspirationId: 'asp-fit', baseline: 'bench 165', deadline: '2027-06-01' })
    expect(store.weeklyTargets.find((target) => target.goalId === goal.id)).toMatchObject({ sessions: 3, unit: 'lifting sessions' })
    expect(onSaved).toHaveBeenCalledWith("Saved. Add milestones when you're ready.", {
      screen: 'goal',
      goalId: goal.id,
      from: { screen: 'aspiration', aspirationId: 'asp-fit' },
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers the aspirations as chips, then None, then a new one, which it creates with the goal', async () => {
    const { user, onSaved } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: 'One-off' }))
    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Host Thanksgiving')
    await user.type(screen.getByRole('textbox', { name: 'Done when' }), '12 people fed')
    await screen.findByRole('radio', { name: 'Be fit' })

    const chips = within(screen.getByRole('group', { name: 'What’s this for?' })).getAllByRole('radio')
    expect(chips.slice(-2).map((chip) => chip.closest('label')?.textContent)).toEqual(['None', '+ New aspiration'])
    expect(aspirationChip('None')).toHaveProperty('checked', true)
    await user.click(aspirationChip('+ New aspiration'))
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    await user.type(screen.getByRole('textbox', { name: 'Aspiration name' }), 'Be generous')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(store.goals.find((row) => row.label === 'Host Thanksgiving')?.aspirationId).toBe(aspiration.id)
    expect(onSaved).toHaveBeenCalledWith("Saved. Add steps when you're ready.", expect.objectContaining({ screen: 'goal' }))
  })

  it('keeps the goal typed when switching tabs', async () => {
    const { user } = await openGoalTab()
    await user.click(screen.getByRole('button', { name: 'Building' }))
    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Be strong 2')

    await user.click(screen.getByRole('button', { name: 'Task' }))
    await user.click(screen.getByRole('button', { name: 'Goal' }))

    expect(screen.getByRole('button', { name: 'Building' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('textbox', { name: 'Goal' })).toHaveProperty('value', 'Be strong 2')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Goal' }))
  })
})

describe('AddSheet opened for an aspiration', () => {
  it('opens on the Goal tab with it selected', async () => {
    const { user } = await openSheet('inBank', { tab: 'goal', aspirationId: 'asp-fit' })

    expect(screen.getByRole('button', { name: 'Goal' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Building' }))
    await user.click(screen.getByRole('button', { name: 'Building' }))
    expect(await screen.findByRole('radio', { name: 'Be fit' })).toHaveProperty('checked', true)
  })
})

describe('AddSheet on the Aspiration tab', () => {
  async function openAspirationTab() {
    const opened = await openSheet()
    await opened.user.click(screen.getByRole('button', { name: 'Aspiration' }))
    return opened
  }

  it('asks for a name and a why, leaving focus on the tab, with Save off until it has a name', async () => {
    const { user } = await openAspirationTab()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Aspiration' }))
    expect(screen.getByRole('textbox', { name: 'What would this give you? (optional)' })).toBeDefined()
    expect(screen.getByText('Who you want to be, or what you want your life to have. You’ll add goals under it next.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false)
  })

  it('saves without a why and stays open on "Be generous is saved.", then Done closes it', async () => {
    const { user, onSaved, onChanged } = await openAspirationTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(store.aspirations.find((row) => row.name === 'Be generous')?.why).toBeNull()
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('Be generous is saved.')
    expect(screen.getByText('Next, a goal: something you can measure on the way there.')).toBeDefined()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a goal for this' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the Goal tab with the new aspiration selected from "Add a goal for this"', async () => {
    const { user } = await openAspirationTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')
    await user.type(screen.getByRole('textbox', { name: 'What would this give you? (optional)' }), 'So the people I love feel it')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await user.click(screen.getByRole('button', { name: 'Add a goal for this' }))
    await user.click(screen.getByRole('button', { name: 'Building' }))

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(aspiration.why).toBe('So the people I love feel it')
    expect(screen.getByRole('button', { name: 'Goal' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Be generous' })).toHaveProperty('checked', true)
  })
})

describe('AddSheet on the Recurring tab', () => {
  async function openRecurringTab(opening: Partial<AddOrigin> = {}) {
    const opened = await openSheet('inBank', opening)
    if (!opening.tab) await opened.user.click(screen.getByRole('button', { name: 'Recurring' }))
    return opened
  }

  function savedItem(name: string) {
    return store.recurringItems.find((item) => item.name === name)
  }

  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

  it('asks for a name, starts every week on Monday, and keeps Save off until it has a name', async () => {
    const { user } = await openRecurringTab()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Recurring' }))
    expect(pressed('Fixed day')).toBe('true')
    expect(pressed('Every week')).toBe('true')
    expect(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(pressed)).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false'])
    expect(screen.getByRole('group', { name: 'On' })).toBeDefined()
    expect(screen.queryByRole('combobox', { name: 'Day' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'How often' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Water the plants')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false)
  })

  async function pickMonthDay(user: ReturnType<typeof userEvent.setup>, day: string) {
    await user.click(screen.getByRole('button', { name: 'Every month' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Day' }), day)
  }

  it.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>, string]>([
    ['Tuesday alone', async (user) => { await user.click(screen.getByRole('button', { name: 'Tue' })); await user.click(screen.getByRole('button', { name: 'Mon' })) }, 'Every Tuesday'],
    ['Monday and Thursday', (user) => user.click(screen.getByRole('button', { name: 'Thu' })), 'Every Monday and Thursday'],
    ['the 1st', (user) => pickMonthDay(user, '1st'), 'Monthly on the 1st'],
    ['the 30th', (user) => pickMonthDay(user, '30th'), 'Monthly on the 30th'],
    ['the last day', (user) => pickMonthDay(user, 'Last day'), 'Monthly on the last day'],
  ])('saves %s as "%s", due from today', async (_case, pick, text) => {
    const { user, onSaved } = await openRecurringTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Water the plants')
    await pick(user)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    const item = savedItem('Water the plants')!
    expect(repeatText(item.schedule)).toBe(text)
    expect(isFixedDay(item.schedule)).toBe(true)
    expect(item).toMatchObject({ startsOn: TODAY, active: true, aspirationId: null })
    expect(onSaved).toHaveBeenCalledWith("Added. It will show up in the plan when it's next due.")
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the last weekday on', async () => {
    const { user } = await openRecurringTab()

    await user.click(screen.getByRole('button', { name: 'Mon' }))

    expect(pressed('Mon')).toBe('true')
  })

  it('says a day some months lack falls on their last day', async () => {
    const { user } = await openRecurringTab()
    await pickMonthDay(user, '30th')

    expect(screen.getByText('In shorter months, the last day.')).toBeDefined()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Day' }), '28th')
    expect(screen.queryByText('In shorter months, the last day.')).toBeNull()
  })

  it.each([
    'Once a week',
    '2 times a week',
    '3 times a week',
    '4 times a week',
    '5 times a week',
    '6 times a week',
    'Every two weeks',
    'Once a month',
  ])('saves the flexible choice "%s", due from today', async (text) => {
    const { user } = await openRecurringTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Water the plants')
    await user.click(screen.getByRole('button', { name: 'Flexible' }))
    expect(screen.queryByRole('combobox', { name: 'Day' })).toBeNull()
    await user.selectOptions(screen.getByRole('combobox', { name: 'How often' }), text)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    const item = savedItem('Water the plants')!
    expect(repeatText(item.schedule)).toBe(text)
    expect(isFixedDay(item.schedule)).toBe(false)
    expect(item.startsOn).toBe(TODAY)
  })

  it('saves under the aspiration picked', async () => {
    const { user } = await openRecurringTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Foam roll')
    await screen.findByRole('option', { name: 'Be fit' })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Under an aspiration (optional)' }), 'Be fit')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(savedItem('Foam roll')?.aspirationId).toBe('asp-fit')
  })

  it('opens on the Recurring tab with the aspiration selected, focus on Fixed day', async () => {
    await openRecurringTab({ tab: 'recurring', aspirationId: 'asp-fit' })

    expect(screen.getByRole('button', { name: 'Recurring' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fixed day' }))
    await screen.findByRole('option', { name: 'Be fit' })
    expect(screen.getByRole('combobox', { name: 'Under an aspiration (optional)' })).toHaveProperty('value', 'asp-fit')
  })

  it('stays open with what was chosen and a calm message when the save fails', async () => {
    vi.mocked(addRecurringItem).mockRejectedValueOnce(new Error('offline'))
    const { user, onSaved } = await openRecurringTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Water the plants')
    await pickMonthDay(user, '1st')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe("Couldn't save that. Try again.")
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Water the plants')
    expect(screen.getByRole('combobox', { name: 'Day' })).toHaveProperty('value', '1')
    expect(savedItem('Water the plants')).toBeUndefined()
  })

  it('keeps the choice made when switching between Fixed day and Flexible, and between tabs', async () => {
    const { user } = await openRecurringTab()
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Water the plants')
    await user.click(screen.getByRole('button', { name: 'Thu' }))
    await pickMonthDay(user, '1st')
    await user.click(screen.getByRole('button', { name: 'Flexible' }))
    await user.click(screen.getByRole('button', { name: 'Task' }))
    await user.click(screen.getByRole('button', { name: 'Recurring' }))
    await user.click(screen.getByRole('button', { name: 'Fixed day' }))

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Water the plants')
    expect(screen.getByRole('combobox', { name: 'Day' })).toHaveProperty('value', '1')
    await user.click(screen.getByRole('button', { name: 'Every week' }))
    expect(pressed('Mon')).toBe('true')
    expect(pressed('Thu')).toBe('true')
  })
})

// #122: every field on every tab is named by text on screen. "By or at" sits inside "Time
// (optional)" and shows its choice, so it keeps its aria-label.
describe('AddSheet labels', () => {
  const except = ['By or at']
  const unlabelled = () => unlabelledControls(document.body, { except })

  it('labels every field on the Task tab, for each When', async () => {
    const { user } = await openSheet()
    await screen.findByRole('radio', { name: 'Be strong' })
    expect(unlabelled()).toEqual([])
    for (const when of ['On today', 'On a day']) {
      await user.click(screen.getByRole('radio', { name: when }))
      expect(unlabelled()).toEqual([])
    }
  })

  it('labels every field on the Goal tab, for each type and a new aspiration', async () => {
    const { user } = await openSheet()
    await user.click(screen.getByRole('button', { name: 'Goal' }))
    for (const type of ['Building', 'Quitting', 'One-off']) {
      await user.click(screen.getByRole('button', { name: type }))
      expect(unlabelled()).toEqual([])
    }
    await user.click(screen.getByRole('button', { name: 'Building' }))
    await user.click(screen.getByRole('radio', { name: 'Amount' }))
    await user.click(await screen.findByRole('radio', { name: '+ New aspiration' }))
    expect(unlabelled()).toEqual([])
  })

  it('labels every field on the Aspiration and Recurring tabs', async () => {
    const { user } = await openSheet()
    await user.click(screen.getByRole('button', { name: 'Aspiration' }))
    expect(unlabelled()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Recurring' }))
    expect(unlabelled()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Every month' }))
    expect(unlabelled()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Flexible' }))
    expect(unlabelled()).toEqual([])
  })
})
