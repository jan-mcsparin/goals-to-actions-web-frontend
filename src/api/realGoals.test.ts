import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from './errors.ts'
import {
  addMilestone,
  answerQuitDay,
  clearQuitDay,
  clearUrgeRating,
  rateUrge,
  checkIn,
  createGoal,
  deleteGoal,
  deleteMilestone,
  endGoal,
  getGoal,
  goAgain,
  keepMilestone,
  listGoals,
  markGoalReached,
  pauseGoal,
  reopenGoal,
  reorderSteps,
  resumeGoal,
  setWeeklyTarget,
  updateGoal,
  updateMilestone,
  adjustMilestone,
  reorderMilestones,
} from './realGoals.ts'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const ANSWER = { answered: true }

const fetchMock = vi.fn<typeof fetch>()

function sent(call = 0) {
  const [url, init] = fetchMock.mock.calls[call]
  return { url, method: init?.method, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) }
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(ANSWER), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reads', () => {
  it('gets the goal list and one goal’s page', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ goals: [] }), { status: 200 }))

    expect(await listGoals()).toEqual([])
    expect(await getGoal('g1')).toEqual(ANSWER)
    expect([sent(0), sent(1)]).toEqual([
      { url: '/api/goals', method: 'GET', body: undefined },
      { url: '/api/goals/g1', method: 'GET', body: undefined },
    ])
  })

  it('reports a goal that isn’t there as not found', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 404 }))

    await expect(getGoal('gone')).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('status changes', () => {
  it.each([
    ['pause', pauseGoal],
    ['resume', resumeGoal],
    ['end', endGoal],
    ['mark-reached', markGoalReached],
    ['reopen', reopenGoal],
    ['go-again', goAgain],
  ])('posts %s with no body, returning the goal', async (route, change) => {
    expect(await change('g1')).toEqual(ANSWER)
    expect(sent()).toEqual({ url: `/api/goals/g1/${route}`, method: 'POST', body: undefined })
  })
})

describe('writes', () => {
  it('creates a goal at an id made on the device', async () => {
    const goal = { label: 'Be strong', measurableLine: 'Bench 175', type: 'building' as const }

    expect(await createGoal(goal)).toEqual(ANSWER)
    const { url, method, body } = sent()
    expect(method).toBe('PUT')
    expect(String(url).replace('/api/goals/', '')).toMatch(UUID_V4)
    expect(body).toEqual(goal)
  })

  it('puts the weekly target, returning the goal', async () => {
    const target = { kind: 'count' as const, sessions: 4, amount: null, unit: 'lifting sessions' }

    expect(await setWeeklyTarget('g1', target)).toEqual(ANSWER)
    expect(sent()).toEqual({ url: '/api/goals/g1/weekly-target', method: 'PUT', body: target })
  })

  it('adds a milestone at the id it is given, with no date as null, returning the page', async () => {
    expect(await addMilestone('g1', 'm9', { measurableLine: 'Bench 172' })).toEqual(ANSWER)
    expect(sent()).toEqual({ url: '/api/milestones/m9', method: 'PUT', body: { goalId: 'g1', measurableLine: 'Bench 172', targetDate: null } })
  })

  it('edits a goal whole', async () => {
    const edit = { label: 'Look good', measurableLine: 'Body fat at 15%', baseline: null, aspirationId: 'a1', deadline: '2026-11-20' }

    await updateGoal('g1', edit)

    expect(sent()).toEqual({ url: '/api/goals/g1', method: 'PATCH', body: edit })
  })

  it('reorders the steps by sending every id', async () => {
    await reorderSteps('g1', ['s2', 's1'])

    expect(sent()).toEqual({ url: '/api/goals/g1/steps/reorder', method: 'POST', body: { ids: ['s2', 's1'] } })
  })

  it('edits a milestone whole, adjusts one after a not yet, keeps one with no body, and reorders them', async () => {
    const edit = { measurableLine: 'Bench 153', targetDate: '2026-11-27' }
    await updateMilestone('m1', edit)
    await adjustMilestone('m1', edit)
    await keepMilestone('m1')
    await reorderMilestones('g1', ['m2', 'm1'])

    expect([sent(0), sent(1), sent(2), sent(3)]).toEqual([
      { url: '/api/milestones/m1', method: 'PATCH', body: edit },
      { url: '/api/milestones/m1/adjust', method: 'POST', body: edit },
      { url: '/api/milestones/m1/keep', method: 'POST', body: undefined },
      { url: '/api/goals/g1/milestones/reorder', method: 'POST', body: { ids: ['m2', 'm1'] } },
    ])
  })

  it('checks in at an id made on the device, a blank result as null', async () => {
    await checkIn('g1', 'm1', 'hit', ' Bench 155 ')
    await checkIn('g1', null, 'notYet', '  ')

    expect(String(sent(0).url).replace('/api/check-ins/', '')).toMatch(UUID_V4)
    expect(sent(0)).toMatchObject({ method: 'PUT', body: { goalId: 'g1', milestoneId: 'm1', outcome: 'hit', result: 'Bench 155' } })
    expect(sent(1).body).toEqual({ goalId: 'g1', milestoneId: null, outcome: 'notYet', result: null })
    expect(sent(1).url).not.toBe(sent(0).url)
  })

  it("answers, rates and clears a quitting goal's day", async () => {
    await answerQuitDay('g1', '2026-11-10', false)
    await clearQuitDay('g1', '2026-11-10')
    await rateUrge('g1', '2026-11-10', 'strong')
    await clearUrgeRating('g1', '2026-11-10')

    expect([0, 1, 2, 3].map(sent)).toEqual([
      { url: '/api/goals/g1/quit-days/2026-11-10', method: 'PUT', body: { held: false } },
      { url: '/api/goals/g1/quit-days/2026-11-10/clear', method: 'POST', body: undefined },
      { url: '/api/goals/g1/urges/2026-11-10', method: 'PUT', body: { level: 'strong' } },
      { url: '/api/goals/g1/urges/2026-11-10/clear', method: 'POST', body: undefined },
    ])
  })
})

describe('deleteGoal and deleteMilestone', () => {
  it('deletes a goal', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    await expect(deleteGoal('g1')).resolves.toBeUndefined()
    expect(sent()).toEqual({ url: '/api/goals/g1', method: 'DELETE', body: undefined })
  })

  it("deletes a milestone and returns the goal's page", async () => {
    expect(await deleteMilestone('m1')).toEqual(ANSWER)
    expect(sent()).toEqual({ url: '/api/milestones/m1', method: 'DELETE', body: undefined })
  })
})
