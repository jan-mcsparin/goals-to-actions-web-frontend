import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addMilestone,
  checkIn,
  endGoal,
  getGoal,
  goAgain,
  keepMilestone,
  markGoalReached,
  pauseGoal,
  reopenGoal,
  reorderSteps,
  resumeGoal,
  setWeeklyTarget,
  updateGoal,
  adjustMilestone,
  reorderMilestones,
  updateMilestone,
} from '../api/client.ts'
import { resetStore, store } from '../api/mockStore.ts'
import { flush, queued, resetQueue } from '../api/queue.ts'
import type { GoalDetail, SavedGoal } from '../api/types.ts'
import type { CurrentPage } from '../domain/goalDetail.ts'
import { emptyTaskDraft, type TaskDraft } from '../domain/add.ts'
import { draftOf } from '../domain/taskSheet.ts'
import { useGoal } from './useGoal.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    getGoal: vi.fn(actual.getGoal),
    setWeeklyTarget: vi.fn(actual.setWeeklyTarget),
    addMilestone: vi.fn(actual.addMilestone),
    checkIn: vi.fn(actual.checkIn),
    keepMilestone: vi.fn(actual.keepMilestone),
    adjustMilestone: vi.fn(actual.adjustMilestone),
    updateMilestone: vi.fn(actual.updateMilestone),
    reorderMilestones: vi.fn(actual.reorderMilestones),
    pauseGoal: vi.fn(actual.pauseGoal),
    resumeGoal: vi.fn(actual.resumeGoal),
    reopenGoal: vi.fn(actual.reopenGoal),
    goAgain: vi.fn(actual.goAgain),
    endGoal: vi.fn(actual.endGoal),
    markGoalReached: vi.fn(actual.markGoalReached),
    updateGoal: vi.fn(actual.updateGoal),
    reorderSteps: vi.fn(actual.reorderSteps),
  }
})

const TODAY = '2026-11-11'
const FROM_TAB = { screen: 'aspirations' } as const

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

function shownKinds(rows: { kind: string }[]) {
  return rows.map((row) => row.kind)
}

describe('useGoal, loading', () => {
  it('loads the goal as a page, with back named for where it came from', async () => {
    const { result } = renderHook(() => useGoal('goal-strong', { screen: 'aspiration', aspirationId: 'asp-fit' }, TODAY))

    await waitFor(() => expect(result.current.page).toBeDefined())
    expect(result.current.page?.header.label).toBe('Be strong')
    expect(result.current.backTo).toBe('Be fit')
    expect(result.current.notFound).toBe(false)
  })

  it('reports a goal that isn’t there as not found, with no message', async () => {
    const { result } = renderHook(() => useGoal('goal-gone', FROM_TAB, TODAY))

    await waitFor(() => expect(result.current.notFound).toBe(true))
    expect(result.current.message).toBeUndefined()
  })

  it('shows a calm message when loading fails', async () => {
    vi.mocked(getGoal).mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useGoal('goal-strong', FROM_TAB, TODAY))

    await waitFor(() => expect(result.current.message).toBe("Couldn't load this goal. Try again in a moment."))
    expect(result.current.notFound).toBe(false)
  })
})

describe('useGoal, timeline', () => {
  it('starts condensed when the goal has more than four milestones', async () => {
    const { result } = renderHook(() => useGoal('goal-strong', FROM_TAB, TODAY))
    await waitFor(() => expect(result.current.page).toBeDefined())

    expect(result.current.timeline).toMatchObject({ condensable: true, expanded: false, showAllLabel: 'Show all 6' })
    expect(shownKinds(result.current.timeline!.rows)).toContain('fold')
  })

  it('expands and collapses, and remembers the choice for the goal', async () => {
    const first = renderHook(() => useGoal('goal-strong', FROM_TAB, TODAY))
    await waitFor(() => expect(first.result.current.page).toBeDefined())

    act(() => first.result.current.expand())

    expect(first.result.current.timeline?.expanded).toBe(true)
    expect(shownKinds(first.result.current.timeline!.rows)).not.toContain('fold')
    first.unmount()

    const second = renderHook(() => useGoal('goal-strong', FROM_TAB, TODAY))
    await waitFor(() => expect(second.result.current.page).toBeDefined())
    expect(second.result.current.timeline?.expanded).toBe(true)

    act(() => second.result.current.collapse())
    expect(shownKinds(second.result.current.timeline!.rows)).toContain('fold')
  })

  it('shows every row, with nothing to toggle, for four milestones or fewer', async () => {
    const { result } = renderHook(() => useGoal('goal-endurance', FROM_TAB, TODAY))
    await waitFor(() => expect(result.current.page).toBeDefined())

    expect(result.current.timeline?.condensable).toBe(false)
    expect(shownKinds(result.current.timeline!.rows)).not.toContain('fold')
  })
})

