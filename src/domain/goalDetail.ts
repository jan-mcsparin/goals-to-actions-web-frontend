// What one goal's page shows, worked out from a GoalDetail: the header, where
// it started, the timeline from Start to the goal itself, the weekly target,
// the next check-in and, while a milestone is not yet, the card that leads
// with progress. A one-off goal has its steps (its tasks) instead of the
// timeline, the next check-in and the card. Also the push-out rule for moving
// a milestone's date.
// Nothing here paces or warns: a passed date reads like any other.
import { addDays, fromLocalDay, mondayOfDay, toLocalDay } from '../api/dates.ts'
import type { AspirationRef, Goal, GoalDetail, GoalType, Milestone, MilestoneStatus, SavedGoal, WeeklyTarget, WeeklyTargetInput, WeekProgress } from '../api/types.ts'
import { recordDays, runLine, type RecordDay } from './quitting.ts'
import { stepCount, stepRows, type StepRow } from './steps.ts'
import { MOST_UNIT_LENGTH, parsedDecimal, progressLine, targetLine } from './targets.ts'
import { isDone } from './tasks.ts'

export type Header = {
  goalId: string
  label: string
  measurableLine: string
  kindLine: string // "Building", or "Building · Paused"
  aspiration?: { aspirationId: string; name: string }
}

// The page shows only Latest; the timeline's Start row has the baseline.
// The End sheet leads with both.
export type Started = {
  startedAt?: string
  latest?: string
}

export type StartRow = {
  kind: 'start'
  when: string
  baseline?: string
}

export type MilestoneRow = {
  kind: 'milestone'
  milestoneId: string
  measurableLine: string
  when: string // "Wk 9 · Nov 30"
  week: string // "Wk 9", for fold rows
  status: MilestoneStatus
  result?: string
  statusLine?: string // "Hit · Bench 150, …", "Not yet · Next", "Not yet", "Passed on the way", or none while upcoming
  // On a reached goal, a milestone never checked in: passed on the way.
  passed: boolean
  next: boolean
  checkable: boolean
}

// The final milestone: the goal's own measurable line. Not a Milestone record.
export type GoalEndRow = {
  kind: 'goal'
  measurableLine: string
  detail: string // "Goal", or "Goal · Wk 22 · Mar 1" with a deadline
  status: 'hit' | 'upcoming'
  statusLine?: 'Reached'
  next: boolean
}

export type TimelineRow = StartRow | MilestoneRow | GoalEndRow

export type Timeline = {
  heading: 'Milestones'
  count: string
  rows: TimelineRow[]
}

// A building goal's target, and this week's progress against it when there's a target this week.
export type TargetSection = { kind: 'weekly'; line: string; week?: string; action: 'Edit' | 'Set' } | { kind: 'note'; line: string }

// Without a milestoneId, the next check-in is the goal itself.
export type NextCheckIn = {
  milestoneId?: string
  measurableLine: string
  when: string
}

export type NotYetCard = {
  milestoneId: string
  measurableLine: string
  targetDate?: string
  progress?: string
}

// A quitting goal's record: "12 days held" and its last days, newest first.
export type RecordSection = { runLine: string; days: RecordDay[] }

// A one-off goal's steps: "3 of 6 done", and whether they can be ticked (an active goal's only).
export type StepsSection = { count: string; rows: StepRow[]; canTick: boolean }

// A one-off goal has steps; every other goal has the timeline.
type PageBase = {
  header: Header
  started?: Started
  timeline?: Timeline
  steps?: StepsSection
  record?: RecordSection
}

// The dates a milestone can have: from the goal's start to its deadline.
export type DateRange = { min: string; max?: string }

// "This one slipped": an active goal whose deadline has passed asks once, on its page (spec 036).
export type SlippedCard = { line: string }

export type CurrentPage = PageBase & {
  kind: 'current'
  slipped?: SlippedCard
  dateRange: DateRange
  target?: TargetSection
  nextCheckIn?: NextCheckIn // none on a one-off goal
  notYet?: NotYetCard
  pauseAction: 'Pause' | 'Resume'
  // What the End sheet leads with, after Started at / Latest.
  achievement: string
}

