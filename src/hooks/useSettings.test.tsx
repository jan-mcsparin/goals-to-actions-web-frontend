import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings, setIntensity, setPlanNextWeek } from '../api/client.ts'
import { resetStore } from '../api/mockStore.ts'
import type { Settings } from '../api/types.ts'
import { useFleetingMessage } from './useFleetingMessage.ts'
import { useSettings } from './useSettings.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return {
    ...actual,
    getSettings: vi.fn(actual.getSettings),
    setIntensity: vi.fn(actual.setIntensity),
    setPlanNextWeek: vi.fn(actual.setPlanNextWeek),
  }
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(getSettings).mockClear()
  vi.mocked(setIntensity).mockClear()
  vi.mocked(setPlanNextWeek).mockClear()
})

async function loaded() {
  const hook = renderHook(() => useSettings())
  await waitFor(() => expect(hook.result.current.loaded).toBe(true))
  return hook
}

describe('useSettings', () => {
  it('loads the saved intensity', async () => {
    const { result } = await loaded()

    expect(result.current.intensity).toBe('normal')
    expect(result.current.message).toBeUndefined()
  })

  it('is not loaded until settings arrive', async () => {
    const { result } = renderHook(() => useSettings())

    expect(result.current.loaded).toBe(false)
    await waitFor(() => expect(result.current.loaded).toBe(true))
  })

  it('shows a new intensity at once and saves it', async () => {
    const { result } = await loaded()

    act(() => result.current.chooseIntensity('goingHard'))

    expect(result.current.intensity).toBe('goingHard')
    expect(setIntensity).toHaveBeenCalledWith('goingHard')
    expect(await getSettings()).toMatchObject({ intensity: 'goingHard' })
  })

  it('ends on the intensity the API has, with a message, when the save fails', async () => {
    vi.mocked(setIntensity).mockRejectedValueOnce(new Error('offline'))
    const { result } = await loaded()

    act(() => result.current.chooseIntensity('easingOff'))

    await waitFor(() => expect(result.current.message).toBe("Couldn't save that. Try again."))
    await waitFor(() => expect(result.current.intensity).toBe('normal'))
  })

  it('goes back to the last intensity the API had when offline, where the read after fails too', async () => {
    const { result } = await loaded()
    vi.mocked(setIntensity).mockRejectedValueOnce(new Error('offline'))
    vi.mocked(getSettings).mockRejectedValueOnce(new Error('offline'))

    act(() => result.current.chooseIntensity('easingOff'))

    await waitFor(() => expect(result.current.message).toBe("Couldn't save that. Try again."))
    await waitFor(() => expect(getSettings).toHaveBeenCalledTimes(2))
    expect(result.current.intensity).toBe('normal')
  })

  it('goes back to the intensity the API had, not the first of two quick taps, when both fail offline', async () => {
    const { result } = await loaded()
    vi.mocked(setIntensity).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    vi.mocked(getSettings).mockRejectedValueOnce(new Error('offline'))

    act(() => result.current.chooseIntensity('easingOff'))
    act(() => result.current.chooseIntensity('goingHard'))

    await waitFor(() => expect(getSettings).toHaveBeenCalledTimes(2))
    expect(result.current.intensity).toBe('normal')
  })

  it("ends on the API's intensity, with a message, when the first of two quick taps fails", async () => {
    let failFirst: (reason: Error) => void = () => {}
    vi.mocked(setIntensity).mockImplementationOnce(
      () => new Promise<Settings>((_resolve, reject) => (failFirst = reject)),
    )
    const { result } = await loaded()

    act(() => result.current.chooseIntensity('easingOff'))
    act(() => result.current.chooseIntensity('goingHard'))
    await act(async () => failFirst(new Error('offline')))

    await waitFor(() => expect(getSettings).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.intensity).toBe('goingHard'))
    expect(result.current.message).toBe("Couldn't save that. Try again.")
  })

  it('loads when next week is planned if the person has not, and shows a new choice at once', async () => {
    const { result } = await loaded()
    expect(result.current.planNextWeek).toBe('whenWeekStarts')

    act(() => result.current.choosePlanNextWeek('fridayEvening'))

    expect(result.current.planNextWeek).toBe('fridayEvening')
    expect(setPlanNextWeek).toHaveBeenCalledWith('fridayEvening')
    expect(result.current.intensity).toBe('normal')
  })

  it('goes back to the choice the API had when that save fails offline, leaving intensity alone', async () => {
    const { result } = await loaded()
    vi.mocked(setPlanNextWeek).mockRejectedValueOnce(new Error('offline'))
    vi.mocked(getSettings).mockRejectedValueOnce(new Error('offline'))

    act(() => result.current.choosePlanNextWeek('saturdayMorning'))

    await waitFor(() => expect(result.current.message).toBe("Couldn't save that. Try again."))
    await waitFor(() => expect(getSettings).toHaveBeenCalledTimes(2))
    expect(result.current.planNextWeek).toBe('whenWeekStarts')
    expect(result.current.intensity).toBe('normal')
  })

  it('says export is coming later', async () => {
    const { result } = await loaded()

    act(() => result.current.exportData())

    await waitFor(() => expect(result.current.message).toBe('Coming later.'))
  })

  it('says export is coming later again on a second tap, once the first has gone', async () => {
    const { result } = renderHook(() => {
      const settings = useSettings()
      const shown = useFleetingMessage(settings.message, { onGone: settings.clearMessage })
      return { settings, shown }
    })
    await waitFor(() => expect(result.current.settings.loaded).toBe(true))
    vi.useFakeTimers()

    act(() => result.current.settings.exportData())
    expect(result.current.shown.shown).toBe('Coming later.')
    act(() => vi.advanceTimersByTime(5000))
    expect(result.current.shown.shown).toBeUndefined()

    act(() => result.current.settings.exportData())
    expect(result.current.shown.shown).toBe('Coming later.')
  })

  it('says so when settings fail to load', async () => {
    vi.mocked(getSettings).mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useSettings())

    await waitFor(() => expect(result.current.message).toBe("Couldn't load settings. Try again in a moment."))
    expect(result.current.loaded).toBe(false)
    expect(result.current.intensity).toBeUndefined()
  })

  it('leaves a load failure in place if export is asked for anyway', async () => {
    vi.mocked(getSettings).mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useSettings())
    await waitFor(() => expect(result.current.message).toBeDefined())

    await act(async () => result.current.exportData())

    expect(result.current.message).toBe("Couldn't load settings. Try again in a moment.")
  })
})
