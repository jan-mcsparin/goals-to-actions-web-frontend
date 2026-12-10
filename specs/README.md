# Specs

A spec is numbered like its issue. This file is the index and the map for the screens still to build.

**When to write one.** Write a spec when it would help:

1. **Decisions to make:** about how it's built, or several product questions that hang together. A question or two is settled in an issue comment. Product answers go in `../docs/` either way.
2. **Large scope:** more than one PR, or both repos.
3. **It changes something existing code relies on:** the API contract, stored data, the offline queue, sign-in. The spec lists what must keep working. A choice that's costly to reverse also gets an ADR (`../docs/adr/README.md`): the ADR says why, the spec says how.

Otherwise the issue's acceptance criteria are the spec. A spec can still be written when it helps the building, but it's temporary: it isn't listed here, and it's deleted in the PR that finishes the work, once anything worth keeping is in `../docs/`, this repo's `CLAUDE.md` or the issue.

Each spec is planned (`tasks/plan.md`, `tasks/todo.md`) just before it's built, not before. A spec stays a draft until then: it's approved, and its open questions settled, when its plan is written.

## Done

| Spec | Issue |
|---|---|
| [001 Mock data and API client](001-mock-api-client.md) | #1 |
| [002 Today screen](002-today-screen.md) | #2 |
| [003 Week screen](003-week-screen.md) | #3 |
| [004 Aspirations tab](004-aspirations-tab.md) | #4 |
| [013 Aspiration page](013-aspiration-page.md) | #13 |
| [005 Goal detail](005-goal-detail.md) | #5 |
| [006 Add sheet](006-add-sheet.md) | #6 |
| [007 Settings screen](007-settings-screen.md) | #7 |
| [040 API client foundation](040-api-client-foundation.md) | #40 |
| [041 Setup screens on the API](041-setup-screens-on-api.md) | #41 |
| [042 Today, Week and the bank on the API](042-plan-screens-on-api.md) | #42 |

## Remaining (drafted 2026-11-10)

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `install-instant-open` | [008](008-install-instant-open.md) | #8 | Installs on iPhone, opens offline, comes back where it was | all of the above |

Build order: `aspirations-tab` → `aspiration-page` → `goal-detail` → `add-sheet` → `settings-screen` (done) → `install-instant-open`.

The order follows the model: tab → aspiration → goal. `settings-screen` only needs the tab, so it can move earlier if wanted. `install-instant-open` goes last because it checks that every screen is remembered and works offline.

`aspirations-tab` was `goals-screen` until the app became aspirations first (Nov 10); nothing had been built under the old name.

## Switching to the API (drafted 2026-11-13)

The API is built in twelve slices ([its map](../../api/specs/README.md)). After every slice that adds endpoints, the types here are regenerated and the mock is made to compile against them; the app keeps running on mock data. Screens switch to the real API at four points. Reshaping the mock to the new data model is #30 to #39.

| Module id | Spec | Issue | Responsibility | Comes after API slice |
|---|---|---|---|---|
| `api-client-foundation` | [040](040-api-client-foundation.md) | #40 | Generated types, the mock/real switch, the Aspirations tab on real data (done) | `aspirations` |
| `setup-screens-on-api` | [041](041-setup-screens-on-api.md) | #41 | Aspirations, aspiration and goal screens, and the Add sheet's goal form, on real data (done) | `milestones-check-ins` |
| `plan-screens-on-api` | [042](042-plan-screens-on-api.md) | #42 | Today, Week and the bank; planning rules leave `domain/` (ADR-008) (done) | `planner` |
| `api-by-default` | 043a–d (below) | #43 | Settings, the stored plan, the offline queue; real becomes the default | `settings-sync` |