// A reached building goal's practice can be kept going as a recurring item: named for the goal,
// under its aspiration, remembering the goal. Quitting and one-off goals have no practice to repeat.
export type KeepGoing = { name: string; fromGoalId: string; aspirationId?: string }

export type ReachedPage = PageBase & {
  kind: 'reached'
  reachedLine: string
  whatsNext?: string
  keepGoing?: KeepGoing
}

export type EndedPage = PageBase & {
  kind: 'ended'
  achievement: string
}

export type GoalPage = CurrentPage | ReachedPage | EndedPage

export function goalPage(detail: GoalDetail, today: string): GoalPage {
  const { goal } = detail
  const started = startedLines(detail)
  const record = detail.quitRecord && { runLine: runLine(detail.quitRecord), days: recordDays(detail.quitRecord, today) }
  const oneOff = goal.type === 'oneOff'
  const progress = oneOff ? { steps: stepsSection(detail, today) } : { timeline: timeline(detail) }
  const base = { header: header(detail), ...(started && { started }), ...progress, ...(record && { record }) }

  if (goal.status === 'reached' || goal.status === 'ended') {
    if (!goal.endedOn) throw new Error(`Goal ${goal.id} is ${goal.status} but has no endedOn`)
    if (goal.status === 'ended') return { kind: 'ended', ...base, achievement: achievementLine(detail) }
    return {
      kind: 'reached',
      ...base,
      reachedLine: `Reached ${dayLabel(goal.endedOn, today)}`,
      ...(detail.aspiration && { whatsNext: `What’s next for ${detail.aspiration.name}?` }),
      ...(goal.type === 'building' && {
        keepGoing: { name: goal.label, fromGoalId: goal.id, ...(detail.aspiration && { aspirationId: detail.aspiration.id }) },
      }),
    }
  }

  const target = targetSection(detail, today)
  const notYet = notYetCard(detail)
  const slipped = slippedCard(detail)
  return {
    kind: 'current',
    ...base,
    ...(slipped && { slipped }),
    dateRange: { min: goal.startDate, ...(goal.deadline && { max: goal.deadline }) },
    ...(target && { target }),
    ...(!oneOff && { nextCheckIn: nextCheckIn(detail) }),
    ...(notYet && { notYet }),
    pauseAction: goal.status === 'paused' ? 'Resume' : 'Pause',
    achievement: achievementLine(detail),
  }
}

// "Wk 9 · Nov 30": Monday-start weeks, the goal's first week is Wk 1.
export function weekLabel(startDate: string, targetDate: string | undefined): string {
  if (!targetDate) return 'No date'
  return `${weekOnly(startDate, targetDate)} · ${shortDate(targetDate)}`
}

// "Wk 9", or "No date".
function weekOnly(startDate: string, targetDate: string | null): string {
  return targetDate ? `Wk ${weekNumber(startDate, targetDate)}` : 'No date'
}

// "2 of 6 milestones hit": the API's count, with the goal the last and a reached
// goal complete. "2 of 6 steps done": the steps as listed.
export function achievementLine({ goal, progress: { hit, of }, steps }: GoalDetail): string {
  if (goal.type !== 'oneOff') return `${hit} of ${of} milestones hit`
  return `${steps.filter(isDone).length} of ${steps.length} steps done`
}

// The goal's milestones after one is given a new date. Moving a milestone
// later moves every later dated milestone not yet hit by the same number of
// days. Nothing goes past the deadline, and moving earlier pulls nothing in.
export function pushedDates<M extends MilestoneDates>(goal: Pick<Goal, 'id' | 'deadline'>, milestones: M[], movedId: string, newDate: string): M[] {
  const movedIndex = milestones.findIndex((milestone) => milestone.id === movedId)
  if (movedIndex === -1) throw new Error(`No milestone ${movedId} on goal ${goal.id}`)
  const capped = (day: string) => (goal.deadline && day > goal.deadline ? goal.deadline : day)

  const oldDate = milestones[movedIndex].targetDate
  const newCapped = capped(newDate)
  const shift = oldDate ? daysBetween(oldDate, newCapped) : 0

  return milestones.map((milestone, index) => {
    if (index === movedIndex) return { ...milestone, targetDate: newCapped }
    const pushes = shift > 0 && index > movedIndex && milestone.targetDate && milestone.status !== 'hit'
    if (!pushes) return { ...milestone }
    return { ...milestone, targetDate: capped(plusDays(milestone.targetDate!, shift)) }
  })
}

