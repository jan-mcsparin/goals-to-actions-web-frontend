// The Add sheet's state while it's open: which tab shows, what's typed on each
// (kept across tab switches; the sheet starts over each time it opens), the
// pickers' choices, and saving. A task or goal that saves hands the
// confirmation line, and for a goal the screen to open, to onSaved, and the
// sheet closes; so does a recurring item. An aspiration that saves keeps the sheet open on "Saved." and
// tells onChanged, so the screen behind can reload. A save that fails keeps
// the sheet open with a calm message. Rules come from domain/add.ts.
import { useEffect, useRef, useState } from 'react'
import { addAspiration, addRecurringItem, createGoal, getChoices, getWeek } from '../api/client.ts'
import { newDeviceId } from '../api/ids.ts'
import { enqueue } from '../api/queue.ts'
import type { Goal, Week } from '../api/types.ts'
import { predictedPlace } from '../domain/replay.ts'
import { storedCurrentAndNext } from '../storage/currentWeek.ts'
import {
  aspirationChoices,
  aspirationReady,
  emptyGoalDraft,
  emptyRecurringDraft,
  emptyTaskDraft,
  goalChoices,
  goalConfirmation,
  goalInput,
  goalReady,
  NEW_ASPIRATION,
  RECURRING_CONFIRMATION,
  recurringInput,
  recurringReady,
  taskConfirmation,
  taskInput,
  taskReady,
  withOfferedAspiration,
  withOfferedGoal,
  type AspirationDraft,
  type Choice,
  type GoalDraft,
  type Placement,
  type RecurringDraft,
  type TaskDraft,
} from '../domain/add.ts'
import type { Screen } from './useNavigation.ts'

const EMPTY_ASPIRATION: AspirationDraft = { name: '', why: '' }
const SAVE_FAILED = "Couldn't save that. Try again."
const GOALS_FAILED = "Couldn't load your goals. Try again in a moment."
const ASPIRATIONS_FAILED = "Couldn't load your aspirations. Try again in a moment."

export type AddTab = 'task' | 'goal' | 'aspiration' | 'recurring'

// What the screen the sheet was opened over decides (#117): the tab, the task's place and day,
// and the goal or aspiration selected. A reached goal kept going starts the Recurring form with
// its label as the name and remembers the goal.
export type AddOrigin = {
  placement: Placement
  tab?: AddTab
  day?: string
  goalId?: string
  aspirationId?: string
  recurring?: { name: string; fromGoalId: string }
}

// Add opens on what the page implies, never the last tab used. A new account (no aspirations)
// starts with one. On today is for the Today screen: a day opened on Week, even today, starts
// on On a day with its date, and a past day on On today (flows.md, flow 3).
export function addOriginFor(screen: Screen, today: string, newAccount: boolean): AddOrigin {
  if (newAccount) return { placement: 'inBank', tab: 'aspiration' }
  switch (screen.screen) {
    case 'today':
      return { placement: 'onToday' }
    case 'day':
      return screen.date >= today ? { placement: 'onADay', day: screen.date } : { placement: 'onToday' }
    case 'goal':
      return { placement: 'inBank', goalId: screen.goalId }
    case 'aspiration':
      return { placement: 'inBank', tab: 'goal', aspirationId: screen.aspirationId }
    default:
      return { placement: 'inBank' }
  }
}

// A new goal's page; back goes to its aspiration, or to the Aspirations tab.
export function newGoalScreen(goal: Goal): Screen {
  const from = goal.aspirationId
    ? ({ screen: 'aspiration', aspirationId: goal.aspirationId } as const)
    : ({ screen: 'aspirations' } as const)
  return { screen: 'goal', goalId: goal.id, from }
}

// `day` is the day the confirmation names, which a tap on it opens (L6).
export type OnSaved = (confirmation: string, open?: Screen, day?: string) => void

export type AddCallbacks = { onSaved: OnSaved; onChanged: () => void }

export type UseAdd = {
  tab: AddTab
  setTab: (tab: AddTab) => void
  task: TaskDraft
  editTask: (changes: Partial<TaskDraft>) => void
  goal: GoalDraft
  editGoal: (changes: Partial<GoalDraft>) => void
  aspiration: AspirationDraft
  editAspiration: (changes: Partial<AspirationDraft>) => void
  // Set once an aspiration saves, while the sheet shows "Saved.".
  savedAspiration?: Choice
  addGoalForSaved: () => void
  recurring: RecurringDraft
  editRecurring: (changes: Partial<RecurringDraft>) => void
  goals: Choice[]
  aspirations: Choice[]
  // Shown under a picker when its choices can't load.
  goalsMessage?: string
  aspirationsMessage?: string
  canSave: boolean
  message?: string
  save: () => Promise<void>
}

