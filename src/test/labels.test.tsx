import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { unlabelledControls } from './labels.ts'

describe('unlabelledControls (#122)', () => {
  it('passes controls named by text on screen', () => {
    const { container } = render(
      <form>
        <label htmlFor="what">What</label>
        <input id="what" />
        <label>
          Notes <textarea />
        </label>
        <span id="day">Day</span>
        <select aria-labelledby="day">
          <option>Mon</option>
        </select>
        <fieldset>
          <legend>Goal</legend>
          <label>
            <input type="radio" name="g" /> Lift
          </label>
        </fieldset>
        <input type="hidden" value="x" />
      </form>,
    )
    expect(unlabelledControls(container)).toEqual([])
  })

  it('names the controls with no visible label', () => {
    const { container } = render(
      <form>
        <input placeholder="Be fit" />
        <select aria-label="Day">
          <option>Mon</option>
        </select>
        <label htmlFor="empty" />
        <input id="empty" name="empty" />
        <fieldset>
          <legend>Goal</legend>
          <input type="radio" name="g" />
        </fieldset>
      </form>,
    )
    expect(unlabelledControls(container)).toEqual(['input (placeholder "Be fit")', 'select "Day"', 'input name=empty', 'input[radio] name=g'])
  })

  it("names a control whose aria-label overrides its visible label, as a screen reader would", () => {
    const { container } = render(
      <form>
        <label htmlFor="due">Due by</label>
        <input id="due" aria-label="Date" />
        <span id="day">Day</span>
        <label htmlFor="when">When</label>
        <input id="when" aria-labelledby="day" />
      </form>,
    )
    expect(unlabelledControls(container)).toEqual(['input "Date"'])
  })

  it('lets through the names it is told to', () => {
    const { container } = render(
      <form>
        <input aria-label="Name" />
      </form>,
    )
    expect(unlabelledControls(container, { except: ['Name'] })).toEqual([])
  })
})