`install-instant-open` (#8) still goes last, after #43.

### #43 in four parts (drafted 2026-11-20)

#43 bundles four pieces that ship and are checked on their own, so it has four specs and four PRs, each "Part of #43"; #43 closes with the last (settled with Jan, 2026-11-20, with each spec's questions).

| Module id | Spec | Responsibility | Depends on |
|---|---|---|---|
| `real-by-default` | [043a](043a-real-by-default.md) | Real is the default, Settings on the API, each list read once | — |
| `stored-week-and-queue` | [043b](043b-stored-week-and-queue.md) | The week stored on the phone, the queue replayed over it and sent in order (ADR-010) | `real-by-default` |
| `other-screens-offline` | [043c](043c-other-screens-offline.md) | Every other screen opens from its last response; a failed load never empties a screen | `real-by-default`, `stored-week-and-queue` (its storage) |
| `sign-in-around-the-queue` | [043d](043d-sign-in-around-the-queue.md) | The session-ended sheet and banner, sign-out that sends first and clears (ADR-012) | `stored-week-and-queue`, `other-screens-offline` |

Build order: 043a → 043b → 043c → 043d. #43's quitting-goal and delete criteria move to #37 and #38, which build those screens. Its phone checks go with #8.

### After #43 (drafted 2026-11-20)

What the earlier steps left of #17, #37 and #38, and #76, which 038 needs. Each is a draft until its plan is written.

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `every-failed-save` | [017](017-every-failed-save.md) | #17 | Every failed save shows its message; the screen ends on the server's record (done) | 043c |
| `quitting-goal-daily-answer` | [037](037-quitting-goal-daily-answer.md) | #37 | A quitting goal's daily answer and urge rating, on Today and its page, queued offline (done) | 043b |
| `edit-recurring-item` | [076](076-edit-recurring-item.md) | #76 | Open a recurring item to edit its name, repeat and aspiration; pause and resume it (done) | 017; API #49 (an edit moves this week's work) |
| `delete-mistakes` | [038](038-delete-mistakes.md) | #38 | Delete on tasks, milestones, goals, aspirations and recurring items (done) | `edit-recurring-item` (its sheet holds the item's Delete) |

Order: 017 (small, and it changes the save hooks the others build on) → 037 → 076 → 038.

### Scheduling and other weeks (drafted 2026-11-23)

From the [brief](../../docs/briefs/scheduling-and-other-weeks.md), after step 5 and before infra. Each needs an API piece first ([its map](../../api/specs/README.md), modules 13 to 15).

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `on-a-day` | [079](079-on-a-day.md) | #79 | The Add sheet's When: On today · In the bank · On a day (done) | API #50 |
| `any-week` | [080](080-any-week.md) | #80 | Week's ‹ › arrows, any week, counts line and bars (done) | API #51 |
| `move-and-remove` | [082](082-move-and-remove.md) | #82 | A set item (added by hand, on a day) moved to any day or removed; a fixed-day task moved within its week; an opened day of a later week (done) | API #50, #51; an API change to `place` |
| `late-check-offs` | [081](081-late-check-offs.md) | #81 | A past day: the note, how each unfinished task ended, ticking off late for that day (done) | API #51 |
| `coming-up` | [083](083-coming-up.md) | #83 | The Coming up page, linked from Week and Today; Today's Coming up line (done) | API #52 |

Order: 079 → 080 and 082 → 081 → 083.

### A one-off goal's steps (drafted 2026-11-30)

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `one-off-steps` | [031](031-one-off-steps.md) | #31 | A one-off goal's page lists its steps (its tasks): ticked there or on Today, added with an optional due date, a waiting one put on a day (done) | #30; API #60 |

### This one slipped (drafted 2026-11-30)

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `slipped-deadline` | [036](036-slipped-deadline.md) | #36 | An active goal past its deadline asks first on its page: push it back to a day from today on, or end it for now (done) | API's `Goal.slipped` and goal edit |

### Amount targets (drafted 2026-12-01)

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `amount-targets` | [032](032-amount-targets.md) | #32 | Count or amount targets; a value logged on a done task; amount progress on Week, the goal page and the This week bars (done) | API's amount targets and `valueLogged` (built) |

### Design review round 1 (drafted 2026-12-04)

From the [brief](../../docs/briefs/design-review-round-1.md). The rest of its issues (#114, #116, #117, #119 to #122) are small enough that their acceptance criteria are the spec (#120 and #122 built 2026-12-08); re-plan (#123) has spec 123. Each needs its API piece first ([its map](../../api/specs/README.md), modules 18 to 21).

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `task-sheet` | [112](112-task-sheet.md) | #112 | Circle ticks, name opens one task sheet: rename, time, day or bank, swap (across weeks too), Not this time, Delete; the ⋯ menu goes (done) | API #72 |
| `one-off-steps` | [113](113-one-off-steps.md) | #113 | A one-off goal's steps as task rows; the task sheet with Step 4 of 5, Later and Order; Add step stays open | API #72, spec 112 |
| `milestone-sheet` | 115 (deleted; in git history) | #115 | Any milestone opens its sheet: line, date, Order for undated upcoming ones, Delete, Check in on Next; + Add milestone uses it (done) | API #73 |
| `plan-next-week` | [118](118-plan-next-week.md) | #118 | Plan next week from Week on any day, Wrap up as its own link, the planning-time setting (built) | API #76, #74 |
| `replan` | [123](123-replan.md) | #123 | Re-plan the rest of this week, or next week, from a quiet link on Week; a sheet, a toast with undo (built) | API #77 |
| `fixed-day-note` | [140](140-fixed-day-note.md) | #140 | A fixed-day task's sheet names its item's days: "it stays on the 1st", "on the last day", "on Mondays and Thursdays" (built) | API #93 |

Order: 112 (after API #70 and #72) → 113 and the other goal-page issues → 118 → 123 (after API #77).

### End-to-end tests (drafted 2026-12-09)

From [ADR-015](../../docs/adr/0015-scripted-end-to-end-checks.md).

| Module id | Spec | Issue | Responsibility | Depends on |
|---|---|---|---|---|
| `e2e-harness` | [152](152-e2e-harness.md) | #152 | Playwright in WebKit at iPhone size against the real API on any date: `npm run e2e`, fixtures, the first ~25 checks scripted | API #97 |

## Decisions shared by these specs

Settled with Jan on 2026-11-10:

1. **The app is aspirations first:** Aspirations tab → an aspiration → a goal → its milestones. The tab replaces the Goals screen of the Nov 2 sketch. See `../../docs/screens/README.md` and `aspirations.png`.
2. **Tab bar:** Today | Week | + | Aspirations. The + opens the Add sheet over whatever screen is open; it isn't a screen.
3. **Settings is a gear** in the Aspirations header. Settings counts as Aspirations in the tab bar and goes back there.
4. **Aspirations are managed in the click-through:** add, edit the name and why, move up and down, retire and bring back. A new one goes last in priority. (Review was dropped while building #13.)
5. **A one-off goal's steps are its tasks**, and they're called steps everywhere ("Step 3 of 6", never "Stage"). Checking one off, on Today or on the goal's page, finishes the step; a one-off goal has no milestones or check-ins (spec 031, replacing the Nov 10 decision that steps were milestones).
6. **The final milestone is the goal itself.** The timeline's last row is the goal's measurable line, and it counts in "1 of 6". Reaching it is reaching the goal. It isn't a separate milestone record. A goal with no milestones of its own reads "0 of 1".
7. **Goal detail works fully, mocked:** Pause, End and milestone check-in all change data. (Goal Review was dropped while planning #5, as it was for aspirations.)
8. **Goal detail's timeline is vertical**, and condenses past four milestones (spec 005, `goal-detail-timeline.png`).
9. **Adding a goal is a short form.** Milestones and steps are added afterwards on Goal detail. Quitting goals can be created; their daily log comes later.
10. **Past goals are collapsed:** on each aspiration's page, and under Other goals on the tab for goals with no aspiration.
11. **A new task can go straight onto today.** That's the default when the sheet is opened from the Today tab; from anywhere else the bank is.
12. **A new building goal gets this week's bank tasks from the mock**, so the loop from goal to Today can be clicked through.
13. **#8 waits until every screen is built**, and hosting is chosen then. What's already in place (manifest, service worker, remembered screen) stays.
14. **Pausing sets this week's tasks aside**, whether one goal is paused or an aspiration is retired with "Pause them". Tasks placed by hand go too. Recurring items paused by retiring stay off for now.
15. **Keep life running is the special case beside the aspirations:** what has to happen but rolls up to no goal or aspiration (laundry, the trash, a library book, the insurance). It has a row on the Aspirations tab and a page of its own.
16. **The week bar counts sessions only.** An amount goal counts its sessions times the share logged, rounded down and capped (spec 032).
17. **Recurring items can repeat "N times a week".** A time of day on a recurring item comes later.

Assumed (say so if wrong):

18. **Navigation stays behind `useNavigation()`.** The `Screen` union grows by `{ screen: 'aspirations' }`, `{ screen: 'aspiration'; aspirationId }`, `{ screen: 'upkeep' }`, `{ screen: 'goal'; goalId; from }` and `{ screen: 'settings' }`, each remembered like the others. `from` is what lets back from a goal return to the tab or to an aspiration. Still no router.
19. **Each spec adds its own `api/` functions, mock data and types.** #2's tests stay as they are; #3's change only where spec 004's new mock goal adds a row.
20. **Nothing here builds the planner.** No week is redrafted and nothing is placed on a day for the person. The one stand-in is decision 12.
21. **Next week is a view on Week** (#46, settled 2026-11-19): from 6 p.m. on Sunday a "This week | Next week" toggle appears, remembered across reloads and gone again once next week has become the current one. Its days open like any day, but nothing in a week that hasn't started can be checked off. **Wrap up this week** sits on Next week and opens a sheet listing what carries over and what ends, from each task's `atClose`; confirming has no undo. Changed by #118 (API #76): next week opens when the person plans it, on any day, or at their chosen time, not at 6 p.m. on Sunday; spec 118 says how Week shows it: **Plan next week ›** on this week's header, then **Next week ›**; Wrap up is a link at the bottom of this week once next week is planned, and a mid-week wrap-up starts the new week on that day (built 2026-12-07).
22. **"Still matter?" is a card at the top of Today** (#35, settled 2026-11-19), one per marked task, with Keep, Reschedule and Drop. **Not now** waves it off for the day without answering, and it comes back tomorrow. It never shows how long a task has waited.
23. **The mock imitates the server's answers and nothing more** (ADR-008): `atClose`, `stillMatters` and what wrap-up does are mock rules standing in for the API's, so tests and the click-through (`npm run dev:mock`) keep working. Real is the default since 043a, and the mock stays whole (settled in 043a, replacing 042's "shrinks to what tests need"). Today on mock data after a Sunday-evening wrap-up shows the new current week's days as not yet checkable until the device's date reaches them.

## Shared conventions

Same as 001–003: React 19, TypeScript, Vite, Vitest, oxlint; no new dependencies without asking; no semicolons, single quotes, 2-space indent, `.ts`/`.tsx` imports, named exports; logic in `domain/` and `hooks/`, components render; sheets use the native `<dialog>` pattern (`components/sheet.css`, `useModalDialog`); screen headers are pinned (`screen-top`).

```bash
nvm use                 # Node 24
npm test
npm run lint
npm run build
npm run dev -- --host   # check on the phone
```
