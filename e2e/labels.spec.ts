import type { Locator, Page } from '@playwright/test'
import { expect, openApp, test } from './fixtures'
import { goTo, openAdd, openGoal, openSettings } from './screens'

// Labels (LABEL-01, in ../docs/checks/13-labels.md): every field is named by the label you can
// see, in the real app at the iPhone's size. The rule is src/test/labels.ts's, run in the page.
const TODAY = '2026-12-16'

// Named on purpose without a visible label: the task sheet's name field (the sheet's title) and
// Time's "at / by" choice (it shows its choice).
const EXCEPT = ['Name', 'By or at']

/** The form controls in `scope` not named by text on screen, as `unlabelledControls` finds them. */
async function unlabelled(scope: Locator): Promise<string[]> {
  return scope.evaluate((root, except) => {
    const hasText = (texts: (string | null | undefined)[]) => texts.some((text) => text?.trim())
    const textOf = (label: HTMLLabelElement) => {
      const copy = label.cloneNode(true) as HTMLElement
      copy.querySelectorAll('input, select, textarea').forEach((inner) => inner.remove())
      return copy.textContent ?? ''
    }
    const named = (control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
      const labelledBy = control.getAttribute('aria-labelledby')
      if (labelledBy) return hasText(labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent))
      const ariaLabel = control.getAttribute('aria-label')
      if (ariaLabel !== null) return except.includes(ariaLabel)
      return hasText([...(control.labels ?? [])].map(textOf))
    }
    return [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')]
      .filter((control) => !(control instanceof HTMLInputElement && control.type === 'hidden'))
      .filter((control) => !named(control))
      .map((control) => `${control.tagName.toLowerCase()} ${control.getAttribute('aria-label') ?? control.getAttribute('placeholder') ?? control.id}`)
  }, EXCEPT)
}

/** Checks the open dialog (or `scope`), naming the step in any failure. */
async function allLabelled(page: Page, step: string, scope: Locator = page.getByRole('dialog')) {
  await expect(scope).toBeVisible()
  expect(await unlabelled(scope), step).toEqual([])
}

test('every field in the Add sheet is named by its visible label', async ({ page, seed }) => {
  await seed.aspiration({ name: 'Be fit' })
  await openApp(page)
  const add = await openAdd(page)
  const tab = (name: string) => add.getByRole('group', { name: 'What to add' }).getByRole('button', { name })

  for (const when of ['On today', 'In the bank', 'On a day']) {
    await add.getByText(when, { exact: true }).click()
    await allLabelled(page, `Task, ${when}`)
  }
  await expect(add.getByRole('textbox', { name: 'What', exact: true })).toBeVisible()

  await tab('Goal').click()
  await add.getByRole('button', { name: 'Building' }).click()
  await add.getByRole('group', { name: 'What’s this for?' }).getByText('+ New aspiration', { exact: true }).click()
  await expect(add.getByRole('textbox', { name: 'Aspiration name' })).toBeVisible()
  await allLabelled(page, 'Goal, Building, Count, + New aspiration')
  await add.getByRole('radiogroup', { name: 'Kind of target' }).getByText('Amount', { exact: true }).click()
  await allLabelled(page, 'Goal, Building, Amount')
  for (const kind of ['Quitting', 'One-off']) {
    await add.getByRole('group', { name: 'Kind of goal' }).getByRole('button', { name: kind }).click()
    await allLabelled(page, `Goal, ${kind}`)
  }

  await tab('Aspiration').click()
  await expect(add.getByRole('textbox', { name: 'Name' })).toBeVisible()
  await allLabelled(page, 'Aspiration')

  await tab('Recurring').click()
  await allLabelled(page, 'Recurring, Fixed day, every week')
  await add.getByRole('button', { name: 'Every month' }).click()
  await allLabelled(page, 'Recurring, Fixed day, every month')
  await add.getByRole('button', { name: 'Flexible' }).click()
  await expect(add.getByRole('combobox', { name: 'How often' })).toBeVisible()
  await allLabelled(page, 'Recurring, Flexible')
})

test("every field in the sheets and Settings is named by its visible label", async ({ page, seed }) => {
  const fit = await seed.aspiration({ name: 'Be fit' })
  const goalId = await seed.goal({
    label: 'Be strong',
    measurableLine: 'bench 175',
    type: 'building',
    aspirationId: fit,
    baseline: 'bench 145',
    deadline: '2027-04-15',
    weeklyTarget: { kind: 'count', sessions: 3, unit: 'lifting sessions' },
  })
  await seed.milestone({ goalId, measurableLine: 'bench 155', targetDate: '2027-01-06' })
  await seed.task({ title: 'Call the bank', day: TODAY })
  await openApp(page)

  await page.getByRole('button', { name: 'Call the bank', exact: true }).click()
  await allLabelled(page, 'Task sheet')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

  await openGoal(page, 'Be strong')
  await page.getByRole('button', { name: 'Edit goal' }).click()
  await allLabelled(page, 'Edit goal')
  await page.keyboard.press('Escape')

  await page.locator('.timeline-row', { hasText: 'bench 155' }).click()
  await allLabelled(page, 'Milestone sheet')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

  const nextCheckIn = page.getByRole('region', { name: 'Next check-in' })
  await nextCheckIn.getByRole('button', { name: 'Check in' }).click()
  await allLabelled(page, 'Check in')
  await page.getByRole('dialog').getByRole('button', { name: 'Not yet' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Keep the date' })).toBeVisible()
  await allLabelled(page, 'Not yet')
  await page.getByRole('dialog').getByRole('button', { name: 'Move the date' }).click()
  await allLabelled(page, 'Move the date', page.getByRole('dialog', { name: 'Move the date' }))
  await page.getByRole('dialog', { name: 'Move the date' }).getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('region', { name: 'Not yet' }).getByRole('button', { name: 'Adjust the milestone' }).click()
  await allLabelled(page, 'Adjust the milestone', page.getByRole('dialog', { name: 'Adjust the milestone' }))
  await page.getByRole('dialog', { name: 'Adjust the milestone' }).getByRole('button', { name: 'Cancel' }).click()

  await goTo(page, 'Aspirations')
  await page.getByRole('button', { name: 'Be fit', exact: true }).click()
  await page.getByRole('button', { name: 'Edit name and why' }).click()
  await allLabelled(page, 'Edit name and why')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Retire' }).click()
  await allLabelled(page, 'Retire')
  await page.keyboard.press('Escape')

  await openSettings(page)
  await allLabelled(page, 'Settings', page.getByRole('main'))
})
