# Implementation Plan: Amount targets alongside count targets (#32)

Spec: [`../specs/032-amount-targets.md`](../specs/032-amount-targets.md). Issue: [#32](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/32). Tasks: [`todo.md`](todo.md). (Plans for earlier specs are in git history.)

## Overview

A weekly target is a count or an amount over a number of sessions. The Goal form and target sheet choose the kind; a done task under an amount goal can log a value afterwards (a second queued check-off); Week, the goal page and the This week bars read amounts. Front end only, no type regeneration. One PR, branch `amount-targets`, closes #32; the screens doc in a parent-repo PR, branch `amount-targets-docs`.

## Architecture decisions

- **`domain/targets.ts`** (new) holds the wording shared by four screens: `targetLine` ("25 miles over 4 sessions" / "3 lifting sessions"), `amountLine` ("14 of 25 miles"), `formatNumber` (no trailing zeros), and `sessionsWorth` (an amount goal's share of the This week bar).
- **The mock first.** Its week `progress`, the goal page's `weekProgress` (null for every goal today, filled for both kinds) and a value replaced by a second check-off are what every later task's screen tests read. `goal-endurance` gets a second target row from this week: 10 miles over 2 sessions.
- **Logging a value** is `useDay.logValue(taskId, value | null)`: a `checkOff` through the queue with the task's own `completedAt` / `completedOn` and the value. Replay's `checkedOff` already writes `valueLogged`, so the row shows it at once. No new queue kind.
- **Which rows can log:** `dayOf` gains `amountUnits` (goal id → unit, from the week's `goals` with an amount target); `rowFor` adds `value: { unit, logged }` on a done task whose goal is in it. `TaskRow` renders a sibling button under the row ("Add miles" or "5 miles"), since the row itself is the checkbox.
- **`ValueSheet`** (new): one decimal field (`inputMode="decimal"`), labelled with the unit, Cancel / Save; empty saves no value.
- **`TargetDraft`** becomes `{ kind, sessions, amount, unit }`; `parsedTarget` checks either kind. `TargetSheet` and `GoalForm` render Count · Amount as two radio buttons in a segmented row.

## Tasks

1. **The mock reads amounts.** Mock `progress` by kind, `weekProgress` on the goal page and the list for both kinds, an amount target's limits, a second check-off replacing the value. Tests: `client.test.ts`, setting an amount target themselves. (S–M)
2. **Target wording and the goal page.** `domain/targets.ts`; `targetSection` by kind and the This week line; render in `GoalDetail.tsx`. Tests: `targets.test.ts`, `goalDetail.test.ts`, `GoalDetail.test.tsx`. (M)
3. **Choosing count or amount.** `TargetDraft`, `parsedTarget`, `targetDraft`, `add.ts`; `TargetSheet`, `GoalForm`. Tests: `goalDetail.test.ts`, `add.test.ts`, `GoalDetail.test.tsx` (sheet), `AddSheet.test.tsx` (form). (M)
4. **Logging a value.** `dayOf` / `rowFor`, `useDay.logValue`, `ValueSheet`, `TaskRow`, `Day.tsx`. Tests: `today.test.ts`, `useDay.test.tsx`, `Day.test.tsx`. (M–L, ~6 files with tests)
5. **Week reads amounts.** `weekProgress` and the pacing line for an amount goal. Tests: `week.test.ts`, `Week.test.tsx`. (S)
6. **The This week bars.** `weekCount` with `sessionsWorth`; the aspiration card's lines for an amount goal. Tests: `aspirations.test.ts`, `aspiration.test.ts`. (S)
6b. **The endurance seed.** `goal-endurance` gets 10 miles over 2 sessions from this week, and Monday's run 3.1 miles; update the screen tests it moves (Week, Aspirations, Aspiration). Moved here from task 1 so each commit stays green: those screens read amounts only after 5 and 6. (S)
7. **Docs.** `../docs/screens/README.md` (parent PR), decision 16 and the index in `specs/README.md`, the spec's status and As built, `CLAUDE.md` only if a rule changes. (S)
8. **The check.** A Sonnet agent at 390 px against the local API on "Verification: amount" (25 miles over 4 sessions): set the target, tick a session, log a value, see Week, the goal page and the bar follow; change it back to a count; delete it. Findings in the spec's Checked section. (S)

Checkpoints after 3 and 6: `npm test`, `npm run lint`, `npm run build` (through a Sonnet agent, per the usual practice).

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The endurance seed moves Week, Aspirations and aspiration-page tests that count its runs | Med | Task 6b, after the screens read amounts, updates them to the new reading and nothing else |
| A second `checkOff` on a done task: does the stored week's replay or the server treat it differently? | Med | Replay's `checkedOff` overwrites; the API's `check_off` on a done task only sets the fields again. Task 4 tests the replay; task 8 checks it live |
| Floating sums ("14.000000001 of 25") | Low | `formatNumber` rounds to two places and drops trailing zeros |
| A value button beside a row that is itself a button: tap targets and focus | Low | A sibling button, as `TaskMenu` is; checked at 390 px in task 8 |

## Open questions

None: the spec's assumptions 5 to 8 stand unless Jan says otherwise.
