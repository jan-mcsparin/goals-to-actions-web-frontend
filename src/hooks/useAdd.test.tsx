import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addAspiration, addTask, createGoal, getAspirations, getChoices, getGoal, getWeek } from '../api/client.ts'
import { readBank, readDay } from '../test/plan.ts'
import { resetStore, store } from '../api/mockStore.ts'
import type { Task } from '../api/types.ts'
import { NEW_ASPIRATION } from '../domain/add.ts'
import { addOriginFor, useAdd, type AddOrigin } from './useAdd.ts'
import { queued, waitingCount } from '../api/queue.ts'
import { replay } from '../domain/replay.ts'
import { aTask } from '../test/tasks.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    addAspiration: vi.fn(actual.addAspiration),
    createGoal: vi.fn(actual.createGoal),
    addTask: vi.fn(actual.addTask),
    getAspirations: vi.fn(actual.getAspirations),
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
  vi.mocked(addTask).mockClear()
  vi.mocked(createGoal).mockClear()
  vi.mocked(addAspiration).mockClear()
})

function renderAdd(placement: 'inBank' | 'onToday' = 'inBank', opening: Partial<AddOrigin> = {}) {
  const onSaved = vi.fn()
  const onChanged = vi.fn()
  const hook = renderHook(() => useAdd({ placement, ...opening }, TODAY, { onSaved, onChanged }))
  return { ...hook, onSaved, onChanged }
}

describe('addOriginFor', () => {
  const from = { screen: 'aspirations' } as const

  it.each([
    [{ screen: 'today' } as const, { placement: 'onToday' }],
    [{ screen: 'day', date: TODAY } as const, { placement: 'onADay', day: TODAY }],
    [{ screen: 'day', date: '2026-11-09' } as const, { placement: 'onToday' }],
    [{ screen: 'day', date: '2026-11-13' } as const, { placement: 'onADay', day: '2026-11-13' }],
    [{ screen: 'goal', goalId: 'goal-strong', from } as const, { placement: 'inBank', goalId: 'goal-strong' }],
    [{ screen: 'aspiration', aspirationId: 'asp-fit' } as const, { placement: 'inBank', tab: 'goal', aspirationId: 'asp-fit' }],
    [{ screen: 'week' } as const, { placement: 'inBank' }],
    [{ screen: 'aspirations' } as const, { placement: 'inBank' }],
    [{ screen: 'upkeep' } as const, { placement: 'inBank' }],
  ])('opens from %o on %o', (screen, origin) => {
    expect(addOriginFor(screen, TODAY, false)).toEqual(origin)
  })

  it('opens on Aspiration for a new account, wherever it was opened', () => {
    expect(addOriginFor({ screen: 'today' }, TODAY, true)).toEqual({ placement: 'inBank', tab: 'aspiration' })
  })
})

