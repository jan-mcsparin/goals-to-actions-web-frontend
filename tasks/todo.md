# 120: Round 1 small fixes from the design review

Each task: failing test first, then the fix; `npm test`, `npm run lint`, `tsc` and `npm run build` green; one commit.

- [x] 1. **L5:** the Not yet summary quotes what was typed: `You started at “Squat 60 kg”. Now: “Squat 70 kg”.` (`goalDetail.ts`, drop `lowerFirst`). Test in `goalDetail.test.ts`.
- [x] 2. **L3:** one formatter in `domain/` that adds the year when a date isn't in today's year; every date label in `domain/` uses it (week ranges and headings, Coming up, steps, quitting record, deadlines, upkeep due dates). Tests for a date last year, next year, and a range across New Year.
- [x] 3. **M6:** a visible "Urge (optional)" label over the urge choices, naming the group (`aria-labelledby`), on Today, the goal page and the quit-day sheet. Test in `QuitDayRow` or `Day.test.tsx`.
- [x] Checkpoint 1: tests, lint, tsc, build by a Sonnet agent.
- [x] 4. **Toast with an action:** `ScreenMessage` and `useFleetingMessage` take an optional action; tapping the toast runs it and the toast goes; it can't be dismissed without acting and goes on its own after 5 s; without an action, a tap only dismisses. Test in `ScreenMessage`/`useFleetingMessage`.
- [x] 5. **L6:** "Set for …", "Moved to …", "Swapped: … is on …" and "Added to today." open that day when tapped, from Day, Week, the goal page and Add (App). Domain returns the day with the message; hooks expose it as the action. Tests in `Week.test.tsx`, `Day.test.tsx`, `GoalDetail.test.tsx`.
- [ ] 6. **H7:** Pause shows "Paused. Its 3 sessions left this week. Tap to undo." (counted from the stored current week; steps for a one-off; "Paused." when none); a tap resumes. Domain test for the line; `GoalDetail.test.tsx` for pause then undo.
- [ ] 7. **M5:** Not yet keeps the sheet open with the follow-up (progress, Keep the date · Move the date · Adjust the milestone); Move/Adjust go on to the reopen sheet; Keep saves and closes; the page card stays. Tests in `CheckInSheet`/`GoalDetail.test.tsx`.
- [ ] Checkpoint 2: tests, lint, tsc, build by a Sonnet agent; browser check of toasts, pause and Not yet at iPhone width (mock).
- [ ] 8. **M9a:** Keep life running gets **+ Add recurring** under its recurring items: Add on the Recurring tab with no aspiration. Test in `Upkeep.test.tsx`.
- [ ] 9. **M9b:** its to-do tasks open the task sheet (tick, save, Not doing it, Delete), queued like elsewhere, the page reading Upkeep again once the queue empties. New hook alongside `useUpkeep`; tests in `useUpkeep`/`Upkeep.test.tsx`.
- [ ] Checkpoint 3: tests, lint, tsc, build; review.
- [ ] 10. **Docs and L7:** parent `docs/screens/README.md` (toasts, Pause, Not yet, urge label, Keep life running), the checks that cover them (02, 03, 04, 08, and the Sunday-evening wrap-up check for L7), the brief's status line; specs README notes #120 built. Browser check of L7 on a Sunday evening (mock clock).