describe('useGoal, saving', () => {
  async function loaded(goalId = 'goal-strong') {
    const hook = renderHook(() => useGoal(goalId, FROM_TAB, TODAY))
    await waitFor(() => expect(hook.result.current.page).toBeDefined())
    return hook
  }

  function targetLine(page: unknown) {
    return (page as CurrentPage).target?.line
  }

  it('starts the target sheet from the target in force', async () => {
    const { result } = await loaded()

    expect(result.current.targetDraft).toEqual({ kind: 'count', sessions: '3', amount: '', unit: 'lifting sessions' })
  })

  it('shows a new target at once and saves it', async () => {
    const { result } = await loaded()

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))

    expect(targetLine(result.current.page)).toBe('4 lifting sessions')
    await waitFor(() =>
      expect(setWeeklyTarget).toHaveBeenCalledWith('goal-strong', { kind: 'count', sessions: 4, amount: null, unit: 'lifting sessions' }),
    )
  })

  it('shows the goal that comes back, with the target as saved', async () => {
    const { result } = await loaded()
    const { goal } = await getGoal('goal-strong')
    const asSaved = { ...goal.weeklyTarget!, sessions: 6, effectiveFrom: '2026-11-16' }
    vi.mocked(setWeeklyTarget).mockResolvedValueOnce({ ...goal, weeklyTarget: asSaved, sessionsThisWeek: null })

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))

    expect(targetLine(result.current.page)).toBe('4 lifting sessions')
    await waitFor(() => expect(targetLine(result.current.page)).toBe('6 lifting sessions'))
  })

  it('says how many sessions fit when a raise comes late in the week', async () => {
    const { result } = await loaded()
    const { goal } = await getGoal('goal-strong')
    vi.mocked(setWeeklyTarget).mockResolvedValueOnce({ ...goal, weeklyTarget: { ...goal.weeklyTarget!, sessions: 5 }, sessionsThisWeek: 3 })

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '5', unit: 'lifting sessions' }))

    await waitFor(() => expect(result.current.message).toBe("Saved. 3 of 5 fit in what's left of this week, one a day. All 5 start Monday."))
    expect(result.current.page?.kind === 'current' && result.current.page.target).toMatchObject({ week: expect.stringContaining("· 3 fit in what's left") })
  })

  it("says nothing of a save that a later one has replaced", async () => {
    const { result } = await loaded()
    let firstDone: (goal: SavedGoal) => void = () => {}
    vi.mocked(setWeeklyTarget).mockImplementationOnce(() => new Promise((resolve) => (firstDone = resolve)))
    const { goal } = await getGoal('goal-strong')
    vi.mocked(setWeeklyTarget).mockResolvedValueOnce({ ...goal, weeklyTarget: { ...goal.weeklyTarget!, sessions: 3 }, sessionsThisWeek: 3 })

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '5', unit: 'lifting sessions' }))
    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '3', unit: 'lifting sessions' }))
    await waitFor(() => expect(setWeeklyTarget).toHaveBeenCalledTimes(2))
    await act(async () => firstDone({ ...goal, weeklyTarget: { ...goal.weeklyTarget!, sessions: 5 }, sessionsThisWeek: 3 }))

    expect(result.current.message).toBeUndefined()
  })

  it('says nothing more when every session fits', async () => {
    const { result } = await loaded()
    const { goal } = await getGoal('goal-strong')
    vi.mocked(setWeeklyTarget).mockResolvedValueOnce({ ...goal, weeklyTarget: { ...goal.weeklyTarget!, sessions: 4 }, sessionsThisWeek: 4 })

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))

    await waitFor(() => expect(targetLine(result.current.page)).toBe('4 lifting sessions'))
    expect(result.current.message).toBeUndefined()
  })

  it('shows only the latest save, whichever comes back first', async () => {
    const { result } = await loaded()
    let firstDone: (goal: SavedGoal) => void = () => {}
    vi.mocked(setWeeklyTarget).mockImplementationOnce(() => new Promise((resolve) => (firstDone = resolve)))

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))
    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '5', unit: 'lifting sessions' }))
    await waitFor(() => expect(setWeeklyTarget).toHaveBeenCalledTimes(2))
    const { goal } = await getGoal('goal-strong')
    await act(async () => firstDone({ ...goal, weeklyTarget: { ...goal.weeklyTarget!, sessions: 4 }, sessionsThisWeek: 3 }))

    expect(targetLine(result.current.page)).toBe('5 lifting sessions')
  })

  it('ignores a target above 14', async () => {
    const { result } = await loaded()

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '15', unit: 'lifting sessions' }))

    expect(targetLine(result.current.page)).toBe('3 lifting sessions')
    expect(setWeeklyTarget).not.toHaveBeenCalled()
  })

  it('ignores a target that can’t be saved', async () => {
    const { result } = await loaded()

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '0', unit: 'lifting sessions' }))

    expect(targetLine(result.current.page)).toBe('3 lifting sessions')
    expect(setWeeklyTarget).not.toHaveBeenCalled()
  })

  it('saves a new dated milestone, then reads the goal: it sits by its date', async () => {
    const { result } = await loaded()

    act(() => result.current.openMilestone())
    expect(result.current.milestoneSheet?.view.heading).toBe('New milestone')
    let saved = false
    await act(async () => {
      saved = await result.current.saveMilestone({ measurableLine: 'Bench 158', targetDate: '2026-11-20' }, undefined)
    })

    expect(saved).toBe(true)
    expect(addMilestone).toHaveBeenCalledWith('goal-strong', result.current.milestoneSheet?.milestoneId, { measurableLine: 'Bench 158', targetDate: '2026-11-20' })
    expect(reorderMilestones).not.toHaveBeenCalled()
    expect(milestoneLines(result.current.page).slice(0, 4)).toEqual([
      'Bench 150, squat 285, deadlift 325',
      'Bench 155, squat 300, deadlift 345',
      'Bench 158',
      'Bench 160, squat 310, deadlift 355',
    ])
  })

  it('moves a new undated milestone after adding it, up to become the first upcoming one', async () => {
    const { result } = await loaded()

    act(() => result.current.openMilestone())
    await act(async () => void (await result.current.saveMilestone({ measurableLine: 'Bench 152', targetDate: '' }, 2)))

    const id = result.current.milestoneSheet!.milestoneId
    expect(reorderMilestones).toHaveBeenCalledWith('goal-strong', ['ms-strong-1', 'ms-strong-2', id, 'ms-strong-3', 'ms-strong-4', 'ms-strong-5'])
    expect(milestoneLines(result.current.page)[2]).toBe('Bench 152')
  })

  it('after a failed move, shows the half-done save, says so in the sheet, and a retry adds once and moves it', async () => {
    vi.mocked(reorderMilestones).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()
    act(() => result.current.openMilestone())

    await act(async () => void (await result.current.saveMilestone({ measurableLine: 'Bench 152', targetDate: '' }, 2)))
    await waitFor(() => expect(milestoneLines(result.current.page).at(-1)).toBe('Bench 152'))
    expect(result.current.milestoneSheet).toMatchObject({ isNew: true, message: "Couldn't save that. Try again." })
    expect(result.current.milestoneSheet?.view.heading).toBe('New milestone')

    let saved = false
    await act(async () => {
      saved = await result.current.saveMilestone({ measurableLine: 'Bench 152', targetDate: '' }, 2)
    })

    expect(saved).toBe(true)
    expect(milestoneLines(result.current.page).filter((line) => line === 'Bench 152')).toHaveLength(1)
    expect(milestoneLines(result.current.page)[2]).toBe('Bench 152')
  })

  it('edits a not-yet milestone plainly: it stays not yet and Next', async () => {
    const { result } = await loaded()

    act(() => result.current.openMilestone('ms-strong-2'))
    expect(result.current.milestoneSheet?.view).toMatchObject({ heading: 'Milestone 2 of 6', checkIn: true })
    await act(async () => void (await result.current.saveMilestone({ measurableLine: 'Bench 156', targetDate: '2026-11-09' }, undefined)))

    expect(updateMilestone).toHaveBeenCalledWith('ms-strong-2', { measurableLine: 'Bench 156', targetDate: '2026-11-09' })
    expect((result.current.page as CurrentPage).notYet).toBeDefined()
    expect((result.current.page as CurrentPage).nextCheckIn?.milestoneId).toBe('ms-strong-2')
  })

  it('reloads the goal and says so every time a save fails', async () => {
    vi.mocked(setWeeklyTarget).mockRejectedValueOnce(new Error('offline'))
    vi.mocked(checkIn).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()

    act(() => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))
    act(() => result.current.checkIn('ms-strong-2', 'hit', 'Bench 155'))

    await waitFor(() => expect(result.current.message).toBe("Couldn't save that. Try again."))
    await waitFor(() => {
      expect(targetLine(result.current.page)).toBe('3 lifting sessions')
      expect(result.current.page?.timeline?.count).toBe('1 of 6 hit')
    })
    expect(vi.mocked(getGoal).mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it("keeps a save on its way on screen when another fails, then reads the goal once it's done", async () => {
    const actual = await vi.importActual<typeof import('../api/client.ts')>('../api/client.ts')
    let finishCheckIn: () => void = () => {}
    vi.mocked(checkIn).mockImplementationOnce(
      (goalId, milestoneId, outcome, result) =>
        new Promise<void>((resolve) => (finishCheckIn = resolve)).then(() => actual.checkIn(goalId, milestoneId, outcome, result)),
    )
    vi.mocked(setWeeklyTarget).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()
    const loads = vi.mocked(getGoal).mock.calls.length

    act(() => result.current.checkIn('ms-strong-2', 'hit', 'Bench 155'))
    await act(async () => result.current.setTarget({ kind: 'count', amount: '', sessions: '4', unit: 'lifting sessions' }))

    expect(result.current.message).toBe("Couldn't save that. Try again.")
    expect(result.current.page?.timeline?.count).toBe('2 of 6 hit')
    expect(getGoal).toHaveBeenCalledTimes(loads)

    await act(async () => finishCheckIn())

    await waitFor(() => expect(getGoal).toHaveBeenCalledTimes(loads + 1))
    await waitFor(() => expect(targetLine(result.current.page)).toBe('3 lifting sessions'))
    expect(result.current.page?.timeline?.count).toBe('2 of 6 hit')
  })
})

