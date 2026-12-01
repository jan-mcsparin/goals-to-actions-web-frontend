# Implementation Plan: "This one slipped" when a deadline passes (#36)

Spec: [`../specs/036-slipped-deadline.md`](../specs/036-slipped-deadline.md). Issue: [#36](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/36). Tasks: [`todo.md`](todo.md). (Plans for earlier specs are in git history.)

## Overview

An active goal whose deadline has passed shows **This one slipped** first on its page: Push it back (a new deadline from today on) or End it for now. Front end only; the API already sends `Goal.slipped` and takes `PATCH /api/goals/{id}`. One PR, branch `slipped-deadline`, closes #36; the screens doc in a parent-repo PR, branch `slipped-deadline-docs`.

## Architecture decisions

- **`updateGoal(goalId, edit: GoalEdit)`** in `client.ts` (mock) and `realGoals.ts` (real, `PATCH /goals/{id}`), returning the `Goal`. The mock refuses a deadline before the start or a milestone's date, as the API does. `types.ts` names `GoalEdit`.
- **The page model:** `CurrentPage.slipped?: { line: string }`, from `goal.slipped` and `goal.deadline` ("The deadline was Fri, Nov 20."). The API's flag decides; the phone doesn't compare dates.
- **`useGoal.pushBack(deadline)`** sends the goal whole (label, line, baseline, aspiration, new deadline) through `saveThenReload`, as End goal does. End it for now is the existing `end('ended')`.
- **`PushBackSheet`**: New deadline (date, min today, empty), Cancel / Save, Save disabled until a date.
- **The card** renders first under the header in `GoalDetail.tsx`, styled like the Not yet card.
- **Mock seed:** `goal-look-good` (active, building, no milestones or tasks) gets a deadline of the Friday before this week.

## Tasks

1. **`updateGoal` and the slipped seed.** Mock and real client, the type, the seed. Tests: `client.test.ts`, `realGoals.test.ts`, `mockData.test.ts`; fix any test the seed moves. (S)
2. **The page model.** `slipped` on the current page. Tests: `goalDetail.test.ts` (each type; paused, reached, ended, due today, none). (S)
3. **The hook.** `pushBack`. Test: `useGoal.test.tsx` (sends the goal whole, reads again, the card goes; a failure keeps it with the message). (S)
4. **The sheet and the card.** `PushBackSheet`, the card in `GoalDetail.tsx` and `.css`. Tests: `PushBackSheet.test.tsx`, `GoalDetail.test.tsx` (card, Push it back, End it for now with Go again, no card when paused). (M)
5. **Docs.** `../docs/screens/README.md` (parent PR), `specs/README.md`, the spec's status and As built, `CLAUDE.md` only if a rule changes. (S)
6. **The check.** A Sonnet agent at 390 px against the local API on "Verification: slipped" (deadline set in the past through the API), then deletes it. Findings in the spec's Checked section. (S)

Checkpoints after 2 and 4: `npm test`, `npm run lint`, `npm run build`.

## Risks

- **The seed deadline moves other tests** (Week's past weeks list deadlines). Mitigation: pick a date in last week only; fix counts in task 1.
- **A kept page from yesterday** may not show the card until the fresh read lands. Acceptable: the fresh read comes at once online.
