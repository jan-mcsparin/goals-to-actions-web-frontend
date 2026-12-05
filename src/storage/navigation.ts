// Remembers which screen is open, including an opened day, aspiration or goal,
// so the app comes back where it was after a reload or iOS restart (ADR-004).
// Bad or blocked storage falls back to Today.

// Where Coming up was opened from, so back returns there: Today's line, or a week on Week.
export type ComingUpOrigin = { screen: 'today' } | { screen: 'week'; week?: string }
export type ComingUpScreen = { screen: 'comingUp'; from: ComingUpOrigin }

// Where a goal was opened from, so back returns there. Today, a day and Week open one from the
// task sheet's link (spec 112).
export type GoalOrigin =
  | { screen: 'aspirations' }
  | { screen: 'aspiration'; aspirationId: string }
  | ComingUpScreen
  | { screen: 'today' }
  | DayScreen
  | { screen: 'week'; week?: string }

// Opened from Coming up, back goes there; else to the day's week.
type DayScreen = { screen: 'day'; date: string; from?: ComingUpScreen }

export type Screen =
  | { screen: 'today' }
  // Without a week, this week (the Week tab).
  | { screen: 'week'; week?: string }
  | DayScreen
  | { screen: 'aspirations' }
  | { screen: 'aspiration'; aspirationId: string }
  | { screen: 'upkeep' }
  | { screen: 'goal'; goalId: string; from: GoalOrigin }
  | { screen: 'settings' }
  | ComingUpScreen

export type Tab = 'today' | 'week' | 'aspirations'

const KEY = 'gta.screen'
const TODAY: Screen = { screen: 'today' }
const LOCAL_DAY = /^\d{4}-\d{2}-\d{2}$/
// The screens that need nothing but their name.
const PLAIN_SCREENS = ['today', 'aspirations', 'upkeep', 'settings'] as const
type PlainScreen = (typeof PLAIN_SCREENS)[number]

export function readScreen(): Screen {
  try {
    return parseScreen(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? TODAY
  } catch {
    return TODAY
  }
}

export function saveScreen(screen: Screen): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(screen))
  } catch {
    // Not remembered this time; navigation still works.
  }
}

// An opened day counts as Week; an opened aspiration, goal, Keep life running
// or Settings counts as Aspirations. Coming up counts as where it was opened
// from, and so does a day or goal opened from it; a goal opened from a task's sheet counts as
// the tab the task was on.
export function tabOf(screen: Screen): Tab {
  if (screen.screen === 'comingUp') return screen.from.screen
  const comingUp = openedFromComingUp(screen)
  if (comingUp) return tabOf(comingUp)
  if (screen.screen === 'goal' && ['today', 'day', 'week'].includes(screen.from.screen)) return tabOf(screen.from)
  if (screen.screen === 'today') return 'today'
  if (screen.screen === 'week' || screen.screen === 'day') return 'week'
  return 'aspirations'
}

// The Coming up a day or goal was opened from, if it was.
function openedFromComingUp(screen: Screen): ComingUpScreen | undefined {
  if (screen.screen !== 'day' && screen.screen !== 'goal') return undefined
  return screen.from?.screen === 'comingUp' ? screen.from : undefined
}

function parseScreen(value: unknown): Screen | undefined {
  if (!isRecord(value)) return undefined
  const { screen, week, aspirationId, goalId } = value
  if (isPlainScreen(screen)) return { screen }
  if (screen === 'week') return typeof week === 'string' && LOCAL_DAY.test(week) ? { screen, week } : { screen }
  if (screen === 'comingUp') return parseComingUp(value)
  if (screen === 'day') return parseDay(value)
  if (screen === 'aspiration' && isId(aspirationId)) return { screen, aspirationId }
  if (screen === 'goal' && isId(goalId)) {
    const from = parseGoalOrigin(value.from)
    return from && { screen, goalId, from }
  }
  return undefined
}

function parseGoalOrigin(value: unknown): GoalOrigin | undefined {
  if (!isRecord(value)) return undefined
  const { screen, aspirationId, week } = value
  if (screen === 'aspirations' || screen === 'today') return { screen }
  if (screen === 'aspiration' && isId(aspirationId)) return { screen, aspirationId }
  if (screen === 'day') return parseDay(value)
  if (screen === 'week') return typeof week === 'string' && LOCAL_DAY.test(week) ? { screen, week } : { screen }
  return parseComingUp(value)
}

function parseDay(value: Record<string, unknown>): DayScreen | undefined {
  const { date } = value
  if (typeof date !== 'string' || !LOCAL_DAY.test(date)) return undefined
  const from = parseComingUp(value.from)
  return from ? { screen: 'day', date, from } : { screen: 'day', date }
}

function parseComingUp(value: unknown): ComingUpScreen | undefined {
  if (!isRecord(value) || value.screen !== 'comingUp' || !isRecord(value.from)) return undefined
  const { screen, week } = value.from
  if (screen === 'today') return { screen: 'comingUp', from: { screen } }
  if (screen !== 'week') return undefined
  if (week === undefined) return { screen: 'comingUp', from: { screen } }
  return typeof week === 'string' && LOCAL_DAY.test(week) ? { screen: 'comingUp', from: { screen, week } } : undefined
}

function isPlainScreen(value: unknown): value is PlainScreen {
  return PLAIN_SCREENS.includes(value as PlainScreen)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}
