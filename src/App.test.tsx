import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resumeGoal, retireAspiration, uncheckTask } from './api/client.ts'
import { enqueue, flush } from './api/queue.ts'
import { resetStore, store } from './api/mockStore.ts'
import { signedOut } from './api/session.ts'
import { canUsePasskey, redeemCode } from './api/signIn.ts'
import App from './App.tsx'
import { planStore } from './storage/planStore.ts'
import { readScreen } from './storage/navigation.ts'

vi.mock('./api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/client.ts')>()
  return { ...actual, uncheckTask: vi.fn(actual.uncheckTask) }
})

vi.mock('./api/signIn.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/signIn.ts')>()
  return { ...actual, canUsePasskey: vi.fn(actual.canUsePasskey), redeemCode: vi.fn(actual.redeemCode) }
})

// Wednesday 11 Nov 2026, 9 a.m. local time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 11, 9, 0))
  resetStore()
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// The Aspirations tab's cards, in order.
function aspirationCardNames() {
  return screen
    .queryAllByRole('region')
    .filter((region) => region.classList.contains('aspiration-card'))
    .map((card) => document.getElementById(card.getAttribute('aria-labelledby')!)?.textContent)
}

function currentTab() {
  return screen
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-current') === 'page')?.textContent
}

it('opens on Today, with Today as the current tab', async () => {
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
  expect(currentTab()).toBe('Today')
})

it('switches to Week and remembers it', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Week' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
  expect(currentTab()).toBe('Week')

  unmount()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
})

