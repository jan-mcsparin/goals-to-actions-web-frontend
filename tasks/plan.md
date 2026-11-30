# Implementation Plan: Coming up (#83)

Spec: [`../specs/083-coming-up.md`](../specs/083-coming-up.md). Issue: [#83](https://github.com/jan-mcsparin/goals-to-actions-web-frontend/issues/83). Tasks: [`todo.md`](todo.md). (Plans for earlier specs are in git history.)

## Overview

A Coming up page with the next 12 weeks (range, markers, fullness bar, counts; the first two open with their dated tasks, check-ins and deadlines by day), reached from every week's header on Week and from a new last line on Today ("Coming up: Haircut · Wed at 4:30 p.m. ›", from the stored week's `nextUp`). Read online only. Front end only: one PR, branch `coming-up`, closes #83. Docs in a root-repo PR after it.

## Architecture decisions

- **Types first.** `npm run api:types` brings in `ComingUp`, `ComingUpWeek` and `Week.nextUp` (required, nullable). The mock's `getWeek` must send `nextUp` from task 1 so the build stays green; it sends `null` until task 3 fills it.
- **`ComingUpRead`** (hand-written in `types.ts`): `{ weeks: ComingUpWeek[]; oneOffGoalIds: string[] }`. `realPlan.getComingUp` reads `/coming-up` and `listGoals` side by side, as `realAspirations.ts` does. The mock builds the same from its store.
- **Navigation shapes** (`storage/navigation.ts`):
  - `ComingUpOrigin = { screen: 'today' } | { screen: 'week'; week?: string }`; `{ screen: 'comingUp'; from: ComingUpOrigin }`.
  - `day` gains an optional `from: ComingUpScreen` (the whole Coming up screen, so back from Coming up still knows its own origin); `GoalOrigin` gains `ComingUpScreen`.
  - `tabOf`: Coming up is its origin's tab; a day or goal opened from it is Coming up's tab.
  - Parsing: a bad `from` on `comingUp` falls back to Today; a bad `from` on a day drops it (the day still opens).
- **Domain** (`domain/comingUp.ts`): `markerLine`, `comingUpDays(week, oneOffGoalIds)` returns days `{ date, label: 'Wed 25', rows }`, each row `{ key, kind: 'task' | 'checkIn' | 'deadline', title, detail?, opens: { day } | { goalId } }`; tasks then check-ins then deadlines within a day. `initiallyOpen(index)`, `nextUpLine(nextUp, today)`. Times reuse `timeLabel` from `today.ts`. A stored week from before this change has no `nextUp`: `nextUpLine` treats `undefined` as none.
- **Hook** (`hooks/useComingUp.ts`): reads on open, never through `useLoaded`'s kept responses or `planStore`; the open rows as a `Set` of weeks seeded by `initiallyOpen`; a failure gives the offline line.
- **Screen** reuses `BackLink`, `FullnessBar`, `CountsLine`, `weekRange`. Back label: "Week" or "Today" by origin.
- **Week's link:** `WeekTop` gains Coming up ›, always shown, right-aligned on the `week-links` row with This week.
- **Today's line** comes from `useDay` (only when `isToday` and the day is the Today screen, i.e. no `onBack`); the Day screen gets `onOpenComingUp`. The day's back label becomes "Coming up" when opened from it (`useDay` already gives `weekTitle`; Day takes an optional `backLabel`).

## Task list

Each task leaves tests, lint and build passing and is its own commit.

1. **Types.** Regenerate `openapi.ts`; name `ComingUp`, `ComingUpWeek`; hand-write `ComingUpRead`; mock `getWeek` sends `nextUp: null`. Files: `api/openapi.ts`, `api/types.ts`, `api/client.ts`. Verify: build, existing suite.
2. **The wording.** `domain/comingUp.ts` and its tests: marker line, merged and ordered days, each second line and target, empty week, first two open, `nextUpLine` (time, due, 6 vs 7 days out, today/past, none, undefined). Files: `domain/comingUp.ts`, `domain/comingUp.test.ts`.
3. **The read.** `getComingUp()` real (asks `/coming-up` and `/goals`) and mock (12 weeks from next week; counts as the mock's `getWeek` gives; pinned and due hand-added tasks, check-ins, deadlines); the mock's `nextUp` on the current week. Files: `api/realPlan.ts`, `api/realPlan.test.ts`, `api/client.ts`, `api/client.test.ts`, maybe `api/mockWeek.ts`.

   **Checkpoint:** full suite, lint, build.

4. **Navigation.** The new screen and origins, parsing, `tabOf`. Files: `storage/navigation.ts`, `storage/navigation.test.ts`, `hooks/useNavigation.ts` if it re-exports types.
5. **The hook.** `useComingUp`: read once, never stored, toggling, offline line. Files: `hooks/useComingUp.ts`, `hooks/useComingUp.test.tsx`.
6. **The page.** `ComingUp.tsx` + CSS; wired in `App.tsx` (back, a day and a goal opened from it, See the week ›). Files: `screens/ComingUp.tsx`, `screens/ComingUp.css`, `screens/ComingUp.test.tsx`, `App.tsx`.
7. **Getting there.** Week's Coming up › on every week; Today's last line; a day opened from Coming up says "‹ Coming up" and returns there; GoalDetail's back label from Coming up. Files: `screens/Week.tsx`, `Week.css`, `Week.test.tsx`, `screens/Day.tsx`, `Day.css`, `hooks/useDay.ts`, `screens/Day.test.tsx`, `App.tsx`, `components/BackLink.tsx` if it names origins.

   **Checkpoint:** full suite, lint, build; `npm run dev:mock` end to end in tests.

8. **Docs.** Front end: `specs/README.md`, the spec's status, `CLAUDE.md` (Coming up is read online only; screens list). Root repo (separate PR after): `docs/screens/README.md`, `docs/flows.md` flow 9, the brief's status line, ADR-010 one line.
9. **The check.** A Sonnet agent at 390 px against the local API and dev server (already running), as the spec's Testing says; findings fixed or reported; a "Checked" note in the spec.

Then a review step before the PR is merged.

## Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| A stored week from before this change lacks `nextUp` | Low | `nextUpLine` takes `undefined` as none; the next read fills it. Tested. |
| Nested `from` (goal → Coming up → Week) grows the remembered screen | Low | One level only: a day or goal from Coming up keeps Coming up's screen; Coming up keeps its origin. Parsing rejects anything deeper. |
| The local API has no step, due task or check-in in the next 12 weeks | Med | The agent makes them, named "Verification: …", and reports what it made. |
| Marker line overflows at 390 px | Low | Only the marker text has `min-width: 0; text-overflow: ellipsis`; checked live. |

## Open questions

None.
