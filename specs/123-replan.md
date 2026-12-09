# Spec: Re-plan a week from Week

Status: built 2026-12-09 (plan in `../../api/tasks/plan.md`, one plan for both repos as #75's; what changed while building is under As built). Approved the same day, decisions 1 to 4 as recommended. Issue: [#123](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/123). From [design review round 1](../../docs/briefs/design-review-round-1.md), part E; screens `e1`, `e2` in `docs/screens/round-1/`. Needs API [#77](https://github.com/jan-mcsparin/goals-to-actions-api/issues/77) ([`api/specs/replan.md`](../../api/specs/replan.md)).

## Objective

A quiet way on Week to ask the app to place its recurring work again, when plans change. It's never on Today and never suggested. One tap undoes it.

References: spec 118 (Plan next week, Wrap up, the not-queued pattern), 112 (task sheet), 003 (Week); [`docs/screens/README.md`](../../docs/screens/README.md) (Week, Next week); ADR-010, ADR-013.

## What exists afterwards

1. **The link** sits under the days on Week, above Wrap up:
   - **Re-plan the rest of this week**, on the current week;
   - **Re-plan next week**, on next week once it's planned.

   It's shown only when something the app could move is still ahead. It never shows on Today, Coming up, a closed week, next week before it's planned, a later week, or while Week shows a new account's start line (`useStartStep()` returns a step; issue comment from #116).
2. **What the app could move** is one function, `replannable(week, today)` in `domain/replan.ts`. It mirrors the API's candidates. A task counts if all of these hold:
   - it's a session or a recurring task (not `byHand`), not `fixedDay`, not carried over (`carriedOver === 0`) and not `placedByHand`;
   - it's not done, dropped or set aside;
   - it's in the bank, or on a day from today on (this week; today counts, since Include today can move it) or on any day (next week).
3. **The sheet, this week** (`e1`): "Re-plan the rest of this week?", then "Places the goal sessions and recurring tasks the app put on the days left again, the same way it plans a week." and, smaller, "Anything you put on a day yourself, fixed days like trash day, and anything done stay where they are. Nothing missed is added back." Then **From tomorrow** (chosen to start) · **Include today**. Then **Re-plan**, then **Cancel**. On Sunday there is no tomorrow in the week, so the choice doesn't show and Re-plan includes today (decision 1).
4. **The sheet, next week** (`e2`): "Re-plan next week?", "Places the goal sessions and recurring tasks the app put on next week again, the same way it plans a week." and the same small line. No choice.
5. **Re-plan** sends `replanWeek(week, { includeToday })` and closes the sheet. It needs a connection and isn't queued. Like `planNextWeek`, it waits for the queue first (`api/sendOrder.ts`), so the API sees every move already made. The week the API returns replaces the stored one (`stored.keep`), and the queue replays over it as usual (ADR-010).
6. **The toast** (`ScreenMessage`, as Pause's undo in `useGoal`):
   - "Re-planned: 2 tasks moved. Tap to undo." ("1 task moved", the same way); a tap sends `undoReplan(week, { moves })` and keeps the week it returns. Then "Back as it was." (decision 2).
   - "Nothing needed to move." when `moves` is empty. A tap only dismisses it.
   - The moves are held only while the toast shows. Once it goes, there's no undo.
7. **When it fails:**
   - Offline: "Re-planning needs a connection. Nothing changed."
   - Any other failure: "Couldn't re-plan. Nothing changed."
   - A failed undo: "Couldn't undo that. Try Re-plan again or move things yourself." (decision 3).
   - A 409 (another device moved the weeks on) reads the weeks again, as `planNext` does.
8. **The mock client** (`api/client.ts`) gets both calls. Its re-plan can be simple (spread the candidates over the days left, one per goal or item per day), since the real rule lives in the API. It returns real `moves` so the toast and undo work in the click-through.

## Not in this

- Placing your own tasks, steps or carry-overs (API decision 1).
- Re-plan on Today, a prompt to re-plan, or undo once the toast has gone.

## Where the code changes

- `src/api/client.ts` and its mock: `replanWeek`, `undoReplan`. Types are regenerated from `openapi.json` (`Replanned`, `Move`).
- `src/domain/replan.ts` (new): `replannable`, `canChooseToday(today, week)`, and the toast's text from a count.
- `src/hooks/useWeek.ts`: `replanLink`, `replan(includeToday)`, `undo`, and the held moves.
- `src/components/ReplanSheet.tsx` (new, like `WrapUpSheet`), and `src/screens/Week.tsx` for the link and the sheet. Components only render.
- Docs in the same work (parent repo PR): `docs/screens/README.md` (Week, Next week), `docs/checks/07-later-weeks.md` (new LATER checks: re-plan this week from tomorrow and with today, re-plan next week, nothing to move, undo, link hidden), `docs/flows.md` if API #77 hasn't already said it there.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
```

## Testing

- `domain/replan.test.ts`: each kind of task in and out of `replannable` (a hand placement, fixed-day, done, carried over, by hand, on a day before today, today, in the bank, next week); Sunday has no choice; the toast for 0, 1 and 2.
- `useWeek` with the mock client: re-plan keeps the returned week and shows the toast; a tap undoes; offline and failure messages leave the week as it was; a 409 reloads.
- `ReplanSheet`: this week's sheet has the choice, From tomorrow chosen; next week's has none; Cancel sends nothing.
- `Week`: the link shows and hides by `replannable`, and never shows with the start line.
- Then the new checks are run in a browser against the real API by a sonnet agent.

## Success criteria

- [ ] The link shows on Week only, and only when something the app placed can still move.
- [ ] The sheets read as `e1` and `e2`; this week offers From tomorrow and Include today, except on Sunday.
- [ ] The toast says how many moved, and a tap puts them back. "Nothing needed to move." when none did.
- [ ] Offline or a failure leaves everything as it was and says so.
- [ ] Tests, lint and build pass; the screens README and the checks are updated.

## Boundaries

- **Always:** take the API's answer as the plan; keep the rule in `domain/`, not in components.
- **Ask first:** queueing re-plan offline; any wording the brief and screens don't give.
- **Never:** offer re-plan on Today or prompt for it; move anything on screen before the API answers.

## Decisions

1. **Sunday.** Recommended: no choice. Re-plan covers today, because "From tomorrow" would have no days. The link shows only if today still holds something the app could move.
2. **After undo.** Recommended: "Back as it was." The brief gives no line.
3. **A failed undo.** Recommended: say so plainly and leave the week as the API last returned it. The person can move things by hand.
4. **Not queued.** Recommended, as `planNextWeek`: the placement is the server's work (ADR-008), and a queued re-plan replayed later could move what the person has since placed.

## As built

- **The moves are `{ taskId, fromDay, toDay }`** (API As built).
- **`domain/replan.ts`** has `canMove` (one task), `replanLinkFor(week, today, thisWeek)` (the link, or nothing) and `offersToday(today, week)`. This is false on Sunday, and on a day left over from a wrapped-up week, where today isn't the week's to place on. Then the sheet sends `includeToday: true`; the API keeps to the week's Monday anyway. `replannedLine(count)` gives the toast.
- **`useWeek`** returns `replan` (`link`, `offersToday`, `send`) and `undoReplan`, the latter only while the toast it belongs to shows. Both keep the week the API returns with `useStoredWeeks.add`. Week hides the link while `useStartStep()` gives a step.
- **The sheet** is `components/ReplanSheet.tsx`. It reuses `WrapUpSheet.css` for its text and buttons, and has its own two segments (`ReplanSheet.css`).
- **The mock's re-plan** spreads each goal's or item's candidates over the days left (`len // count` apart, from the first). It keeps a task already on a chosen day and doesn't weigh the days' load. That's enough for the click-through; the real rule is the API's.

