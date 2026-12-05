# Spec: One task sheet

Status: built 2026-12-05 (see As built). Decisions 1, 2 and the swap list settled by Jan 2026-12-05. Issue: [#112](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/112). From the [design review round 1 brief](../../docs/briefs/design-review-round-1.md), part A; screens `a1`–`a9` in `docs/screens/round-1/`; the prototype's task sheet (`docs/prototype/round-1.dc.html`). Needs API [#72](https://github.com/jan-mcsparin/goals-to-actions-api/issues/72) ([`api/specs/task-edit.md`](../../api/specs/task-edit.md)). #113 (a one-off goal's steps) builds on it.

## Objective

Tapping a task's name on Today checks it off by mistake, a task can't be renamed or have its time changed once saved, and the ⋯ menu offers different things on different pages. After this, the circle checks a task off, the name opens one sheet that does everything, and the ⋯ menu is gone.

References: specs 038 (Delete), 079 (On a day), 081 (past days), 082 (Move, Remove); [`docs/screens/README.md`](../../docs/screens/README.md) (Today, the ⋯ menu, fixed-day items); ADR-010 (the queue).

## What exists afterwards

1. **A task row** is a circle and a name, everywhere: Today, any day, future days, a not-open day, and Week's bank. The circle checks off (and unchecks); the name, a button, opens the sheet. A day that hasn't come shows a dashed circle that can't be ticked (`a7`). No ⋯.
2. **The task sheet** (`a2`, `a4`, `a8`):
   - the **name**, editable; for a goal session or recurring task it changes this one task only, and stays when the goal's target or the item is edited later (API `task-edit` 6);
   - **where it came from**: a goal session "From Be strong's weekly target" linking to its goal; a recurring task its item; a task you added, its goal if it has one;
   - **When**: **On a day** (a day, from today on, and "Time (optional)") or **In the bank** (with "Due by (optional)");
   - **Swap** (`a3`): shown on a task on today or a later day while a bank it can draw from has something. The sheet lists the bank in place: for a task this week, this week's bank; for a task in next week, next week's bank first, then this week's tasks added by hand; this week's goal sessions and recurring tasks stay in their week and aren't listed (Jan, 2026-12-04 and 2026-12-05; API `task-edit` 2 and decisions 2, 3). Picking one swaps at once, and this one goes to its week's bank;
   - **Not this time** (goal sessions, recurring tasks) or **Not doing it** (tasks you added): asks once, as Remove does now (082 decision 2), then drops the task;
   - **Delete (made by mistake)**: tasks you added only, last, through `useDelete` as now (decision 2);
   - **Save**, on once something changed, then a toast saying where it went: "Moved to Wed, Nov 25.", "In this week's bank.", "Saved."
3. **A fixed-day task** (`a9`): When offers only On a day, the days of its week from today on, with "Moves this week only; it stays on Tuesdays." No In the bank, no Swap. Not this time drops this one.
4. **A past day** (`a5`, `a6`): the same sheet, read-only but for ticking: "This day has passed. Tick it off if you did it." A closed week's day the same.
5. **A not-open day** (082): its set items open the sheet with When, Not doing it and Delete; no Swap, no tick.
6. **Save sends queued changes, in order:** an `edit` (title, time, due date) when any changed, then a `place` or `toBank` when When changed. Each is replayed on the stored week at once (ADR-010), so the sheet closes and the row shows the change before the server answers. Swap is the existing queued `swap`, with `bankWeek` for a cross-week one. Not this time / Not doing it and Delete stay unqueued (need a connection), as now.
7. **Gone:** `TaskMenu`, `MoveSheet`, and the separate swap and move paths in `Day.tsx`; `BankSheet` stays for Week's "Pull from bank" and becomes the sheet's swap list. `DayPickerSheet` stays for Week's bank chips.

## Not in this

- A one-off goal's steps in this sheet (Step 4 of 5, Later, Order): #113.
- Pulling from the bank onto a day from Week (unchanged).
- Re-plan (#123), first-run and the Add sheet (#116, #117).

## Scope

**In:**

- `src/domain/taskSheet.ts` (new): what the sheet offers for a task, day and week (`offers(task, day, week, today)`: when choices, swap sources, drop wording, delete), and what Save sends (`changesFor(before, after)`). No React.
- `src/domain/replay.ts`: an `edit` change (title, time, due date); `swap` with `bankWeek` (the bank task leaves this week's stored week and lands in next week's).
- `src/api/queue.ts`, `client.ts`, `realPlan.ts`, `mockStore.ts`: `updateTask` queued; the mock's `updateTask` refuses a closed task (409) and its swap crosses weeks for a task added by hand.
- `src/api/openapi.ts` regenerated after API #72.
- `src/components/TaskRow.tsx` (circle and name), `TaskSheet.tsx` (new), `TaskSheet.css`.
- `src/hooks/useDay.ts`, `useWeek.ts`: `edit(task, changes)`; the menu props go.
- `src/screens/Day.tsx`, `Week.tsx` (the bank's rows open the sheet), `Aspiration.tsx` and Keep life running wherever task rows appear.
- Tests: `domain/taskSheet.test.ts`, `domain/replay.test.ts`, `components/TaskSheet.test.tsx`, `screens/Day.test.tsx`, `screens/Week.test.tsx`, `api/queue.test.ts`.
- Docs: this repo's `CLAUDE.md` (the queued writes gain edit), `docs/screens/README.md` (Today's row, the ⋯ menu section replaced by the task sheet), `docs/flows.md` flow 3 and flow 5 where the menu is named, `docs/checks/` (the menu checks become sheet checks), the brief's status line, `specs/README.md`.

**Out:** steps (#113); the API (#72).

## Decisions

1 and 2 settled by Jan, 2026-12-05. 3 to 5 are recommendations, settled when the plan is written.

1. **Settled: Save sends two queued changes, not one** (follows API `task-edit` decision 1). The queue already orders them, and each has its own replay rule and 409s.
2. **Settled: Delete only on tasks you added** (the brief), narrowing spec 038 decision 5, which offered it on generated tasks too. The API keeps allowing it; the sheet doesn't offer it, so a session is ended with Not this time.
3. **Not this time asks once and needs a connection,** as Remove does (082 decision 2). The brief doesn't say; a drop has no undo.
4. **Swap picks at once, without Save,** as the prototype does: choosing from the list is the action, and the sheet closes with "Swapped: Laundry is on Wed, Nov 25."
5. **Offline rename of a task that's since been done:** the API answers 409 and the queue drops it, as for any queued change; the next read shows the done task under its old name. Nothing more.

## As built

- **What the sheet offers is decided in `domain/taskSheet.ts`** (`offers`, `changesFor`, `swapFor`); `TaskSheet.tsx` renders it. Save queues the edit first, then the move.
- **A day in a week that hasn't opened offers a day only**, no In the bank: the API can't bank a task pinned to a week that isn't open.
- **The sheet's circle ticks at once** and closes the sheet; ticking is limited to days that have come (the circle is dashed on a later day, as on the row).
- **A bank task's sheet on Week** has no Swap (it has no day) and no tick (tasks are ticked off on a day).
- **Delete is muted text**, as spec 038 has it, not red as in the screens.
- **The goal link** opens the goal page with Today, the day, or Week as its way back.
- **Not this time and Not doing it** ask once, with "It stays in your history, and nothing counts against you."; `MoveSheet` and `TaskMenu` are gone, and `DayPickerSheet` stays only for "Still matter?" → another day.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
```

## Success criteria

- [ ] On every page that lists tasks, the circle ticks and the name opens the sheet; nothing ticks by tapping a name.
- [ ] Rename, time, day, bank and swap work offline and show at once; drop and delete need a connection and say so when it fails.
- [ ] Fixed-day, past-day and not-open-day tasks offer only what applies.
- [ ] No ⋯ menu remains; tests, lint and build pass; docs and checks updated.
