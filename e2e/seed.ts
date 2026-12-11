import type { APIRequestContext } from '@playwright/test'
import type { components } from '../src/api/openapi'
import { read, write } from './request'

type Schemas = components['schemas']
export type Week = Schemas['Week']

// Writes through the routes the app calls, with ids made here. Nothing reaches into the database.
export function seeder(request: APIRequestContext) {
  const put = async <T>(path: string, body: T) => {
    const id = crypto.randomUUID()
    await write(request, 'put', `${path}/${id}`, body)
    return id
  }
  const aspiration = (body: Schemas['AspirationInput']) => put('/api/aspirations', body)
  const goal = (body: Schemas['NewGoal']) => put('/api/goals', body)
  return {
    aspiration,
    goal,
    /** The checks' standard example: "Be strong: bench 175" under "Be fit". Returns the goal's id. */
    beStrong: async (sessions: number, more: Partial<Schemas['NewGoal']> = {}) =>
      goal({
        label: 'Be strong',
        measurableLine: 'bench 175',
        type: 'building',
        aspirationId: await aspiration({ name: 'Be fit' }),
        weeklyTarget: { kind: 'count', sessions, unit: 'lifting sessions' },
        ...more,
      }),
    milestone: (body: Schemas['NewMilestone']) => put('/api/milestones', body),
    checkIn: (body: Schemas['NewCheckIn']) => put('/api/check-ins', body),
    item: (body: Schemas['NewRecurringItem']) => put('/api/recurring-items', body),
    task: (body: Schemas['NewTask']) => put('/api/tasks', body),
    place: (taskId: string, body: Schemas['Placing']) => write(request, 'post', `/api/tasks/${taskId}/place`, body),
    toBank: (taskId: string, body: Schemas['ToBank']) => write(request, 'post', `/api/tasks/${taskId}/bank`, body),
    planNextWeek: (monday: string) => write(request, 'post', `/api/weeks/${monday}/open`),
    pause: (goalId: string) => write(request, 'post', `/api/goals/${goalId}/pause`),
    resume: (goalId: string) => write(request, 'post', `/api/goals/${goalId}/resume`),
    settings: () => read<Schemas['Settings']>(request, '/api/settings'),
    /** The week as the server has it. */
    week: (monday: string) => read<Week>(request, `/api/weeks/${monday}`),
  }
}

export type Seed = ReturnType<typeof seeder>
