# Spec: Plan next week from Week; wrap up separately

Status: draft, 2026-12-04; decision 1 settled with Jan the same day. Brought in line with the API as built on 2026-12-07 (API #76 merged, its PR #87): the contract's names, the reach-back rule the phone must mirror, and target changes no longer waiting for next week. Finalised 2026-12-07 with its plan (`tasks/plan.md`); built 2026-12-07. Recording whether next week was planned by the person or by the setting is API #89, for later. Issue: [#118](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/118). From the brief [plan next week on any day](../../docs/briefs/plan-next-week-any-day.md) and [design review round 1](../../docs/briefs/design-review-round-1.md), part D; screens `d1`–`d6` and `a7` in `docs/screens/round-1/`. Needs API [#76](https://github.com/jan-mcsparin/goals-to-actions-api/issues/76) (built; [`api/specs/plan-next-week.md`](../../api/specs/plan-next-week.md), its As built section) and, for the "Expected" counts, API #74.

## Objective

Next week appears only from 6 p.m. on Sunday, and Wrap up only with it. After this, Week offers **Plan next week** on any day; planning it never wraps this week up; Wrap up is its own quiet link; and Settings says when next week is planned if the person doesn't.

References: spec 080 (any week, its counts line), 003 (Week), 007 (Settings); [`docs/screens/README.md`](../../docs/screens/README.md) (Week, Next week, Settings); ADR-009 (revisited 2026-12-04), ADR-010.

## What exists afterwards

1. **This week's header** (`d1`): **Plan next week ›**, on any day of the current week, on Week only (not Today, not Coming up, so nothing prompts). Once next week is open it reads **Next week ›**. A new account with nothing recurring shows neither (brief part C).
2. **Next week before planning** (`d2`): its counts labelled "Expected, from your goals and recurring items" (#74's counts); the note "Only what's set to a day shows here so far. Plan it whenever you like, today included; if you don't, it's planned when the week starts." and the button **Plan next week**. Its days read "Only what's set so far. Recurring work is placed when you plan next week, or when it starts." This is today's not-open week (080, 082) with new words.
3. **Plan next week** sends `planNextWeek` (`POST /weeks/{week}/open`), needs a connection (not queued), and shows the week the server returns; the phone stores it as an open week, as it does Sunday's now. Offline it says "Planning next week needs a connection. Nothing changed." A 409 (another device already moved the weeks on) reads the weeks again; sent twice, the API returns the week as it is.
4. **Next week after planning** (`d3`): its placed recurring work with day bars, and the note "Planned <day>. Move anything you like. Anything you added that's still undone this week joins the bank when the week turns." (`plannedOn` from the week read: set for next week only, on the day it opened ahead of its start, by the person or by the setting; empty when it opened as the current week). Its days read "Next week is planned. Move anything you like." Its tasks can be moved, banked and swapped (now through the task sheet, #112), not ticked.
5. **Wrap up this week** (`d1b`, `d4`): at the bottom of this week once next week is open, on any day (Jan, 2026-12-04), with "Whenever you like. If you don't, it closes on its own when Sunday ends." It opens the existing `WrapUpSheet`, whose text is built from the week as it is when the sheet opens (`d5`: "11 of 17 done", what carries over, what lapses, "can't be undone"; **Not yet** cancels). That also fixes L7.
6. **After a mid-week wrap-up,** Today and the old week's remaining days stay usable: a task added on today or put on a leftover day shows there and counts for the new week (API decision 2a; decision 1 below). What the API does, and the phone must mirror (see "The reach-back rule" below):
   - The new current week's `days` start at the wrap-up day (up to 11 of them), and its `checkIns`, `deadlines` and `quittingGoals` days cover them. Week and its day bars draw from `days`, never assume Monday to Sunday.
   - A day from today on that falls before the current week's Monday belongs to the current week: "On today" lands on today, and a place, swap or move onto such a day names the current week. Nothing goes on a day before today.
   - Today and any leftover day are drawn from the current week's stored document, not the closed week's.
   - The planner never places on them; a new recurring item's tasks start on the new Monday.
   - The closed week still reads Monday to Sunday, from the API, online only.
7. **Settings** (`d6`): "If I haven't planned next week, plan it": When the week starts (default) · Sunday evening · Saturday morning · Friday evening, with "You can always plan it earlier yourself, from Week." Under intensity, "Weeks start on Monday." as plain text (L8). Saved like intensity, through `setPlanNextWeek` (`PUT /settings/plan-next-week`, body `{ planNextWeek }`, values `whenWeekStarts`, `sundayEvening`, `saturdayMorning`, `fridayEvening`: Sunday 6 p.m., Saturday 7 a.m., Friday 6 p.m., by the phone's clock). `Settings` now carries both `intensity` and `planNextWeek`, and both writes return both. A moment already past this week opens next week on the next request; the screen needn't say so.
8. **A target change takes effect this week** (API decision 1), and in next week too once it's open. A target's `effectiveFrom` is never after the current week now, so:
   - the Aspirations line "From next week: …" (`domain/aspiration.ts`, `weekLineFor`) goes, with its tests;
   - the goal page's "in force" checks (`domain/goalDetail.ts`: `withSavedTarget`, `weekLine`) compare with the current week, not `mondayOfDay(today)`, which is a week behind after a wrap-up; their comments about "a target waiting for next week" go;
   - `docs/checks/02-goals.md` and `11-needs-time.md` TIME-04 already say so (parent PR #86).
   A goal made on Sunday evening now gets one session that Sunday as well as next week's.

## The reach-back rule

One function in `src/api/dates.ts` (or `domain/`), `weekForDay(day, currentWeek)`: `max(mondayOfDay(day), currentWeek)`, mirroring the API's `OpenWeeks.week_for`, for a day from today on. Everywhere the phone works out which week a day from today on is in goes through it instead of `mondayOfDay`:

- `domain/replay.ts` (`placed`, `dayPlace`): a queued place or add onto a leftover day replays into the current week.
- `hooks/useDay.ts`: the week a day is read from (a leftover day, and today, read the current week); `pull` and moves name that week.
- `domain/taskSheet.ts` (`otherWeek`), `domain/steps.ts` (a step placed on a day), `domain/add.ts` (where an add lands, its line).
- The mock (`api/client.ts`): the same rule wherever it puts a task on a day.

A check-off is different, since a late one can be dated weeks back: the API puts a waiting step done on a day in that day's own week, unless the day is one of the current week's leftover days (`week_done_in`). Where the phone shows a waiting step done before the answer (`domain/steps.ts`, and the mock at `api/client.ts:70`), it does the same: the current week if the day is in its `days` before Monday, otherwise `mondayOfDay(day)`. Not `weekForDay`.

## Not in this

- Re-plan (#123).
- What Coming up shows (unchanged: weeks after the current one, counts only).
- The counts themselves (API #74); this spec only labels them.

## Scope

**In:**

- `src/domain/week.ts` (or `weekView.ts`): which header link, notes and labels a week gets (`planned`, `plannedOn`, expected or real counts); the not-open day's wording.
- `src/api/client.ts`, `realPlan.ts`, `mockStore.ts`, `realSettings.ts`: `planNextWeek`, `setPlanNextWeek` (the API's names; the settings hook's function can be `choosePlanNextWeek`, as `chooseIntensity` wraps `setIntensity`). The mock opens next week on request and keeps the setting: its `nextWeekOpen()` (now 6 p.m. on Sunday) follows the setting and `planNextWeek`, it allows wrap-up whenever next week is open, it gives the new current week its leftover days, and its target change reaches next week too.
- `src/api/openapi.ts` regenerated after API #76.
- `src/hooks/useWeek.ts`: `planNext()` (online, then store), wrap-up offered whenever next week is open. `src/hooks/useSettings.ts`: the new choice.
- The reach-back rule (above) and its callers; `domain/aspiration.ts` and `domain/goalDetail.ts` (8).
- `src/screens/Week.tsx`, `Week.css`, `Day.tsx` (the notes), `Settings.tsx`; `components/WrapUpSheet.tsx` (its text, L7).
- Tests: the domain wording, `hooks/useWeek.test.tsx`, `screens/Week.test.tsx`, `screens/Settings.test.tsx`, `components/WrapUpSheet.test.tsx`; the reach-back rule and replay after a Thursday wrap-up (an add on today, a place on Saturday, a 10- or 11-day `days`); the goal page's line after a wrap-up.
- Docs: `docs/screens/README.md` (Week's Next week, the wrap-up, Settings; it still says "from 6 p.m. on Sunday"), `docs/checks/` (07-later-weeks' notes, 12-on-the-phone FEEL-03 and 11-needs-time's Sunday-evening section; TIME-03 and TIME-04 are done), this repo's `CLAUDE.md` if what's stored changes, the brief's status line, `specs/README.md` (decision 21: Next week no longer waits for Sunday). `docs/flows.md`, product rules, ADR-009 and the data model are already done (parent PR #86).

**Out:** the API (#76, #74).

## Decisions

1 settled with Jan, 2026-12-04; the rest are recommendations to settle when the plan is written.

1. **The leftover days after a mid-week wrap-up** follow the API spec's decision 2. **Settled (a)**, because no action should leave the app unusable for a stretch of days: Today stays a normal day: a task added "On today" or put on a leftover day lands there, in the new current week's record, and ticks count for the new week. The phone stores the new current week as usual; its day list starts at the wrap-up day rather than Monday. (b) keeps today's Sunday-night behaviour: the leftover days are closed days, tickable, and new tasks go to the bank.
2. **Plan next week is not queued.** Placing a week is the server's work (ADR-008), and the result is the week to show; there's nothing to replay offline.
3. **Wrap up's place:** at the bottom of this week, not on Next week as now. It's about this week, and the brief moves it there.
4. **"Planned <day>" when the setting opened it.** The API sets `plannedOn` either way and doesn't say which. **Recommended: the same note.** The person chose that time, and "Planned Friday." is true enough; telling the two apart would need another field.
5. **Leftover days on Week after the new Monday.** Once the new week has started, its `days` still begin at the old wrap-up day (they hold what was done there). **Recommended: show them,** as past days of this week, like Monday's once it's Wednesday.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
```

## Success criteria

- [ ] Next week can be planned from Week on any day; nothing outside Week offers it.
- [ ] Before planning its counts read as expected; after, the note says when it was planned.
- [ ] Wrap up shows once next week is open, any day, and its sheet tells the week as it is.
- [ ] Settings holds the planning time and says weeks start on Monday as plain text.
- [ ] After a mid-week wrap-up, today and the leftover days take tasks, offline included, and show in the new week.
- [ ] No goal reads "From next week"; the goal page's line is right after a wrap-up.
- [ ] Tests, lint and build pass; docs and checks updated.
