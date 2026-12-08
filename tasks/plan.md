# Plan: plan next week from Week, wrap up separately (#118)

Spec: [`specs/118-plan-next-week.md`](../specs/118-plan-next-week.md). Needs API #76 (built, PR #87). API #74 (expected counts that include recurring items under an aspiration) is still open; this work only labels the counts the API already sends for a week that hasn't opened, so it doesn't wait for #74.

## What's already there

- `api/openapi.ts` is behind `../api/openapi.json`: no `planNextWeek`, `setPlanNextWeek` or `plannedOn` yet. `npm run api:types` regenerates it.
- The mock opens next week at 6 p.m. on Sunday (`client.ts` `nextWeekOpen()`), refuses wrap-up before that, and keeps no leftover days: `getWeek` always gives Monday to Sunday.
- `useWeek` offers wrap-up only while next week is on show; `Week.tsx` puts the button at the bottom of whatever week shows. `WrapUpSheet` already takes its lists from `atClose`.
- `domain/week.ts` builds day rows, days left and pickable days from `daysOf(plan.week)` (Monday to Sunday), not from `plan.days`.
- About 15 callers use `mondayOfDay` to find the week a day is in. `useDay` reads `mondayOfDay(date)`, so after a mid-week wrap-up Today would read the closed week.
- `domain/aspiration.ts` `weekLineFor` still writes "From next week: …"; `goalDetail.ts` compares with `mondayOfDay(today)`.

## Dependency graph

```
openapi.ts regenerated, client functions (T1)
 ├── Week: Plan next week, the notes (T2)
 │    └── Wrap up on this week, any day; the sheet (T3)
 │         └── mock: leftover days, weekForDay (T4)
 │              ├── phone: reach-back in useDay, replay, add, task sheet, steps (T5)
 │              └── Week draws its days from `days` (T6)
 ├── Settings: the planning time (T7)
 └── targets take effect this week (T8)
docs (T9) after all of it
```

## Decisions

