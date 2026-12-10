// What the Aspirations tab shows, worked out from an AspirationsOverview:
// a card per active aspiration in priority order, then goals with no
// aspiration, the Keep life running count and the retired aspirations.
// Nothing here paces or warns.
import { dateLabel } from './dateLabel.ts'
import type { Aspiration, AspirationsOverview, Goal, GoalType, ListedGoal, WeekGoal } from '../api/types.ts'
import { sessionsWorth } from './targets.ts'

export type GoalRow = {
  goalId: string
  label: string
  progress: string
}

export type WeekCount = {
  done: number
  total: number
  label: string
}

export type AspirationCard = {
  aspirationId: string
  name: string
  why?: string
  week?: WeekCount
  goals: GoalRow[]
  recurringLine: string
}

export type OtherGoals = {
  goals: GoalRow[]
  past: GoalRow[]
}

export type RetiredAspiration = {
  aspirationId: string
  name: string
}

export type AspirationsView = {
  cards: AspirationCard[]
  otherGoals?: OtherGoals
  upkeepLine: string
  retired: RetiredAspiration[]
}

export function aspirationsView(overview: AspirationsOverview, today: string): AspirationsView {
  return {
    cards: aspirationCards(overview, today),
    otherGoals: otherGoals(overview, today),
    upkeepLine: upkeepLine(overview),
    retired: retiredAspirations(overview),
  }
}

export function aspirationCards(overview: AspirationsOverview, today: string): AspirationCard[] {
  return overview.aspirations
    .filter((aspiration) => aspiration.status === 'active')
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))
    .map((aspiration) => cardFor(aspiration, overview, today))
}

// A goal's total counts the goal itself as the final milestone, so it is never 0. A one-off
// goal's counts only its steps: before it has any, it reads as its page does (#147).
export function progressLabel(type: GoalType, hit: number, total: number): string {
  if (type === 'oneOff' && total === 0) return 'No steps yet'
  return `${type === 'oneOff' ? 'Step' : 'Milestone'} ${hit} of ${total}`
}

// "Milestone 1 of 6", "Step 3 of 6 · by Dec 15", or "Paused", "Reached" or "Ended".
// The count is the API's (progress).
export function goalProgress(goal: ListedGoal, today: string): string {
  if (goal.status === 'paused') return 'Paused'
  if (goal.status === 'reached') return 'Reached'
  if (goal.status === 'ended') return 'Ended'
  const label = progressLabel(goal.type, goal.progress.hit, goal.progress.of)
  return goal.type === 'oneOff' && goal.deadline ? `${label} · by ${dateLabel(goal.deadline, today)}` : label
}

// "2 of 5 this week" across the aspiration's goals, in sessions: done and the target as the
// week read counts them (active building goals with a target this week). Each goal is capped
// at its own target, so one goal done twice over can't hide another. An amount goal counts the
// share of its sessions it has logged. No unit: the goals count different things.
export function weekCount(aspirationId: string, overview: Pick<AspirationsOverview, 'weekGoals'>): WeekCount | undefined {
  const counted = overview.weekGoals
    .filter((goal) => goal.aspiration?.id === aspirationId)
    .map(sessionsCounted)
  if (counted.length === 0) return undefined

  const done = sum(counted.map((goal) => goal.done))
  const total = sum(counted.map((goal) => goal.total))
  return { done, total, label: `${done} of ${total} this week` }
}

// A count goal's done, capped at its target; an amount goal's share of its sessions (#32).
function sessionsCounted({ progress, weeklyTarget }: WeekGoal): { done: number; total: number } {
  if (weeklyTarget.kind === 'amount') return { done: sessionsWorth(progress, weeklyTarget.sessions), total: weeklyTarget.sessions }
  return { done: Math.min(progress.done, progress.of), total: progress.of }
}

// Goals with no aspiration; their reached and ended goals are kept apart.
// An active goal whose aspiration is retired (resumed on its own) shows here
// too, until the aspiration is brought back.
export function otherGoals(overview: AspirationsOverview, today: string): OtherGoals | undefined {
  const retiredIds = new Set(
    overview.aspirations.filter((aspiration) => aspiration.status === 'retired').map((aspiration) => aspiration.id),
  )
  const loose = overview.goals.filter(
    (goal) =>
      goal.aspirationId === null || (goal.status === 'active' && retiredIds.has(goal.aspirationId)),
  )
  if (loose.length === 0) return undefined
  return {
    goals: loose.filter(isCurrent).map((goal) => rowFor(goal, today)),
    past: loose.filter((goal) => !isCurrent(goal)).map((goal) => rowFor(goal, today)),
  }
}

// The recurring items under no aspiration, as the Keep life running row says it: "3 recurring",
// and "· 1 paused" for the paused ones its page also lists.
export function upkeepLine(overview: Pick<AspirationsOverview, 'recurringItems'>): string {
  const items = overview.recurringItems.filter((item) => item.aspirationId === null)
  const active = items.filter((item) => item.active).length
  const paused = items.length - active
  if (items.length === 0) return 'No recurring items'
  const parts = [active > 0 && `${active} recurring`, paused > 0 && `${paused} paused`].filter(Boolean)
  return parts.join(' · ')
}

export function retiredAspirations(overview: Pick<AspirationsOverview, 'aspirations'>): RetiredAspiration[] {
  return overview.aspirations
    .filter((aspiration) => aspiration.status === 'retired')
    .map(({ id, name }) => ({ aspirationId: id, name }))
}

function cardFor(aspiration: Aspiration, overview: AspirationsOverview, today: string): AspirationCard {
  const week = weekCount(aspiration.id, overview)
  return {
    aspirationId: aspiration.id,
    name: aspiration.name,
    ...(aspiration.why && { why: aspiration.why }),
    ...(week && { week }),
    goals: overview.goals
      .filter((goal) => goal.aspirationId === aspiration.id && isCurrent(goal))
      .map((goal) => rowFor(goal, today)),
    recurringLine: recurringLine(aspiration.id, overview),
  }
}

function rowFor(goal: ListedGoal, today: string): GoalRow {
  return { goalId: goal.id, label: goal.label, progress: goalProgress(goal, today) }
}

function recurringLine(aspirationId: string, overview: AspirationsOverview): string {
  const names = overview.recurringItems
    .filter((item) => item.active && item.aspirationId === aspirationId)
    .map((item) => item.name)
  return names.length === 0 ? 'No recurring items' : `${names.length} recurring: ${names.join(', ')}`
}

function isCurrent(goal: Goal): boolean {
  return goal.status === 'active' || goal.status === 'paused'
}


function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}
