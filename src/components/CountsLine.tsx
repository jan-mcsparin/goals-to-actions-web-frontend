import type { WeekCounts } from '../api/types.ts'
import { countsLine } from '../domain/week.ts'
import './fullness.css'

// "● 8 for 3 goals · ● 5 upkeep · ● 2 added": each dot its segment's colour, the words dark.
// A span inside a button, where a paragraph can't go. Screen readers get commas
// between the parts, in place of the dots.
export function CountsLine({ counts, as: Line = 'p' }: { counts: WeekCounts; as?: 'p' | 'span' }) {
  return (
    <Line className="counts-line">
      {countsLine(counts).map((part, index) => (
        <span key={part.origin} className="counts-part">
          {index > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="counts-separator">, </span>
            </>
          )}
          <span className="counts-dot" data-origin={part.origin} aria-hidden="true" />
          <span>{part.text}</span>
        </span>
      ))}
    </Line>
  )
}
