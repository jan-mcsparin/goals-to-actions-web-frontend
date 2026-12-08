import { describe, expect, it } from 'vitest'
import { aTask } from '../test/tasks.ts'
import { pausedLine } from './pausing.ts'

const building = { id: 'strong', type: 'building' } as const
const oneOff = { id: 'garage', type: 'oneOff' } as const

describe('pausedLine (H7)', () => {
  it("says how many of the goal's unfinished tasks leave this week, and offers Undo", () => {
    const tasks = [
      aTask('a', { goalId: 'strong', plannedDay: '2026-11-12' }),
      aTask('b', { goalId: 'strong' }),
      aTask('c', { goalId: 'strong', plannedDay: '2026-11-13' }),
      aTask('done', { goalId: 'strong', state: 'done' }),
      aTask('dropped', { goalId: 'strong', state: 'dropped' }),
      aTask('other', { goalId: 'endurance' }),
    ]
    expect(pausedLine(building, { tasks })).toEqual({ line: 'Paused. Its 3 sessions left this week. Tap to undo.', undoable: true })
  })

  it('counts one, and steps for a one-off goal', () => {
    expect(pausedLine(building, { tasks: [aTask('a', { goalId: 'strong' })] }).line).toBe(
      'Paused. Its session left this week. Tap to undo.',
    )
    const steps = [aTask('a', { goalId: 'garage' }), aTask('b', { goalId: 'garage' })]
    expect(pausedLine(oneOff, { tasks: steps }).line).toBe('Paused. Its 2 steps left this week. Tap to undo.')
  })

  it('just says Paused with nothing left this week, or no week stored', () => {
    expect(pausedLine(building, { tasks: [aTask('done', { goalId: 'strong', state: 'done' })] })).toEqual({ line: 'Paused.', undoable: false })
    expect(pausedLine({ id: 'quit', type: 'quitting' }, undefined)).toEqual({ line: 'Paused.', undoable: false })
  })
})
