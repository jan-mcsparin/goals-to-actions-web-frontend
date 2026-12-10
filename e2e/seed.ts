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
  return {
    aspiration: (body: Schemas['AspirationInput']) => put('/api/aspirations', body),
    goal: (body: Schemas['NewGoal']) => put('/api/goals', body),
    item: (body: Schemas['NewRecurringItem']) => put('/api/recurring-items', body),
    task: (body: Schemas['NewTask']) => put('/api/tasks', body),
    place: (taskId: string, body: Schemas['Placing']) => write(request, 'post', `/api/tasks/${taskId}/place`, body),
    toBank: (taskId: string, body: Schemas['ToBank']) => write(request, 'post', `/api/tasks/${taskId}/bank`, body),
    planNextWeek: (monday: string) => write(request, 'post', `/api/weeks/${monday}/open`),
    /** The week as the server has it. */
    week: (monday: string) => read<Week>(request, `/api/weeks/${monday}`),
  }
}

export type Seed = ReturnType<typeof seeder>
