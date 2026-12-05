import { describe, expect, it } from 'vitest'
import { fitLine, formatNumber, parsedValue, progressLine, savedTargetLine, sessionsWorth, targetLine, unitLabel } from './targets.ts'

const LIFTS = { kind: 'count', sessions: 3, amount: null, unit: 'lifting sessions' } as const
const MILES = { kind: 'amount', sessions: 4, amount: 25, unit: 'miles' } as const

describe('targetLine', () => {
  it('reads a count as its sessions and unit', () => {
    expect(targetLine(LIFTS)).toBe('3 lifting sessions')
  })

  it('reads an amount over its sessions', () => {
    expect(targetLine(MILES)).toBe('25 miles over 4 sessions')
    expect(targetLine({ ...MILES, sessions: 1, amount: 12.5 })).toBe('12.5 miles over 1 session')
  })
})

describe('progressLine', () => {
  it('reads done of the target with its unit', () => {
    expect(progressLine({ done: 2, of: 3 }, LIFTS)).toBe('2 of 3 lifting sessions')
    expect(progressLine({ done: 14, of: 25 }, MILES)).toBe('14 of 25 miles')
    expect(progressLine({ done: 7.6, of: 10 }, MILES)).toBe('7.6 of 10 miles')
  })

  it('leaves the unit off when it has none to give', () => {
    expect(progressLine({ done: 2, of: 3 })).toBe('2 of 3')
  })
})

describe('formatNumber', () => {
  it('drops trailing zeros and rounds to two places', () => {
    expect(formatNumber(25)).toBe('25')
    expect(formatNumber(12.5)).toBe('12.5')
    expect(formatNumber(7.6000000000000005)).toBe('7.6')
    expect(formatNumber(3.14159)).toBe('3.14')
    expect(formatNumber(0)).toBe('0')
  })
})

describe('sessionsWorth', () => {
  it("is an amount goal's sessions times the share logged, rounded down", () => {
    expect(sessionsWorth({ done: 14, of: 25 }, 4)).toBe(2)
    expect(sessionsWorth({ done: 0, of: 25 }, 4)).toBe(0)
    expect(sessionsWorth({ done: 25, of: 25 }, 4)).toBe(4)
  })

  it('is capped at its sessions', () => {
    expect(sessionsWorth({ done: 40, of: 25 }, 4)).toBe(4)
  })
})

describe('parsedValue', () => {
  it('takes a number from 0 to 1,000,000, decimals allowed, or nothing for none', () => {
    expect(parsedValue(' 5.5 ')).toBe(5.5)
    expect(parsedValue('0')).toBe(0)
    expect(parsedValue('.5')).toBe(0.5)
    expect(parsedValue('1000000')).toBe(1_000_000)
    expect(parsedValue('  ')).toBeNull()
  })

  it('refuses anything else', () => {
    for (const text of ['five', '-1', '1000001', '1.2.3']) expect(parsedValue(text)).toBeUndefined()
  })
})

describe('unitLabel', () => {
  it('capitalizes the unit for a field label', () => {
    expect(unitLabel('miles')).toBe('Miles')
    expect(unitLabel('km')).toBe('Km')
  })
})

describe('fitLine', () => {
  it('says how many of the sessions fit in what is left of the week', () => {
    expect(fitLine(3, 2)).toBe("2 of 3 fit in what's left of this week, one a day. All 3 start Monday.")
  })

  it('says nothing when they all fit, or without a count', () => {
    expect(fitLine(3, 3)).toBeUndefined()
    expect(fitLine(1, 3)).toBeUndefined() // lowered below the sessions already done
    expect(fitLine(3, null)).toBeUndefined()
  })
})

describe('savedTargetLine', () => {
  const target = { kind: 'count', sessions: 3, amount: null, unit: 'lifting sessions', effectiveFrom: '2026-11-16' } as const

  it('confirms the save with the fit line when not every session fits', () => {
    expect(savedTargetLine({ weeklyTarget: target, sessionsThisWeek: 2 })).toBe(
      "Saved. 2 of 3 fit in what's left of this week, one a day. All 3 start Monday.",
    )
  })

  it('has nothing to add when they all fit or there is no target', () => {
    expect(savedTargetLine({ weeklyTarget: target, sessionsThisWeek: 3 })).toBeUndefined()
    expect(savedTargetLine({ weeklyTarget: null, sessionsThisWeek: null })).toBeUndefined()
  })
})
