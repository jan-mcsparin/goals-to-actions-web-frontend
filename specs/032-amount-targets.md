# Spec: Amount targets alongside count targets

Status: built 2026-12-01, decisions 1 to 4 agreed with Jan as recommended, 5 to 8 as assumed. Plan in `tasks/plan.md`. Issue: [#32](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/32). Front end only: the API already takes and sends amount targets (`WeeklyTargetInput.kind`, `amount`, `unit`, `sessions`), takes a value with a check-off (`CheckOff.valueLogged`), and counts an amount goal's `progress` / `weekProgress` as the values logged out of the amount ([`api/specs/goals-targets.md`](../../api/specs/goals-targets.md), [`api/specs/tasks-week.md`](../../api/specs/tasks-week.md)).

## Objective

A weekly target is either a **count** ("3 lifting sessions") or an **amount over a number of sessions** ("25 miles over 4 sessions"). A count is met by tasks done; an amount by the values logged on them. Today the app only makes count targets, has nowhere to log a value, and reads every target as sessions, so an amount target set through the API would read wrongly everywhere.

References: [`flows.md`](../../docs/flows.md) flow 2 step 7 and flow 5 steps 3 and 4; [`data-model.md`](../../docs/data-model.md) `weekly_targets` and `tasks` (Value logged); [`product-rules.md`](../../docs/product-rules.md) "Tone and prompts"; ADR-008, ADR-010; settled decision 16 in [`specs/README.md`](README.md) ("The week bar counts sessions only"), which this extends.

### What exists afterwards

1. **Choosing the kind.** The Goal form's weekly target (building goals) and the Weekly target sheet on a goal's page start with **Count · Amount** (count first, as now; decision 5). Count keeps today's two fields: how many and the unit. Amount asks for **Total** (25), **Unit** (miles) and **Sessions** (4). The target stays optional on the form; the sheet's "A week, starting this week." note stays.
2. **Saving** sends `{ kind: 'amount', amount, unit, sessions }` (or `{ kind: 'count', sessions, amount: null, unit }`) through `createGoal` / `setWeeklyTarget` as now. The API places that many session tasks in the week, replaces a second change in the same week, and leaves earlier weeks with the target they had. The phone works none of that out (ADR-008); the mock imitates it.
3. **Logging a value** (decision 1). Ticking a task stays one tap, at once, offline too. A done task whose goal has an amount target this week (the week read's `goals`), session or added by hand, shows a quiet **Add miles** under its title. Tapping it opens a small sheet titled with the task: one number field ("Miles"), **Cancel** / **Save**. Saving queues a second `checkOff` for the task with its own `completedAt` and `completedOn` and the value; the API replaces the value on a done task. Once logged, the row reads "5 miles" in its place, and tapping that opens the sheet to change it. Clearing the field and saving sends the check-off with no value. Unchecking clears the value, as the API does. Skipping is doing nothing: no prompt, no reminder.
4. **Where rows show it:** Today and any opened day (a late tick on a past day included), since those are where tasks are ticked. A one-off goal's steps never have amount targets. The bank holds no done tasks.
5. **Today** (decision 2) shows only the logged value on the row. No weekly pacing line is added to Today for any goal.
6. **Week's progress** for an amount goal reads the API's `progress` with the unit: "14 of 25 miles", and its bar fills by the same numbers. The pacing line (decision 6): "Done for the week" once the total is reached; otherwise days left, then "on pace" or "N more to plan", counted in sessions: the goal's sessions, less its tasks done this week and those planned ahead. Count goals read as now.
7. **The goal's page** (decision 4) words the target by kind, "3 lifting sessions" or "25 miles over 4 sessions" (decision 7), and adds one line under it from `GoalPage.weekProgress`: "This week: 2 of 3 lifting sessions" or "This week: 14 of 25 miles". No line when `weekProgress` is null (no target this week, or the goal isn't active).
8. **The This week bars** (decision 3). On the Aspirations tab and an aspiration's page, the bar still adds up sessions across goals. A count goal counts as now: done, capped at its target. An amount goal counts its sessions times the share logged, rounded down and capped at its sessions: 14 of 25 miles over 4 sessions counts 2 of 4. An aspiration page's goal card reads "This week: 14 of 25 miles" for an amount goal, and "From next week: 25 miles over 4 sessions" for one waiting on next week.
9. **Numbers** read as typed, without trailing zeros: "12.5 miles", "14 of 25 miles". The total and value take decimals (decision 8).
10. **Mock:** `setWeeklyTarget` and `createGoal` keep the kind and amount; a check-off keeps its value, and a second check-off on a done task replaces it; an amount goal's week `progress`, listed `weekProgress` and the goal page's `weekProgress` are the values logged out of the amount. The goal page's `weekProgress`, null for every goal today, is filled for both kinds. `goal-endurance` ("Have endurance") gets an amount target from this week, 10 miles over 2 sessions, keeping its earlier count row, so the click-through shows both and an earlier week keeps its count.

## Scope

**In:**

- `src/domain/goalDetail.ts`: `TargetDraft` gains `kind` and `amount`; `parsedTarget` checks either kind; `targetSection` words both; the week line.
- `src/domain/add.ts`: the Goal form's target draft and its check.
- `src/domain/targets.ts` (new, small): wording a target and an amount ("25 miles over 4 sessions", "14 of 25 miles"), the number format, and an amount goal's share in sessions for the bars. Shared by the goal page, Week and the aspiration screens.
- `src/domain/week.ts`: amount progress and pacing.
- `src/domain/aspirations.ts`, `src/domain/aspiration.ts`: the bar and the goal card's week line.
- `src/domain/today.ts` (or `tasks.ts`): which done rows can log a value, and the row's line.
- `src/hooks/useDay.ts`: `logValue(taskId, value)` through the queue.
- `src/components/GoalForm.tsx`, `src/components/TargetSheet.tsx`: Count · Amount and the amount's fields.
- `src/components/ValueSheet.tsx` (new): the one-field sheet.
- `src/screens/Day.tsx`, `src/screens/GoalDetail.tsx`, Week's and the aspiration screens' rendering, and their CSS.
- `src/api/client.ts`, `src/api/mockData.ts`: the mock as above.
- Docs: `../docs/screens/README.md` (take "amount targets" off "Not yet on screen"; the Goal form, Goal detail, Week, Today and the This week bar bullets), decision 16 in `specs/README.md`, this spec's row in its index.

**Out:**

- Any API change. `npm run api:types` isn't needed; the types are already generated.
- Weekly pacing on Today for any goal.
- A value on tasks whose goal has no amount target, or on recurring items (a value doesn't feed a metric; data model "metrics").
- Scaling an amount target for a short first week (the API doesn't yet).
- Showing a change to the total before the fresh read. Replay already applies the value to the task, so the row shows it at once; Week's total and the bars, which are the API's `progress`, follow the next read, as a count goal's do today.

## Decisions

Agreed with Jan, 2026-12-01, as recommended:

1. **Tick first, value after.** The tick stays one tap; an optional **Add miles** on the done row opens a one-field sheet and queues a second check-off with the value. A sheet on every tick would slow the many-times-a-day path for a number that's optional.
2. **Today shows the logged value on the row only.** The week's total lives on Week and the goal page; Today gets no new pacing for any goal.
3. **The This week bar counts an amount goal's share in sessions**, rounded down and capped: it follows what the target measures, and the bar stays one unit across goals.
4. **The goal page gets a This week line for both kinds**, from the `weekProgress` the API already sends.

Assumed (say so if wrong):

5. **Count · Amount is a two-option choice** (radio buttons styled as a segmented row), count selected by default. Switching keeps what's typed in the shared fields (unit, sessions).
6. **"More to plan" for an amount goal counts sessions**, since sessions are what get placed; the total decides only "Done for the week".
7. **An amount target reads "over 4 sessions".** The target has one unit, the amount's, so there's no word for the sessions ("runs" in the docs' example isn't stored).
8. **Limits:** total above 0 and at most 1,000,000, decimals allowed; sessions a whole number from 1 to 14; unit required, at most 100 characters; a logged value from 0 to 1,000,000, decimals allowed. These are the API's.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use   # Node 24 from .nvmrc; Node 22 skips the jsdom tests
npm test
npm run lint
npm run build
```

## Code style

As 036: wording in `domain/`, saves in hooks, components only render.

```ts
// "25 miles over 4 sessions", or "3 lifting sessions".
export function targetLine({ kind, sessions, amount, unit }: WeeklyTarget): string {
  return kind === 'amount' ? `${number(amount!)} ${unit} over ${sessions} sessions` : `${sessions} ${unit}`
}

// An amount goal's part of the This week bar: its sessions times the share logged, rounded down.
export function sessionsWorth({ done, of }: WeekProgress, sessions: number): number {
  return Math.min(sessions, Math.floor((done / of) * sessions))
}
```

## Testing

- `domain/targets.test.ts`: both wordings; number format (12.5, 25, no "25.0"); `sessionsWorth` (14 of 25 over 4 is 2; over the total caps; zero).
- `domain/goalDetail.test.ts` and `domain/add.test.ts`: `parsedTarget` for each kind and its limits; the target line and the week line for each kind; none when `weekProgress` is null.
- `domain/week.test.ts`: amount progress and each pacing case (done by total with sessions left; on pace; more to plan in sessions).
- `domain/aspirations.test.ts`, `domain/aspiration.test.ts`: a bar mixing a count and an amount goal; the card's lines for each kind and for next week.
- `hooks/useDay.test.tsx`: logging a value queues a `checkOff` with the task's own times and the value; clearing sends none; replay shows it at once.
- `components/TargetSheet` and the Goal form, through their screen tests: the choice, the amount's fields, Save disabled until valid, what's sent for each kind.
- `screens/Day.test.tsx`: Add miles only on a done amount task; the sheet; the row reads "5 miles" after; unchecking clears it.
- `screens/GoalDetail.test.tsx`: the amount target line and the week line.
- `api/client.test.ts`: the mock keeps kind and amount, replaces a value on a second check-off, and counts amount progress.
- Then a Sonnet agent checks at 390 px against the local API, on a goal named "Verification: amount" (25 miles over 4 sessions), deleted afterwards: set the target, tick a session, log a value, see Week, the goal page and the This week bar follow, change the target back to a count.

## Boundaries

- **Always:** `nvm use` first; tests, lint and build before saying it's done; take progress from the API; docs in the same PR.
- **Ask first:** any API change; a value on anything but an amount goal's done tasks; any new prompt.
- **Never:** asking for a value unprompted or reminding about one; "behind", "missed" or "only" wording; working out progress on the phone that the API sends.

## Success criteria

- [ ] The Goal form and the target sheet offer Count · Amount; an amount asks for total, unit and sessions, and saves as `kind: 'amount'`.
- [ ] An amount target gets that many session tasks in the week (the API's; the mock does the same).
- [ ] A done task under an amount goal can log a value, offline too, shown at once on its row; skipping it asks nothing.
- [ ] Week and the goal page read the total logged ("14 of 25 miles"); Today shows the value on the row.
- [ ] The This week bars on the Aspirations tab and an aspiration's page count an amount goal as its share in sessions.
- [ ] A second change in the same week replaces the first; an earlier week keeps its target (the API's; the mock's `goal-endurance` shows it).
- [ ] Mock, tests and `../docs/screens/README.md` updated; tests, lint and build pass.

## Open questions

None beyond assumptions 5 to 8.

## As built

- **`domain/targets.ts`** holds the shared wording and numbers: `targetLine` ("25 miles over 4 sessions", "over 1 session"), `progressLine` ("14 of 25 miles"), `formatNumber` (two places at most, no trailing zeros), `sessionsWorth`, `parsedDecimal` / `parsedValue`, `unitLabel` ("Miles"), and `MOST_AMOUNT`.
- **The draft:** `TargetDraft` is `{ kind, sessions, amount, unit }`; `parsedTarget` checks either kind, and a unit of at most 100 characters. **`TargetFields`** (new) renders Count · Amount as two native radios in the segmented row the task form's When uses, then How many and Unit, or Total, Unit and Sessions. The target sheet and the Goal form share it; on the form it sits in a fieldset named "Weekly target (optional)", laid out as a column like the form (`.target-fieldset`). The count's first field, labelled "Amount" before, is now "How many".
- **The goal page:** the target line by kind, and "This week: …" under it from `GoalPage.weekProgress`. While the latest target waits for next week, the line goes without a unit ("This week: 2 of 3"), since this week's target may be another. Saving a target shows it at once (`withTarget`): this week's progress follows a target of the same kind, against its new total; a change of kind leaves the line out and `useGoal` reads the goal again once the save is in, since the API counts the week afresh (found in the check: "6.5 of 25 runs" until a reload).
- **Logging a value:** `dayOf` gives the day `amountUnits` from the week's `goals`; a done row under one of them carries `value` (`unit`, `logged`, `label`). The value button sits at the right of the row, where an open task's ⋯ menu is, rather than under the title, since the whole row is the checkbox. **`ValueSheet`** (new) has one decimal field, 0 to 1,000,000, empty for none. `useDay.logValue(taskId, value)` queues a `checkOff` with the task's own `completedAt` and `completedOn`; replay's `checkedOff` already writes `valueLogged`. On every day a task can be ticked, a past one included.
- **Week:** `ProgressRow.count` is the line shown ("1 of 3", "14 of 25 miles"). An amount goal's pacing is done by the total, otherwise sessions to plan: the target's sessions less those done and planned ahead.
- **The bars:** `weekCount` counts an amount goal with `sessionsWorth`. The aspiration card's week line uses `progressLine` for both kinds, so a count goal reads the week's `progress.of` (as Week does) rather than the target's sessions; they differ only in a short first week.
- **Mock:** `progress` and `weekProgress` (goal page and list) by kind, filled for every active building goal with a target this week; an amount target's limits as the API's; `goal-endurance` gets 10 miles over 2 sessions from this week, and Monday's run 3.1 miles. The seed moved to after the screens read amounts (task 6b), so each commit stays green.

## Checked

2026-12-01, at 390 × 844 on the real API, on goals named "Verification: …" and "Verification amount", deleted afterwards. Tests (73 files, 1,568 then 1,570 tests), lint and build passed.

- **The Goal form:** Count first with How many and Unit; Amount shows Total, Unit and Sessions. 25 / miles / 4 saved, and the goal page read "25 miles over 4 sessions" and "This week: 0 of 25 miles". Edit opened with Amount and 25 / miles / 4. The first check found the Amount fields running inline inside the form's fieldset; fixed (`.target-fieldset`) and checked again: each label above its full-width input.
- **Week:** "0 of 25 miles", "6 days left · on pace". The API had spread the 4 sessions across Wed to Sat.
- **Logging:** ticked on Today, "Add miles to …" opened a sheet titled with the task, one "Miles" field; "abc" kept Save disabled; 6.5 read "6.5 miles" and stayed so after a reload. Week then read "6.5 of 25 miles", and the goal page "This week: 6.5 of 25 miles". Emptying the field and saving brought back "Add miles". Unticking took the button away.
- **Switching kind:** the first check showed "This week: 6.5 of 25 runs" after switching to a count of 3 runs, until a reload. Fixed (decision in As built) and checked again: the line went from "6.5 of 25 miles" to absent to "This week: 1 of 3 runs" within 50 ms, never miles against runs.
- No sideways scroll on Today, Week, the goal page, the form or the sheets; the value button sits at the right of the row without crowding the title. No console errors from the app.