describe('useAdd', () => {
  it('starts on the Task tab, blank, in the place it was opened for', () => {
    const { result } = renderAdd('onToday')

    expect(result.current.tab).toBe('task')
    expect(result.current.task).toMatchObject({ title: '', placement: 'onToday' })
    expect(result.current.canSave).toBe(false)
  })

  it('starts on the day and goal it was opened for', () => {
    const { result } = renderAdd('inBank', { placement: 'onADay', day: '2026-11-13', goalId: 'goal-strong' })

    expect(result.current.task).toMatchObject({ placement: 'onADay', day: '2026-11-13', goalId: 'goal-strong' })
  })

  it("drops a goal the picker doesn't offer, a paused one, once the choices load", async () => {
    const { result } = renderAdd('inBank', { goalId: 'goal-cook' })

    await waitFor(() => expect(result.current.goals.length).toBeGreaterThan(0))
    expect(result.current.task.goalId).toBe('')
  })

  it("drops the page's goal when the choices can't load, so none is kept unseen", async () => {
    vi.mocked(getChoices).mockRejectedValueOnce(new Error('offline'))
    const { result } = renderAdd('inBank', { goalId: 'goal-strong' })

    await waitFor(() => expect(result.current.goalsMessage).toBeDefined())
    expect(result.current.task.goalId).toBe('')
  })

  it("reads its choices once, and not the whole Aspirations tab", async () => {
    const { result } = renderAdd()

    await waitFor(() => expect(result.current.goals.length).toBeGreaterThan(0))
    expect(getChoices).toHaveBeenCalledTimes(1)
    expect(getAspirations).not.toHaveBeenCalled()
  })

  it('offers the active goals once they load', async () => {
    const { result } = renderAdd()

    await waitFor(() => expect(result.current.goals.length).toBeGreaterThan(0))
    expect(result.current.goals.map((goal) => goal.id)).toContain('goal-strong')
    expect(result.current.goals.map((goal) => goal.id)).not.toContain('goal-cook')
  })

  it("says so under the picker when the goals can't load, and still saves", async () => {
    vi.mocked(getChoices).mockRejectedValueOnce(new Error('offline'))
    const { result, onSaved } = renderAdd()

    await waitFor(() => expect(result.current.goalsMessage).toBe("Couldn't load your goals. Try again in a moment."))
    expect(result.current.goals).toEqual([])
    expect(result.current.message).toBeUndefined()

    act(() => result.current.editTask({ title: 'Fill out my ballot' }))
    await act(async () => result.current.save())
    expect(onSaved).toHaveBeenCalledWith("Added to this week's bank.")
  })

  it('has no goals message once the goals load', async () => {
    const { result } = renderAdd()

    await waitFor(() => expect(result.current.goals.length).toBeGreaterThan(0))
    expect(result.current.goalsMessage).toBeUndefined()
  })

  it("saves a title alone to this week's bank and says so", async () => {
    const { result, onSaved } = renderAdd()

    act(() => result.current.editTask({ title: 'Fill out my ballot' }))
    expect(result.current.canSave).toBe(true)
    await act(async () => result.current.save())

    expect(onSaved).toHaveBeenCalledWith("Added to this week's bank.")
    expect((await readBank()).tasks.map((task) => task.title)).toContain('Fill out my ballot')
  })

  it('saves onto today when "On today" is chosen', async () => {
    const { result, onSaved } = renderAdd('onToday')

    act(() => result.current.editTask({ title: 'Call the vet' }))
    await act(async () => result.current.save())

    expect(onSaved).toHaveBeenCalledWith('Added to today.', undefined, TODAY)
    expect((await readDay(TODAY)).tasks.map((task) => task.title)).toContain('Call the vet')
  })

  it('says a task due after the open weeks joins the week it is due, as the server will', async () => {
    const { result, onSaved } = renderAdd()

    act(() => result.current.editTask({ title: 'Renew passport', dueDate: '2026-11-25' }))
    await act(async () => result.current.save())

    expect(onSaved).toHaveBeenCalledWith("Saved. It joins the week it's due.")
  })

  it('queues the task with its own id, sending what was typed', async () => {
    const { result } = renderAdd()

    act(() => result.current.editTask({ title: 'Fill out my ballot' }))
    await act(async () => result.current.save())

    await waitFor(() => expect(addTask).toHaveBeenCalledWith({ title: 'Fill out my ballot' }, expect.any(String)))
  })

  it("saves a task even when it can't be sent: it waits on the phone", async () => {
    vi.mocked(addTask).mockRejectedValue(new Error('offline'))
    const { result, onSaved } = renderAdd()
    act(() => result.current.editTask({ title: 'Fill out my ballot' }))

    await act(async () => result.current.save())

    expect(onSaved).toHaveBeenCalledWith("Added to this week's bank.")
    expect(result.current.message).toBeUndefined()
    await waitFor(() => expect(waitingCount()).toBe(1))
    vi.mocked(addTask).mockReset()
  })

  describe('on a day, while it can\'t be sent', () => {
    beforeEach(() => {
      vi.mocked(addTask).mockRejectedValue(new Error('offline'))
    })

    afterEach(() => {
      vi.mocked(addTask).mockReset()
    })

    async function queueOnADay(day: string) {
      const { result, onSaved } = renderAdd()
      act(() => result.current.editTask({ title: 'Dentist cleaning', placement: 'onADay', day }))
      await act(async () => result.current.save())
      await waitFor(() => expect(waitingCount()).toBe(1))
      const shown = replay(await getWeek(), queued()).tasks.find((task) => task.title === 'Dentist cleaning')
      return { onSaved, shown }
    }

    it('says which day for a day past the stored weeks, and shows it on none of them', async () => {
      const { onSaved, shown } = await queueOnADay('2026-12-12')

      expect(onSaved).toHaveBeenCalledWith('Set for Sat, Dec 12.', undefined, '2026-12-12')
      expect(shown).toBeUndefined()
    })

    it('shows it on its day at once when the day is in this week', async () => {
      const { onSaved, shown } = await queueOnADay('2026-11-13')

      expect(onSaved).toHaveBeenCalledWith('Set for Fri, Nov 13.', undefined, '2026-11-13')
      expect(shown).toMatchObject({ plannedDay: '2026-11-13', placedByHand: true })
    })
  })

  it('saves once when Save is tapped twice while the first is on its way', async () => {
    let finish!: (task: Task) => void
    vi.mocked(addTask).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { result } = renderAdd()
    act(() => result.current.editTask({ title: 'Fill out my ballot' }))

    act(() => void result.current.save())
    expect(result.current.canSave).toBe(false)
    act(() => void result.current.save())
    await act(async () => finish(aTask('t', { title: 'Fill out my ballot' })))

    expect(addTask).toHaveBeenCalledTimes(1)
  })

  it('keeps what was typed when switching tabs', () => {
    const { result } = renderAdd()
    act(() => result.current.editTask({ title: 'Fill out my ballot' }))

    act(() => result.current.setTab('goal'))
    expect(result.current.canSave).toBe(false)
    act(() => result.current.setTab('task'))

    expect(result.current.task.title).toBe('Fill out my ballot')
  })
})

