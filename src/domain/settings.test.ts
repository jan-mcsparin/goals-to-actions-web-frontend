import { describe, expect, it } from 'vitest'
import { fullAtLine, INTENSITIES, isIntensity, isPlanNextWeek, PLAN_NEXT_WEEK_CHOICES } from './settings.ts'

describe('INTENSITIES', () => {
  it('lists Easing off, Normal and Going hard, in that order', () => {
    expect(INTENSITIES).toEqual([
      { value: 'easingOff', label: 'Easing off' },
      { value: 'normal', label: 'Normal' },
      { value: 'goingHard', label: 'Going hard' },
    ])
  })
})

describe('isIntensity', () => {
  it('accepts the three intensities and nothing else', () => {
    expect(INTENSITIES.every(({ value }) => isIntensity(value))).toBe(true)
    expect(isIntensity('flatOut')).toBe(false)
    expect(isIntensity('')).toBe(false)
  })
})

describe('fullAtLine (L8)', () => {
  it('says when a day is full at each intensity', () => {
    expect(fullAtLine('easingOff')).toBe('A day reaches full at 3 things.')
    expect(fullAtLine('normal')).toBe('A day reaches full at 4 things.')
    expect(fullAtLine('goingHard')).toBe('A day reaches full at 6 things.')
  })
})

describe('PLAN_NEXT_WEEK_CHOICES (spec 118)', () => {
  it('lists when the week starts first, then Sunday evening, Saturday morning and Friday evening', () => {
    expect(PLAN_NEXT_WEEK_CHOICES).toEqual([
      { value: 'whenWeekStarts', label: 'When the week starts (Monday)' },
      { value: 'sundayEvening', label: 'Sunday evening, 6 p.m.' },
      { value: 'saturdayMorning', label: 'Saturday morning, 7 a.m.' },
      { value: 'fridayEvening', label: 'Friday evening, 6 p.m.' },
    ])
  })

  it('accepts those four and nothing else', () => {
    expect(isPlanNextWeek('fridayEvening')).toBe(true)
    expect(isPlanNextWeek('mondayMorning')).toBe(false)
  })
})
