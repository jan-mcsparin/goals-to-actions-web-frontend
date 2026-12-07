// The mock's milestone order, as the API keeps it (API spec `milestone-order`, its
// app/milestones/order.py): milestones checked in (hit, or the one not yet) first, in the
// order they were checked in; then the upcoming ones, where a dated one is placed by its
// date and an undated one where the person put it. The phone never works the order out:
// only the mock does, to answer as the server would.

type Ordered = { id: string; status: 'upcoming' | 'hit' | 'notYet'; targetDate: string | null }

// The goal's milestone ids, in order, with `placedId` (upcoming, dated) put back just before
// the first upcoming dated milestone with a later date, or last. Nothing else moves.
export function placedByDate(milestones: Ordered[], placedId: string): string[] {
  const placed = milestones.find((milestone) => milestone.id === placedId)!
  const others = milestones.filter((milestone) => milestone.id !== placedId)
  const upcomingFrom = others.findIndex((milestone) => milestone.status === 'upcoming')
  const at = others.findIndex(
    (milestone, index) =>
      upcomingFrom !== -1 && index >= upcomingFrom && milestone.targetDate !== null && placed.targetDate !== null && milestone.targetDate > placed.targetDate,
  )
  const ids = others.map((milestone) => milestone.id)
  ids.splice(at === -1 ? ids.length : at, 0, placedId)
  return ids
}

// Whether `ids`, every milestone of the goal once, only moves undated upcoming milestones
// among the upcoming ones: hit and not-yet ones keep their places, and dated upcoming ones
// keep their order.
export function reorderAllowed(milestones: Ordered[], ids: string[]): boolean {
  const checkedIn = milestones.filter((milestone) => milestone.status !== 'upcoming').map((milestone) => milestone.id)
  if (ids.slice(0, checkedIn.length).join() !== checkedIn.join()) return false
  const isDatedUpcoming = (id: string) => {
    const milestone = milestones.find((candidate) => candidate.id === id)
    return milestone?.status === 'upcoming' && milestone.targetDate !== null
  }
  const dated = milestones.filter((milestone) => isDatedUpcoming(milestone.id)).map((milestone) => milestone.id)
  return ids.filter(isDatedUpcoming).join() === dated.join()
}