function milestoneLines(page: unknown): string[] {
  return ((page as CurrentPage).timeline?.rows ?? []).flatMap((row) => (row.kind === 'milestone' ? [row.measurableLine] : []))
}

describe('useGoal, checking in', () => {
  async function loaded(goalId = 'goal-strong') {
    const hook = renderHook(() => useGoal(goalId, FROM_TAB, TODAY))
    await waitFor(() => expect(hook.result.current.page).toBeDefined())
    return hook
  }

  function current(page: unknown) {
    return page as CurrentPage
  }

  it('shows a hit at once, says so, and moves Next on', async () => {
    const { result } = await loaded()

    act(() => result.current.checkIn('ms-strong-2', 'hit', 'Bench 155, squat 300, deadlift 345'))

    expect(current(result.current.page).nextCheckIn?.milestoneId).toBe('ms-strong-3')
    expect(current(result.current.page).notYet).toBeUndefined()
    expect(result.current.justHit).toBe('Milestone hit: Bench 155, squat 300, deadlift 345')
    await waitFor(() => expect(checkIn).toHaveBeenCalledWith('goal-strong', 'ms-strong-2', 'hit', 'Bench 155, squat 300, deadlift 345'))
  })

  it('reopens with a new date at once, pushing the next one out', async () => {
    const { result } = await loaded()

    act(() => result.current.reopen('ms-strong-2', { targetDate: '2026-11-27' }))

    expect(current(result.current.page).notYet).toBeUndefined()
    expect(result.current.page?.timeline?.rows.find((row) => row.kind === 'milestone' && row.milestoneId === 'ms-strong-3')).toMatchObject({
      when: 'Wk 12 · Dec 21',
    })
    await waitFor(() =>
      expect(adjustMilestone).toHaveBeenCalledWith('ms-strong-2', { measurableLine: 'Bench 155, squat 300, deadlift 345', targetDate: '2026-11-27' }),
    )
  })

  it('keeps the date with its own call, and adjusts the line keeping the date', async () => {
    const { result } = await loaded()

    act(() => result.current.reopen('ms-strong-2', {}))
    await waitFor(() => expect(keepMilestone).toHaveBeenCalledWith('ms-strong-2'))

    act(() => result.current.reopen('ms-strong-3', { measurableLine: 'Bench 158' }))
    await waitFor(() =>
      expect(adjustMilestone).toHaveBeenCalledWith('ms-strong-3', { measurableLine: 'Bench 158', targetDate: '2026-11-30' }),
    )
  })

  it("keeps a check-in on the goal's own line: not yet shows as Latest, a hit reaches the goal in one call", async () => {
    for (const milestone of store.milestones) if (milestone.goalId === 'goal-strong') milestone.status = 'hit'
    const { result } = await loaded()

    act(() => result.current.checkIn(undefined, 'notYet', 'Bench 170, squat 345, deadlift 395'))
    expect(current(result.current.page).started?.latest).toBe('Latest: Bench 170, squat 345, deadlift 395 · Nov 11')

    act(() => result.current.checkIn(undefined, 'hit', 'Bench 175, squat 350, deadlift 400'))
    expect(result.current.page?.kind).toBe('reached')
    expect(result.current.justHit).toBeUndefined()

    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(2))
    expect(checkIn).toHaveBeenLastCalledWith('goal-strong', null, 'hit', 'Bench 175, squat 350, deadlift 400')
    expect(markGoalReached).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.page?.started?.latest).toBe('Latest: Bench 175, squat 350, deadlift 400 · Nov 11'))
  })

  it('reloads and says so when a check-in fails', async () => {
    vi.mocked(checkIn).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()

    act(() => result.current.checkIn('ms-strong-2', 'hit', ''))

    await waitFor(() => expect(result.current.message).toBe("Couldn't save that. Try again."))
    await waitFor(() => expect(current(result.current.page).notYet?.milestoneId).toBe('ms-strong-2'))
    expect(result.current.justHit).toBeUndefined()
  })
})

