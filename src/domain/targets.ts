// How a weekly target and its progress read, wherever they show: the goal page, Week and the
// aspiration screens. A count is sessions; an amount is a total over a number of sessions.
import type { SavedGoal, WeeklyTarget, WeekProgress } from '../api/types.ts'

type Target = Pick<WeeklyTarget, 'kind' | 'sessions' | 'amount' | 'unit'>

// The largest amount, or value logged, the API takes.
export const MOST_AMOUNT = 1_000_000

// The longest unit the API takes.
export const MOST_UNIT_LENGTH = 100

// "3 lifting sessions", or "25 miles over 4 sessions". An amount target always has its amount.
export function targetLine({ kind, sessions, amount, unit }: Target): string {
  if (kind === 'count') return `${sessions} ${unit}`
  return `${formatNumber(amount!)} ${unit} over ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`
}

// "2 of 3 lifting sessions", "14 of 25 miles", or "2 of 3" with no target to name the unit.
export function progressLine({ done, of }: WeekProgress, target?: Pick<WeeklyTarget, 'unit'>): string {
  const line = `${formatNumber(done)} of ${formatNumber(of)}`
  return target ? `${line} ${target.unit}` : line
}

// A target set late in the week makes one session a day, so fewer than it asks for: "2 of 3 fit in
// what's left of this week, one a day. All 3 start Monday." Nothing when they all fit.
export function fitLine(sessions: number, sessionsThisWeek: number | null): string | undefined {
  if (sessionsThisWeek === null || sessionsThisWeek >= sessions) return undefined
  return `${sessionsThisWeek} of ${sessions} fit in what's left of this week, one a day. All ${sessions} start Monday.`
}

// What saving a target says, when not every session fits.
export function savedTargetLine({ weeklyTarget, sessionsThisWeek }: Pick<SavedGoal, 'weeklyTarget' | 'sessionsThisWeek'>): string | undefined {
  const fit = weeklyTarget ? fitLine(weeklyTarget.sessions, sessionsThisWeek) : undefined
  return fit && `Saved. ${fit}`
}

// As typed: "25", "12.5", never "25.0" or a sum's stray digits.
export function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100)
}

// An amount goal's part of a This week bar, which counts sessions: its sessions times the share
// logged, rounded down and capped. 14 of 25 miles over 4 sessions is 2.
export function sessionsWorth({ done, of }: WeekProgress, sessions: number): number {
  return Math.min(sessions, Math.floor((done / of) * sessions))
}

// A number from 0 to 1,000,000 as typed: "25", "12.5", ".5". Undefined for anything else.
export function parsedDecimal(text: string): number | undefined {
  const trimmed = text.trim()
  if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) return undefined
  const value = Number(trimmed)
  return value <= MOST_AMOUNT ? value : undefined
}

// A value to log: a number, or null when the field is left empty. Undefined can't be saved.
export function parsedValue(text: string): number | null | undefined {
  return text.trim() === '' ? null : parsedDecimal(text)
}

// "Miles": the unit as a field's label.
export function unitLabel(unit: string): string {
  return unit.charAt(0).toUpperCase() + unit.slice(1)
}
