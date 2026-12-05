# Spec: Plan next week from Week; wrap up separately

Status: draft, 2026-12-04; decision 1 settled with Jan the same day; finalised when its plan is written. Issue: [#118](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/118). From the brief [plan next week on any day](../../docs/briefs/plan-next-week-any-day.md) and [design review round 1](../../docs/briefs/design-review-round-1.md), part D; screens `d1`–`d6` and `a7` in `docs/screens/round-1/`. Needs API [#76](https://github.com/jan-mcsparin/goals-to-actions-api/issues/76) ([`api/specs/plan-next-week.md`](../../api/specs/plan-next-week.md)) and, for the "Expected" counts, API #74.

## Objective

Next week appears only from 6 p.m. on Sunday, and Wrap up only with it. After this, Week offers **Plan next week** on any day; planning it never wraps this week up; Wrap up is its own quiet link; and Settings says when next week is planned if the person doesn't.

References: spec 080 (any week, its counts line), 003 (Week), 007 (Settings); [`docs/screens/README.md`](../../docs/screens/README.md) (Week, Next week, Settings); ADR-009 (revisited 2026-12-04), ADR-010.

## What exists afterwards

1. **This week's header** (`d1`): **Plan next week ›**, on any day of the current week, on Week only (not Today, not Coming up, so nothing prompts). Once next week is open it reads **Next week ›**. A new account with nothing recurring shows neither (brief part C).
2. **Next week before planning** (`d2`): its counts labelled "Expected, from your goals and recurring items" (#74's counts); the note "Only what's set to a day shows here so far. Plan it whenever you like, today included; if you don't, it's planned when the week starts." and the button **Plan next week**. Its days read "Only what's set so far. Recurring work is placed when you plan next week, or when it starts." This is today's not-open week (080, 082) with new words.
3. **Plan next week** sends `planNextWeek`, needs a connection (not queued), and shows the week the server returns; the phone stores it as an open week, as it does Sunday's now. Offline it says "Planning next week needs a connection. Nothing changed."
4. **Next week after planning** (`d3`): its placed recurring work with day bars, and the note "Planned <day>. Move anything you like. Anything you added that's still undone this week joins the bank when the week turns." (`plannedOn` from the week read). Its days read "Next week is planned. Move anything you like." Its tasks can be moved, banked and swapped (now through the task sheet, #112), not ticked.
5. **Wrap up this week** (`d1b`, `d4`): at the bottom of this week once next week is open, on any day (Jan, 2026-12-04), with "Whenever you like. If you don't, it closes on its own when Sunday ends." It opens the existing `WrapUpSheet`, whose text is built from the week as it is when the sheet opens (`d5`: "11 of 17 done", what carries over, what lapses, "can't be undone"; **Not yet** cancels). That also fixes L7.
6. **After a mid-week wrap-up,** Today and the old week's remaining days stay usable: a task added on today or put on a leftover day shows there and counts for the new week (API decision 2a; decision 1 below).
7. **Settings** (`d6`): "If I haven't planned next week, plan it": When the week starts (default) · Sunday evening · Saturday morning · Friday evening, with "You can always plan it earlier yourself, from Week." Under intensity, "Weeks start on Monday." as plain text (L8). Saved like intensity.

## Not in this

- Re-plan (#123).
- What Coming up shows (unchanged: weeks after the current one, counts only).
- The counts themselves (API #74); this spec only labels them.

## Scope

**In:**

- `src/domain/week.ts` (or `weekView.ts`): which header link, notes and labels a week gets (`planned`, `plannedOn`, expected or real counts); the not-open day's wording.
- `src/api/client.ts`, `realPlan.ts`, `mockStore.ts`, `realSettings.ts`: `planNextWeek`, `choosePlanNextWeek`; the mock opens next week on request and keeps the setting.
- `src/api/openapi.ts` regenerated after API #76.
- `src/hooks/useWeek.ts`: `planNext()` (online, then store), wrap-up offered whenever next week is open. `src/hooks/useSettings.ts`: the new choice.
- `src/screens/Week.tsx`, `Week.css`, `Day.tsx` (the notes), `Settings.tsx`; `components/WrapUpSheet.tsx` (its text, L7).
- Tests: the domain wording, `hooks/useWeek.test.tsx`, `screens/Week.test.tsx`, `screens/Settings.test.tsx`, `components/WrapUpSheet.test.tsx`.
- Docs: `docs/screens/README.md` (Week's Next week, the wrap-up, Settings), `docs/flows.md` "The week", `docs/checks/` (next week and wrap-up checks), this repo's `CLAUDE.md` if what's stored changes, the brief's status line, `specs/README.md`.

**Out:** the API (#76, #74).

## Decisions

1 settled with Jan, 2026-12-04; the rest are recommendations to settle when the plan is written.

1. **The leftover days after a mid-week wrap-up** follow the API spec's decision 2. **Settled (a)**, because no action should leave the app unusable for a stretch of days: Today stays a normal day: a task added "On today" or put on a leftover day lands there, in the new current week's record, and ticks count for the new week. The phone stores the new current week as usual; its day list starts at the wrap-up day rather than Monday. (b) keeps today's Sunday-night behaviour: the leftover days are closed days, tickable, and new tasks go to the bank.
2. **Plan next week is not queued.** Placing a week is the server's work (ADR-008), and the result is the week to show; there's nothing to replay offline.
3. **Wrap up's place:** at the bottom of this week, not on Next week as now. It's about this week, and the brief moves it there.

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
- [ ] Tests, lint and build pass; docs and checks updated.