1. **Settled in the spec:** leftover days stay usable after a mid-week wrap-up (API decision 2a). Plan next week isn't queued; Wrap up moves to the bottom of this week.
2. **"Planned <day>." when the setting opened it:** the same note for now (Jan, 2026-12-07). Recording which way it opened is a good idea but not part of this: API [#89](https://github.com/jan-mcsparin/goals-to-actions-api/issues/89), with a front-end follow-up once it's in.
3. **Leftover days once the new week has started:** shown, as past days of this week (Jan, 2026-12-07).
4. **Hidden for a new account:** while `useStartStep()` returns a step, Week shows neither Plan next week nor Next week › (comment on #118 from #116), as it already hides the counts (Jan, 2026-12-07).
5. **`weekForDay(day, currentWeek)` lives in `src/api/dates.ts`,** next to `mondayOfDay`, since the mock uses it too. A check-off on a waiting step uses its own rule (`weekDoneIn`, beside it), mirroring the API's `week_done_in`.
6. **Week's range line** for a week with leftover days starts at its first day ("Thu 3 – Sun 13 Dec"), since its day rows do (Jan, 2026-12-07).
7. **One web-frontend PR** closing #118, small commits per task. One parent-repo docs PR (`Part of` wording not needed there: it closes nothing).

## Tasks

See `todo.md` for the checklist. Each task leaves tests, lint and build passing.

### Phase 1: planning next week

**T1. Contract and client** (S–M)
Regenerate `openapi.ts`. `Week.plannedOn`, `Settings.planNextWeek`, `PlanNextWeek` in `api/types.ts`. `planNextWeek(week)` in `realPlan.ts` (`POST /weeks/{week}/open`, not queued) and `setPlanNextWeek` in `realSettings.ts`. The mock: `planNextWeek` opens next week and sets `plannedOn`; it keeps the setting; `nextWeekOpen()` follows the request or the setting's moment (Sun 6 p.m., Sat 7 a.m., Fri 6 p.m., or the week's start). Sent twice, it returns the week as it is.
- Acceptance: both clients have both functions; the mock opens next week on request on a Tuesday and at the setting's moment; a second call changes nothing; `getSettings` returns `planNextWeek`.
- Verify: `api/realPlan.test.ts`, `realSettings.test.ts`, `nextWeek.test.ts` (Tuesday opening, each setting's moment, the default no longer opening on Sunday evening).
- Files: `openapi.ts`, `types.ts`, `realPlan.ts`, `realSettings.ts`, `client.ts`, tests.

**T2. Week: Plan next week and its notes** (M)
`useWeek.planNext()`: online only, stores the returned week as an open next week, shows it; offline "Planning next week needs a connection. Nothing changed."; a 409 reads the weeks again. Header link on this week: **Plan next week ›** or, once open, **Next week ›** (shows next week); hidden for a new account. Next week before planning (`d2`): "Expected, from your goals and recurring items" with the counts, the note and the **Plan next week** button. After (`d3`): the "Planned <day>. …" note from `plannedOn`. A day of next week reads the spec's words before and after (`Day.tsx`). The wording lives in `domain/week.ts`.
- Acceptance: the link shows on any day of this week, only on Week; before/after wording as in the spec; offline nothing changes and the line says so.
- Verify: `domain/week.test.ts` (wording), `hooks/useWeek.test.tsx` (planNext online, offline, 409), `screens/Week.test.tsx`, `screens/Day.test.tsx`.
- Files: `useWeek.ts`, `domain/week.ts`, `Week.tsx`, `Week.css`, `Day.tsx`, tests.

**T3. Wrap up on this week, any day** (S–M)
Offered at the bottom of this week (not next week) whenever next week is open, with "Whenever you like. If you don't, it closes on its own when Sunday ends." The sheet's text is built from the week when it opens: "11 of 17 done", what carries over, what ends, can't be undone; Not yet cancels (L7).
- Acceptance: shows on a Wednesday once next week is planned, not before; never on next week; the sheet's counts and lists match the week at the moment it opens.
- Verify: `useWeek.test.tsx`, `Week.test.tsx`, `WrapUpSheet.test.tsx`.
- Files: `useWeek.ts`, `domain/week.ts`, `Week.tsx`, `WrapUpSheet.tsx`, tests.

**Checkpoint 1:** tests, lint, build (Sonnet agent). Planning next week and wrapping up work on mock data on a weekday.

### Phase 2: the days after a mid-week wrap-up (highest risk)

**T4. weekForDay, and leftover days in the mock** (M)
`weekForDay` and `weekDoneIn` in `dates.ts`. The mock: wrapping up mid-week gives the new current week `days` from the wrap-up day (up to 11), its check-ins, deadlines and quitting days too; the closed week still reads Monday to Sunday; add, place, swap and move go through `weekForDay`; a waiting step done on a day goes through `weekDoneIn` (`client.ts:70`); the planner never places on leftover days.
- Acceptance: after a Thursday wrap-up the mock's current week has 11 days; an add "On today" and a place on Saturday land in it; a late check-off dated last week stays in last week.
- Verify: `dates.test.ts`, `nextWeek.test.ts`, `mockWeek.test.ts`.
- Files: `dates.ts`, `client.ts`, `mockWeek.ts`, tests.

**T5. The phone follows the rule** (M–L; split if it passes 5 source files)
`useDay`: today and a leftover day are drawn from the current week's stored document; `pull` and moves name it. `replay.ts` (`placed`, `dayPlace`), `add.ts` (where an add lands, its line), `taskSheet.ts` (`otherWeek`), `steps.ts` (a step placed on a day; a step done uses `weekDoneIn`).
- Acceptance: after a Thursday wrap-up, offline: an add on today shows on Today at once, a place on Saturday shows on Saturday, and both replay into the current week once sent.
- Verify: `replay.test.ts`, `add.test.ts`, `taskSheet.test.ts`, `steps.test.ts`, `useDay.test.tsx`.
- Files: `useDay.ts`, `replay.ts`, `add.ts`, `taskSheet.ts`, `steps.ts`, tests.

**T6. Week draws its days from `days`** (S)
`daySummaries`, `knownDaySummaries`, `daysLeft`, `pickableDays` and the range line use the week's `days`, not Monday to Sunday. Leftover days show as days of this week, past ones as past.
- Acceptance: an 11-day week shows 11 rows and the right days left; a normal week is unchanged.
- Verify: `week.test.ts`, `Week.test.tsx`.
- Files: `domain/week.ts`, `Week.tsx`, tests.

**Checkpoint 2:** tests, lint, build (Sonnet agent). Review with Jan before Phase 3.

### Phase 3: settings and targets

**T7. Settings: when next week is planned** (S–M)
"If I haven't planned next week, plan it": When the week starts (default) · Sunday evening · Saturday morning · Friday evening, with "You can always plan it earlier yourself, from Week." "Weeks start on Monday." as plain text under intensity (L8). `useSettings.choosePlanNextWeek`, saved like intensity (shows at once, back on failure).
- Acceptance: the choice saves and survives a reload; a failed save shows its message and the confirmed choice; the week-start line isn't a row.
- Verify: `domain/settings.test.ts`, `useSettings.test.tsx`, `Settings.test.tsx`.
- Files: `domain/settings.ts`, `useSettings.ts`, `Settings.tsx`, `Settings.css`, tests.

**T8. A target change takes effect this week** (S)
`weekLineFor`'s "From next week" goes; `goalDetail.ts` compares `effectiveFrom` with the current week, not `mondayOfDay(today)`; their comments go. The mock's target change takes effect this week (and next week once open); a goal made on Sunday evening gets that Sunday's session.
- Acceptance: no goal reads "From next week"; after a Thursday wrap-up the goal page's line counts the new week.
- Verify: `aspiration.test.ts`, `goalDetail.test.ts`, `client.test.ts`.
- Files: `domain/aspiration.ts`, `domain/goalDetail.ts`, `client.ts`, tests.

**Checkpoint 3:** tests, lint, build; review (`/code-review`), fixes.

### Phase 4: docs and the check

**T9. Docs** (parent repo, own branch): `docs/screens/README.md` (Week's Next week, the wrap-up, Settings; drop "from 6 p.m. on Sunday"); `docs/checks/` 07-later-weeks' notes, 12 FEEL-03, 11-needs-time's Sunday-evening section, plus a check for planning mid-week and a Thursday wrap-up; the brief's status line. In web-frontend: `specs/README.md` decision 21 and 118 marked done; spec status finalised; `CLAUDE.md` if what's stored changes.

**T10. The check at 390 × 844** by a Sonnet agent against the real API: plan next week on a weekday, the notes, wrap up, add on today after, Settings. Then the PRs (web-frontend closes #118; the docs PR).

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| A caller still uses `mondayOfDay` after a wrap-up and a task lands in the closed week | High: a day becomes unusable (no dead stretches) | T5 lists every caller from a grep; a Thursday-wrap-up test per caller; the check in T10 |
| Today reads the closed week on first open after a wrap-up, before the fresh read | High | `useDay` picks the current week from stored weeks the way `storedCurrentAndNext` does; tested with only stored data |
| The mock drifts from the API's `first_day` rules | Med | T4 mirrors the API's As built notes; T10 runs against the real API |
| The real clock moment in the mock (Fri 6 p.m. etc.) versus the API's `OPENS_EARLY` | Low | Values from the spec; tested per setting |
| API #74 changes what the expected counts include | Low | Only the label is ours |

## Open questions

None. Decisions 2, 3, 4 and 6 settled with Jan on 2026-12-07.