it('restores an opened day under the Week tab, with a way back', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'day', date: '2026-11-12' }))
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Thursday · Nov 12' })).toBeDefined()
  expect(currentTab()).toBe('Week')

  await user.click(screen.getByRole('button', { name: 'Back to This week' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
})

it("goes back from a later week's day to that week, not this one", async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'week', week: '2026-12-07' }))
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Week of Dec 7' })

  await user.click((await screen.findAllByRole('button', { name: /^Tue/ }))[0])
  await user.click(await screen.findByRole('button', { name: 'Back to Week of Dec 7' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Week of Dec 7' })).toBeDefined()
})

it('opens a day from the Week screen and comes back', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Week' }))

  await user.click(await screen.findByRole('button', { name: /^Thu/ }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Thursday · Nov 12' })).toBeDefined()
  expect(currentTab()).toBe('Week')
  await user.click(screen.getByRole('button', { name: 'Back to This week' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
})

it('restores Coming up under the tab it was opened from, and goes back to the week it came from', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'comingUp', from: { screen: 'week', week: '2026-11-23' } }))
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
  expect(currentTab()).toBe('Week')

  await user.click(screen.getByRole('button', { name: 'Back to Week' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Week of Nov 23' })).toBeDefined()
})

it('opens a goal from Coming up and comes back to Coming up, which still goes back to Today', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'comingUp', from: { screen: 'today' } }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: /^Nov 30–Dec 6/ }))
  await user.click(screen.getByRole('button', { name: /Deadline: Clear out the garage/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Clear out the garage' })).toBeDefined()
  expect(currentTab()).toBe('Today')

  await user.click(screen.getByRole('button', { name: 'Back to Coming up' }))
  await user.click(await screen.findByRole('button', { name: 'Back to Today' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
})

it('opens a day from Coming up and comes back to Coming up', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'comingUp', from: { screen: 'week' } }))
  store.tasks.push({
    ...store.tasks[0],
    id: 'haircut',
    title: 'Haircut',
    origin: 'byHand',
    goalId: null,
    recurringItemId: null,
    state: 'open',
    week: '2026-11-16',
    plannedDay: '2026-11-18',
    setAside: false,
  })
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: /Haircut/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Wednesday · Nov 18' })).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Back to Coming up' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
})

it("opens Coming up from Week, then from Today's line, and goes back to each", async () => {
  store.tasks.splice(0, store.tasks.length, ...store.tasks.filter((task) => task.origin !== 'byHand'))
  store.tasks.push({
    ...store.tasks[0],
    id: 'haircut',
    title: 'Haircut',
    origin: 'byHand',
    goalId: null,
    recurringItemId: null,
    state: 'open',
    week: '2026-11-09',
    plannedDay: '2026-11-12',
    timeOfDay: null,
    dueDate: null,
    setAside: false,
  })
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Week' }))
  await user.click(await screen.findByRole('button', { name: 'Coming up ›' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
  await user.click(screen.getByRole('button', { name: 'Back to Week' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Today' }))
  await user.click(await screen.findByRole('button', { name: 'Coming up: Haircut · Thu ›' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Coming up' })).toBeDefined()
  expect(currentTab()).toBe('Today')
  await user.click(screen.getByRole('button', { name: 'Back to Today' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
})

it('switches to Aspirations and remembers it', async () => {
  const user = userEvent.setup()
  const { unmount } = render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  unmount()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
})

it('lists the tab bar as Today, Week, + (Add), Aspirations', async () => {
  render(<App />)

  const tabs = within(await screen.findByRole('navigation', { name: 'Screens' })).getAllByRole('button')
  expect(tabs.map((tab) => tab.textContent)).toEqual(['Today', 'Week', '+', 'Aspirations'])
  expect(tabs[2].getAttribute('aria-label')).toBe('Add')
})

it('opens an aspiration from its card and comes back', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))

  await user.click(await screen.findByRole('button', { name: 'Be fit' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
})

it('opens a goal from its row and comes back to the tab', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))

  await user.click(await screen.findByRole('button', { name: /^Be strong/ }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
  expect(JSON.parse(localStorage.getItem('gta.screen')!)).toEqual({
    screen: 'goal',
    goalId: 'goal-strong',
    from: { screen: 'aspirations' },
  })

  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
})

it('goes back from a goal to the aspiration it was opened from', async () => {
  localStorage.setItem(
    'gta.screen',
    JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspiration', aspirationId: 'asp-fit' } }),
  )
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Back to Be fit' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
})

it('restores an opened aspiration and an opened goal after a remount', async () => {
  const user = userEvent.setup()
  const first = render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Keep a calm home' }))
  first.unmount()

  const second = render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Keep a calm home' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
  await user.click(await screen.findByRole('button', { name: /^Clear out the garage/ }))
  second.unmount()

  render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Clear out the garage' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
})

it('shows a calm message in place of a screen that fails to draw, and the tabs still work', async () => {
  // An active aspiration with no priority can't be drawn (domain/aspiration.ts).
  const calmHome = store.aspirations.find((aspiration) => aspiration.name === 'Keep a calm home')!
  calmHome.position = null
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspiration', aspirationId: calmHome.id }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Something went wrong showing this.' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  await user.click(screen.getByRole('button', { name: 'Week' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'This week' })).toBeDefined()
  expect(screen.queryByText('Something went wrong showing this.')).toBeNull()
})

it('lands on Aspirations, quietly, for a remembered aspiration that no longer exists', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspiration', aspirationId: 'asp-gone' }))
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  expect(JSON.parse(localStorage.getItem('gta.screen')!)).toEqual({ screen: 'aspirations' })
})

it('shows a new priority order on the tab after moving an aspiration', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Be fit' }))

  await user.click(await screen.findByRole('button', { name: 'Move down' }))
  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))

  await screen.findByRole('heading', { level: 1, name: 'Aspirations' })
  const cards = await screen.findAllByRole('button', { name: /^(Be fit|Keep a calm home)$/ })
  expect(cards).toEqual([
    screen.getByRole('button', { name: 'Keep a calm home' }),
    screen.getByRole('button', { name: 'Be fit' }),
  ])
})

it('lands on the tab after retiring, with the aspiration under Retired', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Be fit' }))

  await user.click(await screen.findByRole('button', { name: 'Retire' }))
  await user.click(screen.getByRole('button', { name: 'Retire Be fit' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  const retired = screen.getByText('Retired (2)').closest('details')!
  expect(within(retired).getByRole('button', { name: 'Be fit' })).toBeDefined()
  expect(screen.queryByRole('region', { name: 'Be fit' })).toBeNull()
})

it('shows what retiring paused, and brings it back last with its goals still paused', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Be fit' }))
  await user.click(await screen.findByRole('button', { name: 'Retire' }))
  await user.click(screen.getByRole('button', { name: 'Retire Be fit' }))

  const retired = (await screen.findByText('Retired (2)')).closest('details')!
  await user.click(within(retired).getByText('Retired (2)'))
  await user.click(within(retired).getByRole('button', { name: 'Be fit' }))

  const paused = await screen.findByRole('region', { name: 'Paused goals' })
  expect(within(paused).getAllByRole('button')).toHaveLength(3)
  const recurring = screen.getByRole('region', { name: 'Recurring' })
  expect(within(recurring).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    'StretchPaused',
    'HockeyPaused',
  ])

  await user.click(screen.getByRole('button', { name: 'Bring back' }))

  const priority = await screen.findByRole('region', { name: 'Priority' })
  expect(within(priority).getByText('2nd of 2 aspirations')).toBeDefined()
  const goals = screen.getByRole('region', { name: 'Goals' })
  expect(within(goals).getByText('0 active')).toBeDefined()
  expect(within(goals).getAllByText('Paused')).toHaveLength(3)
})

it('puts the goals under Other goals after retiring with Keep them going', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Be fit' }))

  await user.click(await screen.findByRole('button', { name: 'Retire' }))
  await user.click(screen.getByRole('radio', { name: /^Keep them going/ }))
  await user.click(screen.getByRole('button', { name: 'Retire Be fit' }))

  const other = await screen.findByRole('region', { name: 'Other goals' })
  expect(within(other).getByRole('button', { name: /^Be strong/ })).toBeDefined()
})

it('opens a goal from an aspiration page and comes back to it', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Be fit' }))

  await user.click(await screen.findByRole('button', { name: /^Have endurance/ }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Have endurance' })).toBeDefined()
  expect(JSON.parse(localStorage.getItem('gta.screen')!)).toEqual({
    screen: 'goal',
    goalId: 'goal-endurance',
    from: { screen: 'aspiration', aspirationId: 'asp-fit' },
  })

  await user.click(screen.getByRole('button', { name: 'Back to Be fit' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()
})

it('opens Keep life running from its row, comes back, and restores it after a remount', async () => {
  const user = userEvent.setup()
  const first = render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))

  await user.click(await screen.findByRole('button', { name: /^Keep life running/ }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Keep life running' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  first.unmount()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Keep life running' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')

  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
})

it('says only "Back" on a goal whose aspiration no longer exists, and lands on Aspirations', async () => {
  localStorage.setItem(
    'gta.screen',
    JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspiration', aspirationId: 'asp-gone' } }),
  )
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Be strong' })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Back to Aspirations' })).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Back' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
})

it('lands on Aspirations, quietly, for a remembered goal that no longer exists', async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-gone', from: { screen: 'aspirations' } }))
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
})

it("opens a goal's aspiration from the link under its name", async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspirations' } }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Be fit ›' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()
  expect(JSON.parse(localStorage.getItem('gta.screen')!)).toEqual({ screen: 'aspiration', aspirationId: 'asp-fit' })
})

it("changes Week's count when a goal's weekly target changes", async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspirations' } }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Edit weekly target' }))
  const sheet = screen.getByRole('dialog', { name: 'Weekly target' })
  await user.clear(within(sheet).getByRole('textbox', { name: 'How many a week' }))
  await user.type(within(sheet).getByRole('textbox', { name: 'How many a week' }), '4')
  await user.click(within(sheet).getByRole('button', { name: 'Save' }))
  await user.click(screen.getByRole('button', { name: 'Week' }))

  const progress = await screen.findByRole('region', { name: 'Progress' })
  expect(await within(progress).findByText('1 of 4')).toBeDefined()
})

it('shows a goal resumed under a retired aspiration under Other goals, active on its page, and on Week and Today', async () => {
  await retireAspiration('asp-fit', 'pause')
  await resumeGoal('goal-strong')
  const user = userEvent.setup()
  render(<App />)

  expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Week' }))
  const progress = await screen.findByRole('region', { name: 'Progress' })
  expect(within(progress).getByText('Be strong · Be fit')).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Aspirations' }))
  const other = await screen.findByRole('region', { name: 'Other goals' })
  expect(within(other).getByRole('button', { name: /^Be strong/ })).toBeDefined()

  const retired = screen.getByText('Retired (2)').closest('details')!
  await user.click(within(retired).getByText('Retired (2)'))
  await user.click(within(retired).getByRole('button', { name: 'Be fit' }))
  const active = await screen.findByRole('region', { name: 'Kept going' })
  expect(within(active).getByRole('button', { name: /^Be strong/ })).toBeDefined()
  expect(within(screen.getByRole('region', { name: 'Paused goals' })).getAllByRole('button')).toHaveLength(2)
})

it("pausing a goal takes it out of Week and reads Paused on the tab; resuming brings it back", async () => {
  localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspirations' } }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Pause' }))
  await screen.findByText('Building · Paused')

  await user.click(screen.getByRole('button', { name: 'Week' }))
  const progress = await screen.findByRole('region', { name: 'Progress' })
  expect(within(progress).queryByText('Be strong · Be fit')).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Aspirations' }))
  expect(await screen.findByRole('button', { name: /^Be strong\s*Paused/ })).toBeDefined()

  await user.click(screen.getByRole('button', { name: /^Be strong/ }))
  await user.click(await screen.findByRole('button', { name: 'Resume' }))
  await screen.findByRole('button', { name: 'Pause' })
  await user.click(screen.getByRole('button', { name: 'Week' }))
  expect(within(await screen.findByRole('region', { name: 'Progress' })).getByText('Be strong · Be fit')).toBeDefined()
})

