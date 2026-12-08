# 122: Tie every control to its visible label

Each task: failing test first, then the fix; `npm test`, `npm run lint`, `tsc` and `npm run build` green; one commit.

- [ ] 1. `src/test/labels.ts`: `expectVisibleLabels(container, { except })`, with its own tests.
- [ ] 2. The Add sheet's forms (`TaskForm`, `GoalForm`, `TargetFields`, `ChoiceChips`, `RecurringForm`, `AspirationForm`, `TimeField`): the guard in each test; fix what fails.
- [ ] Checkpoint 1: tests, lint, tsc, build by a Sonnet agent.
- [ ] 3. The sheets (`TaskSheet`, `EditGoalSheet`, `AspirationEditSheet`, `MilestoneSheet`, `CheckInSheet`, `ReopenSheet`, `PushBackSheet`, `RetireSheet`, `SessionEndedSheet`, `ValueSheet`) and `Settings`, `SignIn`: the guard in each test; fix what fails.
- [ ] 4. Docs: LABEL-01 in `../docs/checks/`, the checks README, the brief's status line, the specs README.
- [ ] Checkpoint 2: tests, lint, tsc, build; accessibility-tree check run by a Sonnet agent at iPhone width on the real API.
