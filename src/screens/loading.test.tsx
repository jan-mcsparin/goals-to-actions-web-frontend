import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Aspiration } from './Aspiration.tsx'
import { Aspirations } from './Aspirations.tsx'
import { ComingUp } from './ComingUp.tsx'
import { Day } from './Day.tsx'
import { GoalDetail } from './GoalDetail.tsx'
import { Settings } from './Settings.tsx'
import { Upkeep } from './Upkeep.tsx'
import { Week } from './Week.tsx'

// Every read stays on its way, and nothing is kept on the phone.
vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>()
  const pending = () => new Promise<never>(() => {})
  return {
    ...actual,
    getWeek: pending,
    getComingUp: pending,
    getAspirations: pending,
    getAspiration: pending,
    getGoal: pending,
    getUpkeep: pending,
    getSettings: pending,
  }
})

const TODAY = '2026-11-11'
const none = () => {}

const SCREENS: [string, () => ReactElement, string][] = [
  ['Today', () => <Day date={TODAY} today={TODAY} />, 'Wednesday'],
  ['Week', () => <Week today={TODAY} onShowWeek={none} onOpenDay={none} onOpenComingUp={none} onStart={none} />, 'This week'],
  ['Coming up', () => <ComingUp today="2026-11-11" backTo="Week" onBack={none} onOpenDay={none} onOpenGoal={none} onShowWeek={none} />, 'Coming up'],
  ['Aspirations', () => <Aspirations today="2026-11-11" onOpenAspiration={none} onOpenGoal={none} onOpenUpkeep={none} onOpenSettings={none} onStart={none} />, 'Aspirations'],
  ['Keep life running', () => <Upkeep today={TODAY} onBack={none} onAddRecurring={() => {}} />, 'Keep life running'],
  ['Settings', () => <Settings onBack={none} onSignOut={none} />, 'Settings'],
]

describe('a screen whose read is on its way (#116)', () => {
  it.each(SCREENS)('%s shows its heading and "Loading…", not a blank page', async (_, element, heading) => {
    render(element())

    expect(await screen.findByText('Loading…')).toBeDefined()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(heading)
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true')
  })

  it.each([
    ['an aspiration', () => <Aspiration aspirationId="fit" today={TODAY} onBack={none} onOpenGoal={none} onRetired={none} onAddGoal={none} onAddRecurring={none} />],
    ['a goal', () => <GoalDetail goalId="strong" from={{ screen: 'aspirations' }} today={TODAY} onBack={none} onOpenAspiration={none} onNotFound={none} onKeepGoing={none} />],
  ])('%s shows the way back and "Loading…"', async (_, element) => {
    render(element())

    expect(await screen.findByText('Loading…')).toBeDefined()
    expect(screen.getByRole('button', { name: /Back|‹/ })).toBeDefined()
  })
})