describe('useAdd on the Goal tab', () => {
  const LIFTING = { kind: 'count' as const, amount: '', sessions: '3', unit: 'lifting sessions' }
  const BE_STRONG = { type: 'building' as const, label: 'Be strong 2', measurableLine: 'bench 185', target: LIFTING }

  function onGoalTab() {
    const added = renderAdd()
    act(() => added.result.current.setTab('goal'))
    return added
  }

  it('offers the active aspirations once they load, in priority order', async () => {
    const { result } = onGoalTab()

    await waitFor(() => expect(result.current.aspirations.length).toBeGreaterThan(0))
    expect(result.current.aspirations).toEqual([
      { id: 'asp-fit', label: 'Be fit' },
      { id: 'asp-home', label: 'Keep a calm home' },
    ])
  })

  it("says so under the picker when the aspirations can't load", async () => {
    vi.mocked(getChoices).mockRejectedValueOnce(new Error('offline'))
    const { result } = onGoalTab()

    await waitFor(() => expect(result.current.aspirationsMessage).toBe("Couldn't load your aspirations. Try again in a moment."))
  })

  it("can save once a type, a label and a line are in, and a building goal's target", () => {
    const { result } = onGoalTab()
    expect(result.current.canSave).toBe(false)

    act(() => result.current.editGoal({ label: 'Be strong 2', measurableLine: 'bench 185' }))
    expect(result.current.canSave).toBe(false)
    act(() => result.current.editGoal({ type: 'building' }))
    expect(result.current.canSave).toBe(false)
    act(() => result.current.editGoal({ target: LIFTING }))

    expect(result.current.canSave).toBe(true)
  })

  it("opens the goal from its aspiration's page when saved under one", async () => {
    const { result, onSaved } = onGoalTab()
    act(() => result.current.editGoal({ ...BE_STRONG, aspirationId: 'asp-fit' }))

    await act(async () => result.current.save())

    const goal = store.goals.find((row) => row.label === 'Be strong 2')!
    expect(goal.aspirationId).toBe('asp-fit')
    expect(onSaved).toHaveBeenCalledWith("Saved. Add milestones when you're ready.", {
      screen: 'goal',
      goalId: goal.id,
      from: { screen: 'aspiration', aspirationId: 'asp-fit' },
    })
  })

  it('opens the goal from the Aspirations tab when it has no aspiration', async () => {
    const { result, onSaved } = onGoalTab()
    act(() => result.current.editGoal({ type: 'oneOff', label: 'Paint the fence', measurableLine: 'both sides' }))

    await act(async () => result.current.save())

    const goal = store.goals.find((row) => row.label === 'Paint the fence')!
    expect(onSaved).toHaveBeenCalledWith("Saved. Add steps when you're ready.", {
      screen: 'goal',
      goalId: goal.id,
      from: { screen: 'aspirations' },
    })
  })

  it('creates a new aspiration and the goal under it', async () => {
    const { result, onSaved } = onGoalTab()
    act(() => result.current.editGoal({ ...BE_STRONG, aspirationId: NEW_ASPIRATION, newAspirationName: 'Be generous' }))

    await act(async () => result.current.save())

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    const goal = store.goals.find((row) => row.label === 'Be strong 2')!
    expect(goal.aspirationId).toBe(aspiration.id)
    expect((await getGoal(goal.id)).aspiration?.name).toBe('Be generous')
    expect(onSaved).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ from: { screen: 'aspiration', aspirationId: aspiration.id } }))
  })

  it("selects the new aspiration when the goal then fails, so trying again doesn't make a second", async () => {
    vi.mocked(createGoal).mockRejectedValueOnce(new Error('offline'))
    const { result, onSaved } = onGoalTab()
    await waitFor(() => expect(result.current.aspirations.length).toBeGreaterThan(0))
    act(() => result.current.editGoal({ ...BE_STRONG, aspirationId: NEW_ASPIRATION, newAspirationName: 'Be generous' }))

    await act(async () => result.current.save())

    expect(onSaved).not.toHaveBeenCalled()
    expect(result.current.message).toBe("Couldn't save that. Try again.")
    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(result.current.goal.aspirationId).toBe(aspiration.id)
    expect(result.current.aspirations).toContainEqual({ id: aspiration.id, label: 'Be generous' })

    await act(async () => result.current.save())

    expect(addAspiration).toHaveBeenCalledTimes(1)
    expect(store.goals.find((row) => row.label === 'Be strong 2')?.aspirationId).toBe(aspiration.id)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('lets the screen behind reload once the new aspiration saves, even if the goal then fails', async () => {
    vi.mocked(createGoal).mockRejectedValueOnce(new Error('offline'))
    const { result, onChanged } = onGoalTab()
    act(() => result.current.editGoal({ ...BE_STRONG, aspirationId: NEW_ASPIRATION, newAspirationName: 'Be generous' }))

    await act(async () => result.current.save())

    expect(result.current.message).toBe("Couldn't save that. Try again.")
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it("leaves a failed save's message behind on its own tab", async () => {
    vi.mocked(createGoal).mockRejectedValueOnce(new Error('offline'))
    const { result } = onGoalTab()
    act(() => result.current.editGoal(BE_STRONG))
    await act(async () => result.current.save())
    expect(result.current.message).toBe("Couldn't save that. Try again.")

    act(() => result.current.setTab('aspiration'))

    expect(result.current.message).toBeUndefined()
  })

  it("adds a building goal's weekly target and its bank tasks", async () => {
    const { result } = onGoalTab()
    act(() => result.current.editGoal(BE_STRONG))

    await act(async () => result.current.save())

    expect((await readBank()).tasks.filter((task) => task.title === 'Lifting session')).toHaveLength(3)
  })

  it('keeps the goal typed when switching tabs', () => {
    const { result } = onGoalTab()
    act(() => result.current.editGoal(BE_STRONG))

    act(() => result.current.setTab('task'))
    act(() => result.current.setTab('goal'))

    expect(result.current.goal).toMatchObject(BE_STRONG)
  })
})

describe('useAdd opened for an aspiration', () => {
  it('starts on the Goal tab with that aspiration selected', () => {
    const { result } = renderAdd('inBank', { tab: 'goal', aspirationId: 'asp-fit' })

    expect(result.current.tab).toBe('goal')
    expect(result.current.goal.aspirationId).toBe('asp-fit')
  })
})

describe('useAdd on the Aspiration tab', () => {
  function onAspirationTab() {
    const added = renderAdd()
    act(() => added.result.current.setTab('aspiration'))
    return added
  }

  it('can save once there is a name', () => {
    const { result } = onAspirationTab()
    expect(result.current.canSave).toBe(false)

    act(() => result.current.editAspiration({ why: 'So the people I love feel it' }))
    expect(result.current.canSave).toBe(false)
    act(() => result.current.editAspiration({ name: 'Be generous' }))

    expect(result.current.canSave).toBe(true)
  })

  it('saves without a why, stays open on it, and lets the screen behind reload', async () => {
    const { result, onSaved, onChanged } = onAspirationTab()
    await waitFor(() => expect(result.current.aspirations.length).toBeGreaterThan(0))
    act(() => result.current.editAspiration({ name: 'Be generous' }))

    await act(async () => result.current.save())

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(aspiration.why).toBeNull()
    expect(onSaved).not.toHaveBeenCalled()
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(result.current.savedAspiration).toEqual({ id: aspiration.id, label: 'Be generous' })
    expect(result.current.aspirations).toContainEqual({ id: aspiration.id, label: 'Be generous' })
    expect(result.current.aspiration).toEqual({ name: '', why: '' })
  })

  it('keeps an aspiration saved before the choices land offered, so Add a goal for this selects it', async () => {
    const readBeforeTheSave = await getChoices()
    let land = () => {}
    vi.mocked(getChoices).mockReturnValueOnce(new Promise((resolve) => (land = () => resolve(readBeforeTheSave))))
    const { result } = onAspirationTab()
    act(() => result.current.editAspiration({ name: 'Be generous' }))
    await act(async () => result.current.save())

    await act(async () => land())

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(result.current.aspirations.at(-1)).toEqual({ id: aspiration.id, label: 'Be generous' })
    expect(result.current.aspirations).toHaveLength(readBeforeTheSave.aspirations.filter((row) => row.status === 'active').length + 1)
  })

  it('opens the Goal tab with the new aspiration selected', async () => {
    const { result } = onAspirationTab()
    act(() => result.current.editAspiration({ name: 'Be generous', why: 'So the people I love feel it' }))
    await act(async () => result.current.save())

    act(() => result.current.addGoalForSaved())

    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(result.current.tab).toBe('goal')
    expect(result.current.goal.aspirationId).toBe(aspiration.id)
    expect(result.current.savedAspiration).toBeUndefined()
  })

  it('keeps the sheet on the form with a calm message when the save fails', async () => {
    vi.mocked(addAspiration).mockRejectedValueOnce(new Error('offline'))
    const { result, onChanged } = onAspirationTab()
    act(() => result.current.editAspiration({ name: 'Be generous' }))

    await act(async () => result.current.save())

    expect(onChanged).not.toHaveBeenCalled()
    expect(result.current.savedAspiration).toBeUndefined()
    expect(result.current.message).toBe("Couldn't save that. Try again.")
    expect(result.current.aspiration.name).toBe('Be generous')
  })
})

describe('useAdd opened to keep a reached goal going', () => {
  const opening = { tab: 'recurring', aspirationId: 'asp-fit', recurring: { name: 'Be strong', fromGoalId: 'goal-strong' } } as const

  it("starts on the Recurring tab with the goal's label and aspiration, both editable", () => {
    const { result } = renderAdd('inBank', opening)

    expect(result.current.tab).toBe('recurring')
    expect(result.current.recurring).toMatchObject({ name: 'Be strong', aspirationId: 'asp-fit' })
    act(() => result.current.editRecurring({ name: 'Lift', aspirationId: '' }))
    expect(result.current.recurring).toMatchObject({ name: 'Lift', aspirationId: '' })
  })

  it('selects no aspiration once the goal’s aspiration is retired, since a new item can’t go under it', async () => {
    const fit = store.aspirations.find((row) => row.id === 'asp-fit')!
    Object.assign(fit, { status: 'retired', retiredOn: '2026-11-10' })
    const { result } = renderAdd('inBank', opening)

    await waitFor(() => expect(result.current.aspirations.length).toBeGreaterThan(0))
    expect(result.current.recurring).toMatchObject({ name: 'Be strong', aspirationId: '' })
  })

  it('saves an item that remembers the goal it came from', async () => {
    const { result, onSaved } = renderAdd('inBank', opening)

    await act(async () => result.current.save())

    expect(onSaved).toHaveBeenCalled()
    expect(store.recurringItems.find((item) => item.name === 'Be strong')?.fromGoalId).toBe('goal-strong')
  })
})
