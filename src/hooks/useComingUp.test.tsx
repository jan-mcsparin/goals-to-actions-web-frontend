import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getComingUp } from '../api/client.ts'
import { resetStore } from '../api/mockStore.ts'
import { DataRevision } from './dataRevision.ts'
import { useComingUp } from './useComingUp.ts'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return { ...actual, getComingUp: vi.fn(actual.getComingUp) }
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0)) // Wednesday 11 Nov 2026
  resetStore()
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(getComingUp).mockClear()
})

describe('useComingUp', () => {
  it('reads the 12 weeks once, with the first two open', async () => {
    const { result } = renderHook(() => useComingUp('2026-11-11'))

    await waitFor(() => expect(result.current.weeks).toHaveLength(12))
    expect(getComingUp).toHaveBeenCalledTimes(1)
    expect(result.current.weeks?.map((week) => week.isOpen).slice(0, 3)).toEqual([true, true, false])
    expect(result.current.weeks?.[0]).toMatchObject({ week: '2026-11-16', range: 'Nov 16–22' })
  })

  it('is never stored: a second visit shows nothing until it has read again', async () => {
    const first = renderHook(() => useComingUp('2026-11-11'))
    await waitFor(() => expect(first.result.current.weeks).toBeDefined())
    first.unmount()

    let answer: (value: Awaited<ReturnType<typeof getComingUp>>) => void = () => {}
    vi.mocked(getComingUp).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const second = renderHook(() => useComingUp('2026-11-11'))

    expect(second.result.current.weeks).toBeUndefined()
    expect(second.result.current.failed).toBeUndefined()
    await act(async () => answer({ weeks: [], oneOffGoalIds: [] }))
    expect(second.result.current.weeks).toEqual([])
  })

  it('opens and closes a week', async () => {
    const { result } = renderHook(() => useComingUp('2026-11-11'))
    await waitFor(() => expect(result.current.weeks).toBeDefined())

    act(() => result.current.toggle('2026-11-30'))
    expect(result.current.weeks?.[2].isOpen).toBe(true)
    act(() => result.current.toggle('2026-11-16'))
    expect(result.current.weeks?.[0].isOpen).toBe(false)
  })

  it('reads again after something is added, keeping what it shows meanwhile', async () => {
    let revision = 0
    const { result, rerender } = renderHook(() => useComingUp('2026-11-11'), {
      wrapper: ({ children }: { children: ReactNode }) => <DataRevision value={revision}>{children}</DataRevision>,
    })
    await waitFor(() => expect(result.current.weeks).toHaveLength(12))

    let answer: (value: Awaited<ReturnType<typeof getComingUp>>) => void = () => {}
    vi.mocked(getComingUp).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    revision = 1
    rerender()

    expect(getComingUp).toHaveBeenCalledTimes(2)
    expect(result.current.weeks).toHaveLength(12)
    await act(async () => answer({ weeks: [], oneOffGoalIds: [] }))
    expect(result.current.weeks).toEqual([])
  })

  it('keeps what it shows when a later read fails', async () => {
    let revision = 0
    const { result, rerender } = renderHook(() => useComingUp('2026-11-11'), {
      wrapper: ({ children }: { children: ReactNode }) => <DataRevision value={revision}>{children}</DataRevision>,
    })
    await waitFor(() => expect(result.current.weeks).toHaveLength(12))

    vi.mocked(getComingUp).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    revision = 1
    rerender()

    await waitFor(() => expect(getComingUp).toHaveBeenCalledTimes(2))
    expect(result.current.weeks).toHaveLength(12)
    expect(result.current.failed).toBeUndefined()
  })

  it('says it needs a connection when the read fails', async () => {
    vi.mocked(getComingUp).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    const { result } = renderHook(() => useComingUp('2026-11-11'))

    await waitFor(() =>
      expect(result.current.failed).toBe("Coming up needs a connection. It'll show once you're back online."),
    )
    expect(result.current.weeks).toBeUndefined()
  })
})
