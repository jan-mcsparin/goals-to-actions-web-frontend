// One goal's page, ready to render, plus the timeline's Show all state and
// the ways to change the goal. Loads through the API client; the layout comes
// from domain/goalDetail.ts. A goal that isn't there is reported as not
// found, so the screen can go back quietly.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  adjustMilestone,
  checkIn as saveCheckIn,
  deleteGoal,
  deleteMilestone,
  endGoal,
  getGoal,
  goAgain,
  keepMilestone,
  markGoalReached,
  pauseGoal,
  reopenGoal,
  resumeGoal,
  setWeeklyTarget,
  updateGoal,
} from '../api/client.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue, onEmptied } from '../api/queue.ts'
import type { Goal, GoalDetail, SavedGoal, UrgeLevel, Week } from '../api/types.ts'
import {
  backLabel,
  canCondense,
  condenseTimeline,
  goalPage,
  hitLine,
  parsedTarget,
  reopenDraft,
  showAllLabel,
  showsAspirationLink,
  targetDraft,
  withCheckIn,
  withReopened,
  withSavedTarget,
  withTarget,
  type GoalPage,
  type Timeline,
  type MilestoneDraft,
  type ReopenChanges,
  type ShownRow,
  type TargetDraft,
} from '../domain/goalDetail.ts'
import { goalEdit } from '../domain/goalEdit.ts'
import { withQueuedQuitDays } from '../domain/quitting.ts'
import { pausedLine } from '../domain/pausing.ts'
import { savedTargetLine } from '../domain/targets.ts'
import { replay, type Change } from '../domain/replay.ts'
import { replayTasks } from '../domain/steps.ts'
import { readTimelineExpanded, saveTimelineExpanded } from '../storage/timelinePreference.ts'
import type { GoalOrigin } from './useNavigation.ts'
import { useDelete, type UseDelete } from './useDelete.ts'
import { useGoalEdit, type UseGoalEdit } from './useGoalEdit.ts'
import { useCurrentWeek } from './useCurrentWeek.ts'
import { useLoaded } from './useLoaded.ts'
import { useQueue } from './useQueue.ts'
import { useMilestoneSheet, type UseMilestoneSheet } from './useMilestoneSheet.ts'
import { useMessageDay } from './useMessageDay.ts'
import { useSteps, type UseSteps } from './useSteps.ts'
import { SAVE_FAILED, useSavesOnTheirWay } from './useSavesOnTheirWay.ts'

const LOAD_FAILED = "Couldn't load this goal. Try again in a moment."

export type ShownTimeline = {
  rows: ShownRow[]
  condensable: boolean
  expanded: boolean
  showAllLabel: string
}

export type UseGoal = {
  page?: GoalPage
  backTo?: string
  // The aspiration's link under the line, left out when back already goes there.
  showsAspirationLink: boolean
  timeline?: ShownTimeline
  // What the target sheet starts from.
  targetDraft?: TargetDraft
  // What the move and adjust sheets start from.
  reopenDraftFor: (milestoneId: string) => MilestoneDraft
  // "Milestone hit: …" after a hit, until the next change.
  justHit?: string
  message?: string
  // The day the message names, if any, for tapping it open (L6).
  messageDay?: string
  // Lets the message go once it has gone from the screen, so the same text set
  // again shows again.
  clearMessage: () => void
  notFound: boolean
  expand: () => void
  collapse: () => void
  setTarget: (draft: TargetDraft) => void
  checkIn: (milestoneId: string | undefined, outcome: 'hit' | 'notYet', result: string) => void
  reopen: (milestoneId: string, changes: ReopenChanges) => void
  // A milestone made by mistake, by id: asked once, then sent; the goal is read again once it's gone.
  deletingMilestone: UseDelete<string>
  // The goal made by mistake: asked once, then sent. Once it's gone, `deleted` is true and the
  // screen leaves the page.
  deletingGoal: UseDelete<string>
  deleted: boolean
  // These change the goal's status and its tasks, so they wait for the save; each says whether it saved.
  // Pause then says what left this week with the goal (H7); while that line shows, undoPause resumes it.
  pause: () => Promise<boolean>
  undoPause?: () => void
  // From paused, from ended (Go again), or from reached (Reopen).
  resume: () => Promise<boolean>
  end: (outcome: 'reached' | 'ended') => Promise<boolean>
  // A slipped deadline moved to a new day from today on: the goal goes whole, then is read again.
  pushBack: (deadline: string) => Promise<boolean>
  // A quitting goal's day, through the queue (ADR-010): shown on its day at once; the run
  // is the server's, read again once the queue has sent them.
  answerQuitDay: (day: string, held: boolean) => void
  // Back to unknown: the answer and its urge rating.
  clearQuitDay: (day: string) => void
  // null clears the rating.
  rateUrge: (day: string, level: UrgeLevel | null) => void
  // A one-off goal's steps (useSteps): the queued ones are read again once the queue has sent them.
} & UseSteps &
  // Edit goal (#114): sent whole, then the goal is read again.
  UseGoalEdit &
  // The milestone sheet (spec 115): saved, then the goal is read again.
  UseMilestoneSheet

