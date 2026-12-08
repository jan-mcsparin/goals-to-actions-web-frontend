// One goal in full: where it started, the timeline from Start to the goal
// itself (condensed past four milestones), the weekly target and the next
// check-in, with the not-yet card while a milestone is not yet. A one-off goal
// has its steps (its tasks) instead (spec 031). A reached or ended goal shows
// what it achieved. Every sheet opens only from a tap.
import { useEffect, useState } from 'react'
import { Loading } from '../components/Loading.tsx'
import { AddStepSheet } from '../components/AddStepSheet.tsx'
import { BackLink } from '../components/BackLink.tsx'
import { CheckInSheet } from '../components/CheckInSheet.tsx'
import { DeleteSheet } from '../components/DeleteSheet.tsx'
import { EditGoalSheet } from '../components/EditGoalSheet.tsx'
import { EndGoalSheet } from '../components/EndGoalSheet.tsx'
import { MilestoneSheet } from '../components/MilestoneSheet.tsx'
import { PushBackSheet } from '../components/PushBackSheet.tsx'
import { QuitDaySheet } from '../components/QuitDaySheet.tsx'
import { ReopenSheet } from '../components/ReopenSheet.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { TaskSheet } from '../components/TaskSheet.tsx'
import { TargetSheet } from '../components/TargetSheet.tsx'
import {
  shownRowKey,
  type CurrentPage,
  type GoalPage,
  type KeepGoing,
  type MilestoneRow,
  type NotYetCard,
  type RecordSection,
  type ShownRow,
  type SlippedCard,
  type StepsSection as StepsSectionModel,
  type Timeline,
} from '../domain/goalDetail.ts'
import type { Task } from '../api/types.ts'
import { deleteGoalLine, deleteMilestoneLine, deleteTaskLine, dropTaskLine } from '../domain/deleting.ts'
import type { StepRow } from '../domain/steps.ts'
import { isDone } from '../domain/tasks.ts'
import { useGoal, type ShownTimeline } from '../hooks/useGoal.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import type { GoalOrigin } from '../hooks/useNavigation.ts'
import '../components/TaskRow.css'
import '../components/taskText.css'
import './GoalDetail.css'

type GoalDetailProps = {
  goalId: string
  from: GoalOrigin
  today: string
  onBack: () => void
  onOpenAspiration: (aspirationId: string) => void
  onNotFound: () => void
  // A reached goal's practice kept going: the Add sheet's Recurring form, filled in.
  onKeepGoing: (keepGoing: KeepGoing) => void
  // A message naming a day opens it when tapped (L6).
  onOpenDay?: (date: string) => void
}

// One sheet at a time, and only from a tap.
type OpenSheet = 'target' | 'milestone' | 'checkIn' | 'move' | 'adjust' | 'end' | 'step' | 'addStep' | 'pushBack' | 'edit'

// What a check-in is for: a milestone, or the goal itself (no milestoneId).
type CheckInTarget = { milestoneId?: string; measurableLine: string }

