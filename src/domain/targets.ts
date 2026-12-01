// How a weekly target and its progress read, wherever they show: the goal page, Week and the
// aspiration screens. A count is sessions; an amount is a total over a number of sessions.
import type { WeeklyTarget, WeekProgress } from '../api/types.ts'

type Target = Pick<WeeklyTarget, 'kind' | 'sessions' | 'amount' | 'unit'>

// "3 lifting sessions", or "25 miles over 4 sessions".
export function targetLine({ kind, sessions, amount, unit }: Target): string {
  if (kind !== 'amount' || amount === null) return `${sessions} ${unit}`
  return `${formatNumber(amount)} ${unit} over ${sessions} ${sessions === 1 ? 'session' : 'sessions'}`
}

// "2 of 3 lifting sessions", "14 of 25 miles", or "2 of 3" with no target to name the unit.
export function progressLine({ done, of }: WeekProgress, target?: Pick<WeeklyTarget, 'unit'>): string {
  const line = `${formatNumber(done)} of ${formatNumber(of)}`
  return target ? `${line} ${target.unit}` : line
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
