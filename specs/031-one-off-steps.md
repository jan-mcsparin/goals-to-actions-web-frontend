# Spec: A one-off goal's steps are tasks

Status: built 2026-11-30; decisions 1 to 6 agreed with Jan as recommended, the API change built alongside (decision 6, API PR #61). Plan in `tasks/plan.md`. Issue: [#31](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/31). Depends on #30 (done) and API [#60](https://github.com/jan-mcsparin/goals-to-actions-api/issues/60) ([`api/specs/place-waiting.md`](../../api/specs/place-waiting.md)). Changes what #5 built. The rest of the API side is built ([`api/specs/tasks-week.md`](../../api/specs/tasks-week.md): `GoalPage.steps`, a one-off goal's `progress`, checking off a waiting step).

## Objective

A one-off goal's steps are ordinary tasks under the goal. Checking one off on Today finishes the step; there's nothing to mark a second time on the goal's page. Today the goal page still treats steps as milestones, checked in with a "Done" sheet, so a step done on Today is never counted and a step marked on the page never reaches Today.

References: [`flows.md`](../../docs/flows.md) flow 2 (one-off goal) and flow 7 step 3; [`product-rules.md`](../../docs/product-rules.md) "The model" and rule 2; [`data-model.md`](../../docs/data-model.md) (tasks; "A one-off goal's waiting steps"); ADR-006, ADR-008, ADR-010; settled decision 5 in [`specs/README.md`](README.md), which this replaces.

### What exists afterwards

1. **A one-off goal's page:** the header (label, measurable line, aspiration, "One-off"), Started at when it has a baseline, the deadline note ("Deadline: Dec 25") when it has one, then **Steps** with its count, the steps, **+ Add step**, then **Pause · End goal** and **Delete goal** as now. No timeline, no goal row, no Next check-in, no Not yet card.
2. **The count:** "3 of 6 done", from `GoalPage.steps` with the queue's changes replayed on top, so it agrees with the list at once (decision 3). Dropped and deleted steps aren't in `steps`, so they don't count.
3. **A step row:** a check circle (Today's), the title, and a second line (decision 2): its day when it's on one ("Wed, Dec 2"), else "In the bank" when it's in this week's bank, else "Due Fri, Dec 4" when it has a due date, else nothing (it's waiting). A time of day follows the day as on Today ("Wed, Dec 2 at 4:30 p.m."). A done step shows checked, as a done task does on Today, with no second line. Steps keep the API's order, the order added, done or not, so nothing jumps when one is checked (decision 1).
4. **Checking off and unchecking** on the page go through `api/queue.ts` as `checkOff` / `uncheck`, exactly as on Today: shown at once, offline too, counted for the phone's today. The page replays the queue's `checkOff`, `uncheck` and `addTask` changes over its steps (`domain/steps.ts`) and reads the goal again once the queue empties, as a quitting goal's page does. Today, Week and the bank show the same change through the stored week. A step on Today checked off there shows checked when the goal page next opens or reads again.
5. **Tapping a step's title** opens a small sheet titled with it. On an active goal, a waiting step's sheet offers **Put on a day** first: a day picker from today on, today preselected, as On a day in the Add sheet, and **Put it there**. It goes through the queue as a `place` (the current week as `week`, the step as `task`), so it shows at once on the page ("Wed, Dec 2"), and on Today or Week when the day is in a stored week. Then **Delete step** (through `useDelete` / `DeleteSheet`, the task's delete: "Delete “Book the movers”? It goes as if it was never made."). A step already in the week is moved on Today or Week, as any task is.
6. **+ Add step** opens the Add step sheet: a title (required) and an optional due date, **Cancel** and **Save**. Saving adds a task with the goal (`addTask` through the queue, `place: null`), so it's in this week's bank when it's due in an open week, waits on the upcoming list when due later, and waits on the page with no date. "Saved. Add steps when you're ready." still opens this page. A step can also be added from + (Task, with the goal), as now, including On today and On a day.
7. **Which goals can be ticked** (decision 4): an active goal's steps, once their week has started. A step put on a day in a later week can't be ticked until that week starts, as on Week (the API refuses it). A paused, reached or ended goal shows its steps read-only, with no + Add step and no Put on a day; Delete step stays, to undo a step made by mistake, as Delete milestone does.
8. **Reaching the goal** is **End goal → I reached it**, as for any goal. Finishing the last step does nothing on its own and asks nothing (no nagging); the count reads "6 of 6 done".
9. **The Aspirations tab and an aspiration's page** read "Step 3 of 6" from `listGoals`'s `progress`, which the API already counts from tasks. The mock does the same, so all three places agree.
10. **Gone:** checking in a step (the Done button on `CheckInSheet`, the steps branch of `MilestoneSheet`, `AddMilestoneSheet`'s `noun`, `foldLabel`'s steps, "Step done:", the one-off branches in `ReopenSheet`, `deleting.ts` and `client.ts`'s check-in). The mock's `ms-garage-*` milestones become tasks of `goal-garage`.
11. **Mock:** `getGoal` returns `steps` (the goal's tasks, dropped ones left out, in the order added) and counts a one-off goal's `progress` from them, on the page and in `listGoals`; checking off a waiting step makes a done row on the day sent, and unchecking puts it back as the API does. `goal-garage` gets six steps: three done, one on a day this week, one in the bank, one waiting with no date. `goal-passport` gets two, one due in a later week.

## Scope

**In:**

- `src/domain/goalDetail.ts`: a one-off page has `steps` (a `StepsSection`: count and rows) in place of `timeline`, `nextCheckIn` and `notYet`; the one-off branches of the milestone code go.
- `src/domain/steps.ts` (new): `stepRows(steps, today)`, `stepCount(steps)`, `replaySteps(steps, changes, goalId)` (`checkOff`, `uncheck`, `addTask` and `place`).
- `src/hooks/useGoal.ts`: the steps with the queue replayed; `checkOffStep`, `uncheckStep`, `addStep`, `placeStep` through the queue; read again once the queue empties.
- `src/domain/replay.ts`: a `place` whose task isn't in the stored week but whose day is shows it from the change's `task` (today that only happens for a move from another week).
- `src/api/openapi.ts` regenerated after API #60 (the `Placing` description).
- `src/screens/GoalDetail.tsx`, `GoalDetail.css`; `src/components/StepSheet.tsx` and `AddStepSheet.tsx` (new, or `AddMilestoneSheet` split, whichever is smaller once planned); `CheckInSheet.tsx`, `MilestoneSheet.tsx`, `ReopenSheet.tsx` lose their one-off branches.
- `src/api/client.ts`, `mockData.ts`, `mockStore.ts`/`mockWeek.ts` as needed.
- Tests: `domain/steps.test.ts`, `domain/goalDetail.test.ts`, `hooks/useGoal.test.tsx`, `screens/GoalDetail.test.tsx`, `screens/Aspirations.test.tsx` (the count), `api/client.test.ts` and `mockData.test.ts`; removed tests for step check-ins.
- Docs: `../docs/screens/README.md` (Goal detail: a one-off goal's steps; drop "Not yet on screen: a one-off goal's steps as tasks"), `../docs/flows.md` flow 2 only if the build differs, `specs/README.md` (decision 5 replaced; this spec in the index).

**Out:**

- Anything on the API beyond #60.
- Putting a waiting step in this week's bank (only a day), or placing a waiting task that isn't a step.
- Editing a step's title or due date (no task edit exists anywhere yet).
- Reordering steps, splitting a step, sub-steps.
- Any prompt when the last step is done, or a suggestion to mark the goal reached.
- Amount targets (#32) and "This one slipped" (#36).

## Decisions

Agreed with Jan, 2026-11-30, as recommended.

1. **Steps stay in the order added**, done ones checked in place. Recommended over done-last (as Today's List does): a goal's steps are a short checklist, and rows that jump on a tap are easy to mis-tap. The API already sends this order.
2. **A step's second line says where it is:** its day, "In the bank", "Due …", or nothing for a waiting step. Recommended over a "Waiting" label: an empty line is calm, and the other three tell the person where to find it on Today and Week.
3. **The count is worked out on the phone** from the replayed steps (done out of listed). It's a display count, not a planning rule (ADR-008), and the API counts the same way. Recommended over the quitting page's approach (the server's count, updated once sent), which here would show "3 of 6" beside four ticked steps until the queue sends.
4. **Only an active goal's steps can be ticked.** A paused goal's tasks are set aside for the week (decision 14), so ticking one on its page would contradict Today; a reached or ended goal is a record. Recommended over allowing it everywhere; Resume or Reopen first.
5. **Add step takes a title and an optional due date**, as the issue says. The + sheet's Task tab already offers On today / On a day with the goal, so the goal page doesn't repeat it.
6. **A waiting step is put on a day from its sheet** (open question 1, option a): the API's `placeTask` takes a task with no row (API #60), built in the same piece of work, API PR first. Chosen over shipping without it, or doing away with waiting steps.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use   # Node 24 from .nvmrc; Node 22 skips the jsdom tests
npm test
npm run lint
npm run build
```

`npm run api:types` once API #60 is merged; `GoalDetail` (`GoalPage`) already carries `steps`.

## Code style

As 037 and 083: wording and replay in `domain/`, the queue and reads in `useGoal`, the screen only renders.

```ts
// "3 of 6 done": the goal's steps as listed, dropped ones already left out by the API.
export function stepCount(steps: Task[]): string {
  return `${steps.filter((step) => step.state === 'done').length} of ${steps.length} done`
}

// The queue's changes to this goal's steps, over the goal's last read (ADR-010).
export function replaySteps(steps: Task[], changes: Change[], goalId: string): Task[] { ... }
```

## Testing

- `domain/steps.test.ts`: each second line (on a day, with a time, in the bank, due, waiting, done); the count with none, some and all done; replaying a check-off, an uncheck, a place, an added step for this goal and one for another goal.
- `domain/replay.test.ts`: a waiting step placed on a day of the stored week shows there; a day in another week leaves it alone.
- `domain/goalDetail.test.ts`: a one-off page has steps and no timeline, Next check-in or Not yet; a paused, reached and ended one-off page is read-only; building and quitting pages unchanged.
- `useGoal.test.tsx`: a tick queues a `checkOff` for today and shows at once; an uncheck; Add step queues an `addTask` with the goal and due date; Put on a day queues a `place` with the current week and the step; the goal is read again once the queue empties; offline, ticks show and stay queued.
- `GoalDetail.test.tsx`: the Steps section, ticking and unticking, the step sheet's Put on a day (only for a waiting step on an active goal) and Delete step, Add step with and without a due date, no check-in anywhere on a one-off goal, a paused goal's steps can't be ticked.
- `Aspirations.test.tsx`: "Step 3 of 6" agrees with the page after a tick (mock).
- A step ticked on Today shows done on the goal page (`App.test.tsx` or `GoalDetail.test.tsx` through the mock).
- Then a Sonnet agent checks at 390 px against the local API (the dev server and API are already running; it never stops them), with a one-off goal named "Verification: …": add steps with and without a due date; tick one on the page and see it on Today (when on today) and in the count on the Aspirations tab and the aspiration's page; tick one on Today and see it on the page; untick; put a waiting step on today and on a day next week, and see it on Today and on Week; Delete step; a waiting step reads with no second line; offline, a tick shows and sends once back online; nothing scrolls sideways.

## Boundaries

- **Always:** `nvm use` first; tests, lint and build before saying it's done; check-offs, unchecks and adds through the queue; docs in the same PR.
- **Ask first:** an API change beyond #60; wording beyond this spec's; any prompt or suggestion on a one-off goal.
- **Never:** mark a step done for the person, or the goal reached because its steps are; place a step on a day for them (ADR-013); shame language when steps sit undone.

## Success criteria

- [x] A one-off goal's page lists its steps as tasks with "3 of 6 done", dropped and deleted ones left out.
- [x] Add step adds a task for the goal, with an optional due date; "Saved. Add steps when you're ready." still leads there.
- [x] A step can be ticked on the page or on Today, in any order, and both agree; offline too.
- [x] A step with no date waits on the page until it's put on a day from its sheet.
- [x] No check-in, milestones, timeline or Next check-in on a one-off goal.
- [x] The Aspirations tab and Aspiration page show the same count.
- [x] Mock, tests and `../docs/screens/README.md` updated; tests, lint and build pass.

## Open questions

None. Open question 1 (pulling a waiting step in) became decision 6.

## As built

- **The page model** (`domain/goalDetail.ts`): a one-off page has `steps` (`StepsSection`: count, rows, `canTick` for an active goal) and no `timeline` or `nextCheckIn`; those two are optional on the page rather than a fourth page kind. `achievementLine` counts the steps as listed. The one-off branches of the milestone code went: `heading` is only "Milestones", only Next can be checked in, no "Step done:", no steps fold label, and `pushedDates` always pushes.
- **`domain/steps.ts`**: `stepRows`, `stepCount` and `replaySteps` (check-off, uncheck, place, and an `addTask` for this goal). A waiting step ticked lands on that day's week, as the API does. `replay.ts` exports `newTask`, which now takes no place for a task that waits.
- **`replay.ts`**: a `place` whose task isn't in the stored week, but whose day is, shows it there from the change's `task`, whatever week the change names.
- **`useGoal`** replays the queue over `steps` (a kept page with none reads as none), reads again once the queue empties for one-off goals too, and has `checkOffStep`, `uncheckStep`, `addStep(title, dueDate)` (`place: null`), `placeStep(stepId, day)` (the week of today, with the step) and `deletingStep`.
- **Sheets:** `StepSheet` (Put on a day for a waiting step on an active goal, then Delete step) and `AddStepSheet` (Title, Due date (optional)). Delete step asks with the task's words ("Delete “Put up the shelves”? It goes as if it was never made."), as on Today and Week, not "There's no undo", which only a goal says (`deleting.ts`). `AddMilestoneSheet`, `MilestoneSheet`, `CheckInSheet` and `ReopenSheet` lost their step wording; `deleteMilestoneLine` takes no noun.
- **The step row** is two buttons: the check circle (a checkbox named by the title, disabled on a goal that isn't active, and on a step in a week that hasn't started, which the API refuses to check off) and the title, which opens the sheet. Styles in `GoalDetail.css`, with Today's `.task-check` and `.task-title`.
- **Mock:** `goal-garage`'s milestones became six tasks added by hand (three done two weeks back, "Haul boxes to the dump" on Friday, "Sort the garage shelves" in the bank, "Put up the shelves" waiting); its other two tasks ("Donate the old bikes", "Sweep the garage floor") moved to Keep life running. `goal-passport` has two waiting steps, one due in a later week. `progressOf` counts a one-off goal's steps, so a reached one with none is 0 of 0, as the API says. `placeTask` gives a waiting task its row; a waiting step's check-off gets a done row on its day.
- **Day picker:** starts at today, as the Add sheet's On a day does.


## Checked

2026-11-30, at 390 × 844 on the real API (`place-waiting`), on a one-off goal "Verification" (line "steps"):

- A new one-off goal's page shows Steps "0 of 0 done", with no milestones, Next check-in or Check in.
- Steps added with no date, with a due date this week ("In the bank") and a later one ("Due Mon, Jan 4").
- Ticking a waiting step puts it on today, done; Today, the Aspirations tab and the aspiration's page agree ("Step 1 of 3"). Ticked on Today, it shows ticked on the goal page. Unticking takes the count back.
- Put on a day: today shows the step on Today at once; a day next week shows it on Week's next week. A step with a day opens a sheet with only Delete step.
- Delete step asks with the task's words; the step leaves the list (204).
- Paused: the circles are disabled and Add step goes. Pausing takes the steps off their days and Resume returns them to the bank, as flows.md says for any goal.
- Offline: a tick shows at once, is sent once back online, and stays after a reload.
- No sideways scroll on the page or the sheet; no console errors beyond the deliberate offline request.