describe('useGoal, pause and end', () => {
  async function loaded(goalId = 'goal-strong') {
    const hook = renderHook(() => useGoal(goalId, FROM_TAB, TODAY))
    await waitFor(() => expect(hook.result.current.page).toBeDefined())
    return hook
  }

  it('pauses and resumes, showing the saved goal', async () => {
    const { result } = await loaded()

    await act(() => result.current.pause())
    expect(result.current.page?.header.kindLine).toBe('Building · Paused')

    await act(() => result.current.resume())
    expect(result.current.page?.header.kindLine).toBe('Building')
    expect(resumeGoal).toHaveBeenCalledWith('goal-strong')
  })

  it('ends for now and goes again, then reaches and reopens, each with its own call', async () => {
    const { result } = await loaded()

    await act(() => result.current.end('ended'))
    expect(result.current.page?.kind).toBe('ended')
    expect(endGoal).toHaveBeenCalledWith('goal-strong')

    await act(() => result.current.resume())
    expect(result.current.page?.kind).toBe('current')
    expect(goAgain).toHaveBeenCalledWith('goal-strong')

    await act(() => result.current.end('reached'))
    expect(result.current.page).toMatchObject({ kind: 'reached', reachedLine: 'Reached Nov 11' })
    expect(markGoalReached).toHaveBeenCalledWith('goal-strong')

    await act(() => result.current.resume())
    expect(result.current.page?.kind).toBe('current')
    expect(reopenGoal).toHaveBeenCalledWith('goal-strong')
    expect(resumeGoal).not.toHaveBeenCalled()
  })

  // On the real API a check-in's page can come back after a pause that
  // followed it, and it was read before the pause.
  it('shows no page from an earlier save over a pause that came after it', async () => {
    const { result } = await loaded()
    const beforePause = await getGoal('goal-strong')
    let checkInDone: (page: GoalDetail) => void = () => {}
    vi.mocked(checkIn).mockImplementationOnce(() => new Promise((resolve) => (checkInDone = resolve)))

    act(() => result.current.checkIn('ms-strong-2', 'hit', ''))
    await act(() => result.current.pause())
    await act(async () => checkInDone(beforePause))

    expect(result.current.page?.header.kindLine).toBe('Building · Paused')
  })

  it('leaves the page as it was, with the message, when a save fails', async () => {
    vi.mocked(pauseGoal).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()

    await act(() => result.current.pause())

    expect(result.current.page?.header.kindLine).toBe('Building')
    expect(result.current.message).toBe("Couldn't save that. Try again.")
  })
})

