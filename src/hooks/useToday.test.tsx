import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToday } from './useToday.ts'

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date(2026, 11, 14, 23, 50))
  setVisibility('visible')
})

afterEach(() => {
  vi.useRealTimers()
  setVisibility('visible')
})

describe('useToday', () => {
  it('is the phone’s date', () => {
    const { result } = renderHook(() => useToday())
    expect(result.current).toBe('2026-12-14')
  })

  it('moves to the new day when the app comes back after midnight', () => {
    const { result } = renderHook(() => useToday())
    setVisibility('hidden')
    act(() => document.dispatchEvent(new Event('visibilitychange')))

    vi.setSystemTime(new Date(2026, 11, 15, 7, 0))
    setVisibility('visible')
    act(() => document.dispatchEvent(new Event('visibilitychange')))

    expect(result.current).toBe('2026-12-15')
  })

  it('moves to the new day on focus', () => {
    const { result } = renderHook(() => useToday())
    vi.setSystemTime(new Date(2026, 11, 15, 7, 0))
    act(() => window.dispatchEvent(new Event('focus')))
    expect(result.current).toBe('2026-12-15')
  })

  it('moves to the new day within a minute while left open on screen', () => {
    const { result } = renderHook(() => useToday())
    act(() => vi.advanceTimersByTime(9 * 60_000))
    expect(result.current).toBe('2026-12-14')

    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current).toBe('2026-12-15')
  })

  it('doesn’t re-render on the same day', () => {
    let renders = 0
    renderHook(() => {
      renders += 1
      return useToday()
    })
    const before = renders
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    expect(renders).toBe(before)
  })

  it('stops listening once gone', () => {
    const removed = vi.spyOn(document, 'removeEventListener')
    const { unmount } = renderHook(() => useToday())
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    removed.mockRestore()
  })
})
