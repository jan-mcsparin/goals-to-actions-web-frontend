// The settings functions of api/client.ts, on the real API. Same signatures as
// the mock ones.
import { request } from './request.ts'
import type { Intensity, PlanNextWeek, Settings } from './types.ts'

export async function getSettings(): Promise<Settings> {
  return request('GET', '/settings')
}

// Today's intensity for this account; the planner reads it when it fills a week.
export async function setIntensity(intensity: Intensity): Promise<Settings> {
  return request('PUT', '/settings/intensity', { intensity })
}

// When next week opens on its own if the person hasn't planned it. A moment already past this
// week opens it on the next read.
export async function setPlanNextWeek(planNextWeek: PlanNextWeek): Promise<Settings> {
  return request('PUT', '/settings/plan-next-week', { planNextWeek })
}
