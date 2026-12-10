# Implementation plan: script the remaining checks

## Overview

The spec is `specs/152-e2e-harness.md` (ADR-015). The requirements are the checks themselves, in `../docs/checks/`. Week, later weeks, Today (all but two checks), Aspirations and Goals are scripted. This plan scripts what's left.

**In:**
- 03 Milestones, 04 Recurring, 08 Quitting and one-off, 09 Deleting, 13 Labels.
- TODAY-04 and TODAY-17.
- The rest of 10 Sign-in and offline (except SIGN-06) and of 11 Needs time.
- PHONE-05 (coming back where it was), as a reload.

**Out:**
- 12 On the phone, except PHONE-05, and the FEEL checks: they need a real iPhone or Jan's judgment.
- SIGN-06: it needs the API started with `LOCAL_SIGN_IN_ORIGIN`.

**Principle:** script user-visible behaviour even when a unit test already covers it, since unit tests are rewritten in a refactor. Use one representative case per rule; the combinations stay in the unit tests. Class selectors are fine.

## Architecture decisions

- **One spec file per check doc, as now:**
  - New: `milestones`, `recurring`, `quitting`, `one-off`, `deleting` and `labels`.
  - Added to: `today`, `needs-time`, `offline` and `sign-in`.
  - New helpers go in `seed.ts` and `screens.ts`.
- **A test follows one journey through several checks,** as `goals.spec.ts` does, to keep seeds and run time down.
- **No new dependency.** LABEL-01 runs in the browser: each control's accessible name must be its visible label, with the same rule and the same two exceptions as `src/test/labels.ts`. It doesn't use axe-core.
- **A session ending (SESS-01–03) is made by clearing the session cookie.** The next write gets 401, as it would after `end-sessions`, so the API needs no change.
- **Real bugs are marked `test.fail` and filed:** a tracking comment, the bug issue added to the project as Todo, and no fix in the tests PR.

## Process, per batch

1. A tracking issue, added to project #2 as In Progress.
2. A branch named `e2e-<area>-checks` in both repos. Each front-end branch starts from the previous batch's branch if that one isn't merged yet, so shared helpers don't conflict. **Stacked PRs are retargeted before merging.**
3. Tests: run each new test to see it pass, then mutate the app once per rule to see it fail, then restore.
4. Docs: a **Scripted:** line on each check, naming any part still left for an agent.
5. Verification by a Sonnet agent: lint, e2e tsc, unit tests, build, 3 full e2e runs, and `--repeat-each 5` on the new specs.
6. Open the PR pair, both on the project as In Progress. Jan merges.

## Task list

| # | Batch | Checks | New tests (about) |
|---|---|---|---|
| 1 | Milestones | MS-01–17 | 7 |
| 2 | Recurring | REC-01–15 | 7 |
| 3 | Quitting and one-off | QUIT-01–08, ONE-01–11 | 7 |
| 4 | Deleting, Labels, the rest of Today | DEL-01–10, LABEL-01, TODAY-04, TODAY-17 | 6 |
| 5 | Needs time | TIME-01–03, 06, 07 (Keep, Reschedule), 08–13 | 8 |
| 6 | Sign-in and offline | SIGN-01, 02, 04; OFF-01b, 03, 04; SESS-01–03; OUT-01–03; PHONE-05 | 7 |

Each batch ends with a checkpoint: the Sonnet verification, then the PR pair.

## Risks

- **Flakiness grows with the suite.** Each batch is run 5× repeated. A flake is fixed in its batch and never retried away.
- **Run time:** about 111 tests now, about 155 after. Time is measured after each batch. If a full run passes about 10 minutes, raise it with Jan; don't change CI on my own.
- **TIME checks with long gaps** (a skipped week, two week-closes) need several clock jumps in one test. If the clock fixture can't do one, stop and ask.