export function GoalDetail({ goalId, from, today, onBack, onOpenAspiration, onNotFound, onKeepGoing, onOpenDay }: GoalDetailProps) {
  const goal = useGoal(goalId, from, today)
  const { page, backTo, timeline, message, messageDay, clearMessage, notFound, expand, collapse } = goal
  // With nothing loaded, the message is all there is, so it stays.
  const shownMessage = useFleetingMessage(message, { sticky: !page, onGone: clearMessage })
  const [sheet, setSheet] = useState<OpenSheet>()
  const [checkingIn, setCheckingIn] = useState<CheckInTarget>()
  // After Not yet on a milestone, its sheet stays open with what comes next (M5).
  const [followingUp, setFollowingUp] = useState(false)
  // The record's day being answered: shown from the page, so a change shows at once.
  const [answeringDay, setAnsweringDay] = useState<string>()
  const answering = page?.record?.days.find((day) => day.day === answeringDay)
  // The step whose title was tapped: the task sheet (spec 113). The delete question keeps its
  // title even if a fresh read drops it meanwhile.
  const [openedStep, setOpenedStep] = useState<StepRow>()
  const stepSheet = openedStep && goal.sheetFor(openedStep.stepId)
  const notYet = page?.kind === 'current' ? page.notYet : undefined

  function openCheckIn(target: CheckInTarget) {
    setCheckingIn(target)
    setFollowingUp(false)
    setSheet('checkIn')
  }

  function openStep(row: StepRow) {
    setOpenedStep(row)
    goal.clearOrderMessage()
    setSheet('step')
  }

  // The sheet's actions close it first, as on Today.
  function fromStepSheet(act: (step: Task) => void) {
    return () => {
      closeSheet()
      if (stepSheet) act(stepSheet.step)
    }
  }

  function openEdit() {
    goal.openEditGoal()
    setSheet('edit')
  }

  // A row's milestone, or a new one from + Add milestone (spec 115).
  function openMilestone(row?: MilestoneRow) {
    goal.openMilestone(row?.milestoneId)
    setSheet('milestone')
  }

  useEffect(() => {
    if (notFound) onNotFound()
  }, [notFound, onNotFound])

  // Deleted: back to where it was opened from.
  useEffect(() => {
    if (goal.deleted) onBack()
  }, [goal.deleted, onBack])

  function closeSheet() {
    setSheet(undefined)
  }

  // Its dialog's close event comes after Move the date or Adjust has opened the next sheet, so it
  // closes only itself.
  function closeCheckInSheet() {
    setSheet((open) => (open === 'checkIn' ? undefined : open))
  }

  // Its dialog's close event comes after Check in has opened the next sheet, so it closes only itself.
  function closeMilestoneSheet() {
    setSheet((open) => (open === 'milestone' ? undefined : open))
  }

  return (
    <main className="goal" aria-busy={!page && !message}>
      <header className="screen-top">
        <div className="goal-top-row">
          <BackLink to={backTo} onBack={onBack} />
          {page && (
            <span className="goal-kind-edit">
              <span className="goal-kind">{page.header.kindLine}</span>
              <button type="button" className="goal-action" aria-label="Edit goal" onClick={openEdit}>
                Edit
              </button>
            </span>
          )}
        </div>
        {page && (
          <>
            <h1 className="screen-title">{page.header.label}</h1>
            <p className="goal-line">{page.header.measurableLine}</p>
            {page.header.aspiration && goal.showsAspirationLink && (
              <button
                type="button"
                className="goal-aspiration"
                onClick={() => onOpenAspiration(page.header.aspiration!.aspirationId)}
              >
                {`${page.header.aspiration.name} ›`}
              </button>
            )}
          </>
        )}
      </header>

      {!page && !message && <Loading />}

      {page && (
        <>
          {page.kind === 'current' && page.slipped && (
            <SlippedSection card={page.slipped} onPushBack={() => setSheet('pushBack')} onEnd={() => void goal.end('ended')} />
          )}
          <Outcome page={page} onGoAgain={goal.resume} onKeepGoing={onKeepGoing} />
          {page.started?.latest && (
            <div className="goal-started">
              <p>{page.started.latest}</p>
            </div>
          )}
          {page.timeline && timeline && (
            <TimelineSection
              full={page.timeline}
              canAdd={page.kind === 'current'}
              timeline={timeline}
              onExpand={expand}
              onCollapse={collapse}
              onAdd={() => openMilestone()}
              onEdit={openEdit}
              onOpenMilestone={openMilestone}
            />
          )}
          {page.steps && (
            <StepsSection
              steps={page.steps}
              onToggle={(row) => (row.done ? goal.uncheckStep(row.stepId) : goal.checkOffStep(row.stepId))}
              onOpen={openStep}
              onAdd={() => setSheet('addStep')}
            />
          )}
          {page.record && <QuitRecordSection record={page.record} onOpenDay={setAnsweringDay} />}
          {page.kind === 'current' && (
            <CurrentSections
              page={page}
              justHit={goal.justHit}
              onEditTarget={() => setSheet('target')}
              onCheckIn={() => page.nextCheckIn && openCheckIn(page.nextCheckIn)}
              onKeepDate={(milestoneId) => goal.reopen(milestoneId, {})}
              onMoveDate={() => setSheet('move')}
              onAdjust={() => setSheet('adjust')}
            />
          )}
          {page.kind === 'current' && (
            <div className="goal-actions">
              <button
                type="button"
                className="goal-action"
                onClick={page.pauseAction === 'Pause' ? goal.pause : goal.resume}
              >
                {page.pauseAction}
              </button>
              <button type="button" className="goal-action" onClick={() => setSheet('end')}>
                End goal
              </button>
            </div>
          )}
          <button type="button" className="goal-action goal-delete" onClick={() => goal.deletingGoal.ask(goalId)}>
            Delete goal
          </button>
        </>
      )}

      <TargetSheet
        open={sheet === 'target'}
        initial={goal.targetDraft}
        onSave={(draft) => {
          goal.setTarget(draft)
          closeSheet()
        }}
        onClose={closeSheet}
      />
      <MilestoneSheet
        open={sheet === 'milestone'}
        sheet={goal.milestoneSheet}
        dateRange={page?.kind === 'current' ? page.dateRange : undefined}
        today={today}
        onCheckIn={openCheckIn}
        onDelete={(milestoneId) => {
          closeSheet()
          goal.deletingMilestone.ask(milestoneId)
        }}
        onSave={async (draft, place) => {
          if (await goal.saveMilestone(draft, place)) closeSheet()
        }}
        onClose={closeMilestoneSheet}
      />
      <DeleteSheet
        open={goal.deletingGoal.asking !== undefined}
        question={page ? deleteGoalLine(page.header.label) : ''}
        onDelete={() => void goal.deletingGoal.confirm()}
        onClose={goal.deletingGoal.cancel}
      />
      <DeleteSheet
        open={goal.deletingMilestone.asking !== undefined}
        question={deleteMilestoneLine()}
        onDelete={() => void goal.deletingMilestone.confirm()}
        onClose={goal.deletingMilestone.cancel}
      />
      <TaskSheet
        open={sheet === 'step' && stepSheet !== undefined}
        task={stepSheet?.step}
        offer={stepSheet?.offer}
        onTick={fromStepSheet((step) => (isDone(step) ? goal.uncheckStep(step.id) : goal.checkOffStep(step.id)))}
        onSave={(draft) => fromStepSheet((step) => goal.save(step, draft))()}
        onDrop={fromStepSheet(goal.droppingStep.ask)}
        onDelete={fromStepSheet((step) => goal.deletingStep.ask(step.id))}
        onReorder={(direction) => openedStep && void goal.reorder(openedStep.stepId, direction)}
        orderMessage={goal.orderMessage}
        onClose={closeSheet}
      />
      <DeleteSheet
        open={goal.droppingStep.asking !== undefined}
        question={goal.droppingStep.asking ? dropTaskLine(goal.droppingStep.asking.title, 'Not doing it') : ''}
        confirmLabel="Not doing it"
        onDelete={() => void goal.droppingStep.confirm()}
        onClose={goal.droppingStep.cancel}
      />
      <AddStepSheet
        open={sheet === 'addStep'}
        goalLabel={page?.header.label ?? ''}
        today={today}
        onSave={goal.addStep}
        onClose={closeSheet}
      />
      <DeleteSheet
        open={goal.deletingStep.asking !== undefined}
        question={deleteTaskLine(openedStep?.title ?? '')}
        onDelete={() => void goal.deletingStep.confirm()}
        onClose={goal.deletingStep.cancel}
      />
      <CheckInSheet
        open={sheet === 'checkIn'}
        title={checkingIn?.measurableLine}
        onCheckIn={(outcome, result) => {
          goal.checkIn(checkingIn?.milestoneId, outcome, result)
          if (outcome === 'notYet' && checkingIn?.milestoneId) setFollowingUp(true)
          else closeSheet()
        }}
        followUp={
          followingUp && notYet && notYet.milestoneId === checkingIn?.milestoneId ? (
            <NotYetChoices
              card={notYet}
              onKeepDate={(milestoneId) => {
                goal.reopen(milestoneId, {})
                closeSheet()
              }}
              onMoveDate={() => setSheet('move')}
              onAdjust={() => setSheet('adjust')}
            />
          ) : undefined
        }
        onClose={closeCheckInSheet}
      />
      {goal.editGoal && (
        <EditGoalSheet
          open={sheet === 'edit'}
          {...goal.editGoal}
          onSave={async (draft) => {
            if (await goal.saveGoalEdit(draft)) closeSheet()
          }}
          onClose={closeSheet}
        />
      )}
      <PushBackSheet
        open={sheet === 'pushBack'}
        today={today}
        onSave={(deadline) => {
          closeSheet()
          void goal.pushBack(deadline)
        }}
        onClose={closeSheet}
      />
      {page?.kind === 'current' && (
        <EndGoalSheet
          open={sheet === 'end'}
          started={page.started}
          achievement={page.achievement}
          onEnd={(outcome) => {
            closeSheet()
            void goal.end(outcome)
          }}
          onClose={closeSheet}
        />
      )}
      {notYet && (
        <ReopenSheet
          open={sheet === 'move' || sheet === 'adjust'}
          mode={sheet === 'adjust' ? 'adjust' : 'move'}
          initial={goal.reopenDraftFor(notYet.milestoneId)}
          dateRange={page?.kind === 'current' ? page.dateRange : undefined}
          today={today}
          onSave={(changes) => {
            goal.reopen(notYet.milestoneId, changes)
            closeSheet()
          }}
          onClose={closeSheet}
        />
      )}

      <QuitDaySheet
        day={answering}
        onAnswer={(held) => answering && goal.answerQuitDay(answering.day, held)}
        onClear={() => answering && goal.clearQuitDay(answering.day)}
        onRate={(level) => answering && goal.rateUrge(answering.day, level)}
        onClose={() => setAnsweringDay(undefined)}
      />

      <ScreenMessage
        message={shownMessage.shown}
        onTap={goal.undoPause ?? (messageDay && onOpenDay ? () => onOpenDay(messageDay) : undefined)}
        onDismiss={shownMessage.dismiss}
      />
    </main>
  )
}

