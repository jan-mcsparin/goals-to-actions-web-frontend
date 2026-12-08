import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { WrapUpSheet } from './WrapUpSheet.tsx'

function renderSheet(props: Partial<React.ComponentProps<typeof WrapUpSheet>> = {}) {
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  render(
    <WrapUpSheet
      open
      lines={['11 of 17 done this week.', "2 unfinished things move to next week's bank."]}
      onConfirm={onConfirm}
      onClose={onClose}
      {...props}
    />,
  )
  return { onConfirm, onClose }
}

describe('WrapUpSheet', () => {
  it('says how the week went and what closing it does, then that it can’t be undone', () => {
    renderSheet()

    const texts = Array.from(screen.getByRole('dialog').querySelectorAll('p')).map((line) => line.textContent)
    expect(texts).toEqual([
      '11 of 17 done this week.',
      "2 unfinished things move to next week's bank.",
      'Next week becomes this week. This can’t be undone.',
    ])
  })

  it('warns once that it can’t be undone, and never mentions misses', () => {
    renderSheet()

    expect(screen.getByText(/can.t be undone/)).toBeDefined()
    expect(document.body.textContent).not.toMatch(/missed|failed|overdue|behind|didn.t/i)
  })

  it('confirms, or closes without changing anything', async () => {
    const { onConfirm, onClose } = renderSheet()

    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(onClose).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Wrap up this week' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})
