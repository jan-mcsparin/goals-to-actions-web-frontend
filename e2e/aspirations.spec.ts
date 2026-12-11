import type { Locator, Page } from '@playwright/test'
import { expect, openApp, reloadApp, test } from './fixtures'
import { goTo, openAdd } from './screens'
import type { Seed } from './seed'

// Aspirations (ASP-01 to 13, in ../docs/checks/01-aspirations.md). Every test starts on Wednesday
// 16 Dec 2026 at 9 a.m., as a fresh user.
const WEEK = '2026-12-14'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const readingAspirations = (page: Page) =>
  page.waitForResponse((response) => response.url().endsWith('/api/aspirations') && response.request().method() === 'GET')
const card = (page: Page, name: string) => page.locator('.aspiration-card', { has: page.getByRole('button', { name, exact: true }) })
const cardNames = (page: Page) => page.locator('.aspiration-card-name > span:first-child')
const startCard = (page: Page) => page.getByRole('region', { name: 'Start with what matters to you' })

async function openAspiration(page: Page, name: string) {
  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name, exact: true }).click()
  await expect(heading(page)).toHaveText(name)
}

/** The Add sheet's Aspiration tab, filled and saved; the sheet stays open on what's next. */
async function addAspiration(add: Locator, name: string, why?: string) {
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Aspiration' }).click()
  await add.getByRole('textbox', { name: 'Name' }).fill(name)
  if (why) await add.getByRole('textbox', { name: 'What would this give you? (optional)' }).fill(why)
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(add).toContainText(`${name} is saved.`)
}

const beStrongUnder = (seed: Seed, aspirationId: string) =>
  seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    aspirationId,
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })

// ASP-01 An empty start
test('an empty tab has the start card, Keep life running and the gear, and no hint', async ({ page }) => {
  await openApp(page)
  await goTo(page, 'Aspirations')

  await expect(page.locator('.aspiration-card')).toHaveCount(0)
  await expect(startCard(page).getByRole('button', { name: 'Name your first aspiration' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Keep life running/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  await expect(page.locator('.aspirations-hint')).toHaveCount(0)
})

// ASP-02 Add an aspiration with a why
test('an aspiration saved with a why shows what is next, then its card', async ({ page }) => {
  await openApp(page)
  await goTo(page, 'Aspirations')

  const add = await openAdd(page)
  await add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Aspiration' }).click()
  await expect(add).toContainText('Who you want to be, or what you want your life to have. You’ll add goals under it next.')
  await expect(add.getByRole('button', { name: 'Save' })).toBeDisabled()
  await addAspiration(add, 'Be fit', 'so I can keep skiing for decades')

  await expect(add).toContainText('Next, a goal: something you can measure on the way there.')
  await expect(add.getByRole('button', { name: 'Add a goal for this' })).toBeVisible()
  await add.getByRole('button', { name: 'Done' }).click()
  await expect(add).toBeHidden()
  await expect(card(page, 'Be fit')).toContainText('so I can keep skiing for decades')
  await expect(page.locator('.aspirations-hint')).toHaveText(
    'In order of priority. The first comes first when goals compete for time. Add one with +.',
  )
})

// ASP-03 Add a goal for this
test('Add a goal for this opens the goal types, then selects the new aspiration', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)

  // The sheet's choices are read as it opens; saving before they land is #171, scripted below.
  const choices = readingAspirations(page)
  const add = await openAdd(page)
  await choices
  await addAspiration(add, 'Keep a calm home')
  await add.getByRole('button', { name: 'Add a goal for this' }).click()

  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Goal' })).toHaveAttribute('aria-pressed', 'true')
  await expect(add.locator('.goal-type-card')).toHaveCount(3)
  await expect(add.getByRole('textbox')).toHaveCount(0)
  await add.getByRole('button', { name: 'Building' }).click()
  await expect(add.getByRole('group', { name: 'What’s this for?' }).getByRole('radio', { checked: true })).toHaveAccessibleName('Keep a calm home')
  await page.keyboard.press('Escape')
  await expect(add).toBeHidden()
})

test.describe('with the service worker off, so a read can be held', () => {
  test.use({ serviceWorkers: 'block' })

  // Expected to fail until #171: the sheet's choices, read as it opened, land after the save and
  // replace the list without the new aspiration. When #171 lands this passes, and `test.fail` comes off.
  test('an aspiration saved before the choices land is still selected by Add a goal for this', async ({ page, seed }) => {
    test.fail()
    await seed.aspiration({ name: 'Be fit' })
    await openApp(page)

    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/aspirations', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch()
      await held
      await route.fulfill({ response })
    })
    const add = await openAdd(page)
    await addAspiration(add, 'Keep a calm home')
    const landed = readingAspirations(page)
    release()
    await landed
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))

    await add.getByRole('button', { name: 'Add a goal for this' }).click()
    await add.getByRole('button', { name: 'Building' }).click()
    await expect(add.getByRole('group', { name: 'What’s this for?' }).getByRole('radio', { checked: true })).toHaveAccessibleName(
      'Keep a calm home',
      { timeout: 2000 },
    )
  })
})

