# Implementation plan: tie every control to its visible label (#122)

## Overview

Design review round 1, table F, L9. The three gaps the review named are already closed by later work:

| Criterion | Where | Closed by |
|---|---|---|
| "What's this for?" named by its label | `GoalForm` (ChoiceChips legend), `EditGoalSheet` (`<label for>`) | 20562ea, dcf7139 (2026-12-07) |
| "Under an aspiration" named by its label | `RecurringForm` (`<label for>`) | already so; tests find it by name |
| "Goal" named by its label | `TaskForm` (ChoiceChips legend), `GoalForm`, `EditGoalSheet` | already so |
| The aspiration Name field has a real label | `AspirationForm` "Name", `GoalForm` "Aspiration name" | fb10151, 20562ea |
| The urge group has a visible label | `QuitDayRow` "Urge (optional)" | #120 (M6) |

Tests already find each of these by its name. What's left is the issue's title, *every* control, and its last criterion, a check run. So this work adds a guard that fails when a form control has no visible label, applies it to every component with inputs, selects or textareas (19 of them), fixes what it finds, and runs the accessibility-tree check.

## Architecture decisions

- **No new dependency.** The guard is a small test helper over the DOM, not axe-core: for each `input`, `select` and `textarea` (not `type=hidden`), the name must come from visible text: a `<label>` (`element.labels`, so a radio needs its own) or an `aria-labelledby` element with text. A fieldset's legend names the group, not each choice.
- **Named exceptions, listed in the helper's call, not silenced globally.** Two controls are named by `aria-label` on purpose, because the sheet already shows what they are:
  - `TaskSheet`'s name field: it is the sheet's title, written in place.
  - `TimeField`'s "By or at" select: it sits inside "Time (optional)", and its visible text is the choice itself.
- **Button groups are out of scope.** "Repeats", "Kind of goal" and "What to add" are groups of buttons; each button's visible text is its name. A group's `aria-label` isn't a control's label.

## Task list

### Phase 1: the guard and the forms
- [ ] 1. `src/test/labels.ts`: `unlabelledControls(container, { except?: string[] })`, returning the controls without one, with its own tests (a labelled input passes; a placeholder-only input, an `aria-label`-only select and an unlabelled radio fail; an excepted name passes).
- [ ] 2. The Add sheet's forms: `TaskForm`, `GoalForm` (including `TargetFields`, `ChoiceChips`, the new-aspiration name), `RecurringForm`, `AspirationForm`, `TimeField`. Call the guard from each component's existing test; fix what fails.
- [ ] Checkpoint 1: tests, lint, tsc, build by a Sonnet agent.

### Phase 2: the sheets and screens
- [ ] 3. The sheets: `TaskSheet`, `EditGoalSheet`, `AspirationEditSheet`, `MilestoneSheet`, `CheckInSheet`, `ReopenSheet`, `PushBackSheet`, `RetireSheet`, `SessionEndedSheet`, `ValueSheet`; and the screens `Settings`, `SignIn`. Same: the guard in each test, fix what fails.
- [ ] 4. Docs: a check in `../docs/checks/` (LABEL-01: on each sheet with a form, every control's name in the accessibility tree is the label you see), noted in the checks README; the brief's status line; the specs README.
- [ ] Checkpoint 2: tests, lint, tsc, build, and the check run by a Sonnet agent at iPhone width on the real API (verification user): read the accessibility tree of the Add sheet's four tabs, the task sheet, Edit goal, Edit aspiration, the milestone and check-in sheets, and Settings. Every control has a name, and it is the visible label.

## Acceptance (from the issue)
- "What's this for?", "Under an aspiration" and "Goal" named by their visible labels. Done; held by tasks 2–3.
- The aspiration Name field has a real label. Done; held by task 2.
- The urge group has a visible label. Done in #120.
- Checked in a check run via the accessibility tree. Checkpoint 2.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| A component's test doesn't render all its branches (fixed vs flexible, the new-aspiration field) | Low | Call the guard in the test that shows that branch. |
| The guard finds more than a few gaps | Low | Each fix is a `<label for>` or `aria-labelledby`; if one needs a new visible label, it's copy to agree first. |

## Open questions
- None blocking. The two exceptions above stay with `aria-label` unless you'd rather they got visible labels.
