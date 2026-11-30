# Implementation Plan: A one-off goal's steps are tasks (#31)

Spec: [`../specs/031-one-off-steps.md`](../specs/031-one-off-steps.md). Issue: [#31](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/31). Tasks: [`todo.md`](todo.md). (Plans for earlier specs are in git history.)

## Overview

A one-off goal's page lists its steps (its tasks) with "3 of 6 done", ticked on the page or on Today, added with an optional due date, put on a day from a step's sheet, and deleted. Checking in a step goes. Needs API #60 first (`place-waiting`). One PR, branch `one-off-steps`, closes #31; docs in a parent-repo PR with the API's docs change.

## Architecture decisions

- **The page model splits by type.** `goalPage` gives a one-off goal a `steps: StepsSection` (`count`, `rows`, `canTick`) instead of `timeline`, `nextCheckIn` and `notYet`; building and quitting pages are unchanged. `CurrentPage` makes those three optional rather than adding a fourth page kind, so `GoalDetail.tsx` renders whichever is present.
- **`domain/steps.ts`** holds the step rows (title, second line, done, waiting, `stepId`), the count, and `replaySteps(steps, changes, goalId)`: `checkOff`/`uncheck` by task id, `place` sets `plannedDay`/`week`, `addTask` appends a new task when its `goalId` matches. Second lines reuse `today.ts`'s time wording and `dates.ts`'s day labels.
- **`useGoal`** replays the queue over `loaded.steps` as it does over `quitRecord`, and reads again on `onEmptied` for one-off goals too. `checkOffStep(id)` enqueues `{ kind: 'checkOff', checkOff: { completedOn: today, completedAt: now } }` (as Today builds it: reuse its helper), `uncheckStep`, `addStep(title, dueDate)` an `addTask` with `place: null`, `placeStep(step, day)` a `place` with the current week and `task: step`. Delete step uses `useDelete` with `deleteTask`.
- **`replay.ts`**: in `placed`, when the day is in this week and `change.week === week.week` but the task isn't there, add it from `change.task` (a waiting step). Today and Week then show it at once.
- **Sheets:** `StepSheet` (title; Put on a day with a day field and Put it there, for a waiting step on an active goal; Delete step) and `AddStepSheet` (title, optional due date). `AddMilestoneSheet` loses `noun`; `CheckInSheet`, `MilestoneSheet`, `ReopenSheet` lose their one-off branches.
- **Mock:** `goal-garage`'s milestones become six tasks (three done, one on a day this week, one in the bank, one waiting); `goal-passport` gets two. `getGoal` returns `steps` and counts a one-off goal's progress from them, in `listGoals` too; `placeTask` on a waiting task makes its row; a waiting step's check-off makes a done row on the day sent.

## Tasks

1. **Mock steps.** Mock data and client as above; `api/client.test.ts`, `mockData.test.ts`; types regenerated after #60. (M)
2. **Step wording and replay.** `domain/steps.ts` and tests; the `replay.ts` change and its tests. (S)
3. **The page model.** `goalDetail.ts`'s one-off page; the one-off milestone code removed; `goalDetail.test.ts`. (M)
- Checkpoint: tests, lint, build.
4. **The hook.** `useGoal`'s steps, the four step actions, reading again; `useGoal.test.tsx`. (M)
5. **The page and sheets.** `GoalDetail.tsx`/`.css`, `StepSheet`, `AddStepSheet`, the trimmed sheets; `GoalDetail.test.tsx`, `Aspirations.test.tsx`, a Today-to-goal-page test. (M)
- Checkpoint: tests, lint, build.
6. **Docs.** `../docs/screens/README.md` (Goal detail, the "not yet on screen" line), `specs/README.md` (decision 5 replaced, 031 listed), the spec's As built; flows.md only if the build differs. (S)
7. **The check.** A Sonnet agent at 390 px against the local API, as the spec's Testing says. (S)
- Review, then the PR (after API #60 is merged).

## Risks

- **A goal page from before this change, kept on the phone** (`useLoaded`'s stored response) may lack `steps`: treat a missing `steps` as empty until the fresh read lands.
- **Removing step check-ins** touches several sheets; tests for building goals' check-ins must keep passing unchanged, which guards against removing too much.
- **The step's `week` for a place:** the phone sends the current week. If today is before the current week (after a Sunday wrap-up), the API's `day_allowed` still decides; the day picker starts at the later of today and the current week's Monday, as the Add sheet's On a day does.