export function useGoal(goalId: string, from: GoalOrigin, today: string): UseGoal {
  const { data: loaded, setData: setDetail, message, setMessage, notFound, reload, forget, reading } = useLoaded(
    `goal/${goalId}`,
    useCallback(() => getGoal(goalId), [goalId]),
    LOAD_FAILED,
  )
  const [expanded, setExpanded] = useState(() => readTimelineExpanded(goalId))
  const [justHit, setJustHit] = useState<string>()
  // The pause line that a tap can undo, while it's the message on show.
  const [undoable, setUndoable] = useState<string>()
  const track = useSavesOnTheirWay(reload, setMessage, reading)
  const deletingMilestone = useDelete<string>({ send: deleteMilestone, done: reload, failed: setMessage })
  const [deleted, setDeleted] = useState(false)
  const deletingGoal = useDelete<string>({
    send: deleteGoal,
    done: async () => {
      await forget()
      setDeleted(true)
    },
    failed: setMessage,
  })
  const lastSave = useRef(0)
  const waiting = useRef(false)
  const queue = useQueue()
  const weeks = useCurrentWeek(today)
  const detail = loaded && withQueued(loaded, goalId, queue.changes, weeks.current)

  // A quitting goal's run and a one-off goal's steps are the server's: read again once the
  // queue has sent its changes.
  const readsAgain = loaded?.goal.type === 'quitting' || loaded?.goal.type === 'oneOff'
  const readAgain = useEffectEvent(() => void reload())
  useEffect(() => (readsAgain ? onEmptied(readAgain) : undefined), [readsAgain])

  function answerQuitDay(day: string, held: boolean) {
    setMessage(undefined)
    void enqueue({ kind: 'answerQuitDay', id: newDeviceId(), goalId, day, held })
  }

  function clearQuitDay(day: string) {
    const urge = detail?.quitRecord?.days.find((candidate) => candidate.day === day)?.urge
    setMessage(undefined)
    void enqueue({ kind: 'clearQuitDay', id: newDeviceId(), goalId, day })
    if (urge) void enqueue({ kind: 'clearUrgeRating', id: newDeviceId(), goalId, day })
  }

  function rateUrge(day: string, level: UrgeLevel | null) {
    setMessage(undefined)
    void enqueue(
      level === null
        ? { kind: 'clearUrgeRating', id: newDeviceId(), goalId, day }
        : { kind: 'rateUrge', id: newDeviceId(), goalId, day, level },
    )
  }

  function showAll(next: boolean) {
    setExpanded(next)
    saveTimelineExpanded(goalId, next)
  }

  // Shows the change, then saves it, then shows what the save returned. Only
  // the latest save is shown, so a slow first save can't flash over a quick
  // second one. If a save fails, the message shows, whichever save it was, and
  // the goal is read again once no saves are on their way (useSavesOnTheirWay);
  // with `readAfter`, so it is when the save works. `said` is what the latest save's answer says.
  function saveOptimistically<T>(
    change: (before: GoalDetail) => GoalDetail,
    save: () => Promise<T>,
    settle: (shown: GoalDetail, saved: T) => GoalDetail,
    { readAfter = false, said }: { readAfter?: boolean; said?: (saved: T) => string | undefined } = {},
  ) {
    const thisSave = ++lastSave.current
    setDetail((before) => before && change(before))
    const saving = save()
    track(saving, { readAfter })
    saving.then(
      (saved) => {
        if (thisSave !== lastSave.current) return
        setDetail((shown) => shown && settle(shown, saved))
        const line = said?.(saved)
        if (line) setMessage(line)
      },
      () => setJustHit(undefined),
    )
  }

  // The goal that comes back has the target as saved, so a change waiting
  // for next week (ADR-009) shows its own week. A change of kind leaves this week's progress
  // out until the goal is read again, once no saves are on their way: the API counts it
  // afresh (#32).
  function setTarget(draft: TargetDraft) {
    const target = parsedTarget(draft)
    if (!target) return
    const kindChanges = detail?.goal.weeklyTarget?.kind !== target.kind
    saveOptimistically(
      (before) => withTarget(before, target, today, weeks.thisWeek),
      () => setWeeklyTarget(goalId, target),
      (shown, saved: SavedGoal) => withSavedTarget(shown, saved, today, weeks.thisWeek),
      // A target raised late in the week says how many of its sessions fit.
      { readAfter: kindChanges, said: savedTargetLine },
    )
  }

  // Changes several records at once (status, tasks), so it waits for the
  // save and then loads the goal again. A second tap while it's on its way
  // does nothing. Says whether it saved; a failure shows on the page unless
  // the caller shows it (Edit goal, in its sheet).
  async function saveThenReload(save: () => Promise<unknown>, failed = () => setMessage(SAVE_FAILED)): Promise<boolean> {
    if (waiting.current) return false
    waiting.current = true
    ++lastSave.current // a save still on its way shows nothing over this one
    setMessage(undefined)
    setJustHit(undefined)
    try {
      await save()
      setDetail(await getGoal(goalId))
      return true
    } catch {
      failed()
      return false
    } finally {
      waiting.current = false
    }
  }

  // Without a milestoneId it's the goal's own line: a hit reaches the goal.
  // Either way the check-in is kept, and its result is the latest.
  function checkIn(milestoneId: string | undefined, outcome: 'hit' | 'notYet', result: string) {
    if (!detail) return
    setJustHit(milestoneId && outcome === 'hit' ? hitLine(detail, milestoneId) : undefined)
    saveOptimistically(
      (before) => withCheckIn(before, milestoneId ?? null, outcome, result, today),
      () => saveCheckIn(goalId, milestoneId ?? null, outcome, result),
      showPage,
    )
  }

  // Keep the date sends nothing but the milestone; Move and Adjust send its
  // line and date whole, each as it was unless changed, as the follow-up (API #73).
  function reopen(milestoneId: string, changes: ReopenChanges) {
    const milestone = detail?.milestones.find((row) => row.id === milestoneId)
    if (!milestone) return
    setJustHit(undefined)
    const edited = changes.measurableLine !== undefined || changes.targetDate !== undefined
    saveOptimistically(
      (before) => withReopened(before, milestoneId, changes),
      () =>
        edited
          ? adjustMilestone(milestoneId, {
              measurableLine: changes.measurableLine ?? milestone.measurableLine,
              targetDate: changes.targetDate ?? milestone.targetDate,
            })
          : keepMilestone(milestoneId),
      showPage,
    )
  }

  // Counted from the stored week, with the queue's changes over it, before the pause is sent,
  // since pausing sets those tasks aside.
  async function pause(): Promise<boolean> {
    const paused = detail && pausedLine(detail.goal, weeks.current && replay(weeks.current, queue.changes))
    const saved = await saveThenReload(() => pauseGoal(goalId))
    if (saved && paused) {
      setMessage(paused.line)
      setUndoable(paused.undoable ? paused.line : undefined)
    }
    return saved
  }

  // Each way back is its own route: resume from paused, reopen from reached,
  // go again from ended.
  function comeBack(): Promise<Goal> {
    if (detail?.goal.status === 'reached') return reopenGoal(goalId)
    if (detail?.goal.status === 'ended') return goAgain(goalId)
    return resumeGoal(goalId)
  }

  const editing = useGoalEdit({ goalId, detail, saveThenReload })
  const milestoneSheet = useMilestoneSheet({ goalId, detail, saveThenReload, reload })
  const { messageDay, nameDay } = useMessageDay(message)
  const steps = useSteps({ goalId, detail, saved: loaded, today, weeks, reload, setDetail, setMessage, nameDay })
  const page = detail && goalPage(detail, today, weeks.thisWeek)
  return {
    page,
    backTo: backLabel(from, detail?.aspiration),
    showsAspirationLink: !!detail?.aspiration && showsAspirationLink(from, detail.aspiration),
    timeline: page?.timeline && shownTimeline(page.timeline, expanded),
    targetDraft: detail && targetDraft(detail),
    reopenDraftFor: (milestoneId) => (detail ? reopenDraft(detail, milestoneId) : { measurableLine: '', targetDate: '' }),
    justHit,
    message,
    ...(messageDay && { messageDay }),
    clearMessage: () => setMessage(undefined),
    notFound,
    expand: () => showAll(true),
    collapse: () => showAll(false),
    setTarget,
    checkIn,
    reopen,
    deletingMilestone,
    deletingGoal,
    deleted,
    pause,
    ...(undoable !== undefined && undoable === message && { undoPause: () => void saveThenReload(() => resumeGoal(goalId)) }),
    resume: () => saveThenReload(comeBack),
    end: (outcome) => saveThenReload(() => (outcome === 'reached' ? markGoalReached(goalId) : endGoal(goalId))),
    pushBack: (deadline) => saveThenReload(() => (detail ? updateGoal(goalId, { ...goalEdit(detail.goal), deadline }) : Promise.resolve())),
    answerQuitDay,
    clearQuitDay,
    rateUrge,
    ...steps,
    ...editing,
    ...milestoneSheet,
  }
}

// The queue's changes over the goal's last read: a quitting goal's days, a one-off goal's steps.
// A page kept from before steps were sent has none until the fresh read lands.
function withQueued(loaded: GoalDetail, goalId: string, changes: Change[], current: Week | undefined): GoalDetail {
  const detail = { ...loaded, steps: replayTasks(loaded.steps ?? [], changes, goalId, current) }
  return loaded.quitRecord ? { ...detail, quitRecord: withQueuedQuitDays(loaded.quitRecord, goalId, changes) } : detail
}

// A milestone or check-in write returns the whole page.
function showPage(_shown: GoalDetail, page: GoalDetail): GoalDetail {
  return page
}

function shownTimeline(timeline: Timeline, expanded: boolean): ShownTimeline {
  const condensable = canCondense(timeline)
  return {
    rows: expanded ? timeline.rows : condenseTimeline(timeline),
    condensable,
    expanded: condensable && expanded,
    showAllLabel: showAllLabel(timeline),
  }
}
