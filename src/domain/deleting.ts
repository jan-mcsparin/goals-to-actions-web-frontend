// What each delete asks (spec 038): it names the thing and says what goes with it. Only a goal,
// where the most goes, says there's no undo. Never worded like Drop, which is a decision.

export const DELETE_FAILED = "Couldn't delete that. Try again."

export const REMOVE_FAILED = "Couldn't remove that. Try again."

// Not this time, or Not doing it (spec 112): a drop, worded as the sheet named it.
export function dropTaskLine(title: string, drop: 'Not this time' | 'Not doing it'): string {
  const asked = drop === 'Not this time' ? `Not this time for “${title}”?` : `Not doing “${title}”?`
  return `${asked} It stays in your history, and nothing counts against you.`
}

export function deleteTaskLine(title: string): string {
  return `Delete “${title}”? It goes as if it was never made.`
}

export function deleteMilestoneLine(): string {
  return 'Delete this milestone? Its check-ins go with it.'
}

export function deleteGoalLine(title: string): string {
  return `Delete “${title}”? Its tasks, milestones and check-ins go with it. There's no undo.`
}

export function deleteAspirationLine(name: string): string {
  return `Delete “${name}”? Its goals and recurring items stay, with no aspiration.`
}

export function deleteRecurringLine(name: string): string {
  return `Delete “${name}”? Its open tasks go with it; the ones done stay in your history.`
}