// What the push-out rule reads of a milestone, so the mock's stored rows fit too.
type MilestoneDates = Pick<Milestone, 'id' | 'status'> & { targetDate?: string | null }

// A goal's start and deadline; a sheet's date range leaves the deadline out when there's none.
export type GoalSpan = { startDate: string; deadline?: string | null }

// What the target and add-milestone sheets hold: text as typed.
export type TargetDraft = { kind: TargetKind; sessions: string; amount: string; unit: string }
export type TargetKind = WeeklyTarget['kind']
export type MilestoneDraft = { measurableLine: string; targetDate: string } // '' for no date

export const EMPTY_TARGET: TargetDraft = { kind: 'count', sessions: '', amount: '', unit: '' }

export function targetDraft({ goal: { weeklyTarget } }: GoalDetail): TargetDraft {
  if (!weeklyTarget) return EMPTY_TARGET
  const { kind, sessions, amount, unit } = weeklyTarget
  return { kind, sessions: String(sessions), amount: amount === null ? '' : String(amount), unit }
}

// The most sessions a week the API takes.
export const MOST_SESSIONS = 14

// Sessions a whole number from 1 to 14 and a unit; an amount target also a total above 0, up
// to 1,000,000, decimals allowed. Or nothing to save.
export function parsedTarget(draft: TargetDraft): WeeklyTargetInput | undefined {
  const sessions = draft.sessions.trim()
  const unit = draft.unit.trim()
  if (!/^\d+$/.test(sessions) || Number(sessions) < 1 || Number(sessions) > MOST_SESSIONS) return undefined
  if (!unit || unit.length > MOST_UNIT_LENGTH) return undefined
  if (draft.kind === 'count') return { kind: 'count', sessions: Number(sessions), amount: null, unit }

  const amount = parsedAmount(draft.amount)
  return amount === undefined ? undefined : { kind: 'amount', sessions: Number(sessions), amount, unit }
}

// A number above 0 and at most 1,000,000.
function parsedAmount(text: string): number | undefined {
  const amount = parsedDecimal(text)
  return amount !== undefined && amount > 0 ? amount : undefined
}

// The goal with its new target, from this week's Monday, as the API saves it. This week's
// progress follows a target of the same kind; across kinds it's left out until the goal is read
// again, rather than showing miles against runs. How many sessions fit is left out until the save
// says (withSavedTarget).
export function withTarget(detail: GoalDetail, target: WeeklyTargetInput, today: string): GoalDetail {
  const weeklyTarget = { ...target, amount: target.amount ?? null, effectiveFrom: mondayOfDay(today) }
  const before = detail.goal.weeklyTarget
  const progress = detail.weekProgress
  const sameKind = before?.kind === weeklyTarget.kind
  const of = weeklyTarget.kind === 'amount' ? weeklyTarget.amount! : weeklyTarget.sessions
  const weekProgress = progress && sameKind ? { ...progress, of } : null
  return { ...detail, goal: { ...detail.goal, weeklyTarget }, weekProgress, sessionsThisWeek: null }
}

// The page once a target save comes back: the goal as saved, and its sessions this week when the
// target is in force this week. One waiting for next week counts next week's, so this week's stays.
export function withSavedTarget(detail: GoalDetail, { sessionsThisWeek, ...goal }: SavedGoal, today: string): GoalDetail {
  const thisWeek = goal.weeklyTarget !== null && goal.weeklyTarget.effectiveFrom <= mondayOfDay(today)
  return { ...detail, goal, sessionsThisWeek: thisWeek ? sessionsThisWeek : detail.sessionsThisWeek }
}

// A line and an optional date from the goal's start to its deadline, or
// nothing to save.
export function parsedMilestone(
  draft: MilestoneDraft,
  goal: GoalSpan,
): { measurableLine: string; targetDate?: string } | undefined {
  const measurableLine = draft.measurableLine.trim()
  const targetDate = draft.targetDate || undefined
  if (!measurableLine) return undefined
  if (targetDate && !isWithinGoal(targetDate, goal)) return undefined
  return { measurableLine, ...(targetDate && { targetDate }) }
}

