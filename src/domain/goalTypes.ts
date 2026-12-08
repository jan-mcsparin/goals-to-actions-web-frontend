// What each kind of goal is called, says it is, and offers as examples (#117): the Add sheet's
// type cards and fields, and Edit goal's. Examples are per type, never per goal.
import type { GoalType } from '../api/types.ts'

export type GoalTypeCopy = {
  type: GoalType
  label: string
  description: string
  lineLabel: string
  // Where you are now, asked when adding; none for a one-off.
  nowLabel?: string
  examples: { goal: string; line: string; now?: string; unit?: string }
}

export const GOAL_TYPES: GoalTypeCopy[] = [
  {
    type: 'building',
    label: 'Building',
    description: 'Get better at something, week by week: lift more, run faster, save more.',
    lineLabel: 'How you’ll know you’ve got there',
    nowLabel: 'Where are you now? (optional)',
    examples: { goal: 'Run 10k in under 50 minutes', line: 'A 10k in under 50:00', now: '10k in 58 minutes', unit: 'runs' },
  },
  {
    type: 'quitting',
    label: 'Quitting',
    description: 'Stop a habit and keep it stopped.',
    lineLabel: 'How you’ll know you’ve got there',
    nowLabel: 'How often now? (optional)',
    examples: { goal: 'No phone in bed', line: 'A month of nights without it', now: 'Most nights' },
  },
  {
    type: 'oneOff',
    label: 'One-off',
    description: 'Finish something once: a trip, a project, a move.',
    lineLabel: 'Done when',
    examples: { goal: 'Family trip to Yellowstone', line: 'Home, with the photos' },
  },
]

export function goalTypeCopy(type: GoalType): GoalTypeCopy {
  return GOAL_TYPES.find((copy) => copy.type === type)!
}
