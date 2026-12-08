import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings, setIntensity, setPlanNextWeek } from './realSettings.ts'

const SETTINGS = { intensity: 'goingHard', planNextWeek: 'fridayEvening' }
const fetchMock = vi.fn<typeof fetch>()

function sent(call = 0) {
  const [url, init] = fetchMock.mock.calls[call]
  return { url, method: init?.method, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) }
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(SETTINGS), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('settings', () => {
  it('reads them', async () => {
    expect(await getSettings()).toEqual(SETTINGS)
    expect(sent()).toEqual({ url: '/api/settings', method: 'GET', body: undefined })
  })

  it('sets the intensity', async () => {
    expect(await setIntensity('goingHard')).toEqual(SETTINGS)
    expect(sent()).toEqual({ url: '/api/settings/intensity', method: 'PUT', body: { intensity: 'goingHard' } })
  })

  it('sets when next week is planned if the person has not', async () => {
    expect(await setPlanNextWeek('fridayEvening')).toEqual(SETTINGS)
    expect(sent()).toEqual({
      url: '/api/settings/plan-next-week',
      method: 'PUT',
      body: { planNextWeek: 'fridayEvening' },
    })
  })
})