// A milestone's date can't come before the goal started or after its deadline.
export function isWithinGoal(day: string, goal: GoalSpan): boolean {
  return day >= goal.startDate && (!goal.deadline || day <= goal.deadline)
}

// Why a milestone's date can't be saved, under its field; nothing when it can.
export function milestoneDateNote(day: string, { min, max }: DateRange, today: string): string | undefined {
  if (!day) return undefined
  if (day < min) return `That's before the goal starts, on ${dayLabel(min, today)}.`
  if (max && day > max) return `That's after the goal's deadline, ${dayLabel(max, today)}.`
  return undefined
}

// The page with a new milestone last, upcoming, as the API saves it.
export function withMilestone(
  detail: GoalDetail,
  id: string,
  milestone: { measurableLine: string; targetDate?: string },
): GoalDetail {
  const added: Milestone = {
    id,
    position: detail.milestones.length + 1,
    measurableLine: milestone.measurableLine,
    targetDate: milestone.targetDate ?? null,
    status: 'upcoming',
    result: null,
  }
  const progress = { ...detail.progress, of: detail.progress.of + 1 }
  return { ...detail, milestones: [...detail.milestones, added], progress }
}

// The page with a check-in today, as the API saves it: a result is the
// latest, and a hit counts. Without a milestone it's the goal's own line,
// and a hit there reaches the goal.
export function withCheckIn(
  detail: GoalDetail,
  milestoneId: string | null,
  outcome: 'hit' | 'notYet',
  result: string,
  today: string,
): GoalDetail {
  const trimmed = result.trim() || null
  const latest = trimmed ? { result: trimmed, checkedInOn: today } : detail.latest
  if (!milestoneId) {
    if (outcome === 'notYet') return { ...detail, latest }
    const reached = { ...detail.goal, status: 'reached' as const, endedOn: today, slipped: false }
    return { ...detail, goal: reached, progress: { ...detail.progress, hit: detail.progress.of }, latest }
  }
  const changed = withMilestoneChanged(detail, milestoneId, (milestone) => ({ ...milestone, status: outcome, result: trimmed }))
  return {
    ...changed,
    progress: outcome === 'hit' ? { ...detail.progress, hit: detail.progress.hit + 1 } : detail.progress,
    latest,
  }
}

// "Milestone hit: Bench 155, …"
export function hitLine({ milestones }: GoalDetail, milestoneId: string): string {
  const line = milestones.find((milestone) => milestone.id === milestoneId)?.measurableLine ?? ''
  return `Milestone hit: ${line}`
}

// What Move the date and Adjust the milestone change.
export type ReopenChanges = { measurableLine?: string; targetDate?: string }

// The goal with a not-yet milestone back to upcoming, as the API saves it:
// a later date pushes the ones after it out.
export function withReopened(detail: GoalDetail, milestoneId: string, changes: ReopenChanges): GoalDetail {
  const moved = changes.targetDate
    ? { ...detail, milestones: pushedDates(detail.goal, detail.milestones, milestoneId, changes.targetDate) }
    : detail
  const measurableLine = changes.measurableLine?.trim()
  return withMilestoneChanged(moved, milestoneId, (milestone) => ({
    ...milestone,
    status: 'upcoming',
    result: null,
    ...(measurableLine && { measurableLine }),
  }))
}

// Move the date needs a date; Adjust the milestone needs a line, and the date
// is optional. Either date falls within the goal.
export function parsedReopen(
  mode: 'move' | 'adjust',
  draft: MilestoneDraft,
  goal: GoalSpan,
): ReopenChanges | undefined {
  const targetDate = draft.targetDate || undefined
  if (targetDate && !isWithinGoal(targetDate, goal)) return undefined
  if (mode === 'move') return targetDate ? { targetDate } : undefined
  const measurableLine = draft.measurableLine.trim()
  if (!measurableLine) return undefined
  return { measurableLine, ...(targetDate && { targetDate }) }
}

