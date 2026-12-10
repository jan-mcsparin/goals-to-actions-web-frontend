import { describe, expect, it } from 'vitest'
import { capLine, INTENSITIES, isIntensity, isPlanNextWeek, PLAN_NEXT_WEEK_CHOICES } from './settings.ts'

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

describe('capLine (L8)', () => {
  it('says when a day is full at each intensity', () => {
    expect(capLine('easingOff')).toBe('up to 3 a day')
    expect(capLine('normal')).toBe('up to 4 a day')
    expect(capLine('goingHard')).toBe('up to 6 a day')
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
