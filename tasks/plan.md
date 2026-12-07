# Implementation Plan: A one-off goal's steps as tasks (#113)

Spec: [`specs/113-one-off-steps.md`](../specs/113-one-off-steps.md). Tasks: [`todo.md`](todo.md). (Plans for earlier work are in git history.)

## Overview

A one-off goal's steps get the task row and the 112 task sheet, with "Step 4 of 5", When = On a day · In the bank · Later, and Order ↑ ↓; + Add step becomes Add's Task form in a step mode that stays open. `StepSheet` and `AddStepSheet` go. The API (#72) is merged and `openapi.ts` already has `sendTaskLater` and `reorderSteps`.

One PR, branch `one-off-steps`, with the spec and this plan as its first commit; closes #113. Parent-repo docs and checks in their own PR.

## Architecture decisions

- **Spec decisions 1 to 6 approved by Jan, 2026-12-07,** as recommended.
- **The sheet learns about steps through its context, not the task.** `SheetContext` gains an optional `step: { place: number; of: number }`, given only by the goal's page. With it, `offers` adds Later to When, the Order row and the heading "Step 4 of 5", drops the goal link and Swap. Without it (Today, Week) a step is a task added by hand, unchanged.
- **`Draft.when` gains `'later'`.** `changesFor` with `later`: an `edit` clearing the due date when there was one (and any other field changes), then a `later` change. From Later to a day or the bank: `place` or `toBank`, each carrying the step, as 112's `place` already does for a waiting step.
- **The week status a step's sheet uses on the goal's page** comes from the step's week against today and the stored plan (`planStore`): a waiting step or one in this week is `open`; one in next week is `open` once next week is planned, else `notOpen`. This keeps 112's min/max and bank rules.
- **Order is direct, not queued.** `useGoal.reorder(stepId, 'up' | 'down')` sends `reorderSteps` with every step's id in the new order (`domain/steps.ts` works it out) and reads the goal again; a failure shows in the sheet, the order unchanged.
- **Add step is `TaskForm` with `mode: 'step'`:** no goal chips, a fourth placement `later` (default) with its line, the goal set by the page. `taskInput` sends no day and no due date for Later. In the bank queues `addTask` then `toBank` with the new step (spec decision 1). After Save the form keeps When, clears and focuses What, and the page toasts "Step added.".

## Tasks

1. **Client and queue.** `sendTaskLater` and `reorderSteps` in `client.ts` (mock: Later deletes the step's row in play, refused for a non-step or a done one; reorder keeps steps in hand order, 409 for a wrong list) and `realPlan.ts`/`realGoals.ts`. The `later` change in `replay.ts` (the task leaves the stored week) and `queue.ts` (sent through `sendTaskLater`); `toBank` gains an optional `task` so a waiting step lands in the stored bank. `replaySteps` handles `edit`, `toBank` and `later`. Tests: `api/` tests for both calls, `replay.test.ts`, `queue.test.ts`, `steps.test.ts` (replay). (M)
2. **Rows and the count.** `domain/steps.ts`: lines "Fri, Nov 27" (with time), "In this week's bank", "In next week's bank", "Not in a week yet", "Done"; "No steps yet"; `stepPlace` ("Step 4 of 5", "4th of 5") and `reordered(steps, id, direction)`. Tests: `steps.test.ts`. (S)
3. **What the sheet offers a step.** `domain/taskSheet.ts`: `SheetContext.step`, the step offer, `Draft.when` = `'later'`, `draftOf` for a waiting step (Later), `changesFor` to and from Later (due date cleared), toasts ("Saved for later."). The goal page's week status. Tests: `taskSheet.test.ts` (step in a day, the bank, waiting; done step; Later from a day and a dated bank step; from Later to the bank and to a day; no Swap, no link; Today's step unchanged). (M)
4. **The sheet's new parts.** `TaskSheet.tsx`: When's third choice (Later's line, no fields), the Order row with ↑ ↓ (off at the ends) and an `onReorder` prop, the heading from the offer. CSS at 390 px to match `b7`. Tests: `TaskSheet.test.tsx`. (S)
5. **The goal's page.** `useGoal`: `save(step, draft)`, `reorder`, `drop`; `placeStep` goes. `GoalDetail.tsx`: rows open `TaskSheet` with the step context; `StepSheet` removed. Tests: `GoalDetail.test.tsx` (tap opens "Step 4 of 5"; Later, the bank, a day each shown at once; ↑ moves it and the sheet reads "3rd of 5"; offline reorder message; "No steps yet"). (M)
6. **Add step.** `domain/add.ts` (`later` placement, step input, bank as two changes), `TaskForm.tsx` step mode, an "Add step" sheet on the page that stays open; `AddStepSheet` removed. Tests: `add.test.ts`, `GoalDetail.test.tsx` (opens on Later with no chips; two steps in a row, What cleared and focused, When kept; In the bank lands in the bank). (M)
7. **Docs.** This repo's `CLAUDE.md` (queued writes gain `later`), `specs/README.md`; parent repo: `docs/screens/README.md` (the one-off page, the step sheet, Add step), `docs/flows.md` (a one-off goal's steps; Later clears a due date), `docs/checks/08-quitting-and-one-off.md` and other checks naming the step sheet, the brief's status line. (S)
8. **The check.** A Sonnet agent at 390 px against the local API: a one-off goal with five steps; rows' lines; a step to a day, the bank, Later; reorder; Add step three times without closing, one In the bank; "No steps yet" on a new goal; Later offline shows at once. Things it makes are named "Verification: …". (S)

## Risks

- **`useGoal` grows** (it's already large): the step actions go in a small `useSteps` hook it uses, if it passes ~400 lines.
- **`TaskForm` is changed by #117 next:** the step mode stays a prop and a placement list, so #117 rebases cleanly.
- **A waiting step's `toBank` replay** needs the step's data in the change; old queued `toBank` changes without it still replay as now.

## Checkpoints

- After each task: `source ~/.nvm/nvm.sh && nvm use >/dev/null && npm test && npm run lint && npm run build`, checking every test file ran.
- After task 6: the full checks by a Sonnet agent. After 7: review, and its fixes; then 8 checks the reviewed code, then the PRs.