// ASP-04 Priority order, and ASP-05 Reorder
test('a new aspiration goes last, and moving it up puts it first', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await seed.aspiration({ name: 'Keep a calm home' })
  await openApp(page)
  await goTo(page, 'Aspirations')
  await expect(cardNames(page)).toHaveText(['Be fit', 'Keep a calm home'])

  await openAspiration(page, 'Keep a calm home')
  const priority = page.getByRole('region', { name: 'Priority' })
  await expect(priority.locator('.aspiration-priority-line')).toHaveText('2nd of 2 aspirations')
  await expect(priority.getByRole('button', { name: 'Move down' })).toBeDisabled()
  // The tab reads once as it opens: back before the move is saved, it shows the old order (#172).
  const moved = page.waitForResponse((response) => response.url().endsWith('/api/aspirations/reorder'))
  await priority.getByRole('button', { name: 'Move up' }).click()
  await moved

  await expect(priority.locator('.aspiration-priority-line')).toHaveText('1st of 2 aspirations')
  await expect(priority.getByRole('button', { name: 'Move up' })).toBeDisabled()
  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(cardNames(page)).toHaveText(['Keep a calm home', 'Be fit'])
  await reloadApp(page)
  await expect(cardNames(page)).toHaveText(['Keep a calm home', 'Be fit'])
})

// ASP-06 Edit name and why
test('a why added in the edit sheet shows on the page and the card', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Keep a calm home' })
  await openApp(page)
  await openAspiration(page, 'Keep a calm home')

  await page.getByRole('button', { name: 'Edit name and why' }).click()
  const edit = page.getByRole('dialog')
  await expect(edit.getByRole('button').last()).toHaveText('Delete aspiration')
  await edit.getByRole('textbox', { name: 'Why' }).fill('so home feels restful')
  await edit.getByRole('button', { name: 'Save' }).click()

  await expect(page.locator('.aspiration-why')).toHaveText('so home feels restful')
  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(card(page, 'Keep a calm home')).toContainText('so home feels restful')
})

// ASP-07 The aspiration page
test('the aspiration page has its way back, adds, priority, edit and retire, and no review', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit', why: 'so I can keep skiing for decades' })
  await openApp(page)
  await openAspiration(page, 'Be fit')

  await expect(page.getByRole('button', { name: /Aspirations/ }).first()).toHaveText('‹ Aspirations')
  await expect(page.locator('.aspiration-why')).toHaveText('so I can keep skiing for decades')
  for (const name of ['+ Add a goal for Be fit', '+ Add recurring', 'Edit name and why', 'Retire'])
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Priority' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'This week' })).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText(/review/i)
})