describe('useGoal, a slipped deadline (spec 036)', () => {
  async function slipped() {
    const hook = renderHook(() => useGoal('goal-look-good', FROM_TAB, TODAY))
    await waitFor(() => expect((hook.result.current.page as CurrentPage | undefined)?.slipped).toBeDefined())
    return hook
  }

  it('pushes the deadline back, sending the goal whole, and the card goes', async () => {
    const { result } = await slipped()

    await act(() => result.current.pushBack('2026-11-20'))

    expect(updateGoal).toHaveBeenCalledWith('goal-look-good', {
      label: 'Look good',
      measurableLine: 'Body fat at 15%',
      baseline: 'Body fat at 21%',
      aspirationId: 'asp-fit',
      deadline: '2026-11-20',
    })
    expect((result.current.page as CurrentPage).slipped).toBeUndefined()
    expect((result.current.page as CurrentPage).dateRange.max).toBe('2026-11-20')
  })

  it('keeps the card, with the message, when the save fails', async () => {
    vi.mocked(updateGoal).mockRejectedValueOnce(new Error('offline'))
    const { result } = await slipped()

    await act(() => result.current.pushBack('2026-11-20'))

    expect((result.current.page as CurrentPage).slipped).toEqual({ line: 'The deadline was Fri, Nov 6.' })
    expect(result.current.message).toBe("Couldn't save that. Try again.")
  })
})

