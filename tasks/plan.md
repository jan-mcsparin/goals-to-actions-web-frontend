# Implementation Plan: Keep a reached goal's practice going (#54)

Issue: [#54](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/54). No spec: the issue's acceptance criteria are the spec (`specs/README.md`). Tasks: [`todo.md`](todo.md). (Plans for earlier work are in git history.)

## Overview

A reached goal's page offers **Keep it going** beside "What's next for …?" and Reopen. It opens the Add sheet on Recurring with the goal's label as the name and its aspiration selected, both editable; the saved item has `fromGoalId` set. The API and the mock already take `fromGoalId`, so no type regeneration. One PR, branch `keep-it-going`, closes #54; the screens doc in a parent-repo PR, branch `keep-it-going-docs`.

## Architecture decisions

- **The Add sheet's origin carries the preset.** `AddOrigin` gains `recurring?: { name: string; fromGoalId: string }`; `useAdd` starts the Recurring draft from it. `RecurringDraft` gains `fromGoalId?`, and `recurringInput` sends it (null otherwise). Not editable in the form; nothing shown for it.
- **The page model says whether to offer it.** `ReachedPage` gains `keepGoing?: { name, aspirationId? }`, set for a building goal only (decision 1). `GoalDetail` renders the button and calls a new `onKeepGoing` prop; `App.tsx` opens the sheet with `{ tab: 'recurring', aspirationId, recurring }`.
- **After saving** the sheet closes with the usual "Saved." line and the goal page stays open. The button stays too: the goal page's read doesn't say whether an item was kept from it, and checking would need another read (decision 2).

## Tasks

1. **The draft remembers its goal.** `RecurringDraft.fromGoalId`, `recurringInput` sends it; `useAdd` starts from `origin.recurring`. Tests: `add.test.ts`, `useAdd.test.tsx` (the saved mock item has `fromGoalId`). (S)
2. **Keep it going on the page.** `keepGoing` on `ReachedPage`; the button in `Outcome`; `onKeepGoing` wired in `App.tsx`. Tests: `goalDetail.test.ts`, `GoalDetail.test.tsx` (building reached: shown, calls back with name and aspiration; quitting / one-off / current: not shown), and the flow through `App` if an App test covers the Add sheet already. (S–M)
3. **Docs.** `../docs/screens/README.md` (the reached goal's line), parent PR; `CLAUDE.md` only if a rule changes. (S)
4. **The check.** A Sonnet agent at 390 px against the local API: reach "Verification: keep going" (a building goal under an aspiration), tap Keep it going, see name and aspiration filled, change the repeat, save; the item shows on the aspiration's page and has `fromGoalId` in the API's answer. (S)

Checkpoint after 2: `npm test`, `npm run lint`, `npm run build` (through a Sonnet agent).

## Decisions (recommended; say if not)

1. **Building goals only.** A quitting goal has no practice to repeat, and a one-off goal's steps are done once.
2. **The button stays after an item is kept.** Hiding it needs another read for little gain; a second item is harmless and deletable.
3. **The repeat isn't pre-filled** from the weekly target: the issue asks for name and aspiration only, and the form's default (Fixed day, Monday) is one tap from Flexible.
4. **A goal with no aspiration** opens the form with none selected (Keep life running).

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The Add sheet's autofocus lands on Fixed day, so the filled name isn't seen as editable | Low | It's the first field, visible above; checked at 390 px in task 4 |
