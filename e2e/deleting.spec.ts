import type { Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openGoal, openWeek } from './screens'
import type { Seed } from './seed'

// Deleting and removing (DEL-01 to 10, in ../docs/checks/09-deleting.md). Every test starts on
// Wednesday 16 Dec 2026 at 9 a.m. DEL-04 (a milestone) is MS-14 in milestones.spec.ts.
const TODAY = '2026-12-16'
const WEEK = '2026-12-14'

/** The checks' setup: "Be strong" with a milestone and 3 sessions, and "Stretch" twice a week,
 * under "Be fit"; "Call the dentist" on today and "Pay rent" in the bank. */
async function setUp(seed: Seed) {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    aspirationId: fit,
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })
  await seed.milestone({ goalId: strong, measurableLine: 'bench 155', targetDate: '2027-01-06' })
  await seed.item({ name: 'Stretch', schedule: { kind: 'flexible', times: 2, period: 'week' }, aspirationId: fit, startsOn: TODAY })
  await seed.task({ title: 'Call the dentist', day: TODAY })
  await seed.task({ title: 'Pay rent' })
  return { fit, strong }
}

const tasksTitled = async (seed: Seed, title: string) => (await seed.week(WEEK)).tasks.filter((task) => task.title === title)
const sheet = (page: Page) => page.getByRole('dialog')
const ask = (page: Page, question: string) => page.getByRole('dialog', { name: question })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

async function openTaskSheet(page: Page, title: string) {
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(sheet(page)).toBeVisible()
  return sheet(page)
}

// DEL-01 Delete is always last, and asks once; DEL-02 A task on a day; DEL-03 A task in the bank
test("a task's Delete is its sheet's last choice, asks once with Cancel first, and takes it away", async ({ page, seed }) => {
  await setUp(seed)
  await openApp(page)

  const dentist = await openTaskSheet(page, 'Call the dentist')
  await expect(dentist.locator('.task-sheet-actions button').last()).toHaveText('Delete (made by mistake)')
  await dentist.getByRole('button', { name: 'Delete (made by mistake)' }).click()
  const question = ask(page, 'Delete “Call the dentist”? It goes as if it was never made.')
  await expect(question.getByRole('button')).toHaveText(['Cancel', 'Delete'])
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('checkbox', { name: 'Call the dentist' })).toBeVisible()

  await (await openTaskSheet(page, 'Call the dentist')).getByRole('button', { name: 'Delete (made by mistake)' }).click()
  await question.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('checkbox', { name: 'Call the dentist' })).toHaveCount(0)
  expect(await tasksTitled(seed, 'Call the dentist')).toEqual([])
  await openWeek(page)
  await expect(page.getByRole('region', { name: 'Days' })).not.toContainText('Call the dentist')

  // DEL-03
  const bank = page.getByRole('region', { name: 'Bank' })
  await bank.getByRole('button', { name: 'Pay rent', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Delete (made by mistake)' }).click()
  await ask(page, 'Delete “Pay rent”? It goes as if it was never made.').getByRole('button', { name: 'Delete' }).click()
  await expect(bank).not.toContainText('Pay rent')
  expect(await tasksTitled(seed, 'Pay rent')).toEqual([])
})

// DEL-05 A recurring item
test("deleting a recurring item takes its open tasks, and its done one stays", async ({ page, seed }) => {
  await setUp(seed)
  const [first] = await tasksTitled(seed, 'Stretch')
  if (first.plannedDay !== TODAY) await seed.place(first.id, { week: WEEK, day: TODAY })
  await openApp(page)
  await page.getByRole('checkbox', { name: 'Stretch' }).click()
  await expect.poll(async () => (await tasksTitled(seed, 'Stretch')).map((task) => task.state).sort()).toEqual(['done', 'open'])

  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await page.getByRole('region', { name: 'Recurring' }).getByRole('button', { name: /Stretch/ }).click()
  const edit = page.getByRole('dialog', { name: 'Edit recurring item' })
  await expect(edit.locator('.recurring-edit-more button').last()).toHaveText('Delete')
  await edit.getByRole('button', { name: 'Delete' }).click()
  const question = ask(page, 'Delete “Stretch”? Its open tasks go with it; the ones done stay in your history.')
  await expect(question.getByRole('button')).toHaveText(['Cancel', 'Delete'])
  await question.getByRole('button', { name: 'Delete' }).click()

  await expect(page.getByRole('region', { name: 'Recurring' })).toHaveCount(0)
  const left = await tasksTitled(seed, 'Stretch')
  expect(left.map((task) => [task.plannedDay, task.state])).toEqual([[TODAY, 'done']])
  await goTo(page, 'Today')
  await expect(page.getByRole('checkbox', { name: 'Stretch' })).toBeChecked()
})

