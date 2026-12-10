# Script the remaining checks

Each batch: a tracking issue; tests that pass, plus a mutation per rule to see each fail; Scripted lines in the docs; a Sonnet verification (lint, tsc, unit, build, e2e ×3, `--repeat-each 5`); the PR pair.

- [x] 1. Milestones (MS-01–17): `e2e/milestones.spec.ts`
- [x] 2. Recurring (REC-01–15): `e2e/recurring.spec.ts`
- [x] 3. Quitting and one-off (QUIT-01–08, ONE-01–11): `e2e/quitting.spec.ts`, `e2e/one-off.spec.ts`
- [x] 4. Deleting, Labels, the rest of Today (DEL-01–10, LABEL-01, TODAY-04, TODAY-17): `e2e/deleting.spec.ts`, `e2e/labels.spec.ts`, `e2e/today.spec.ts`
- [x] 5. Needs time (TIME-01–03, 06, 07, 08–13): `e2e/needs-time.spec.ts`
- [x] 6. Sign-in and offline (SIGN-01, 02, 04; OFF-01b, 03, 04; SESS-01–03; OUT-01–03; PHONE-05): `e2e/sign-in.spec.ts`, `e2e/offline.spec.ts`