// "12 days held" and the last days, newest first; a tap on a day answers, changes or clears it.
function QuitRecordSection({ record, onOpenDay }: { record: RecordSection; onOpenDay: (day: string) => void }) {
  return (
    <section className="goal-section" aria-labelledby="goal-record">
      <p className="goal-value">{record.runLine}</p>
      <h2 id="goal-record">Recent days</h2>
      <ul className="goal-record">
        {record.days.map((day) => (
          <li key={day.day}>
            <button type="button" className="goal-record-day" onClick={() => onOpenDay(day.day)}>
              <span className="goal-record-date">{day.dayLabel}</span>
              <span className="goal-record-answer" data-answered={day.answered}>
                {day.answerLabel}
              </span>
              {day.urgeLabel && <span className="goal-record-urge">{day.urgeLabel}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Both outcomes can be undone: Go again after ending for now, and Reopen
// after reaching a goal by mistake. Each makes it active as it was. A reached
// building goal also offers to keep its practice going as a recurring item.
type OutcomeProps = { page: GoalPage; onGoAgain: () => void; onKeepGoing: (keepGoing: KeepGoing) => void }

function Outcome({ page, onGoAgain, onKeepGoing }: OutcomeProps) {
  if (page.kind === 'reached') {
    const { keepGoing } = page
    return (
      <div className="goal-outcome">
        <p className="goal-outcome-line">{page.reachedLine}</p>
        {page.whatsNext && <p className="goal-note">{page.whatsNext}</p>}
        <div className="goal-actions">
          {keepGoing && (
            <button type="button" className="goal-action" onClick={() => onKeepGoing(keepGoing)}>
              Keep it going
            </button>
          )}
          <button type="button" className="goal-action goal-action-quiet" onClick={onGoAgain}>
            Reopen
          </button>
        </div>
      </div>
    )
  }
  if (page.kind === 'ended') {
    return (
      <div className="goal-outcome">
        <p className="goal-outcome-line">Not yet.</p>
        <p className="goal-note">{page.achievement}</p>
        <button type="button" className="goal-action" onClick={onGoAgain}>
          Go again
        </button>
      </div>
    )
  }
  return null
}

type StepsSectionProps = {
  steps: StepsSectionModel
  onToggle: (row: StepRow) => void
  onOpen: (row: StepRow) => void
  onAdd: () => void
}

// A one-off goal's steps: its tasks, in the order added, each saying where it is. The circle ticks
// a step, as on Today; the title opens its sheet. Only an active goal's steps can be ticked or added.
function StepsSection({ steps, onToggle, onOpen, onAdd }: StepsSectionProps) {
  return (
    <section className="goal-section" aria-labelledby="goal-steps">
      <div className="goal-section-head">
        <h2 id="goal-steps">Steps</h2>
        <span>{steps.count}</span>
      </div>
      <ul className="goal-steps">
        {steps.rows.map((row) => (
          <li key={row.stepId} className={row.done ? 'goal-step is-done' : 'goal-step'}>
            <button
              type="button"
              role="checkbox"
              aria-checked={row.done}
              aria-label={row.title}
              className="goal-step-check"
              disabled={!steps.canTick || !row.tickable}
              onClick={() => onToggle(row)}
            >
              <span className="task-check" aria-hidden="true" />
            </button>
            <button type="button" className="goal-step-open" onClick={() => onOpen(row)}>
              <span className="task-title">{row.title}</span>
              <span className="task-subline">{row.line}</span>
            </button>
          </li>
        ))}
      </ul>
      {steps.canTick && (
        <div className="goal-timeline-foot">
          <button type="button" className="goal-action" onClick={onAdd}>
            + Add step
          </button>
        </div>
      )}
    </section>
  )
}

type TimelineSectionProps = {
  full: Timeline
  canAdd: boolean
  timeline: ShownTimeline
  onExpand: () => void
  onCollapse: () => void
  onAdd: () => void
  onEdit: () => void
  onOpenMilestone: (row: MilestoneRow) => void
}

function TimelineSection({ full, canAdd, timeline, onExpand, onCollapse, onAdd, onEdit, onOpenMilestone }: TimelineSectionProps) {
  return (
    <section className="goal-section" aria-labelledby="goal-timeline">
      <div className="goal-section-head">
        <h2 id="goal-timeline">{full.heading}</h2>
        <span>{full.count}</span>
      </div>
      <ol className="timeline">
        {timeline.rows.map((row) => (
          <TimelineItem
            key={shownRowKey(row)}
            row={row}
            onExpand={onExpand}
            onEdit={onEdit}
            onOpenMilestone={onOpenMilestone}
          />
        ))}
      </ol>
      {(canAdd || timeline.condensable) && (
        <div className="goal-timeline-foot">
          {canAdd && (
            <button type="button" className="goal-action" onClick={onAdd}>
              + Add milestone
            </button>
          )}
          {timeline.condensable && (
            <button type="button" className="goal-action" onClick={timeline.expanded ? onCollapse : onExpand}>
              {timeline.expanded ? 'Show less' : timeline.showAllLabel}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

type TimelineItemProps = {
  row: ShownRow
  onExpand: () => void
  onEdit: () => void
  onOpenMilestone: (row: MilestoneRow) => void
}

// The Start and Goal rows open Edit goal; a milestone row opens its own sheet (#114).
function TimelineItem({ row, onExpand, onEdit, onOpenMilestone }: TimelineItemProps) {
  if (row.kind === 'fold') {
    return (
      <li className="timeline-row is-fold">
        <button type="button" className="timeline-fold" onClick={onExpand}>
          {row.label}
        </button>
      </li>
    )
  }
  if (row.kind === 'start') {
    return (
      <li className="timeline-row is-start">
        <button type="button" className="timeline-check-in" onClick={onEdit}>
          <span className="timeline-top">
            <span className="timeline-title">Start</span>
            <span className="timeline-when">{row.when}</span>
          </span>
          {row.baseline && <span className="timeline-detail">{row.baseline}</span>}
        </button>
      </li>
    )
  }

  const passed = row.kind === 'milestone' && row.passed
  const classes = ['timeline-row', `is-${row.kind}`, `is-${row.status}`, row.next && 'is-next', passed && 'is-passed']
    .filter(Boolean)
    .join(' ')
  const content = (
    <>
      <span className="timeline-top">
        <span className="timeline-title">{row.measurableLine}</span>
        {row.tagsNext && <span className="timeline-next">Next</span>}
      </span>
      <span className="timeline-detail">{row.kind === 'goal' ? row.detail : row.when}</span>
      {row.statusLine && <span className="timeline-status">{row.statusLine}</span>}
    </>
  )
  // Every milestone row opens its sheet: Check in when it can be, and Delete.
  if (row.kind === 'milestone') {
    return (
      <li className={classes}>
        <button type="button" className="timeline-check-in" onClick={() => onOpenMilestone(row)}>
          {content}
        </button>
      </li>
    )
  }
  return (
    <li className={classes}>
      <button type="button" className="timeline-check-in" onClick={onEdit}>
        {content}
      </button>
    </li>
  )
}

type CurrentSectionsProps = {
  page: CurrentPage
  justHit?: string
  onEditTarget: () => void
  onCheckIn: () => void
  onKeepDate: (milestoneId: string) => void
  onMoveDate: () => void
  onAdjust: () => void
}

function CurrentSections({ page, justHit, onEditTarget, onCheckIn, onKeepDate, onMoveDate, onAdjust }: CurrentSectionsProps) {
  return (
    <>
      {page.target?.kind === 'weekly' && (
        <section className="goal-section" aria-labelledby="goal-target">
          <h2 id="goal-target">Weekly target</h2>
          <div className="goal-target">
            <p className="goal-value">{page.target.line}</p>
            <button
              type="button"
              className="goal-action"
              aria-label={`${page.target.action} weekly target`}
              onClick={onEditTarget}
            >
              {page.target.action}
            </button>
          </div>
          {page.target.week && <p className="goal-target-week">{page.target.week}</p>}
        </section>
      )}
      {page.target?.kind === 'note' && <p className="goal-value">{page.target.line}</p>}

      {page.nextCheckIn && (
        <section className="goal-section" aria-labelledby="goal-check-in">
          <h2 id="goal-check-in">Next check-in</h2>
          {justHit && (
            <p className="goal-hit" role="status">
              {justHit}
            </p>
          )}
          <div className="goal-check-in">
            <div>
              <p className="goal-value">{page.nextCheckIn.measurableLine}</p>
              <p className="goal-note">{page.nextCheckIn.when}</p>
            </div>
            <button type="button" className="goal-check-in-button" onClick={onCheckIn}>
              Check in
            </button>
          </div>
        </section>
      )}

      {page.notYet && (
        <NotYetSection
          card={page.notYet}
          onKeepDate={onKeepDate}
          onMoveDate={onMoveDate}
          onAdjust={onAdjust}
        />
      )}
    </>
  )
}

type SlippedSectionProps = {
  card: SlippedCard
  onPushBack: () => void
  onEnd: () => void
}

// An active goal past its deadline asks one thing, first on its page, with two answers (spec 036).
// End it for now ends the goal as End goal does; Go again is on the ended page.
function SlippedSection({ card, onPushBack, onEnd }: SlippedSectionProps) {
  return (
    <section className="goal-card" aria-labelledby="goal-slipped">
      <h2 id="goal-slipped">This one slipped</h2>
      <p className="goal-card-line">{card.line}</p>
      <div className="goal-card-choices">
        <button type="button" className="goal-action" onClick={onPushBack}>
          Push it back
        </button>
        <button type="button" className="goal-action" onClick={onEnd}>
          End it for now
        </button>
      </div>
    </section>
  )
}

type NotYetSectionProps = {
  card: NotYetCard
  onKeepDate: (milestoneId: string) => void
  onMoveDate: () => void
  onAdjust: () => void
}

// Leads with progress since the baseline, then three ways forward. It stays
// until one is picked, and shows nowhere but here.
function NotYetSection({ card, onKeepDate, onMoveDate, onAdjust }: NotYetSectionProps) {
  return (
    <section className="goal-card" aria-labelledby="goal-not-yet">
      <h2 id="goal-not-yet">Not yet</h2>
      <p className="goal-value">{card.measurableLine}</p>
      <NotYetChoices card={card} onKeepDate={onKeepDate} onMoveDate={onMoveDate} onAdjust={onAdjust} />
    </section>
  )
}

// Progress since the baseline, then the three ways forward: on the card, and in the check-in
// sheet right after Not yet.
function NotYetChoices({ card, onKeepDate, onMoveDate, onAdjust }: NotYetSectionProps) {
  return (
    <>
      {card.progress && <p className="goal-card-line">{card.progress}</p>}
      <div className="goal-card-choices">
        <button type="button" className="goal-action" onClick={() => onKeepDate(card.milestoneId)}>
          Keep the date
        </button>
        <button type="button" className="goal-action" onClick={onMoveDate}>
          Move the date
        </button>
        <button type="button" className="goal-action" onClick={onAdjust}>
          Adjust the milestone
        </button>
      </div>
    </>
  )
}
