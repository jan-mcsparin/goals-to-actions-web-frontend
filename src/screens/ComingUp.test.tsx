import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getComingUp } from '../api/client.ts'
import type { StoredTask } from '../api/mockData.ts'
import { resetStore, store } from '../api/mockStore.ts'
import { aTask } from '../test/tasks.ts'
import { ComingUp } from './ComingUp.tsx'

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  return { ...actual, getComingUp: vi.fn(actual.getComingUp) }
})

function aStoredTask(id: string, fields: Partial<StoredTask> = {}): StoredTask {
  return { ...aTask(id, fields), setAside: false, ...fields }
}

function renderPage(overrides: Partial<Parameters<typeof ComingUp>[0]> = {}) {
  const props = {
    backTo: 'Week' as const,
    onBack: vi.fn(),
    onOpenDay: vi.fn(),
    onOpenGoal: vi.fn(),
    onShowWeek: vi.fn(),
    ...overrides,
  }
  render(<ComingUp today="2026-11-11" {...props} />)
  return props
}

// A week's row: its toggle and what it lists.
function weekRow(range: string) {
  return screen.getByRole('button', { name: new RegExp(`^${range}`) }).closest('li') as HTMLElement
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0)) // Wednesday 11 Nov 2026
  resetStore()
  // Week 1 (Nov 16–22) and week 3 (Nov 30–Dec 6) get dated tasks.
  store.tasks.push(
    aStoredTask('Haircut', { week: '2026-11-16', plannedDay: '2026-11-18', placedByHand: true, timeOfDay: { kind: 'at', time: '16:30' } }),
    aStoredTask('Renew passport', { week: null, dueDate: '2026-11-20' }),
    aStoredTask('Pay the ski deposit', { week: null, dueDate: '2026-12-02', goalId: 'goal-garage', origin: 'byHand' }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(getComingUp).mockClear()
})

describe('ComingUp', () => {
  it('shows the title, the subtitle and 12 weeks with their counts and bars', async () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
    expect(screen.getByText('The next 12 weeks, starting next week')).toBeDefined()
    const toggles = await screen.findAllByRole('button', { expanded: true })
    const all = [...toggles, ...screen.getAllByRole('button', { expanded: false })]
    expect(all).toHaveLength(12)
    expect(weekRow('Nov 16–22').querySelectorAll('.fullness-bar')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Nov 16–22/ }).getAttribute('aria-label')).toBeNull()
    expect(within(weekRow('Nov 16–22')).getByText(/upkeep/)).toBeDefined()
  })

  it('shows a marker line only on a week with check-ins or deadlines', async () => {
    renderPage()
    await screen.findAllByRole('button', { expanded: true })

    // The seed's milestone falls on Nov 30 and its garage deadline on Dec 4 (Monday Nov 9 + 21, + 25).
    expect(within(weekRow('Nov 30–Dec 6')).getByText('1 check-in · 1 deadline')).toBeDefined()
    expect(within(weekRow('Nov 16–22')).queryByText(/check-in|deadline/)).toBeNull()
  })

  it('opens the first two weeks with their dated things, and toggles a row', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('button', { expanded: true })

    const first = weekRow('Nov 16–22')
    expect(within(first).getByText('Wed 18')).toBeDefined()
    expect(within(first).getByRole('button', { name: /Haircut/ }).textContent).toContain('at 4:30 p.m.')
    expect(within(first).getByRole('button', { name: /Renew passport/ }).textContent).toContain('Due')
    expect(within(weekRow('Nov 23–29')).getByText('Nothing set to a day')).toBeDefined()
    expect(within(weekRow('Nov 30–Dec 6')).queryByText(/Pay the ski deposit/)).toBeNull()

    await user.click(screen.getByRole('button', { name: /^Nov 30–Dec 6/ }))
    expect(screen.getByRole('button', { name: /^Nov 30–Dec 6/ }).getAttribute('aria-expanded')).toBe('true')
    expect(within(weekRow('Nov 30–Dec 6')).getByRole('button', { name: /Pay the ski deposit/ }).textContent).toContain(
      'Step · Clear out the garage',
    )
    await user.click(screen.getByRole('button', { name: /^Nov 16–22/ }))
    expect(within(weekRow('Nov 16–22')).queryByText('Haircut')).toBeNull()
  })

  it('opens a task’s day, a deadline’s goal, and the week', async () => {
    const user = userEvent.setup()
    const props = renderPage()
    await screen.findAllByRole('button', { expanded: true })

    await user.click(screen.getByRole('button', { name: /Haircut/ }))
    expect(props.onOpenDay).toHaveBeenCalledWith('2026-11-18')

    await user.click(screen.getByRole('button', { name: /^Nov 30–Dec 6/ }))
    await user.click(screen.getByRole('button', { name: /Deadline: Clear out the garage/ }))
    expect(props.onOpenGoal).toHaveBeenCalledWith('goal-garage')

    await user.click(within(weekRow('Nov 23–29')).getByRole('button', { name: 'See the week ›' }))
    expect(props.onShowWeek).toHaveBeenCalledWith('2026-11-23')
  })

  it('goes back where it came from', async () => {
    const user = userEvent.setup()
    const props = renderPage({ backTo: 'Today' })

    await user.click(screen.getByRole('button', { name: 'Back to Today' }))
    expect(props.onBack).toHaveBeenCalled()
  })

  it('says it needs a connection when it can’t read', async () => {
    vi.mocked(getComingUp).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderPage()

    expect(await screen.findByText("Coming up needs a connection. It'll show once you're back online.")).toBeDefined()
    expect(screen.getByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
  })
})