describe("useGoal, a one-off goal's steps (spec 031)", () => {
  beforeEach(() => {
    resetQueue()
  })

  async function garage() {
    const hook = renderHook(() => useGoal('goal-garage', FROM_TAB, TODAY))
    await waitFor(() => expect(hook.result.current.page?.steps).toBeDefined())
    return hook
  }

  function rowOf(result: { current: ReturnType<typeof useGoal> }, stepId: string) {
    return result.current.page?.steps?.rows.find((row) => row.stepId === stepId)
  }

  it('lists the steps with their count', async () => {
    const { result } = await garage()

    expect(result.current.page?.steps?.count).toBe('3 of 6 done')
    expect(rowOf(result, 'task-shelves-up')).toMatchObject({ waiting: true, done: false })
  })

  it('ticks a step for today through the queue, shown at once, and unticks it', async () => {
    const { result } = await garage()

    act(() => result.current.checkOffStep('task-shelves-up'))

    expect(queued()[0]).toMatchObject({ kind: 'checkOff', taskId: 'task-shelves-up', checkOff: { completedOn: TODAY } })
    expect(rowOf(result, 'task-shelves-up')?.done).toBe(true)
    expect(result.current.page?.steps?.count).toBe('4 of 6 done')

    act(() => result.current.uncheckStep('task-shelves-up'))
    expect(queued().at(-1)).toMatchObject({ kind: 'uncheck', taskId: 'task-shelves-up' })
    expect(rowOf(result, 'task-shelves-up')?.done).toBe(false)
  })

  const draft = (fields: Partial<TaskDraft>): TaskDraft => ({ ...emptyTaskDraft('later'), ...fields })

  it('adds a step for Later through the queue: it waits, shown at once (spec 113)', async () => {
    const { result } = await garage()

    act(() => result.current.addStep(draft({ title: ' Book the movers ' })))

    expect(queued()[0]).toMatchObject({
      kind: 'addTask',
      task: { title: 'Book the movers', goalId: 'goal-garage' },
      goalLabel: 'Clear out the garage',
      place: null,
    })
    expect(queued()[0]).not.toHaveProperty('task.dueDate')
    expect(result.current.page?.steps?.rows.at(-1)).toMatchObject({ title: 'Book the movers', line: 'Not in a week yet' })
    expect(result.current.page?.steps?.count).toBe('3 of 7 done')
  })

  it("adds a step In the bank as two changes, and it shows in this week's bank", async () => {
    const { result } = await garage()

    act(() => result.current.addStep(draft({ title: 'Buy hooks', placement: 'inBank' })))

    expect(queued().map((change) => change.kind)).toEqual(['addTask', 'toBank'])
    expect(queued()[1]).toMatchObject({ week: '2026-11-09', task: { title: 'Buy hooks', week: null } })
    expect(result.current.page?.steps?.rows.at(-1)).toMatchObject({ title: 'Buy hooks', line: "In this week's bank" })
  })

  it('adds a step on a day where the day is, and none with no title', async () => {
    const { result } = await garage()

    act(() => result.current.addStep(draft({ title: '  ' })))
    act(() => result.current.addStep(draft({ title: 'Buy hooks', placement: 'onADay', day: '2026-11-13' })))

    expect(queued()).toHaveLength(1)
    expect(queued()[0]).toMatchObject({ task: { day: '2026-11-13' }, place: { week: '2026-11-09', day: '2026-11-13' } })
  })

  it("saves a waiting step onto a day from its sheet: queued with this week and the step, shown at once", async () => {
    const { result } = await garage()
    const sheet = result.current.sheetFor('task-shelves-up')!

    act(() => result.current.save(sheet.step, { ...draftOf(sheet.step), when: 'day', day: '2026-11-13' }))

    expect(queued()[0]).toMatchObject({
      kind: 'place',
      taskId: 'task-shelves-up',
      week: '2026-11-09',
      day: '2026-11-13',
      task: { id: 'task-shelves-up', week: null },
    })
    expect(rowOf(result, 'task-shelves-up')).toMatchObject({ waiting: false, line: 'Fri, Nov 13' })
    expect(result.current.message).toBe('Set for Fri, Nov 13.')
  })

  it("offers a step's sheet with its place, and Later from a day sends it back to waiting", async () => {
    const { result } = await garage()
    const sheet = result.current.sheetFor('task-dump')!

    expect(sheet.offer).toMatchObject({ heading: 'Step 4 of 6', when: { later: true }, order: { place: 4, of: 6 } })
    act(() => result.current.save(sheet.step, { ...draftOf(sheet.step), when: 'later' }))

    expect(queued()[0]).toMatchObject({ kind: 'later', taskId: 'task-dump' })
    expect(rowOf(result, 'task-dump')).toMatchObject({ waiting: true, line: 'Not in a week yet' })
  })

  it("doesn't send a reorder while a new step is still to be sent, and says to wait", async () => {
    const { result } = await garage()
    vi.mocked(reorderSteps).mockClear()
    act(() => result.current.addStep({ ...emptyTaskDraft('later'), title: 'Buy hooks' }))

    await act(() => result.current.reorder('task-dump', 'up'))

    expect(reorderSteps).not.toHaveBeenCalled()
    expect(result.current.orderMessage).toBe('Your new step is still saving. Try again in a moment.')
  })

  it('sends one reorder for two taps while the first is on its way', async () => {
    const { result } = await garage()
    vi.mocked(reorderSteps).mockClear()

    await act(async () => {
      void result.current.reorder('task-dump', 'up')
      await result.current.reorder('task-dump', 'up')
    })

    expect(reorderSteps).toHaveBeenCalledTimes(1)
  })

  it('moves a step up at once, and says so when it could not', async () => {
    const { result } = await garage()

    await act(() => result.current.reorder('task-dump', 'up'))
    expect(result.current.page?.steps?.rows.map((row) => row.stepId).slice(2, 4)).toEqual(['task-dump', 'task-garage-step-3'])

    vi.mocked(reorderSteps).mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.reorder('task-dump', 'up'))
    expect(result.current.orderMessage).toBe("Couldn't move that. Try again.")
  })

  it('reads the goal again once the queue has sent its changes', async () => {
    const { result } = await garage()
    vi.mocked(getGoal).mockClear()

    await act(async () => {
      result.current.checkOffStep('task-shelves-up')
      await flush()
    })

    await waitFor(() => expect(getGoal).toHaveBeenCalledWith('goal-garage'))
    expect(rowOf(result, 'task-shelves-up')?.done).toBe(true)
  })

  it('treats a kept page with no steps as none until the fresh read lands', async () => {
    const { steps: _steps, ...older } = await getGoal('goal-garage')
    vi.mocked(getGoal).mockResolvedValueOnce(older as GoalDetail)

    const { result } = renderHook(() => useGoal('goal-garage', FROM_TAB, TODAY))

    await waitFor(() => expect(result.current.page?.steps?.count).toBe('No steps yet'))
  })

  it('deletes a step once asked, then reads the goal again', async () => {
    const { result } = await garage()

    act(() => result.current.deletingStep.ask('task-shelves-up'))
    await act(async () => result.current.deletingStep.confirm())

    await waitFor(() => expect(rowOf(result, 'task-shelves-up')).toBeUndefined())
    expect(result.current.page?.steps?.count).toBe('3 of 5 done')
  })
})
