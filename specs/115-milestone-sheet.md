# Spec: The milestone sheet: edit, order and add milestones

Status: planned 2026-12-07 (`../tasks/plan.md`); decisions 1 to 7 settled by Jan as recommended. Issue: [#115](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/115). From the [design review round 1 brief](../../docs/briefs/design-review-round-1.md), part B; screens `b1`, `b3-milestone-sheet-next`, `b3-milestone-sheet-dated`, `b4-milestone-sheet-undated`, `b5-timeline-after-adding` in `docs/screens/round-1/`. Builds on API [#73](https://github.com/jan-mcsparin/goals-to-actions-api/issues/73) (milestone order, merged 2026-12-07; API spec [`milestone-order`](../../api/specs/milestone-order.md)); what it gives this spec is under "What API #73 gives".

## Objective

Today a milestone can only be checked in (when it's Next) or deleted: its sheet has no fields, and the only way to change its line or date is the not-yet card. Milestones run in the order they were added, so an undated one added late always sits last and can never become Next. After this, tapping any milestone opens one sheet to edit its line and date, dated milestones sort by date, undated ones sit where the person puts them, and + Add milestone uses the same sheet.

## What exists afterwards

1. **The timeline** (`b1`, `b5`) shows milestones in the API's order: dated by date, undated where they were put. A milestone that's Next and not yet reads **"Not yet · Next"** and stays Next until it's hit. Condensing, Show all and **+ Add milestone** under the timeline stay as they are.
2. **Tapping a milestone** opens its sheet (`b3`):
   - the heading **"Milestone 2 of 6"**: its place on the timeline, counted as "1 of 6 hit" is (the goal is the last);
   - on Next only, **Check in** first, opening today's check-in sheet; a not-yet one adds "Not yet at the last check-in. It stays Next until it's hit.";
   - **Measurable line** and **Date (optional)**, between the goal's start and its deadline, with today's notes for a date outside them;
   - under the date: "Milestones run in date order." when it has one; "No date: choose where it sits on the timeline." when it hasn't;
   - **Order** "3rd of 6" with ↑ ↓, only on an undated, upcoming milestone (`b4`; decision 2), counting milestones only, not the goal, so one sheet can read "Milestone 3 of 7" and "3rd of 6" (as `b3` and `b4` do: the heading places it on the timeline, Order among the milestones);
   - **Delete milestone**, last, as now; **Save**; **Cancel** in the header.
3. **Save is a plain edit** (decision 3): the line, the date, and the order if ↑ ↓ moved it. The status doesn't change and no other milestone moves; a dated one sorts into place. A not-yet milestone stays not yet, and its card stays until Keep, Move or Adjust.
4. **↑ ↓ apply on Save** (decision 1), moving the milestone among the upcoming ones only (decision 2): ↑ is off when the one above is hit or not yet (or it's first), ↓ off when it's last. So an undated milestone can become Next when Next is upcoming, never in front of a not-yet one.
5. **+ Add milestone** opens the same sheet as **"New milestone"** (`b4`): Measurable line, Date (optional) and, while there's no date, Order, starting last ("6th of 6"). Save adds it, then moves it if ↑ ↓ were used. Its id is made once, when the sheet opens, so a Save tried again after a failed move repeats the same add (the API keeps one) and only the move is sent anew.
6. **The not-yet card's Move and Adjust** are unchanged: the milestone goes back to upcoming, and a later date pushes the later dated milestones out, up to the deadline.
7. **Save waits for the server,** adding included, then reads the goal again (`saveThenReload`, as Edit goal does, #114): the sheet closes once it's saved. Only the server knows the new order, and Save may be two calls. A failed save keeps the sheet open with what was typed and "Couldn't save that. Try again."; the page shows the server's record, so a half-done save (added but not moved) shows as it is. Today's add, shown at once (`saveOptimistically`), goes. Every milestone write needs a connection, as now: none is queued.
8. **Gone:** `AddMilestoneSheet` (its form becomes the sheet's); the title-only `MilestoneSheet` becomes the form.

## What API #73 gives

Merged 2026-12-07; the API's rules are in its spec [`milestone-order`](../../api/specs/milestone-order.md). What the front end relies on:

- **Order.** The goal's page returns milestones in timeline order: hit and not-yet ones first, then the upcoming ones, where a dated one is placed by its date when it's added or its date changes and an undated one sits where it was put. Nothing else moves on its own. The front end shows the order as sent and never works it out; the mock imitates it.
- **The two cases, settled as recommended:** a dated milestone goes just before the first later dated upcoming one, so an undated one stays after the one it was placed after; a hit milestone doesn't re-sort when its date is edited (decision 5 stands).
- **A plain edit:** `updateMilestone` (`PATCH /api/milestones/{id}`, line and date): status unchanged, nothing pushed; an upcoming one whose date changed sorts into place.
- **The not-yet follow-up:** `adjustMilestone` (`POST /api/milestones/{id}/adjust`, line and date, sent whole): back to upcoming, later dated ones pushed out up to the deadline, and the milestone stays where it is. Keep the date stays `keepMilestone`. Until this ships, the card's Move and Adjust send the plain edit, so the card stays until Keep: this closes that gap.
- **Reorder:** `reorderMilestones` (`POST /api/goals/{id}/milestones/reorder`, every id in order): only undated upcoming milestones may move, among the upcoming ones; anything else is a 409 ("Only a milestone with no date can be moved.").
- **Add:** `addMilestone` (`PUT /api/milestones/{id}`): a dated one sorts in (never before a hit or not-yet one); an undated one goes last. The same id sent again returns the page as it is.
- **Dates can sit out of order** in one case (API decision 3): an upcoming milestone dated before a not-yet one stays after it, and still does once that one is kept. The timeline shows the order as sent.

`flows.md` flow 6 and `data-model.md` (milestones' position) were updated with #73; this spec adds the sheet to them.

## Not in this

- Edit goal and the Start and Goal rows (#114, done); a one-off goal's steps (#113, done).
- Queueing milestone writes offline.
- Changing when Move and Adjust push later milestones (the brief leaves that as is, to revisit after use).

## Scope

**In:**

- `src/domain/goalDetail.ts` (or a new `domain/milestoneSheet.ts` if it grows): the sheet's offer (Check in, Order, read-only), "Milestone 2 of 6", "3rd of 6", which of ↑ ↓ are on, the order after a move, the date note; "Not yet · Next" on the row. No optimistic edit: the order comes from the server (item 7), so `withMilestone` goes.
- `src/components/MilestoneSheet.tsx`: rewritten as the form, for a new milestone or an existing one. `AddMilestoneSheet.tsx` removed.
- `src/hooks/useGoal.ts`: `editMilestone(id, draft, order?)`, `addMilestone(draft, order?)` with the id made when the sheet opens, both through `saveThenReload`; the not-yet card's Move and Adjust on the follow-up call.
- `src/api/client.ts`, `realGoals.ts`: `addMilestone` taking the id from its caller, `updateMilestone` (plain), `adjustMilestone`, `reorderMilestones`; the mock keeps the API's order and refuses a reorder the API would.
- `src/screens/GoalDetail.tsx`: one sheet for tap and + Add milestone.
- Tests: `domain/goalDetail.test.ts`, `components/MilestoneSheet.test.tsx`, `screens/GoalDetail.test.tsx`, the mock client's tests.
- Docs: `docs/screens/README.md` (the milestone row's sheet, + Add milestone), `docs/flows.md` flow 6 (order, editing, not yet), `docs/checks/03-milestones.md`, the brief's status line, `specs/README.md`.

**Out:** the API (#73).

## Decisions

Settled by Jan, 2026-12-07, as recommended (5 to 7 were open questions).

1. **Order ↑ ↓ apply on Save,** not at once as a step's do (spec 113). The new-milestone sheet needs Order before anything is saved, and milestone writes aren't queued anyway, so one rule covers both: Save sends the edit (or the add), then the reorder.
2. **An undated milestone moves among the upcoming ones only.** It can't pass a hit or not-yet milestone, so the timeline's history stays put and a not-yet milestone stays Next until it's hit (flow 6). It can still become Next when Next is upcoming, which is the point of #73.
3. **The sheet's Save doesn't change a not-yet milestone's status or push others.** Only the not-yet card's Move and Adjust do. #73 therefore splits today's `PATCH` into a plain edit and the follow-up.
4. **The API contract lived here at first;** #73 then got its own spec (`milestone-order`), which holds the API's rules. "What API #73 gives" is what this side relies on.

5. **A hit milestone's sheet:** line and date editable (fixing a typo), no Check in, no Order. Whether a new date re-sorts it is #73's call (recommended: it doesn't; see "Needs from API #73").
6. **A paused, reached or ended goal:** as now: the sheet is read-only with Delete only, and no + Add milestone (only on a current goal, as today).
7. **A date hides Order:** Order hides as soon as a date is entered; clearing the date shows it again from where the milestone sits.

## Commands

```bash
source ~/.nvm/nvm.sh && nvm use
npm test
npm run lint
npm run build
npm run api:types
```

## Testing

Vitest with Testing Library, as now. The rules (heading, Order label, ↑ ↓ limits, the order after a move, the optimistic edit) in `domain/*.test.ts` without React; the form in `MilestoneSheet.test.tsx`; the page end to end through the mock client in `GoalDetail.test.tsx`: tap a dated milestone and change its date (it re-sorts, the others stay), a failed move after an add tried again (one milestone, moved), add an undated one and move it up to become Next, edit a not-yet milestone (it stays "Not yet · Next", the card stays), ↑ off below a not-yet one. A Sonnet agent runs the updated checks in the browser against the API.

## Boundaries

- Always: run tests, lint and build before saying done; update docs and checks in the same PR; keep rules in `domain/`, components only render.
- Ask first: an API change beyond what's listed for #73, a new dependency.
- Never: commit to main; queue milestone writes; work out the order on the phone (the server's order is shown as sent).

## Success criteria

- [ ] Tapping any milestone opens its sheet with "Milestone N of M", line, optional date and Delete; Check in on Next only.
- [ ] Dated milestones sort by date on save, and no other milestone moves; undated upcoming ones have ↑ ↓, applied on Save, never above a hit or not-yet one.
- [ ] A not-yet milestone reads "Not yet · Next", stays Next, and stays not yet after its sheet is saved.
- [ ] + Add milestone opens "New milestone", with Order while undated.
- [ ] `AddMilestoneSheet` is gone; tests, lint and build pass; screens README, flow 6 and checks updated.
