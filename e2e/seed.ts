import type { APIRequestContext } from '@playwright/test'
import type { components } from '../src/api/openapi'
import { write } from './fixtures'

type Schemas = components['schemas']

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
  }
}

export type Seed = ReturnType<typeof seeder>
