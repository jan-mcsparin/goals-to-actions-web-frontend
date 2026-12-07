# Implementation Plan: The milestone sheet: edit, order and add milestones (#115)

Spec: [`specs/115-milestone-sheet.md`](../specs/115-milestone-sheet.md) (temporary; deleted in the last commit once what's worth keeping is in `../docs/`). Tasks: [`todo.md`](todo.md). (Plans for earlier work are in git history.)

## Overview

Tapping any milestone opens one sheet to edit its line and date, with Order ↑ ↓ for an undated upcoming one, Check in on Next and Delete last; + Add milestone opens the same sheet as "New milestone". Save waits for the server, then reads the goal again, since only the server knows the order. The not-yet card's Move and Adjust switch to `adjustMilestone`, which closes the gap API #73 left.

One PR, branch `milestone-sheet`, with the updated spec and this plan as its first commit; closes #115. Parent-repo docs and checks go in their own PR.

## Architecture decisions

- **Contract first, gap closed first.** Task 1 regenerates the types and moves Move and Adjust onto `adjustMilestone`, so the not-yet card works again before anything else changes.
- **The mock imitates #73 in its own module,** `api/mockMilestones.ts` (mock-only, beside `mockData.ts`): `placedByDate` and `reorderAllowed`, as the API's `app/milestones/order.py`. `client.ts` is already 1,371 lines, so the rules don't go in it. The mock's store keeps a goal's milestones in array order; a renumbering rewrites that goal's slice of the array.
- **`addMilestone(goalId, id, milestone)`** takes the id from its caller (made when the sheet opens), on the real client and the mock; the mock, like the API, returns the page as it is for an id it already has.
- **The sheet's rules go in a new `domain/milestoneSheet.ts`** (`goalDetail.ts` is 673 lines):
  - `milestoneSheet(detail, milestoneId | undefined, today)`: heading ("Milestone 2 of 6" or "New milestone"), whether Check in shows (Next only) and the not-yet line, whether it's read-only (a goal that isn't current: Delete only), the date note ("Milestones run in date order." / "No date: choose where it sits on the timeline.");
  - `orderPlace(milestones, id | undefined)`: where it sits among the milestones (a new one: last), and whether ↑ and ↓ are on (↑ off when the one above is hit or not yet, or it's first; ↓ off when it's last), with the label ("3rd of 6", via `ordinal` from `recurring.ts`);
  - `orderAfter(milestones, id, place)`: the id list to send, or nothing when it hasn't moved. It works from the milestones without `id`, so after a failed reorder a retried add (now last on the page) isn't counted twice.
- **`OrderRow` moves out of `TaskSheet.tsx` into `components/OrderRow.tsx`** and is used by both sheets; the task sheet's ↑ ↓ act at once, the milestone sheet's change the form's place until Save (spec decision 1).
- **`useGoal.saveMilestone(draft, { id, isNew, place })`** goes through `saveThenReload`: `addMilestone` or `updateMilestone`, then `reorderMilestones` when `orderAfter` gives a list. It returns whether it saved, so the sheet closes only then; a failure keeps the sheet and what was typed, and shows "Couldn't save that. Try again." `addMilestone` (optimistic) and `withMilestone` go.
- **"Not yet · Next"** is the row's status text when the not-yet milestone is Next (it always is), in `goalDetail.ts`'s timeline rows.
- **One sheet state on the page:** `GoalDetail` replaces `'milestone'` (add) and `'milestoneActions'` with one `'milestone'` sheet and the milestone it's for (none for a new one).

## Tasks

1. **Contract and client.** `npm run api:types`. `realGoals.ts`: `addMilestone(goalId, id, …)`, `updateMilestone` (plain), `adjustMilestone`, `reorderMilestones`. `client.ts` and `api/mockMilestones.ts`: the mock answers as #73 does (dated add sorts in, undated last, same id twice unchanged; plain edit keeps the status, pushes nothing, re-sorts an upcoming one whose date changed; adjust as today's update; reorder's rule). `useGoal.reopen` sends Move and Adjust as `adjustMilestone`. Tests: `client.test.ts` for each mock answer, including a refused reorder; `realGoals.test.ts` for the routes and bodies. (M)
2. **Sheet rules.** `domain/milestoneSheet.ts` and its tests: headings (Next, a dated one, an undated one, a new one, a hit one, a goal that isn't current), the not-yet line, the date notes, Order's label and ↑ ↓ limits (first, last, below a hit or not-yet one, a new one), `orderAfter` (moved, unmoved, a new id already on the page). "Not yet · Next" on the row in `goalDetail.ts`, with its test. (S)
3. **The sheet.** `components/OrderRow.tsx` out of `TaskSheet.tsx` (its tests stay green). `components/MilestoneSheet.tsx` rewritten as the form: line, date (with the range notes `AddMilestoneSheet` has), the date note, Order while undated and upcoming (hidden as soon as a date is typed, back on clearing it, decision 7), Check in first on Next, Delete last, Cancel and Save; read-only with Delete only on a goal that isn't current. `MilestoneSheet.test.tsx`: each offer, ↑ ↓ change the label but send nothing until Save, a date hides Order, Save sends the draft and the place. (M)
4. **The page.** `useGoal.saveMilestone`; `GoalDetail.tsx` opens one sheet from a row and from + Add milestone, closes it when the save comes back saved. `AddMilestoneSheet.tsx`, `addMilestone` (optimistic) and `withMilestone` removed. `GoalDetail.test.tsx` through the mock: change a dated milestone's date (it re-sorts, the others stay); add an undated one and move it up to become Next; a failed move after an add, tried again (one milestone, moved); edit a not-yet one (still "Not yet · Next", the card stays); ↑ off below a not-yet one; Move the date clears the card. (M)

**Checkpoint:** tests, lint and build by a Sonnet agent.

5. **Docs** (parent repo, own branch and PR): `docs/screens/README.md` (the milestone row's sheet, + Add milestone), `docs/flows.md` flow 6 (the sheet: edit, Order, Check in on Next), `docs/checks/03-milestones.md` (MS-03's "Whenever you choose" without a full stop; MS-08 sets 170's date from its sheet; new checks for editing a date, Order on an undated one, a not-yet one edited), the brief's status line. Here: `specs/README.md` row done; the spec deleted. (S)

**Review** (fixes before the check).

6. **The check:** a Sonnet agent runs `docs/checks/03-milestones.md` at 390 × 844 against the running app and API; then the PRs. (S)

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| The mock's order drifts from the API's | Med: tests pass on a wrong picture | `mockMilestones.ts` mirrors `order.py` case for case; task 6 runs against the real API |
| Save is two calls (add, then reorder) and the second fails | Low | The id is made once; `orderAfter` leaves the saved one out, so a retry repeats the add harmlessly and sends the move again |
| A reorder the API refuses (409) despite the ↑ ↓ limits, e.g. after a change on another device | Low | The usual "Couldn't save that. Try again." and a fresh read, which shows the server's order |
| The milestone sheet and the task sheet's Order drift apart | Low | One `OrderRow` component |

## Open questions

None. Two small calls made here, for your OK: the mock's order rules in a new `api/mockMilestones.ts`, and the sheet's rules in a new `domain/milestoneSheet.ts`, rather than growing `client.ts` and `goalDetail.ts`.
