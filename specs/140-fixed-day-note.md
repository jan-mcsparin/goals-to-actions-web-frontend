# Spec: The fixed-day note names the item's real day

Status: built 2026-12-09 (what changed while building is under As built). Approved the same day, decisions 1 and 2 as recommended; plan in `../../api/tasks/plan.md`, one plan for both repos. Issue: [#140](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/140). Needs API [#93](https://github.com/jan-mcsparin/goals-to-actions-api/issues/93), the API's `Task.fixedSchedule` ([`api/specs/fixed-schedule.md`](../../api/specs/fixed-schedule.md)).

## Objective

A fixed-day task's sheet says "Moves this week only; it stays on <weekday>s.", working the weekday out from the day the task is on. For a monthly item (rent on the 1st, or the last day), or a weekly one whose day had passed when its task went on today, that names the wrong day. The note should name the item's own days, read from the task.

References: spec 112 (the task sheet), API #75 / front end #121 (several weekdays, the last day); [`docs/screens/README.md`](../../docs/screens/README.md) (the task sheet).

## What exists afterwards

1. **`fixedDayNote(task)`** in `domain/taskSheet.ts` reads `task.fixedSchedule`:
   - weekly, one day: "Moves this week only; it stays on Thursdays."
   - weekly, several days: "Moves this week only; it stays on Mondays and Thursdays." ("Mondays, Wednesdays and Fridays", the way `repeatText` lists them)
   - weekly, all seven: "Moves this week only; it stays every day." (decision 2)
   - monthly: "Moves this week only; it stays on the 1st." and, for the 31st, "Moves this week only; it stays on the last day."
   - no `fixedSchedule`, as in a week kept on the phone from before the API change: "Moves this week only; it stays on its usual day."
2. **The note names the days after a move too** (decision 1). Moving a task within its week doesn't change its item, so "its usual day" only remains as the fallback above. The guess from `plannedDay` goes.
3. **The wording helpers** come from `domain/recurring.ts`: the plural weekday names and the ordinal live beside `repeatText`, which already lists weekdays and says "the last day" for the 31st. No second copy.
4. **The mock client** (`api/client.ts`) fills `fixedSchedule` on its fixed-day tasks from their item, so the click-through shows the note.
5. **Types** come from the regenerated `openapi.ts`; nothing is hand-written.

## Not in this

- Any other change to the task sheet, or to where a fixed-day task can go.

## Decisions

1. **Name the days after a move** (recommended). The note said "its usual day" once a task moved only because the day was unknown. With the item's days on the task, naming them is clearer and drops a branch. The alternative is to keep "its usual day" after a move, as the issue's criteria say.
2. **Every day reads "it stays every day"** (recommended). "it stays on every days" doesn't work, and the readback already says "Every day".

## Commands, structure, style, boundaries

As in [`README.md`](README.md), "Shared conventions": `nvm use`, `npm test`, `npm run lint`, `npx tsc -b`, `npm run build`. No new dependency.

## Testing

- `domain/taskSheet.test.ts`: each line above (one weekday, two, three, seven, the 1st, the 31st, missing), and the same line after the task was moved by hand.
- `domain/recurring.test.ts`: the plural names and the ordinal, if they become exported helpers.
- A sheet test (Week or Today) that opens a monthly item's task and finds "it stays on the 1st".

## Docs, in the same work (parent repo)

- `docs/screens/README.md`, the task sheet: the note's examples, monthly included.
- `docs/checks/04-recurring.md`: REC-14 expects the item's day; a new check opens a monthly item's task ("it stays on the last day" for one on the last day).

## Success criteria

- A monthly item's task sheet names its date, or the last day; a weekly one names its weekdays, whatever day the task is on.
- Tests, lint, tsc and build pass; the checks above pass in the browser on the real API.

## As built

- The wording lives in `fixedDaysText(schedule)` in `domain/recurring.ts` ("on Mondays and Thursdays", "every day", "on the 1st", "on the last day"), next to `repeatText` and sharing its list and ordinal. `fixedDayNote` adds "Moves this week only; it stays …".
- No separate `recurring.test.ts` cases: `taskSheet.test.ts` covers every branch through the note.
- The mock's `fixedDay` now comes from its `fixedSchedule` (`fixedScheduleOf` in `api/client.ts`), so the two can't disagree.