// What the move and adjust sheets start from.
export function reopenDraft({ milestones }: GoalDetail, milestoneId: string): MilestoneDraft {
  const milestone = milestones.find((candidate) => candidate.id === milestoneId)
  return { measurableLine: milestone?.measurableLine ?? '', targetDate: milestone?.targetDate ?? '' }
}

function withMilestoneChanged(
  detail: GoalDetail,
  milestoneId: string,
  change: (milestone: Milestone) => Milestone,
): GoalDetail {
  return {
    ...detail,
    milestones: detail.milestones.map((milestone) => (milestone.id === milestoneId ? change(milestone) : milestone)),
  }
}

// Where a goal's page was opened from, for its back link and its aspiration link.
export type GoalFrom =
  | { screen: 'aspirations' }
  | { screen: 'aspiration'; aspirationId: string }
  | { screen: 'comingUp' }
  | { screen: 'today' }
  | { screen: 'day'; date: string }
  | { screen: 'week' }

// The aspiration's link under the line, unless back already goes there (#114).
export function showsAspirationLink(from: GoalFrom, aspiration: AspirationRef): boolean {
  return !(from.screen === 'aspiration' && from.aspirationId === aspiration.id)
}

// Where back goes, named only when sure: the tab, or the aspiration the goal
// was opened from while it's still the goal's own.
export function backLabel(from: GoalFrom, aspiration: AspirationRef | null | undefined): string | undefined {
  if (from.screen === 'aspirations') return 'Aspirations'
  if (from.screen === 'comingUp') return 'Coming up'
  if (from.screen === 'today') return 'Today'
  if (from.screen === 'week') return 'Week'
  if (from.screen === 'day') return fromLocalDay(from.date).toLocaleDateString('en-US', { weekday: 'long' })
  return aspiration?.id === from.aspirationId ? aspiration.name : undefined
}

// "Show all 6": the milestones and the goal.
export function showAllLabel(timeline: Timeline): string {
  return `Show all ${timeline.rows.filter((row) => row.kind !== 'start').length}`
}

// A run of timeline rows folded into one tappable row. Two folds can read the
// same, so each is keyed by the first row it hides.
export type FoldRow = {
  kind: 'fold'
  key: string
  label: string
  hidden: number
}

export type ShownRow = TimelineRow | FoldRow

// A stable key per shown row: a milestone's id, 'start', 'goal', or the fold's.
export function shownRowKey(row: ShownRow): string {
  if (row.kind === 'milestone') return row.milestoneId
  if (row.kind === 'fold') return row.key
  return row.kind
}

const MOST_SHOWN_IN_FULL = 4

// More than four milestones fold, so the target and Check in stay near the top.
export function canCondense(timeline: Timeline): boolean {
  return timeline.rows.filter((row) => row.kind === 'milestone').length > MOST_SHOWN_IN_FULL
}

// Keeps the latest hit milestone, every not-yet one, Next and the goal; each
// run of two or more rows between them folds. A run of one shows itself.
export function condenseTimeline(timeline: Timeline): ShownRow[] {
  const { rows } = timeline
  if (!canCondense(timeline)) return rows
  const latestHit = rows.findLast((row) => row.kind === 'milestone' && row.status === 'hit')
  const kept = (row: TimelineRow) =>
    row.kind === 'goal' || row === latestHit || (row.kind === 'milestone' && (row.next || row.status === 'notYet'))

  const shown: ShownRow[] = []
  let run: TimelineRow[] = []
  const closeRun = () => {
    if (run.length === 1) shown.push(run[0])
    else if (run.length > 1) {
      shown.push({ kind: 'fold', key: `fold-${shownRowKey(run[0])}`, label: foldLabel(run), hidden: run.length })
    }
    run = []
  }
  for (const row of rows) {
    if (!kept(row)) {
      run.push(row)
      continue
    }
    closeRun()
    shown.push(row)
  }
  closeRun()
  return shown
}

// "Start and 2 hit milestones", "2 more: Wk 16, No date".
function foldLabel(run: TimelineRow[]): string {
  const milestones = run.filter((row): row is MilestoneRow => row.kind === 'milestone')
  const count = milestones.length
  let rest: string
  if (!milestones.every((row) => row.status === 'hit')) {
    rest = `${count} more: ${milestones.map((row) => row.week).join(', ')}`
  } else {
    rest = `${count} hit ${count === 1 ? 'milestone' : 'milestones'}`
  }
  return run[0].kind === 'start' ? `Start and ${rest}` : rest
}