// DEL-06 A goal, DEL-07 An aspiration
test('a goal goes with its sessions and says no undo; an aspiration goes and leaves its goals and items', async ({
  page,
  seed,
}) => {
  const { fit, strong } = await setUp(seed)
  await seed.goal({ label: 'Run far', measurableLine: 'a half marathon', type: 'oneOff', aspirationId: fit })
  await openApp(page)
  await openGoal(page, 'Be strong')

  await page.getByRole('button', { name: 'Delete goal' }).click()
  const question = ask(page, "Delete “Be strong”? Its tasks, milestones and check-ins go with it. There's no undo.")
  await expect(question.getByRole('button')).toHaveText(['Cancel', 'Delete'])
  await question.getByRole('button', { name: 'Delete' }).click()
  // Back where it was opened from.
  await expect(heading(page)).toHaveText('Aspirations')
  await expect(page.getByRole('main')).not.toContainText('Be strong')
  expect((await seed.week(WEEK)).tasks.filter((task) => task.goalId === strong)).toEqual([])

  // DEL-07
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await page.getByRole('button', { name: 'Edit name and why' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit name and why' })
  await expect(edit.getByRole('button').last()).toHaveText('Delete aspiration')
  await edit.getByRole('button', { name: 'Delete aspiration' }).click()
  const asked = ask(page, 'Delete “Be fit”? Its goals and recurring items stay, with no aspiration.')
  await expect(asked).not.toContainText('undo')
  await asked.getByRole('button', { name: 'Delete' }).click()

  await expect(heading(page)).toHaveText('Aspirations')
  await expect(page.getByRole('button', { name: 'Be fit', exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Other goals' })).toContainText('Run far')
  await page.getByRole('button', { name: /^Keep life running/ }).click()
  await expect(page.locator('.upkeep-row', { hasText: 'Stretch' })).toBeVisible()
})

// DEL-10 No Delete on what the app made
test('a goal session and a recurring task offer Not this time, never Delete', async ({ page, seed }) => {
  const { strong } = await setUp(seed)
  const sessions = (await seed.week(WEEK)).tasks.filter((task) => task.goalId === strong)
  if (!sessions.some((task) => task.plannedDay === TODAY)) await seed.place(sessions[0].id, { week: WEEK, day: TODAY })
  const [stretch] = await tasksTitled(seed, 'Stretch')
  if (stretch.plannedDay !== TODAY) await seed.place(stretch.id, { week: WEEK, day: TODAY })
  await openApp(page)

  for (const title of ['Lifting session', 'Stretch']) {
    const opened = await openTaskSheet(page, title)
    await expect(opened.getByRole('button', { name: /Delete/ })).toHaveCount(0)
    await expect(opened.getByRole('button', { name: 'Not this time' })).toBeVisible()
    await opened.getByRole('button', { name: 'Cancel' }).click()
    await expect(opened).toBeHidden()
  }
})

test.describe('with the service worker off, so a request can fail as offline', () => {
  test.use({ serviceWorkers: 'block' })

  /** Offline as a dropped connection is: the request fails at once (WebKit's emulation can hang). */
  async function goOffline(page: Page) {
    await page.context().setOffline(true)
    await page.route('**/api/**', (route) => route.abort('internetdisconnected'))
  }
  async function goOnline(page: Page) {
    await page.unroute('**/api/**')
    await page.context().setOffline(false)
  }

  // DEL-08 Delete needs a connection
  test('a delete offline changes nothing and says it couldn’t', async ({ page, seed }) => {
    await setUp(seed)
    await openApp(page)
    await goOffline(page)
    await (await openTaskSheet(page, 'Call the dentist')).getByRole('button', { name: 'Delete (made by mistake)' }).click()
    await ask(page, 'Delete “Call the dentist”? It goes as if it was never made.').getByRole('button', { name: 'Delete' }).click()

    await expect(page.getByText("Couldn't delete that. Try again.")).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Call the dentist' })).toBeVisible()
    await goOnline(page)
    expect(await tasksTitled(seed, 'Call the dentist')).toHaveLength(1)
  })

  // DEL-09 Not doing it is a drop, not a delete
  test('Not doing it, just above Delete, drops a task and keeps it in history; offline it fails as Delete does', async ({
    page,
    seed,
  }) => {
    await setUp(seed)
    await seed.task({ title: 'Dentist cleaning', day: '2026-12-19' })
    await seed.task({ title: 'Fix the gate', day: '2026-12-19' })
    await openWeek(page)
    const saturday = page.getByRole('region', { name: 'Days' }).getByRole('button', { name: /^Sat / })
    await saturday.click()

    const cleaning = await openTaskSheet(page, 'Dentist cleaning')
    const actions = await cleaning.locator('.task-sheet-actions button').allTextContents()
    expect(actions.slice(-2)).toEqual(['Not doing it', 'Delete (made by mistake)'])
    await cleaning.getByRole('button', { name: 'Not doing it' }).click()
    const question = ask(page, 'Not doing “Dentist cleaning”? It stays in your history, and nothing counts against you.')
    await expect(question.getByRole('button')).toHaveText(['Cancel', 'Not doing it'])
    await question.getByRole('button', { name: 'Not doing it' }).click()
    await expect(page.getByRole('checkbox', { name: 'Dentist cleaning' })).toHaveCount(0)
    // A dropped task leaves the week as the server sends it, as a deleted one does.
    await expect.poll(async () => tasksTitled(seed, 'Dentist cleaning')).toEqual([])

    await goOffline(page)
    await (await openTaskSheet(page, 'Fix the gate')).getByRole('button', { name: 'Not doing it' }).click()
    await ask(page, 'Not doing “Fix the gate”? It stays in your history, and nothing counts against you.').getByRole('button', { name: 'Not doing it' }).click()
    await expect(page.getByText("Couldn't remove that. Try again.")).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Fix the gate' })).toBeVisible()
    await goOnline(page)
  })
})
