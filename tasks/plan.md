# Plan: a first step for a new account, and no blank pages (#116)

From the [brief](../../docs/briefs/design-review-round-1.md), part C; screens `c1`–`c4`; wording from `../docs/prototype/round-1.dc.html`. No spec: the specs README says #116's acceptance criteria are its spec. No API change: everything comes from reads the app already makes.

## What's already there

- **An empty Today** already hides "0 of 0 done" and the bar (`Day.tsx`, `isEmpty`; tested in `Day.test.tsx`, "shows a warm empty state"). Nothing to build; the check covers it.
- **Add a goal for this** after an aspiration saves exists (`AspirationSaved`); only its words change to `c4`'s.
- **Plan next week and Re-plan** aren't on Week yet (#118, #123). Nothing to hide now; those issues get a note to stay hidden while the start card shows.

## Decisions

1. **The start card has two steps**, as in the prototype, worked out from the Aspirations tab's read (`getAspirations`):
   - **No aspirations:** "Start with what matters to you", "Name an aspiration: who you want to be, or what you want your life to have. Goals go under it, and your days fill from them.", **Name your first aspiration** (Add, Aspiration tab).
   - **Aspirations but no goals at all:** "Next: a goal for <first active aspiration>", "A goal is something you can measure on the way there. Its weekly target is what fills your days.", **Add a goal** (Add, Goal tab, that aspiration).
   - **Any goal** (in any state, under an aspiration or not): no card. Retired aspirations count as aspirations, so a returning person isn't treated as new.

   It's worked out from the data, with no "new account" flag, so someone who deletes every goal sees the goal step again. That's the empty state saying where to start, not a prompt.
2. **Where it shows:** Today, above the day (and its empty line); the Aspirations tab, in place of today's "Nothing here yet…" line; Week, as the one-line "Your weeks fill from your goals." with **Name your first aspiration ›** (or **Add a goal ›**), between the header and Days.
3. **Week hides its counts line and bar while the card shows**, the first-run condition, rather than whenever the counts are zero.
4. **Today and Week get the card from the Aspirations tab's read**, under the same kept key (`useLoaded('aspirations', …)`), so it shows from the phone at once and refreshes behind. That's one more small read when they open; it doesn't hold anything up. It reads again when the Add sheet saves (App's `revision`).
5. **Loading:** each screen, while nothing is shown and nothing has failed, shows its heading (where it has one before data) and a quiet "Loading…", which fades in after about 0.4 s. A kept response from the phone appears in milliseconds, so most opens never show it. One shared component, `components/Loading.tsx`; the `aria-busy` the screens already set stays.
6. **After an aspiration saves:** "**Be fit** is saved." and "Next, a goal: something you can measure on the way there.", then Done · **Add a goal for this** (`c4`).

## Tasks

1. **Start step rules.** `domain/startStep.ts`: `startStep(overview) → { kind: 'aspiration' } | { kind: 'goal', aspirationId, name } | undefined`, with the card's words. Tests: none, retired only, aspirations and no goals, other goals only, a goal under one. `hooks/useStartStep.ts` reads it for Today and Week.
2. **The card on Today and the Aspirations tab.** `components/StartCard.tsx` (+ css): title, text, button that opens Add on the right tab. Today above the day, in every state of the day; Aspirations in place of the empty line. Page tests for both.
3. **Week's pointer and counts.** The one line with its link; counts line and bar hidden while it shows. Page tests.
4. **The saved aspiration's words** (`AspirationSaved`, given the name). Test.
5. **Loading states.** `components/Loading.tsx` (+ css with the delayed fade); used by Day, Week, Coming up, Aspirations, Aspiration, Keep life running, Goal detail and Settings. A test per screen that the line shows before the read settles.
   - Checkpoint: tests, lint, build (Sonnet agent).
6. **Docs** (parent repo, own branch): screens README (the start card on Today, Aspirations, Week; loading; the saved line); checks ASP-01 and ASP-02 rewritten, and a first-run check (fresh user: Today, Week, Aspirations, then an aspiration, then a goal). Brief status. A note on #118 and #123.
   - Review, with fixes.
7. **The check at 390 × 844** by a Sonnet agent on a fresh user, then the PRs (web-frontend closes #116; the docs PR).

## Files

New: `domain/startStep.ts` (+ test), `hooks/useStartStep.ts`, `components/StartCard.tsx` (+ css), `components/Loading.tsx` (+ css). Changed: `screens/Day.tsx`, `Week.tsx`, `Aspirations.tsx`, `Aspiration.tsx`, `Upkeep.tsx`, `GoalDetail.tsx`, `ComingUp.tsx`, `Settings.tsx` and their tests, `components/AspirationForm.tsx`, `App.tsx` (the card's Add openings, `revision`).

## Risks

- **A flash of "Loading…"** on fast opens: the delayed fade-in covers it; the check looks for it.
- **Today's extra read** could fail offline: a failure just means no card, and Today says nothing about it.
