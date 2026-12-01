# Spec: "This one slipped" when a deadline passes

Status: built 2026-11-30, decisions 1 to 4 agreed with Jan as recommended. Plan in `tasks/plan.md`. Issue: [#36](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/36). Front end only: the API already sends `Goal.slipped` and takes a new deadline through `PATCH /api/goals/{id}` (`GoalEdit`).

## Objective

A goal can have an opt-in deadline. When the deadline passes while the goal is active, the goal's page asks one thing, with two answers: **push it back** to a new date, or **end the goal for now**. Nothing else in the app changes or asks. Today the page shows nothing, so a passed deadline just sits in the header ("Wk 22 · Mar 1") with no way to move it.

This is one of the app's two unprompted questions (`product-rules.md`, "Ask, don't direct"), so it's quiet: it shows only on the goal's own page, never on Today, the Aspirations tab or a notification, and it never says "missed".

References: [`flows.md`](../../docs/flows.md) flow 7 ("An opt-in deadline passes") and settled decision of Nov 13; [`product-rules.md`](../../docs/product-rules.md) "Tone and prompts"; [`data-model.md`](../../docs/data-model.md) "A passed deadline needs no extra field".

### What exists afterwards

1. **The card.** On an active goal's page whose `goal.slipped` is true, a card titled **This one slipped** sits first, under the header (decision 1). It says when the deadline was ("The deadline was Fri, Nov 20.") and offers two buttons: **Push it back** and **End it for now**. Every goal type can show it: building, quitting and one-off.
2. **Push it back** opens a sheet titled "Push it back" with **New deadline**, a date picker from today on (decision 2), empty to start, and **Cancel** / **Save**. Saving sends the goal whole with the new deadline (`PATCH /api/goals/{id}`) the way End goal and Pause are saved (`saveThenReload` in `useGoal`). The goal is read again, `slipped` is now false, and the card goes. The timeline's goal row ("Goal · Wk 7 · Nov 20") and a one-off goal's "Deadline:" note follow the new deadline.
3. **End it for now** ends the goal exactly as End goal → End it for now does (`POST /api/goals/{id}/end`), straight from the card with no second sheet (decision 3). The page becomes the ended page, with **Go again** there as it is now.
4. **No card** on a paused, reached or ended goal, or an active goal whose deadline is today or later, or one with no deadline. The API's `slipped` already says this; the phone doesn't work it out again (ADR-008).
5. **Failures** show "Couldn't save that. Try again." as other goal saves do, and the card stays.
6. **Mock:** `getGoal` and `listGoals` already compute `slipped`. A new `updateGoal(goalId, edit)` in `client.ts` (mock) and `realGoals.ts` (real) takes the `GoalEdit`; the mock refuses a deadline before the start or before a milestone's date, as the API does. One active seed goal gets a deadline a few days back so the click-through shows the card (decision 4).

## Scope

**In:**

- `src/domain/goalDetail.ts`: a `SlippedCard` on the current page (`slipped?: { line: string }`) when the goal is active and slipped.
- `src/api/client.ts`, `src/api/realGoals.ts`: `updateGoal`; `src/api/types.ts` names `GoalEdit`.
- `src/hooks/useGoal.ts`: `pushBack(deadline)` (sends the goal whole with the new deadline) and the existing `end('ended')`.
- `src/components/PushBackSheet.tsx` (new): the date sheet.
- `src/screens/GoalDetail.tsx` and `.css`: the card and the sheet.
- `src/api/mockData.ts`: one slipped seed goal.
- Docs: `../docs/screens/README.md` (the Goal detail bullet; take "the two-choice slipped-deadline card" off "Not yet on screen"), `specs/README.md`.

**Out:**

- Editing a goal's other fields (label, line, baseline, aspiration). `updateGoal` sends them back unchanged.
- Setting or clearing a deadline outside the card. The Goal form already sets one when a goal is made.
- Showing the slip anywhere but the goal's page: no badge on the Aspirations tab, no line on Today or Week, no notification.
- Any API change.

## Decisions

Agreed with Jan, 2026-11-30, as recommended.

1. **The card sits first, under the header**, before Started, the timeline or steps. It's the one question on the page, and the Not yet card's place (further down, in the current sections) would put it below a long timeline. If a milestone is also Not yet, both cards show; each asks about its own thing.
2. **The new deadline can be today or later**, with nothing preselected. Today counts because a deadline of today hasn't slipped (`slipped` is "before today"). Leaving it empty means the person picks the date; no suggested "+1 week" (less planning automation). The API also refuses a date before the start or before a milestone's date; the picker's minimum of today already rules both out, since milestones can't go past the old deadline.
3. **End it for now acts at once from the card**, without opening the End sheet. The card already asked the question, and Go again is right there on the ended page if it was a mis-tap. The alternative, opening the End sheet, would add "I reached it" to a question that has only two answers.
4. **The mock's slipped goal** is an existing active goal given a deadline a few days back (`goal-look-good`, the Friday before this week), not a new seed goal.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use   # Node 24 from .nvmrc; Node 22 skips the jsdom tests
npm test
npm run lint
npm run build
```

No `npm run api:types` needed: `Goal.slipped` and `GoalEdit` are already in `src/api/openapi.ts`.

## Code style

As 031: wording in `domain/`, saves in `useGoal`, the screen only renders.

```ts
// "The deadline was Fri, Nov 20." Only while the goal is active with its deadline behind it.
function slippedCard({ goal }: GoalDetail): SlippedCard | undefined {
  return goal.slipped && goal.deadline ? { line: `The deadline was ${shortDate(goal.deadline)}.` } : undefined
}
```

## Testing

- `domain/goalDetail.test.ts`: the card on a slipped active goal of each type; none when paused, reached, ended, due today or later, or with no deadline; its line.
- `api/client.test.ts` and `realGoals.test.ts`: `updateGoal` sends the goal whole; the mock refuses a deadline before the start or a milestone's date; `slipped` turns false after a push.
- `components/PushBackSheet.test.tsx`: empty to start, minimum today, Save disabled until a date, Cancel.
- `screens/GoalDetail.test.tsx`: the card shows on a slipped goal; Push it back saves the date and the card goes; End it for now ends the goal and Go again shows; a failed save keeps the card with the message; no card on a paused slipped goal.
- Then a Sonnet agent checks at 390 px against the local API, on a goal named "Verification: slipped" with a past deadline (set through the API), and deletes it afterwards.

## Boundaries

- **Always:** `nvm use` first; tests, lint and build before saying it's done; take `slipped` from the API; docs in the same PR.
- **Ask first:** any API change; wording beyond this spec's; showing the slip anywhere but the goal's page.
- **Never:** "missed", "failed", "recommit" or "rethink" wording; a third choice; asking again after an answer; suggesting a date for the person.

## Success criteria

- [x] An active goal whose deadline is in the past shows **This one slipped** first on its page, with the deadline's date, **Push it back** and **End it for now**.
- [x] Push it back sets a new deadline from today on, and the card goes.
- [x] End it for now ends the goal exactly as End goal → End it for now does, with Go again on the ended page.
- [x] No card on a paused, reached or ended goal, or one whose deadline is today, later or unset.
- [x] No "missed" wording and no other choice anywhere.
- [x] Mock, tests and `../docs/screens/README.md` updated; tests, lint and build pass.

## Open questions

None.

## As built

- **`updateGoal(goalId, edit)`** in `client.ts` and `realGoals.ts` (`PATCH /goals/{id}`), with `GoalEdit` named in `types.ts`. The mock refuses a deadline before the start or a milestone's date, and sets the other fields as sent.
- **The page model:** `CurrentPage.slipped` (`SlippedCard`, its `line`) only when the API's `goal.slipped` is true; the phone compares no dates. The day reads with its weekday ("Fri, Nov 6").
- **`useGoal.pushBack(deadline)`** sends the goal whole (label, line, baseline, aspiration, the new deadline) through `saveThenReload`, as End goal does; End it for now is `end('ended')`.
- **The card** (`SlippedSection` in `GoalDetail.tsx`) renders first, before Started and the timeline or steps, sharing the Not yet card's look (`.goal-card`, `.goal-card-line`, `.goal-card-choices`, renamed from `goal-not-yet*` now that both use them). **`PushBackSheet`**: New deadline (empty, from today on), Cancel / Save, Save disabled until there's a date. Its behavior is tested through `GoalDetail.test.tsx`, as `StepSheet`'s is, rather than in a file of its own.
- **Mock:** `goal-look-good` has a deadline of the Friday before this week, so the click-through shows the card. No other test moved.


## Checked

2026-11-30, at 390 × 844 on the real API, on two one-off goals "Verification: slipped A" and "B" (started Nov 2, deadline Nov 20), deleted afterwards:

- The card is first under the header: "The deadline was Fri, Nov 20.", then Push it back and End it for now. No "missed" anywhere. Calm: a thin border, no fill, the actions as the page's text buttons.
- Push it back: New deadline empty, from Nov 30 on, Save disabled until a date; Cancel sends nothing. Saving Dec 18 sent the goal whole (`PATCH`, 200, `slipped: false`); the card went and the note read "Deadline: Dec 18", still so after a reload.
- End it for now ended the goal (200) with Go again on the page. Go again brought the card back (the deadline still passed); pausing took it away.
- No sideways scroll on the page or the sheet; no console errors from the app.