function header({ goal, aspiration }: GoalDetail): Header {
  return {
    goalId: goal.id,
    label: goal.label,
    measurableLine: goal.measurableLine,
    kindLine: goal.status === 'paused' ? `${TYPE_LABELS[goal.type]} · Paused` : TYPE_LABELS[goal.type],
    ...(aspiration && { aspiration: { aspirationId: aspiration.id, name: aspiration.name } }),
  }
}

const TYPE_LABELS: Record<GoalType, string> = { building: 'Building', quitting: 'Quitting', oneOff: 'One-off' }

// Latest is the API's: the goal's newest check-in with a result.
function startedLines({ goal, latest }: GoalDetail): Started | undefined {
  if (!goal.baseline && !latest) return undefined
  return {
    ...(goal.baseline && { startedAt: `Started at: ${goal.baseline}` }),
    ...(latest && { latest: `Latest: ${latest.result} · ${shortDate(latest.checkedInOn)}` }),
  }
}

function timeline(detail: GoalDetail): Timeline {
  const { goal, milestones } = detail
  const current = goal.status === 'active' || goal.status === 'paused'
  const next = current ? nextMilestone(milestones) : undefined
  const { hit: reached, of: total } = detail.progress

  const start: StartRow = { kind: 'start', when: shortDate(goal.startDate), ...(goal.baseline && { baseline: goal.baseline }) }
  const rows = milestones.map((milestone): MilestoneRow => {
    const isNext = milestone === next
    const passed = goal.status === 'reached' && milestone.status !== 'hit'
    const status = rowStatusLine(milestone, passed, isNext)
    const week = weekOnly(goal.startDate, milestone.targetDate)
    return {
      kind: 'milestone',
      milestoneId: milestone.id,
      measurableLine: milestone.measurableLine,
      when: milestone.targetDate ? `${week} · ${shortDate(milestone.targetDate)}` : week,
      week,
      status: milestone.status,
      ...(milestone.result && { result: milestone.result }),
      ...(status && { statusLine: status }),
      passed,
      next: isNext,
      checkable: current && isNext,
    }
  })
  const goalIsNext = current && next === undefined
  const end: GoalEndRow = {
    kind: 'goal',
    measurableLine: goal.measurableLine,
    detail: goal.deadline ? `Goal · ${weekLabel(goal.startDate, goal.deadline)}` : 'Goal',
    status: goal.status === 'reached' ? 'hit' : 'upcoming',
    ...(goal.status === 'reached' && { statusLine: 'Reached' as const }),
    next: goalIsNext,
  }

  return {
    heading: 'Milestones',
    count: `${reached} of ${total} hit`,
    rows: [start, ...rows, end],
  }
}

function stepsSection({ goal, steps }: GoalDetail, today: string): StepsSection {
  return { count: stepCount(steps), rows: stepRows(steps, today), canTick: goal.status === 'active' }
}

// "The deadline was Fri, Nov 20." The API says whether it slipped (active, deadline before
// today); the phone doesn't compare dates (ADR-008).
function slippedCard({ goal }: GoalDetail): SlippedCard | undefined {
  if (!goal.slipped || !goal.deadline) return undefined
  const day = fromLocalDay(goal.deadline).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return { line: `The deadline was ${day}.` }
}

// What a milestone row says under its line, if anything. A not-yet milestone that's Next says
// so, since it stays Next until it's hit (spec 115); its result is on the not-yet card.
function rowStatusLine(milestone: Milestone, passed: boolean, isNext: boolean): string | undefined {
  if (passed) return 'Passed on the way'
  if (isNext && milestone.status === 'notYet') return 'Not yet · Next'
  return milestone.status === 'upcoming' ? undefined : statusLine(milestone)
}

// "Hit · Bench 150, squat 290", "Not yet · Bench 152", or the word alone.
function statusLine({ status, result }: Milestone): string {
  const label = status === 'hit' ? 'Hit' : 'Not yet'
  return result ? `${label} · ${result}` : label
}

