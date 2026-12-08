// The line after Pause (H7): what left the week with the goal, since pausing sets its unfinished
// tasks aside (product rule 6's exception). Counted from the week as the phone last stored it;
// the server decides. With nothing to name, it's just "Paused." and there's nothing to undo here
// that Resume on the page doesn't already do.
import type { Goal, Week } from '../api/types.ts'

export type PausedLine = { line: string; undoable: boolean }

export function pausedLine(goal: Pick<Goal, 'id' | 'type'>, week: Pick<Week, 'tasks'> | undefined): PausedLine {
  const left = week?.tasks.filter((task) => task.goalId === goal.id && task.state === 'open').length ?? 0
  if (left === 0) return { line: 'Paused.', undoable: false }
  const noun = goal.type === 'oneOff' ? 'step' : 'session'
  const what = left === 1 ? noun : `${left} ${noun}s`
  return { line: `Paused. Its ${what} left this week. Tap to undo.`, undoable: true }
}