describe('the Add sheet', () => {
  function placementShown() {
    const sheet = screen.getByRole('dialog', { name: 'Add' })
    return within(sheet)
      .getAllByRole('radio')
      .find((radio) => (radio as HTMLInputElement).checked)
      ?.closest('label')?.textContent
  }

  function tabShown() {
    const tabs = screen.getByRole('group', { name: 'What to add' })
    return within(tabs).getAllByRole('button').find((tab) => tab.getAttribute('aria-pressed') === 'true')?.textContent
  }

  // What the page implies (#117).
  it.each([
    [{ screen: 'today' }, 'Today · Wednesday', 'Task', 'On today'],
    [{ screen: 'week' }, 'This week', 'Task', 'In the bank'],
    [{ screen: 'day', date: '2026-11-10' }, 'Tuesday · Nov 10', 'Task', 'On today'],
    [{ screen: 'day', date: '2026-11-12' }, 'Thursday · Nov 12', 'Task', 'On a day'],
    [{ screen: 'aspirations' }, 'Aspirations', 'Task', 'In the bank'],
    [{ screen: 'aspiration', aspirationId: 'asp-fit' }, 'Be fit', 'Goal', undefined],
    [{ screen: 'upkeep' }, 'Keep life running', 'Task', 'In the bank'],
    [{ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspirations' } }, 'Be strong', 'Task', 'In the bank'],
  ])('opens from the + over %j, which stays the current screen', async (opened, heading, tab, placement) => {
    localStorage.setItem('gta.screen', JSON.stringify(opened))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: heading })
    const tabBefore = currentTab()

    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByRole('dialog', { name: 'Add' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Add' }).getAttribute('aria-current')).toBeNull()
    expect(currentTab()).toBe(tabBefore)
    expect(tabShown()).toBe(tab)
    if (placement) expect(placementShown()).toBe(placement)
  })

  it("opens on a future day's date, and on a goal's page with that goal", async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'day', date: '2026-11-12' }))
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Thursday · Nov 12' })
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByLabelText('Day')).toHaveProperty('value', '2026-11-12')
    unmount()

    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-strong', from: { screen: 'aspirations' } }))
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Be strong' })
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('radio', { name: 'Be strong' })).toHaveProperty('checked', true)
  })

  it('opens on Aspiration from the + on a new account, and on Task once it has one', async () => {
    store.aspirations.length = 0
    store.goals.length = 0
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('button', { name: 'Name your first aspiration' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(tabShown()).toBe('Aspiration')
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(await screen.findByRole('button', { name: 'Done' }))

    await screen.findByRole('button', { name: 'Add a goal' })
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(tabShown()).toBe('Task')
  })

  it("adds a task onto Today from Today, and says so", async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Call the vet')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Call the vet')).toBeDefined()
    expect(screen.getByRole('status').textContent).toBe('Added to today.')
  })

  it('opens Today from the line saying a task was added to it (L6)', async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'week' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'This week' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Call the vet')
    await user.click(screen.getByRole('radio', { name: 'On today' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(await screen.findByRole('button', { name: 'Added to today.' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
  })

  it("adds a task to the bank from Week, and Week's bank shows it", async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'week' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'This week' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.type(screen.getByRole('textbox', { name: 'What' }), 'Fill out my ballot')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const bank = screen.getByRole('region', { name: /^Bank/ })
    expect(await within(bank).findByText('Fill out my ballot')).toBeDefined()
    expect(screen.getByRole('status').textContent).toBe("Added to this week's bank.")
  })

  it('shows the same confirmation again for a second add', async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'week' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'This week' })
    async function addTask(title: string) {
      await user.click(screen.getByRole('button', { name: 'Add' }))
      await user.type(screen.getByRole('textbox', { name: 'What' }), title)
      await user.click(screen.getByRole('button', { name: 'Save' }))
    }

    await addTask('Fill out my ballot')
    await user.click(screen.getByRole('status').querySelector('button')!)
    expect(screen.queryByRole('status')).toBeNull()
    await addTask('Water the plants')

    expect(screen.getByRole('status').textContent).toBe("Added to this week's bank.")
  })

  describe('saving a goal', () => {
    async function addGoal(fill: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
      const user = userEvent.setup()
      render(<App />)
      await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })
      await user.click(screen.getByRole('button', { name: 'Add' }))
      await user.click(screen.getByRole('button', { name: 'Goal' }))
      await fill(user)
      await user.click(screen.getByRole('button', { name: 'Save' }))
      return user
    }

    it("opens the goal's page, and back goes to its aspiration", async () => {
      const user = await addGoal(async (user) => {
        await user.click(screen.getByRole('button', { name: 'Building' }))
        await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Be strong 2')
        await user.type(screen.getByRole('textbox', { name: 'How you’ll know you’ve got there' }), 'bench 185')
        await user.click(await screen.findByRole('radio', { name: 'Be fit' }))
        await user.type(screen.getByRole('textbox', { name: 'Of what' }), 'lifting sessions')
      })

      expect(await screen.findByRole('heading', { level: 1, name: 'Be strong 2' })).toBeDefined()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByRole('status').textContent).toBe("Saved. Add milestones when you're ready.")
      await user.click(screen.getByRole('button', { name: 'Back to Be fit' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Be fit' })).toBeDefined()
    })

    it('goes back to the Aspirations tab from a goal with no aspiration', async () => {
      const user = await addGoal(async (user) => {
        await user.click(screen.getByRole('button', { name: 'One-off' }))
        await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Paint the fence')
        await user.type(screen.getByRole('textbox', { name: 'Done when' }), 'both sides')
      })

      expect(await screen.findByRole('heading', { level: 1, name: 'Paint the fence' })).toBeDefined()
      expect(screen.getByRole('status').textContent).toBe("Saved. Add steps when you're ready.")
      await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
    })

    it("shows a building goal's weekly target on its page, and its sessions, named after the unit, in Week's bank", async () => {
      const user = await addGoal(async (user) => {
        await user.click(screen.getByRole('button', { name: 'Building' }))
        await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Be strong 2')
        await user.type(screen.getByRole('textbox', { name: 'How you’ll know you’ve got there' }), 'bench 185')
        await user.type(screen.getByRole('textbox', { name: 'Of what' }), 'lifting sessions')
      })

      const target = await screen.findByRole('region', { name: 'Weekly target' })
      expect(target.textContent).toContain('3 lifting sessions')
      await user.click(screen.getByRole('button', { name: 'Week' }))
      const bank = await screen.findByRole('region', { name: /^Bank/ })
      expect(await within(bank).findAllByText('Lifting session')).toHaveLength(3)
    })
  })

  it("opens the Goal tab with Be fit selected from Be fit's page", async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspiration', aspirationId: 'asp-fit' }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '+ Add a goal for Be fit' }))
    await user.click(screen.getByRole('button', { name: 'Building' }))

    expect(screen.getByRole('button', { name: 'Goal' }).getAttribute('aria-pressed')).toBe('true')
    expect(await screen.findByRole('radio', { name: 'Be fit' })).toHaveProperty('checked', true)
  })

  it("adds a recurring item for Be fit from Be fit's page and shows it there", async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspiration', aspirationId: 'asp-fit' }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '+ Add recurring' }))
    expect(screen.getByRole('button', { name: 'Recurring' }).getAttribute('aria-pressed')).toBe('true')
    await screen.findByRole('option', { name: 'Be fit' })
    expect(screen.getByRole('combobox', { name: 'Under an aspiration (optional)' })).toHaveProperty('value', 'asp-fit')
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Foam roll')
    await user.click(screen.getByRole('button', { name: 'Fri' }))
    await user.click(screen.getByRole('button', { name: 'Mon' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText("Added. It will show up in the plan when it's next due.")).toBeDefined()
    const recurring = await screen.findByRole('region', { name: 'Recurring' })
    expect(await within(recurring).findByText('Foam roll')).toBeDefined()
    expect(within(recurring).getByText('Every Friday')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
    expect(await screen.findByText(/recurring: .*Foam roll/)).toBeDefined()
  })

  it("keeps a reached goal's practice going as a recurring item that remembers the goal", async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'goal', goalId: 'goal-5k', from: { screen: 'aspiration', aspirationId: 'asp-fit' } }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Keep it going' }))
    expect(screen.getByRole('button', { name: 'Recurring' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Run a 5k')
    await screen.findByRole('option', { name: 'Be fit' })
    expect(screen.getByRole('combobox', { name: 'Under an aspiration (optional)' })).toHaveProperty('value', 'asp-fit')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText("Added. It will show up in the plan when it's next due.")).toBeDefined()
    expect(screen.getByText('Reached Oct 10')).toBeDefined()
    expect(store.recurringItems.find((item) => item.name === 'Run a 5k')?.fromGoalId).toBe('goal-5k')
  })

  it('adds a recurring item with no aspiration to Keep life running', async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'upkeep' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Keep life running' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Recurring' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Descale the kettle')
    await user.click(screen.getByRole('button', { name: 'Flexible' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'How often' }), 'Every two weeks')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const main = screen.getByRole('main')
    expect(await within(main).findByText('Descale the kettle')).toBeDefined()
    expect(within(main).getByText('Every two weeks')).toBeDefined()
  })

  it('starts a new account from the card: Add on Aspiration, then on Goal for it (#116)', async () => {
    store.aspirations.length = 0
    store.goals.length = 0
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspirations' }))
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Name your first aspiration' }))
    expect(screen.getByRole('button', { name: 'Aspiration' }).getAttribute('aria-pressed')).toBe('true')
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))

    await user.click(await screen.findByRole('button', { name: 'Add a goal' }))
    await user.click(screen.getByRole('button', { name: 'Building' }))
    expect(screen.getByRole('button', { name: 'Goal' }).getAttribute('aria-pressed')).toBe('true')
    const aspiration = store.aspirations.find((row) => row.name === 'Be generous')!
    expect(screen.getByRole('radio', { name: aspiration.name })).toHaveProperty('checked', true)
  })

  it('shows a new aspiration last on the Aspirations tab after Done', async () => {
    localStorage.setItem('gta.screen', JSON.stringify({ screen: 'aspirations' }))
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Aspirations' })

    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Aspiration' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Be generous')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(aspirationCardNames().at(-1)).toBe('Be generous'))
    expect(aspirationCardNames()).toEqual(['Be fit', 'Keep a calm home', 'Be generous'])
  })
})

