// The intensities, in the order Settings shows them. None ranks above another. And when next
// week is planned if the person hasn't planned it (spec 118).
import type { Intensity, PlanNextWeek } from '../api/types.ts'

export const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: 'easingOff', label: 'Easing off' },
  { value: 'normal', label: 'Normal' },
  { value: 'goingHard', label: 'Going hard' },
]

export function isIntensity(value: string): value is Intensity {
  return INTENSITIES.some((intensity) => intensity.value === value)
}

// The cap the API marks a day full at, for each intensity (ADR-013). Said, never enforced.
const FULL_AT: Record<Intensity, number> = { easingOff: 3, normal: 4, goingHard: 6 }

// Under each choice, so what each means shows before it's chosen (L8): "up to 4 a day".
export function capLine(intensity: Intensity): string {
  return `up to ${FULL_AT[intensity]} a day`
}

// The moments are the API's, by the phone's clock.
export const PLAN_NEXT_WEEK_CHOICES: { value: PlanNextWeek; label: string }[] = [
  { value: 'whenWeekStarts', label: 'When the week starts (Monday)' },
  { value: 'sundayEvening', label: 'Sunday evening, 6 p.m.' },
  { value: 'saturdayMorning', label: 'Saturday morning, 7 a.m.' },
  { value: 'fridayEvening', label: 'Friday evening, 6 p.m.' },
]

export function isPlanNextWeek(value: string): value is PlanNextWeek {
  return PLAN_NEXT_WEEK_CHOICES.some((choice) => choice.value === value)
}
