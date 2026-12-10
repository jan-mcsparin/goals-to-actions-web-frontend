// Moments for `at`: a wall-clock time in the tests' zone, as the browser and the API both see it.

export const ZONE = 'America/Denver'

/** The instant a wall-clock time `YYYY-MM-DDTHH:mm` has in `zone`. */
export function instantAt(local: string, zone = ZONE): Date {
  const wanted = Date.parse(`${local}:00Z`)
  let guess = wanted
  // Twice, so a guess on the far side of a clock change settles.
  for (let i = 0; i < 2; i += 1) guess = wanted - offsetOf(new Date(guess), zone)
  return new Date(guess)
}

/** How far `zone`'s wall clock is ahead of UTC at `date`, in milliseconds. */
function offsetOf(date: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
  return wall - date.getTime()
}

/** The local calendar day of a moment, `YYYY-MM-DD`. */
export function dayOf(local: string): string {
  return local.slice(0, 10)
}
