# Spec: Edit a goal; a tidier goal header

Status: approved 2026-12-07; decisions 1 to 3 settled by Jan; plan in `../tasks/plan.md`. Issue: [#114](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/114). From the [design review round 1 brief](../../docs/briefs/design-review-round-1.md), part B (H1, L2); screens `b1-goal-detail`, `b2-edit-goal` in `docs/screens/round-1/`. Needs no API work: `PATCH /api/goals/{id}` (`updateGoal`, `GoalEdit`) exists and push back (spec 036) already uses it.

Temporary, as `README.md` says for issues whose criteria are the spec: not listed there, deleted in the PR that finishes #114 once what's worth keeping is in `../docs/`.

## Objective

Once saved, a goal can't be renamed, re-worded or moved to another aspiration, and its baseline can't be fixed. Only its deadline can change, and only through push back when it has slipped. After this, the person opens **Edit goal** from the header or from the timeline and changes anything they typed. The type stays fixed. The header also gets tidier: the aspiration shows once and "Started at" goes, since the Start row already says it.

## What exists afterwards

1. **The header** (`b1`): the top row has the back link on the left and, on the right, the type ("Building", or "Building · Paused") with **Edit** beside it. Below it are the label, the measurable line and the aspiration link (see decision 3).
2. **Edit goal** (`b2`) is a sheet titled "Edit goal", with Cancel. Its fields, filled from the goal:
   - **Goal** (the label; required);
   - **How you'll know you've got there**, or on a one-off goal **Done when** (required);
   - **What's this for?**: a select listing the active aspirations in priority order, then **None**. If the goal sits under a retired aspiration, that one is listed too, so the goal can stay there; the API refuses a move under a retired one.
   - **Where you started** (optional), not shown on a one-off goal;
   - **Deadline (optional)**, which can't be earlier than the start date or the latest milestone date (`min` on the input). If the API still refuses, its message shows in the sheet.
   - one line: "Building goal. To change the type, end this goal and start a new one; its history stays." ("Quitting goal.", "One-off goal.")
   - **Save** stays off while the label or line is empty.
3. **Saving** sends the whole `GoalEdit` and isn't queued. It goes through `saveThenReload` in `useGoal`, as push back does: the sheet closes, and the page reads the goal again. A failure shows "Couldn't save that. Try again.", and a refusal shows the API's words. A deadline moved past today clears "This one slipped".
4. **Opening it from the timeline:** tapping the **Start** row or the **Goal** row opens the same sheet. The Goal row used to open the check-in sheet once the goal was Next; that check-in stays under **Next check-in**, which already names the goal then (decision 4). A one-off goal has no timeline, so its sheet opens from the header only.
5. **Every status** (decision 2): active, paused, reached and ended goals all show Edit, and their Start and Goal rows can be tapped.
6. **"Started at" goes from the page** (decision 1). "Latest: bench 160 · Nov 9" stays, as its own line where the block was, when there is one. The End goal sheet keeps leading with Started at / Latest.

## Not in this

- Milestone sheets, + Add milestone, date order (#115 and #116 in the brief's part B).
- Changing the type.
- Example text per type, and "Where are you now?" in the Add sheet (#117). Edit's "Where you started" is the same field, but #117 owns Add's wording.

## Scope

**In:**

- `src/domain/goalDetail.ts`: the header (Edit offered on every status; the aspiration link per decision 3); `startedLines` becomes the Latest line alone; the Start and Goal rows can be edited.
- `src/domain/goalEdit.ts` (new): the draft from a `Goal`, the aspiration choices (active ones, plus the goal's retired one, plus None), field labels and the type line per type, `canSave`, the deadline's `min`, and the `GoalEdit` to send. `goalEdit()` moves here from `useGoal`.
- `src/hooks/useGoal.ts`: `edit(draft)` through `saveThenReload`. The hook also reads the aspirations for the select, as the Add sheet does.
- `src/components/EditGoalSheet.tsx` (new): renders the draft (`useModalDialog`, `editForm.css`).
- `src/screens/GoalDetail.tsx`: Edit in the header, the Start and Goal rows as buttons, the sheet, and the Latest line on its own.
- `src/api/client.ts` (mock `updateGoal`): refuse a move under a retired aspiration, as the API does.
- Tests: `domain/goalEdit.test.ts`, `domain/goalDetail.test.ts`, `screens/GoalDetail.test.tsx`, `api/client.test.ts`.
- Docs: `docs/screens/README.md` (goal detail, Edit goal), `docs/flows.md` (editing a goal, if a flow covers it), `docs/checks/02-goals.md` (GOAL-… expecting "Started at" on the page; a new edit check), the brief's status line.

**Out:** the API.

## Decisions

1. **Latest stays, on its own** (Jan, 2026-12-07). Nothing else on the page shows the newest result.
2. **Edit on every status** (Jan, 2026-12-07), as Delete is. The API allows it, and fixing a typo on a past goal is useful.
3. **The aspiration shows once** (Jan, 2026-12-07, option a): the "Be fit ›" link is hidden when the back link already goes to that aspiration. One condition in `header()` in `domain/`, beside `backLabel`'s same comparison; tested there. Dropping the link or keeping both were the other options.
4. **The Goal row opens Edit goal, always.** Brief part B says it does, and a row that opens one sheet sometimes and another at other times is hard to learn. Checking in on the goal stays one tap away under Next check-in.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
```

## Code style

As the repo has it (see `specs/README.md`, shared conventions). The rules live in `domain/goalEdit.ts`, and the sheet only renders, for example:

```ts
// What Edit goal starts from: the goal as the person typed it.
export function editDraft(goal: Goal): GoalEditDraft {
  return {
    label: goal.label,
    measurableLine: goal.measurableLine,
    aspirationId: goal.aspirationId ?? '',
    baseline: goal.baseline ?? '',
    deadline: goal.deadline ?? '',
  }
}
```

## Testing

- Vitest and Testing Library, as now. `goalEdit.test.ts` covers the draft, the choices (with a retired current aspiration), one-off fields, `canSave`, the deadline `min` and the edit sent (blank becomes null).
- `GoalDetail.test.tsx` goes end to end through the mock: Edit and the Start row both open the sheet; renaming and moving to another aspiration show on the page; a refused deadline shows its message; a one-off goal has Done when and no Where you started; "Started at" is gone and Latest stays.
- A Sonnet agent runs the updated checks in the browser against the API.

## Boundaries

- Always: run tests, lint and build before saying done; update docs and checks in the same PR; keep rules in `domain/`.
- Ask first: an API change (none planned), a new dependency.
- Never: commit to main; queue a goal edit; let the type change.

## Success criteria

- [ ] Edit in the header, and the Start or Goal row, opens Edit goal on a goal in any status, filled with its name, line (one-off: Done when), aspiration, where you started (not one-off) and deadline.
- [ ] Save changes them through `PATCH /api/goals/{id}`, and the page shows the result. A failure or refusal says so in the sheet or on the page.
- [ ] The sheet says the type can't change and how to start over.
- [ ] The aspiration link is hidden when the back link already goes there. "Started at" is gone from the page, and Latest stays.
- [ ] Tests, lint and build pass. The screens README, flows (if affected), checks and the brief's status line are updated.