// ASP-08 Retire, and ASP-09 A retired aspiration's page
test("retiring pauses its goals by default, takes their sessions off the week, and the page offers Bring back", async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrongUnder(seed, fit)
  await openApp(page)
  await openAspiration(page, 'Be fit')
  await expect(page.getByRole('region', { name: 'This week' })).toBeVisible()

  await page.getByRole('button', { name: 'Retire', exact: true }).click()
  const retire = page.getByRole('dialog', { name: 'Retire Be fit?' })
  await expect(retire.locator('.retire-history')).not.toBeEmpty()
  await expect(retire.getByRole('radio', { name: /Pause them/ })).toBeChecked()
  await expect(retire.getByRole('radio', { name: /Keep them going/ })).not.toBeChecked()
  await expect(retire).not.toContainText(/fail|gave up|quit|abandon/i)
  await retire.getByRole('button', { name: 'Retire' }).click()

  await expect(heading(page)).toHaveText('Aspirations')
  await expect(page.locator('.aspiration-card')).toHaveCount(0)
  const retired = page.locator('details', { hasText: 'Retired (1)' })
  await expect(retired).not.toHaveAttribute('open', /.*/)
  await expect.poll(async () => (await seed.week(WEEK)).tasks.filter((task) => task.goalId === strong && task.state === 'open')).toHaveLength(0)
  await goTo(page, 'Week')
  await expect(heading(page)).toHaveText('This week')
  await expect(page.getByRole('region', { name: 'Days' })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('Lifting session')

  await goTo(page, 'Aspirations')
  await retired.locator('summary').click()
  await retired.getByRole('button', { name: 'Be fit' }).click()
  await expect(heading(page)).toHaveText('Be fit')
  await expect(page.getByRole('button', { name: 'Bring back' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^\+ Add/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Paused goals' })).toContainText('Be strong')
})

// ASP-10 Bring back
test('a retired aspiration comes back last, its goal still paused', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  await seed.aspiration({ name: 'Keep a calm home' })
  const strong = await beStrongUnder(seed, fit)
  await openApp(page)
  await openAspiration(page, 'Be fit')
  await page.getByRole('button', { name: 'Retire', exact: true }).click()
  await page.getByRole('dialog', { name: 'Retire Be fit?' }).getByRole('button', { name: 'Retire' }).click()
  await expect(heading(page)).toHaveText('Aspirations')

  await page.locator('summary', { hasText: 'Retired (1)' }).click()
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await page.getByRole('button', { name: 'Bring back' }).click()

  await expect(page.getByRole('button', { name: 'Retire', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(cardNames(page)).toHaveText(['Keep a calm home', 'Be fit'])
  await expect(card(page, 'Be fit')).toContainText('Be strong')
  expect((await seed.week(WEEK)).tasks.filter((task) => task.goalId === strong && task.state === 'open')).toHaveLength(0)
})

// ASP-11 Retire and keep them going
test('retired with Keep them going, its goal carries on under Other goals and is listed as kept', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const strong = await beStrongUnder(seed, fit)
  const sessions = async () => (await seed.week(WEEK)).tasks.filter((task) => task.goalId === strong && task.state === 'open').length
  const before = await sessions()
  await openApp(page)
  await openAspiration(page, 'Be fit')

  await page.getByRole('button', { name: 'Retire', exact: true }).click()
  const retire = page.getByRole('dialog', { name: 'Retire Be fit?' })
  await retire.getByText('Keep them going', { exact: true }).click()
  await retire.getByRole('button', { name: 'Retire' }).click()

  await expect(heading(page)).toHaveText('Aspirations')
  await expect(page.getByRole('region', { name: 'Other goals' }).getByRole('button', { name: /Be strong/ })).toBeVisible()
  expect(await sessions()).toBe(before)
  await page.locator('summary', { hasText: 'Retired (1)' }).click()
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Kept going' })).toContainText('Be strong')
})

// ASP-12 Navigation follows the model
test('a goal row opens its goal and a card opens its aspiration, each back to the tab', async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  await beStrongUnder(seed, fit)
  await openApp(page)
  await goTo(page, 'Aspirations')

  await card(page, 'Be fit').getByRole('button', { name: /Be strong/ }).click()
  await expect(heading(page)).toHaveText(/Be strong/)
  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(heading(page)).toHaveText('Aspirations')

  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await expect(heading(page)).toHaveText('Be fit')
  await page.getByRole('button', { name: /Aspirations/ }).first().click()
  await expect(heading(page)).toHaveText('Aspirations')
})

// ASP-13 A new account's first step (no screen opening blank on a slow read is still for an agent)
test("a new account's first step leads from an aspiration to a goal, then gets out of the way", async ({ page }) => {
  await openApp(page)
  const weekSays = (page: Page) => page.getByRole('main')

  // Before: the card on Today and the tab; Week says where weeks come from.
  await expect(startCard(page)).toBeVisible()
  await expect(page.getByText('Nothing planned today. The day is yours.')).toBeVisible()
  await goTo(page, 'Week')
  await expect(weekSays(page)).toContainText('Your weeks fill from your goals.')
  await expect(page.locator('.week-start-link')).toHaveText('Name your first aspiration ›')
  await expect(page.locator('.week-fullness')).toHaveCount(0)
  await goTo(page, 'Aspirations')
  await expect(startCard(page)).toBeVisible()
  let add = await openAdd(page)
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Aspiration' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')

  await goTo(page, 'Today')
  await startCard(page).getByRole('button', { name: 'Name your first aspiration' }).click()
  add = page.getByRole('dialog')
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Aspiration' })).toHaveAttribute('aria-pressed', 'true')
  await add.getByRole('textbox', { name: 'Name' }).fill('Be fit')
  await add.getByRole('button', { name: 'Save' }).click()
  await add.getByRole('button', { name: 'Done' }).click()

  // After the aspiration: each screen says the next step is a goal.
  await expect(page.getByText('Next: a goal for Be fit')).toBeVisible()
  await goTo(page, 'Week')
  await expect(page.locator('.week-start-link')).toHaveText('Add a goal ›')
  await goTo(page, 'Aspirations')
  await expect(page.getByText('Next: a goal for Be fit')).toBeVisible()
  await page.getByRole('button', { name: 'Add a goal', exact: true }).click()
  add = page.getByRole('dialog')
  await expect(add.getByRole('group', { name: 'What to add' }).getByRole('button', { name: 'Goal' })).toHaveAttribute('aria-pressed', 'true')
  await add.getByRole('button', { name: 'Building' }).click()
  await expect(add.getByRole('group', { name: 'What’s this for?' }).getByRole('radio', { checked: true })).toHaveAccessibleName('Be fit')
  await add.getByRole('textbox', { name: 'Goal', exact: true }).fill('Be strong')
  await add.getByRole('textbox', { name: 'How you’ll know you’ve got there' }).fill('bench 175')
  await add.getByRole('textbox', { name: 'How many a week' }).fill('3')
  await add.getByRole('textbox', { name: 'Of what' }).fill('lifting sessions')
  await add.getByRole('button', { name: 'Save' }).click()
  await expect(add).toBeHidden()

  // After the goal: no card or line anywhere, and Week's counts line is back.
  await expect(startCard(page)).toHaveCount(0)
  await expect(page.getByText(/^Next: a goal/)).toHaveCount(0)
  await goTo(page, 'Today')
  await expect(startCard(page)).toHaveCount(0)
  await goTo(page, 'Week')
  await expect(page.locator('.week-start-link')).toHaveCount(0)
  await expect(page.locator('.week-fullness')).toBeVisible()
})
