// What a milestone's sheet offers (spec 115): its heading, Check in on Next, Order for an
// undated upcoming milestone, and the id list Save sends after a move. The order itself is
// the server's (API #73): the phone only moves an undated milestone among the upcoming ones
// and shows what comes back.
import type { GoalDetail, Milestone } from '../api/types.ts'
import { nextMilestone } from './goalDetail.ts'
import { ordinal } from './recurring.ts'

export const NOT_YET_LINE = "Not yet at the last check-in. It stays Next until it's hit."

export type MilestoneSheetView = {
  heading: string // "Milestone 2 of 6", the goal counted last; "New milestone"
  checkIn: boolean // Next only, on a current goal
  notYetLine?: string
  orderable: boolean // undated and upcoming, or new
  readOnly: boolean // a reached or ended goal: Delete only
}

// For a milestone on the page, or a new one (no id).
export function milestoneSheet({ goal, milestones, progress }: GoalDetail, milestoneId: string | undefined): MilestoneSheetView {
  const current = goal.status === 'active' || goal.status === 'paused'
  const milestone = milestones.find((row) => row.id === milestoneId)
  if (!milestone) return { heading: 'New milestone', checkIn: false, orderable: current, readOnly: !current }
  const isNext = current && nextMilestone(milestones) === milestone
  return {
    heading: `Milestone ${milestones.indexOf(milestone) + 1} of ${progress.of}`,
    checkIn: isNext,
    ...(isNext && milestone.status === 'notYet' && { notYetLine: NOT_YET_LINE }),
    orderable: current && milestone.status === 'upcoming' && milestone.targetDate === null,
    readOnly: !current,
  }
}

// Under the date field.
export function dateNote(targetDate: string): string {
  return targetDate ? 'Milestones run in date order.' : 'No date: choose where it sits on the timeline.'
}

export type OrderPlace = { index: number; label: string; up: boolean; down: boolean }

type Ordered = Pick<Milestone, 'id' | 'status'>

// Where the milestone sits on the timeline ("3rd of 6"), counted as its heading is: the goal
// itself is the last, so "Milestone 5 of 6" is "5th of 6" (web-frontend #147). And
// which way it can go: among the upcoming ones only (spec 115, decision 2). Without an
// index, where it sits on the page, or last for one not on it yet.
export function orderPlace(milestones: Ordered[], milestoneId: string, index?: number): OrderPlace {
  const others = milestones.filter((row) => row.id !== milestoneId)
  const at = index ?? placeOnPage(milestones, milestoneId)
  const first = others.filter((row) => row.status !== 'upcoming').length
  return { index: at, label: `${ordinal(at + 1)} of ${others.length + 2}`, up: at > first, down: at < others.length }
}

// One place up or down, where the arrow is on.
export function moved(milestones: Ordered[], milestoneId: string, index: number, direction: 'up' | 'down'): number {
  const place = orderPlace(milestones, milestoneId, index)
  if (direction === 'up') return place.up ? index - 1 : index
  return place.down ? index + 1 : index
}

// Every id in the new order, or nothing when the milestone is where the server has it (or,
// for a new one, where the server puts it: last). Worked out from the milestones without it,
// so a new one already on the page after a failed move isn't counted twice.
export function orderAfter(milestones: Ordered[], milestoneId: string, index: number): string[] | undefined {
  if (index === placeOnPage(milestones, milestoneId)) return undefined
  const ids = milestones.filter((row) => row.id !== milestoneId).map((row) => row.id)
  ids.splice(index, 0, milestoneId)
  return ids
}

function placeOnPage(milestones: Ordered[], milestoneId: string): number {
  const at = milestones.findIndex((row) => row.id === milestoneId)
  return at === -1 ? milestones.length : at
}
