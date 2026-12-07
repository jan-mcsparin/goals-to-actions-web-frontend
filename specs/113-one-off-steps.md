# Spec: A one-off goal's steps as tasks

Status: approved 2026-12-07; decisions 1 to 6 settled by Jan as recommended; plan in `../tasks/plan.md`. Issue: [#113](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/113). From the [design review round 1 brief](../../docs/briefs/design-review-round-1.md), parts A and B, table F (M7, L4); screens `b6`, `b7`, `b8` in `docs/screens/round-1/`. Builds on [112](112-task-sheet.md) (the task sheet) and API [#72](https://github.com/jan-mcsparin/goals-to-actions-api/issues/72) ([`api/specs/task-edit.md`](../../api/specs/task-edit.md) 3 and 4: `sendTaskLater`, `reorderSteps`, steps in hand order), all merged.

## Objective

A one-off goal's steps are tasks, but its page treats them differently: a `StepSheet` that can only put a waiting step on a day or delete it, an `AddStepSheet` with a title and due date that closes after each step, and "0 of 0 done" on a new goal. After this, a step looks and acts like a task: the same row, the 112 task sheet with "Step 4 of 5", When = On a day · In the bank · Later, and Order ↑ ↓, and Add step stays open for the next one.

## What exists afterwards

1. **The page** (`b6`) already shows the step list, the count and the deadline, and no milestones, target or check-in. What changes:
   - each row's line says where the step is: its day ("Fri, Nov 27", with its time), "In this week's bank" or "In next week's bank", "Not in a week yet", or "Done";
   - with no steps, "No steps yet" instead of "0 of 0 done";
   - the rows keep the API's hand order (done steps in place).
2. **Tapping a step** opens the task sheet (`b7`), as 112 has it for a task added by hand, plus:
   - the heading **"Step 4 of 5"** (its place among all the goal's steps, done ones included);
   - the link to the goal is left out: the sheet is already on it (decision 4);
   - **When** = **On a day** · **In the bank** · **Later**. Later sends the step out of its week (`sendTaskLater`, queued) and it waits on the goal again;
   - **Order** "4th of 5" with ↑ ↓, which act at once (decision 3);
   - Not doing it and Delete (made by mistake), as for any task added by hand;
   - no Swap from the goal page (decision 5).
3. **+ Add step** (`b8`) opens "Add step": "For Plan the ski trip. The sheet stays open for the next one.", What, When = On today · In the bank · On a day · **Later** (the default), the day or due date the choice shows, as the Add sheet's Task tab does, and a line for Later: "It waits on the goal until you put it in a week or on a day." No tabs, no goal chips. Save queues the step, toasts "Step added.", clears What and focuses it, and keeps When as chosen. Close closes it.
4. **Steps from Today and Week** open the plain 112 sheet, with the goal link and no Step N of M, Later or Order (decision 4).
5. **The queue** gains `later` (`sendTaskLater`): replayed on the stored week (the step leaves it) and on the goal's steps (no week, no day). `toBank` carries the task, as `place` does, so a waiting step sent to the bank shows in this week's bank before the server answers.
6. **Gone:** `StepSheet` (replaced by the task sheet) and `placeStep` in `useGoal`; `AddStepSheet` becomes Add's Task form in a step mode.

## Not in this

- Edit goal, milestone sheets, + Add milestone (the rest of part B: their own issues).
- The Add sheet's opening context and clearer task form (#117). Add step reuses today's Task form; #117 then changes both.
- Reordering offline: `reorderSteps` needs a connection (API `task-edit` 4).

## Scope

**In:**

- `src/domain/steps.ts`: row lines, "No steps yet", the step's place ("Step 4 of 5", "4th of 5"), the new order after ↑ or ↓; `replaySteps` for `edit`, `toBank`, `later` (today it handles check-off, uncheck, place and add only).
- `src/domain/taskSheet.ts`: a step's offer (Later and Order when opened from its goal; no Swap there).
- `src/domain/replay.ts`, `src/api/queue.ts`: the `later` change; `toBank` with the task.
- `src/api/client.ts`, `realPlan.ts` (or `realGoals.ts`), `mockStore.ts`: `sendTaskLater` (queued), `reorderSteps` (direct); the mock keeps steps in hand order.
- `src/domain/add.ts`, `src/components/TaskForm.tsx`: a `later` placement and a step mode (no goal chips).
- `src/components/TaskSheet.tsx`: When's third choice, the Order row. `src/components/AddStepSheet.tsx` replaced by the step mode of Add.
- `src/hooks/useGoal.ts`: `edit`, `later`, `reorder`, `addStep(draft)`; `src/screens/GoalDetail.tsx`.
- Tests: `domain/steps.test.ts`, `domain/taskSheet.test.ts`, `domain/replay.test.ts`, `domain/add.test.ts`, `components/TaskSheet.test.tsx`, `screens/GoalDetail.test.tsx`, `api/queue.test.ts`.
- Docs: `docs/screens/README.md` (the one-off goal page, the step sheet, Add step), `docs/flows.md` (a one-off goal's steps), `docs/checks/08-quitting-and-one-off.md` and any other check naming the step sheet, the brief's status line, `specs/README.md`, this repo's `CLAUDE.md` (the queued writes gain `later`).

**Out:** the API (done in #72).

## Decisions

Settled by Jan, 2026-12-07, as recommended.

1. **A new step In the bank is sent as two queued changes,** `addTask` then `toBank`, as 112's Save sends an edit then a move. The API puts a new step with no day and no due date nowhere (it waits), so the bank needs the second call. No API change.
2. **Later has no due date, and choosing Later clears one** (the sheet's Save sends the edit with no due date, then `later`). A waiting step with a due date joins its due week's bank when that week opens, so a dated step sent Later would come back on its own. This settles the question left open in #72: Later means later, until you put it somewhere. In the bank keeps "Due by (optional)". Today's `AddStepSheet` due date on a step that waits goes away with it.
3. **Order ↑ ↓ acts at once, not on Save,** and needs a connection: the API's reorder isn't queued. The step moves when the server answers; offline it says "Can't reorder offline. Try again when you're back online." in the sheet, as other unqueued writes do. ↑ is off on the first step, ↓ on the last.
4. **Step N of M, Later and Order only on the goal's page.** A task on Today doesn't know it's a step or its place without the goal's steps; reading them there is more than #113 needs. On Today a step's sheet is a task added by hand's, with the goal link.
5. **No Swap from the goal's page.** Swap needs a bank to draw from, and the goal's page doesn't load the week. A step on a day is swapped from its day.
6. **Add step keeps When after Save,** so several steps for Later (or the bank) go in one after another, as `b8` shows.

## As built

- **The step actions moved out of `useGoal` into `hooks/useSteps.ts`**, which `useGoal` spreads into what it returns. It reads the stored weeks for this week (after a wrap-up, the one after the phone's) and whether next week is open.
- **`AddStepSheet` stays, rewritten** around `TaskForm` with `forStep` (What, four When choices, no goal); its "Step added." shows in the sheet, since the page's toast sits under the open dialog.
- **A paused, reached or ended goal's step** opens the sheet read-only with Delete only (`stepOffer`), as the old step sheet had it.
- **The mock's `addTask`** now leaves a one-off goal's step with no day and no due date waiting, as the API does; it used to bank it. Its `moveTaskToBank` banks a waiting step in this week.
- **Order fails** with "Couldn't move that. Try again.", or offline "Can't reorder offline. Try again when you're back online." While a step added on the page is still to be sent, it isn't sent and says "Your new step is still saving. Try again in a moment.": the server's list wouldn't match. One reorder at a time.
- **Order is on every step of an active goal,** done ones and one left on a past day too; Later only from an open week.
- **Later clears a due date only when the step moves there:** a dated step already waiting keeps its date when renamed.
- **A waiting step's row** with a due date reads "Not in a week yet · due Fri, Dec 4".

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
```

## Testing

Vitest with Testing Library, as now. Domain rules tested in `domain/*.test.ts` without React; the sheet in `TaskSheet.test.tsx`; the page end to end through the mock client in `GoalDetail.test.tsx` (tap a step, Later, reorder, Add step twice without closing, "No steps yet"); the queue's `later` replayed and sent once in `queue.test.ts`. A Sonnet agent runs the updated checks in the browser against the API.

## Boundaries

- Always: run tests, lint and build before saying done; update docs and checks in the same PR; keep rules in `domain/`, components only render.
- Ask first: an API change (none planned), a new dependency.
- Never: commit to main; queue `reorderSteps`.

## Success criteria

- [ ] The page shows each step's place in the words above, "2 of 5 done" or "No steps yet", + Add step and the deadline; no milestones, target or check-in.
- [ ] Tapping a step opens the task sheet with "Step 4 of 5", When = On a day · In the bank · Later, and Order ↑ ↓; each works, Later and the bank offline too.
- [ ] Add step opens with Later chosen, no tabs or goal chips, and stays open after Save with What cleared and focused.
- [ ] `StepSheet` and `AddStepSheet` are gone; tests, lint and build pass; screens README and checks updated.
