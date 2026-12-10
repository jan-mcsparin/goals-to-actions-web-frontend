// Where a new account starts (#116; brief part C, screens c1, c2): a card on Today and the
// Aspirations tab, a line on Week. Worked out from what's there, with no "new account" flag:
// no aspirations means name one; aspirations but no goal at all means add a goal for the first.
import type { AspirationsOverview } from '../api/types.ts'

export type StartStep =
  | { kind: 'aspiration'; title: string; text: string; action: string }
  | { kind: 'goal'; aspirationId: string; title: string; text: string; action: string }

// The line Week shows above the link.
export const WEEK_START_LINE = 'Your weeks fill from your goals.'

export function startStep({ aspirations, goals }: Pick<AspirationsOverview, 'aspirations' | 'goals'>): StartStep | undefined {
  if (aspirations.length === 0) {
    return {
      kind: 'aspiration',
      title: 'Start with what matters to you',
      text: 'Name an aspiration: who you want to be, or what you want your life to have. Goals go under it, and your days fill from them.',
      action: 'Name your first aspiration',
    }
  }
  if (goals.length > 0) return undefined
  // Retired ones count as a start, but a goal goes under an active one.
  const first = aspirations
    .filter((aspiration) => aspiration.status === 'active')
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))[0]
  if (!first) return undefined
  return {
    kind: 'goal',
    aspirationId: first.id,
    title: `Next: a goal for ${first.name}`,
    text: 'A goal is something you can measure on the way there. Its weekly target is what fills your days.',
    action: 'Add a goal',
  }
}

// Whether anything places work in a week: an active building goal, or a recurring item that's on.
// Until then Week offers no next week to plan, a paused goal's account included (#147).
export function somethingRecurring({ goals, recurringItems }: Pick<AspirationsOverview, 'goals' | 'recurringItems'>): boolean {
  return goals.some((goal) => goal.status === 'active' && goal.type === 'building') || recurringItems.some((item) => item.active)
}
