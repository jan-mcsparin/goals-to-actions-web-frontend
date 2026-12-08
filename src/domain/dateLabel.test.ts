import { describe, expect, it } from 'vitest'
import { dateLabel, dateRange } from './dateLabel.ts'

const today = '2026-12-08'

describe('dateLabel (L3)', () => {
  it('leaves the year off a date in this year', () => {
    expect(dateLabel('2026-12-10', today)).toBe('Dec 10')
    expect(dateLabel('2026-12-10', today, 'short')).toBe('Thu, Dec 10')
    expect(dateLabel('2026-12-10', today, 'long')).toBe('Thursday, Dec 10')
  })

  it('shows the year on a date in another year, past or ahead', () => {
    expect(dateLabel('2025-09-15', today)).toBe('Sep 15, 2025')
    expect(dateLabel('2027-01-03', today, 'short')).toBe('Sun, Jan 3, 2027')
  })
})

describe('dateRange (L3)', () => {
  it('reads "Nov 9–15", or "Nov 30–Dec 6" across a month, in this year', () => {
    expect(dateRange('2026-11-09', '2026-11-15', today)).toBe('Nov 9–15')
    expect(dateRange('2026-11-30', '2026-12-06', today)).toBe('Nov 30–Dec 6')
  })

  it('gives a range in another year its year once, at the end', () => {
    expect(dateRange('2025-11-09', '2025-11-15', today)).toBe('Nov 9–15, 2025')
    expect(dateRange('2027-03-29', '2027-04-04', today)).toBe('Mar 29–Apr 4, 2027')
  })

  it('across New Year, gives the year only to the end not in this year', () => {
    expect(dateRange('2026-12-28', '2027-01-03', today)).toBe('Dec 28–Jan 3, 2027')
    expect(dateRange('2026-12-28', '2027-01-03', '2027-01-02')).toBe('Dec 28, 2026–Jan 3')
  })
})
