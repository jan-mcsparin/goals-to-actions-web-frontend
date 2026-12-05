# Implementation Plan: One task sheet (#112)

Spec: [`specs/112-task-sheet.md`](../specs/112-task-sheet.md). Tasks: [`todo.md`](todo.md). (Plans for earlier work are in git history.)

## Overview

The circle checks a task off; its name opens one task sheet that renames, sets the time, moves to a day or the bank, swaps, drops and deletes. The ⋯ menu, `TaskMenu` and `MoveSheet` go. Built after API #72 (`updateTask` queueable, `Swap.bankWeek`).

One PR, branch `task-sheet` (stacked on the spec PR #126), closes #112. Parent-repo docs and checks in their own PR.

## Architecture decisions

- **Decisions 1 and 2 settled with Jan, 2026-12-05.** 3 to 5 taken as recommended: Not this time asks once and needs a connection; picking a swap acts at once; a late rename refused with 409 is dropped quietly.
- **Three choices the spec doesn't make, for approval here:**
  1. **Time:** a native time input (clearable) with an **at / by** choice beside it, kept from the task's current kind; "at" for a new time. The prototype's fixed list was a stand-in.
  2. **Week's bank chips open the task sheet** (as the prototype does), in place of the day picker. `DayPickerSheet` stays only for "Still matter?" → another day.
  3. **The fixed-day note** ("Moves this week only; it stays on Tuesdays.") names the weekday of the task's planned day when it hasn't been moved, and reads "it stays on its usual day" once it has; the task doesn't carry its item's weekday, and adding it to the API isn't worth it for this line.
- **`domain/taskSheet.ts` decides, the sheet renders.** `offers(task, context)` returns what the sheet shows (name editable, origin line and link, when choices and allowed days, swap sources, drop wording, delete, read-only note); `changesFor(task, draft)` returns the queued changes Save sends, in order (`edit`, then `place` or `toBank`), and the toast.
- **Swap sources.** A task on today or a later day of an open week: its week's bank. A task in next week: next week's bank, then this week's tasks added by hand, read from the stored current week (`planStore`). A swap across weeks carries the bank task, so next week's stored copy shows it on the day at once.
- **The queue gains `edit`** (`updateTask`, sent whole); `swap` gains an optional `bankWeek` and the bank task. Replay: `edit` changes title, time, due date on the task in any stored week; a cross-week swap puts the bank task on the day in `week` and takes it out of `bankWeek`.

## Tasks

1. **Client and types.** `npm run api:types`; `updateTask` in `client.ts` and `realPlan.ts`; the mock's `updateTask` (409 for a task that isn't open) and its swap across weeks (by-hand bank tasks only). Tests: `api/` tests for both. (S)
2. **Queue and replay.** `edit` change; `swap` with `bankWeek`; `send` maps both. Tests: `replay.test.ts` (edit in the week; cross-week swap in both stored weeks), `queue.test.ts` (edit sent; a 409 dropped). (M)
3. **What the sheet offers.** `domain/taskSheet.ts` with `offers` and `changesFor`, and the toasts. Table tests: goal session (link, Not this time, no Delete), recurring task, task you added (Not doing it, Delete), fixed-day (days of its week from today, no bank, no swap, the note), past day and closed week (tick only, the note), not-open day (When, Not doing it, Delete; no swap, no tick), swap sources this week and next week, an empty bank (no Swap). (M)
4. **The row and the sheet.** `TaskRow`: circle (a checkbox) and name (a button), dashed circle on a day that hasn't come, no menu. `TaskSheet.tsx` and `TaskSheet.css` at 390 px, matching `a2`–`a9`. Tests: `TaskSheet.test.tsx` (renders what `offers` says; Save on once changed; swap list picks). (M)
5. **Today and any day.** `useDay`: `openSheet(task)`, `save(task, draft)` (enqueue, toast), `swapWith`, drop and delete through `useDelete`; `Day.tsx` uses it; `TaskMenu`, `MoveSheet` and their props removed. Tests: `Day.test.tsx` (name opens the sheet, never checks off; save moves and renames at once; fixed-day; past day; not-open day; swap across weeks). (M–L)
6. **Week's bank.** Chips open the task sheet; `useWeek.edit`. Tests: `Week.test.tsx`. (S)
7. **Docs.** This repo's `CLAUDE.md` (queued writes gain edit), `specs/README.md`; parent repo: `docs/screens/README.md` (Today's row; the ⋯ menu section becomes the task sheet), `docs/flows.md` flows 3 and 5, `docs/checks/` (menu checks become sheet checks), the brief's status line. (S)
8. **The check.** A Sonnet agent at 390 px against the local API: rename and time on Today, move to a day and to the bank, swap this week and from next week, a fixed-day task, a past day, Not this time, Delete on a task you added; offline rename shows at once. Things it makes are named "Verification: …". (S)

## Checkpoints

- After each task: `source ~/.nvm/nvm.sh && nvm use >/dev/null && npm test && npm run lint && npm run build`, checking every test file ran.
- After task 6: the full checks by a Sonnet agent. After 7: review, and its fixes; then 8 checks the reviewed code, then the PRs.
