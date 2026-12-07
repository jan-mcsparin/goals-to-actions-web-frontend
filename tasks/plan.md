# Implementation Plan: Edit a goal; a tidier goal header (#114)

Spec: `specs/114-edit-goal.md` (deleted once its decisions were in `../docs/`; in git history). Tasks: [`todo.md`](todo.md). (Plans for earlier work are in git history.)

## Overview

Edit beside the goal type, or a tap on the timeline's Start or Goal row, opens an Edit goal sheet. It saves through `updateGoal` (`PATCH /api/goals/{id}`), as push back already does. The header shows the aspiration link once and drops "Started at"; Latest stays. No API work.

One PR, branch `edit-goal`, with the spec and this plan as its first commit; closes #114. Parent-repo docs and checks go in their own PR. The spec is temporary and is deleted in the last commit, once what's worth keeping is in `../docs/`.

## Architecture decisions

- **Spec decisions 1 to 4 approved by Jan, 2026-12-07.**
- **The form's rules go in a new `domain/goalEdit.ts`:**
  - `editDraft(goal)`;
  - `editChoices(aspirations, goal)`: `aspirationChoices` from `add.ts`, plus the goal's own aspiration when it's retired;
  - `editFields(type)`: the line's label and whether "Where you started" shows;
  - `typeLine(type)`;
  - `canSaveEdit(draft)`;
  - `deadlineMin(goal, milestones)`;
  - `toGoalEdit(draft)`: trimmed, with blanks sent as null.

  `goalEdit(goal)` moves here from `useGoal` too, so push back and Edit build the edit the same way.
- **The aspirations for the select load when the sheet opens,** through `getChoices()`, as `useRecurringEdit` does. If the load fails, the select offers only the goal's current aspiration and None, with the message the Add sheet uses. Saving still works.
- **`useGoal.edit(draft)`** calls `saveThenReload(() => updateGoal(goalId, toGoalEdit(draft)))`. A `RefusedError` shows its own message, as push back's does today (check `saveThenReload` and copy its handling, without adding a second path).
- **The link shown once** is a domain function beside `backLabel`, which compares the same things: `showsAspirationLink(from, aspiration)`. `useGoal` already has `from`, and it passes the answer into the page so that `header()` stays pure.
- **The Start and Goal rows** get an `onEdit` callback. The Goal row's `checkable` branch goes from `TimelineItem` (spec decision 4). `checkable` stays in the domain only while something else reads it; otherwise it's removed.

## Tasks

1. **Edit rules.** `domain/goalEdit.ts`, with `goalEdit` moved out of `useGoal`. Tests in `goalEdit.test.ts`:
   - the draft from a building goal and from a one-off goal;
   - choices with a retired current aspiration, and with no aspiration;
   - `canSaveEdit` (blank label, blank line);
   - `deadlineMin` (no milestones, dated milestones after the start);
   - `toGoalEdit` with blanks.

   Size: S.
2. **Header.**
   - In `domain/goalDetail.ts`, add `showsAspirationLink`, and make `startedLines` return Latest alone (it's renamed, and `EndGoalSheet` keeps its Started at / Latest through its own field).
   - Edit is offered on every status.

   Tests in `goalDetail.test.ts` cover a goal opened from its aspiration, from another aspiration, from Today and from the tab; with and without a Latest; and Started at still in the End sheet's data.

   Size: S.
3. **The sheet.** `components/EditGoalSheet.tsx` uses the native `<dialog>` (`useModalDialog`) and `editForm.css`. It has:
   - the fields from `editFields`;
   - the select;
   - a date input with `min`;
   - the type line;
   - Save, off when `canSaveEdit` is false;
   - Cancel;
   - a message line.

   Check it at 390 px against `b2`.

   Size: S.
4. **The page.**
   - In `useGoal`, add `edit` and the choices' load.
   - In `GoalDetail.tsx`:
     - Edit beside the type in `goal-top-row`;
     - the Start and Goal rows as buttons opening the sheet;
     - the aspiration link per `showsAspirationLink`;
     - Latest on its own line.
   - Make the mock `updateGoal` refuse a retired aspiration, tested in `client.test.ts`.

   Tests in `GoalDetail.test.tsx`:
   - Edit and the Start row open the sheet, filled in;
   - a rename and an aspiration move show on the page;
   - a deadline before a milestone is refused, with its message;
   - a failure shows "Couldn't save that. Try again.";
   - a one-off goal shows Done when and no Where you started;
   - a reached goal can be edited;
   - the Goal row opens Edit, and Check in under Next check-in still checks in on the goal;
   - Started at is gone, and the link is hidden when the goal is opened from Be fit.

   Size: M.
5. **Docs.**
   - Parent repo:
     - `docs/screens/README.md`: goal detail's header and Edit goal;
     - `docs/flows.md`: editing a goal, where flow 6 or the goal flow covers it;
     - `docs/checks/02-goals.md`: GOAL-… now expects the Start row instead of "Started at", plus a new check for editing;
     - the brief's status line.
   - This repo: nothing in `CLAUDE.md` changes (no new queued write). Delete `specs/114-edit-goal.md` once its decisions are in the docs.

   Size: S.
6. **The check.** A Sonnet agent at 390 px against the local API. Anything it creates is named "Verification: …". It:
   - edits a building goal's name, line, aspiration, baseline and deadline;
   - tries a deadline before a milestone;
   - edits a one-off goal;
   - edits a reached goal;
   - opens a goal from Be fit and from Today, to see the link once;
   - checks in on the goal from Next check-in.

   Size: S.

## Risks

- **The Goal row loses its check-in tap.** Someone used to tapping it gets Edit goal instead. Next check-in sits right under it, so the cost is small. Spec decision 4 says why.
- **Renaming an amount goal renames its open sessions on the server.** Today's stored week shows the old title until its next read. That's the same as any change made on another screen, so nothing is added for it.
- **Moving the goal while its old aspiration's page is the back target:** back still goes there, and the goal is no longer listed. That's correct, and `backLabel` already handles the mismatch.

## Checkpoints

- After each task, run `source ~/.nvm/nvm.sh && nvm use >/dev/null && npm test && npm run lint && npm run build`, and check that every test file ran.
- After task 4, a Sonnet agent runs tests, lint and build. After task 5, a review and its fixes. Then task 6 checks the reviewed code, then the PRs.