// Not yet stays next: nothing is passed over until it's hit.
export function nextMilestone<M extends Pick<Milestone, 'status'>>(milestones: M[]): M | undefined {
  return milestones.find((milestone) => milestone.status !== 'hit')
}

// A quitting goal's record takes the place of when it started.
function targetSection({ goal, goal: { weeklyTarget }, quitRecord, weekProgress, sessionsThisWeek }: GoalDetail, today: string): TargetSection | undefined {
  if (goal.type === 'quitting') return quitRecord ? undefined : { kind: 'note', line: `Since ${shortDate(goal.startDate)}` }
  if (goal.type === 'oneOff') return goal.deadline ? { kind: 'note', line: `Deadline: ${shortDate(goal.deadline)}` } : undefined
  if (!weeklyTarget) return { kind: 'weekly', line: 'No weekly target yet', action: 'Set' }
  const week = weekProgress && weekLine(weekProgress, weeklyTarget, sessionsThisWeek, today)
  return { kind: 'weekly', line: targetLine(weeklyTarget), ...(week && { week }), action: 'Edit' }
}

// "This week: 14 of 25 miles". A target waiting for next week isn't this week's, so its unit
// would be wrong: the line goes without one.
function weekLine(progress: WeekProgress, latest: WeeklyTarget, sessionsThisWeek: number | null, today: string): string {
  const inForce = latest.effectiveFrom <= mondayOfDay(today)
  const line = `This week: ${progressLine(progress, inForce ? latest : undefined)}`
  const fit = inForce && sessionsThisWeek !== null && sessionsThisWeek < latest.sessions
  return fit ? `${line} · ${fitsLeft(sessionsThisWeek, latest.kind)}` : line
}

// "2 fit in what's left"; an amount's unit isn't sessions, so it says so: "2 sessions fit".
function fitsLeft(sessions: number, kind: WeeklyTarget['kind']): string {
  const counted = kind === 'amount' ? `${sessions} ${sessions === 1 ? 'session' : 'sessions'}` : String(sessions)
  return `${counted} ${sessions === 1 ? 'fits' : 'fit'} in what's left`
}

function nextCheckIn({ goal, milestones }: GoalDetail): NextCheckIn {
  const next = nextMilestone(milestones)
  if (!next) {
    return { measurableLine: goal.measurableLine, when: goal.deadline ? shortDate(goal.deadline) : WHENEVER }
  }
  return {
    milestoneId: next.id,
    measurableLine: next.measurableLine,
    when: next.targetDate ? weekLabel(goal.startDate, next.targetDate) : WHENEVER,
  }
}

const WHENEVER = 'Whenever you choose'

// Leads with progress since the baseline: "You started at … Now: …".
function notYetCard({ goal, milestones }: GoalDetail): NotYetCard | undefined {
  const notYet = milestones.find((milestone) => milestone.status === 'notYet')
  if (!notYet) return undefined
  const parts = [
    goal.baseline && `You started at ${lowerFirst(goal.baseline)}.`,
    notYet.result && `Now: ${lowerFirst(notYet.result)}.`,
  ].filter(Boolean)
  return {
    milestoneId: notYet.id,
    measurableLine: notYet.measurableLine,
    ...(notYet.targetDate && { targetDate: notYet.targetDate }),
    ...(parts.length && { progress: parts.join(' ') }),
  }
}

function weekNumber(startDate: string, day: string): number {
  const weeks = daysBetween(mondayOfDay(startDate), mondayOfDay(day)) / 7
  return weeks + 1
}


// Whole days from a to b. Rounded, so a daylight-saving change doesn't matter.
function daysBetween(a: string, b: string): number {
  return Math.round((fromLocalDay(b).getTime() - fromLocalDay(a).getTime()) / 86_400_000)
}

function plusDays(day: string, days: number): string {
  return toLocalDay(addDays(fromLocalDay(day), days))
}

function shortDate(day: string): string {
  return fromLocalDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// "Nov 10", or "Sep 15, 2025" in another year.
export function dayLabel(day: string, today: string): string {
  const date = fromLocalDay(day)
  const sameYear = date.getFullYear() === fromLocalDay(today).getFullYear()
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) })
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}