it('opens Settings from the gear under the Aspirations tab, remembers it, and goes back', async () => {
  const user = userEvent.setup()
  const first = render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Settings' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeDefined()
  expect(currentTab()).toBe('Aspirations')
  first.unmount()

  render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeDefined()

  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Aspirations' })).toBeDefined()
})

it('keeps a new intensity after leaving Settings and coming back', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Settings' }))

  await user.click(await screen.findByRole('radio', { name: 'Going hard' }))
  await user.click(screen.getByRole('button', { name: 'Back to Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Settings' }))

  expect(((await screen.findByRole('radio', { name: 'Going hard' })) as HTMLInputElement).checked).toBe(true)
})

describe('the queue', () => {
  it('sends what was waiting when the app opens', async () => {
    vi.mocked(uncheckTask).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await enqueue({ kind: 'uncheck', id: 'c1', taskId: 'no-such-task' })
    await flush()
    vi.mocked(uncheckTask).mockClear()

    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })

    await waitFor(() => expect(uncheckTask).toHaveBeenCalledWith('no-such-task'))
  })

  it('sends what was waiting once signed in again', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })
    vi.mocked(uncheckTask).mockRejectedValueOnce(new Error('POST /tasks/t1/uncheck: 401'))
    await act(async () => enqueue({ kind: 'uncheck', id: 'c1', taskId: 'no-such-task' }))
    await act(async () => signedOut())
    vi.mocked(uncheckTask).mockClear()

    await user.click(screen.getByRole('button', { name: 'Sign in with Face ID' }))

    await waitFor(() => expect(uncheckTask).toHaveBeenCalledWith('no-such-task'))
  })
})

