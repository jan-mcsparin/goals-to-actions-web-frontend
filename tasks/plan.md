# Plan: round 1 small fixes from the design review (#120)

The spec is the issue's acceptance criteria (specs README: "small enough that their acceptance criteria are the spec"), from table F of the [brief](../../docs/briefs/design-review-round-1.md). No API change is needed: everything below uses routes and fields the API already has.

## What's already there

- **H7:** Pause is `useGoal.pause` → `POST /goals/{id}/pause`, which sets the goal's unfinished tasks aside in every open week; Resume brings them back, placing sessions again from today on (`api/app/goals/rules.py` `change_status`). The goal page has the current week from `useCurrentWeek` (`current?.tasks`). No toast in the app has an action: `ScreenMessage` is a button that only dismisses.
- **M5:** `CheckInSheet` closes on Not yet; the page then shows `NotYetSection` (progress, Keep the date · Move the date · Adjust the milestone), and Move/Adjust open `ReopenSheet`.
- **M6:** `QuitDayRow` shows the urge choices once a day is answered, in a group with `aria-label="Urge"` and no visible label. Today, the goal page and `QuitDaySheet` all use it.
- **M9:** `Upkeep.tsx` lists recurring items (tap opens their edit sheet) and to-do tasks as plain text. Aspiration's **+ Add recurring** opens Add on the Recurring tab. The task sheet machinery on the goal page (`useSteps`, `taskSheet.ts`) is the model for opening tasks off Today and Week.
- **L3:** `weekdayAndDate` (add.ts) and `dayLabel` (goalDetail.ts) already add the year; about 12 other formatters in `domain/` don't (upkeep, comingUp, aspirations, steps, quitting, week, goalDetail).
- **L5:** `notYetCard` lowercases the baseline and result (`lowerFirst`).
- **L6:** day-naming messages: "Set for …" (add.ts), "Moved to …" and "Swapped: … is on …" (taskSheet.ts), shown by Day, Week, the goal page and App (Add).
- **L7:** done in #118 (`wrapUpLines`, tested in `week.test.ts`). Left: the Sunday-evening browser check.

## Dependency graph

```
L5 quote (T1)          L3 year on dates (T2)        M6 urge label (T3)
toast with an action (T4)
 ├── L6 day toasts open the day (T5)
 └── H7 pause toast with Undo (T6)
M5 Not yet follow-up in the sheet (T7)
M9 + Add recurring (T8) → Keep life running tasks open the task sheet (T9)
docs and the L7 check (T10) after all of it
```

## Decisions (agreed with Jan, 2026-12-08)

1. **A toast with an action is tapped as a whole** (the re-plan brief's "Tap to undo." pattern): the text names what a tap does, "Paused. Its 3 sessions left this week. Tap to undo." and "Moved to Thu, Dec 10." (the day is the hint). A tap runs the action and the toast goes; it still goes on its own after 5 s. An action toast can't be dismissed without acting; it goes on its own. Toasts without an action keep dismiss-on-tap.
2. **H7's count** is the goal's unfinished tasks in the stored current week (days and bank), counted before the pause is sent. Building goal: "sessions"; one-off: "steps"; one: "Its session"/"Its step"; none (or a quitting goal): just "Paused." Undo is Resume, which places sessions again from today on, so they may not land on the same days.
3. **M5:** after Not yet the sheet stays open and turns into the follow-up: progress (L5 wording), then Keep the date · Move the date · Adjust the milestone. Move and Adjust go on to `ReopenSheet`; Keep saves and closes. The card on the page stays as it is, so closing the sheet without choosing loses nothing.
4. **L3:** each date gets its year when it isn't in today's year, including across a week range ("Dec 28, 2026 – Jan 3, 2027" seen in 2026 reads "Dec 28 – Jan 3, 2027"). One shared formatter in `domain/`.
5. **L6:** "Added to today." opens Today when tapped from elsewhere; on Today itself it just dismisses.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| T9 is the largest (a new hook like `useSteps` over the Upkeep record) | Med | Reuse `taskSheet.ts` offers and `useDelete`; replay queued changes over Upkeep's tasks as the goal page does |
| Message type change in T4 touches several hooks | Med | Keep `message: string`; add a separate optional `messageAction` so existing callers don't change |
| Stored week stale when pausing (H7) | Low | The count is a toast, not data; the page reads again after Resume or Pause |