export function useAdd(origin: AddOrigin, today: string, { onSaved, onChanged }: AddCallbacks): UseAdd {
  const [tab, setTab] = useState<AddTab>(origin.tab ?? 'task')
  const [task, setTask] = useState(() => ({ ...emptyTaskDraft(origin.placement), day: origin.day ?? '', goalId: origin.goalId ?? '' }))
  const [goal, setGoal] = useState(() => ({ ...emptyGoalDraft(), aspirationId: origin.aspirationId ?? '' }))
  const [aspiration, setAspiration] = useState<AspirationDraft>(EMPTY_ASPIRATION)
  const [savedAspiration, setSavedAspiration] = useState<Choice>()
  const [recurring, setRecurring] = useState(() => ({ ...emptyRecurringDraft(origin.aspirationId), ...origin.recurring }))
  const [goals, setGoals] = useState<Choice[]>([])
  const [aspirations, setAspirations] = useState<Choice[]>([])
  const [choicesFailed, setChoicesFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string>()
  const savingNow = useRef(false)
  // Saved while the sheet is open, so a choices read that lands after the save still offers them.
  const savedHere = useRef<Choice[]>([])

  // Without the choices, the pickers offer only None and say why, and a goal from the page
  // opened over isn't kept unseen; saving still works. Opening the sheet again tries again.
  useEffect(() => {
    let current = true
    getChoices()
      .then((choices) => {
        if (!current) return
        const goalsOffered = goalChoices(choices.goals, choices.aspirations)
        setGoals(goalsOffered)
        setTask((draft) => withOfferedGoal(draft, goalsOffered))
        const read = aspirationChoices(choices.aspirations)
        const offered = [...read, ...savedHere.current.filter((saved) => !read.some((choice) => choice.id === saved.id))]
        setAspirations(offered)
        setRecurring((draft) => withOfferedAspiration(draft, offered))
      })
      .catch(() => {
        if (!current) return
        setChoicesFailed(true)
        setTask((draft) => withOfferedGoal(draft, []))
      })
    return () => {
      current = false
    }
  }, [])

  const ready =
    (tab === 'task' && taskReady(task)) ||
    (tab === 'goal' && goalReady(goal, today)) ||
    (tab === 'aspiration' && aspirationReady(aspiration)) ||
    (tab === 'recurring' && recurringReady(recurring))

  async function save() {
    if (!ready || savingNow.current) return
    savingNow.current = true
    setSaving(true)
    setMessage(undefined)
    try {
      if (tab === 'task') {
        const { line, day } = await queueTask()
        if (day) onSaved(line, undefined, day)
        else onSaved(line)
      } else if (tab === 'goal') {
        const saved = await saveGoal()
        onSaved(goalConfirmation(saved), newGoalScreen(saved))
      } else if (tab === 'recurring') {
        await addRecurringItem(recurringInput(recurring, today))
        onSaved(RECURRING_CONFIRMATION)
      } else {
        await saveAspiration()
      }
    } catch {
      setMessage(SAVE_FAILED)
    } finally {
      savingNow.current = false
      setSaving(false)
    }
  }

  // Queued like any change to the plan (ADR-010), so it's never lost offline. It shows,
  // and the line says, where it's expected to go; the server's answer settles it.
  async function queueTask(): Promise<{ line: string; day?: string }> {
    const input = taskInput(task, today)
    const current = await currentWeek()
    const place = predictedPlace(input, current, today)
    const goalLabel = goals.find((choice) => choice.id === input.goalId)?.label ?? null
    await enqueue({ kind: 'addTask', id: newDeviceId(), taskId: newDeviceId(), task: input, goalLabel, place })
    const line = taskConfirmation({ state: 'open', week: place?.week ?? null, plannedDay: place?.day ?? null }, today, current?.week)
    return { line, ...(place?.day && { day: place.day }) }
  }

  // A new aspiration is saved first. Once it is, it becomes the selection, so
  // trying again after the goal fails doesn't make a second one, and the
  // screen behind reloads, so it's seen even if the sheet is then closed.
  async function saveGoal() {
    let { aspirationId } = goal
    if (aspirationId === NEW_ASPIRATION) {
      const added = await addAspiration({ name: goal.newAspirationName })
      aspirationId = added.id
      offerSaved({ id: added.id, label: added.name })
      setGoal((previous) => ({ ...previous, aspirationId: added.id, newAspirationName: '' }))
      onChanged()
    }
    return createGoal(goalInput({ ...goal, type: goal.type!, aspirationId }, today))
  }

  async function saveAspiration() {
    const added = await addAspiration(aspiration)
    const choice = { id: added.id, label: added.name }
    offerSaved(choice)
    setAspiration(EMPTY_ASPIRATION)
    setSavedAspiration(choice)
    onChanged()
  }

  function offerSaved(choice: Choice) {
    savedHere.current.push(choice)
    setAspirations((previous) => [...previous, choice])
  }

  // "Add a goal for this", after an aspiration saves.
  function addGoalForSaved() {
    if (!savedAspiration) return
    setGoal((previous) => ({ ...previous, aspirationId: savedAspiration.id, newAspirationName: '' }))
    setSavedAspiration(undefined)
    changeTab('goal')
  }

  // A failed save's message belongs to the form it was saved from.
  function changeTab(next: AddTab) {
    setMessage(undefined)
    setTab(next)
  }

  return {
    tab,
    setTab: changeTab,
    task,
    editTask: (changes) => setTask((previous) => ({ ...previous, ...changes })),
    goal,
    editGoal: (changes) => setGoal((previous) => ({ ...previous, ...changes })),
    aspiration,
    editAspiration: (changes) => setAspiration((previous) => ({ ...previous, ...changes })),
    savedAspiration,
    addGoalForSaved,
    recurring,
    editRecurring: (changes) => setRecurring((previous) => ({ ...previous, ...changes })),
    goals,
    aspirations,
    goalsMessage: choicesFailed ? GOALS_FAILED : undefined,
    aspirationsMessage: choicesFailed ? ASPIRATIONS_FAILED : undefined,
    canSave: ready && !saving,
    message,
    save,
  }
}

// The current week as the phone has it; read if nothing is stored yet, and none offline.
async function currentWeek(): Promise<Week | undefined> {
  const [stored] = await storedCurrentAndNext().catch(() => [])
  return stored ?? getWeek().catch(() => undefined)
}