describe('signing in', () => {
  it('shows the sign-in page in place of the app after a 401 with nothing stored, and the open screen once signed in', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })
    await planStore().clear()

    await act(async () => signedOut())

    expect(screen.getByRole('heading', { level: 1, name: 'Goals to Actions' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Week' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Sign in with Face ID' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
  })
})

describe('a session that ends over what is stored', () => {
  it('where passkeys can’t work, takes a code in the sheet and sends once signed in', async () => {
    vi.mocked(canUsePasskey).mockReturnValueOnce(false)
    vi.mocked(redeemCode).mockResolvedValueOnce({ outcome: 'signedIn' })
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })
    vi.mocked(uncheckTask).mockRejectedValueOnce(new Error('POST /tasks/t1/uncheck: 401'))
    await act(async () => enqueue({ kind: 'uncheck', id: 'c1', taskId: 'no-such-task' }))

    await act(async () => signedOut())

    const sheet = await screen.findByRole('dialog', { name: 'Sign in to keep saving' })
    expect(within(sheet).queryByRole('button', { name: 'Sign in with Face ID' })).toBeNull()
    vi.mocked(uncheckTask).mockClear()
    await user.type(within(sheet).getByLabelText('One-time code'), '9F3K-ABCD')
    await user.click(within(sheet).getByRole('button', { name: 'Sign in' }))

    expect(redeemCode).toHaveBeenCalledWith('9F3K-ABCD')
    await waitFor(() => expect(uncheckTask).toHaveBeenCalledWith('no-such-task'))
    expect(screen.queryByRole('dialog', { name: 'Sign in to keep saving' })).toBeNull()
  })

  it('keeps the screen, asks with the count, leaves a banner after Not now, and sends once signed in', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Today · Wednesday' })
    vi.mocked(uncheckTask).mockRejectedValueOnce(new Error('POST /tasks/t1/uncheck: 401'))
    await act(async () => enqueue({ kind: 'uncheck', id: 'c1', taskId: 'no-such-task' }))

    await act(async () => signedOut())

    const sheet = await screen.findByRole('dialog', { name: 'Sign in to keep saving' })
    expect(sheet.textContent).toContain("1 change will send as soon as you're back in.")
    expect(screen.getByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()

    await user.click(within(sheet).getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog', { name: 'Sign in to keep saving' })).toBeNull()
    expect(screen.getByText('Not signed in · 1 change waiting')).toBeDefined()

    vi.mocked(uncheckTask).mockClear()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(uncheckTask).toHaveBeenCalledWith('no-such-task'))
    await waitFor(() => expect(screen.queryByText(/Not signed in/)).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'Today · Wednesday' })).toBeDefined()
  })
})

it('signs out from Settings and back in to Today', async () => {
  const user = userEvent.setup()
  render(<App />)

  await user.click(await screen.findByRole('button', { name: 'Aspirations' }))
  await user.click(await screen.findByRole('button', { name: 'Settings' }))
  await user.click(await screen.findByRole('button', { name: 'Sign out' }))
  await user.click(within(screen.getByRole('dialog', { name: 'Sign out of this device?' })).getByRole('button', { name: 'Sign out' }))

  await user.click(await screen.findByRole('button', { name: 'Sign in with Face ID' }))

  expect(await screen.findByRole('heading', { level: 1, name: /^Today/ })).toBeDefined()
  expect(readScreen()).toEqual({ screen: 'today' })
})
