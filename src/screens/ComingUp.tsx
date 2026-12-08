import { Loading } from '../components/Loading.tsx'
import { BackLink } from '../components/BackLink.tsx'
import { CountsLine } from '../components/CountsLine.tsx'
import { FullnessBar } from '../components/FullnessBar.tsx'
import type { ComingUpRow } from '../domain/comingUp.ts'
import { TYPICAL_WEEK, weekBarLabel } from '../domain/week.ts'
import { useComingUp, type ComingUpWeekView } from '../hooks/useComingUp.ts'
import '../components/BackLink.css'
import './ComingUp.css'

type ComingUpProps = {
  today: string
  // Where back goes: the week it was opened from, or Today.
  backTo: 'Week' | 'Today'
  onBack: () => void
  onOpenDay: (date: string) => void
  onOpenGoal: (goalId: string) => void
  onShowWeek: (week: string) => void
}

// The next 12 weeks at a glance (spec 083). Read online only; a tap opens a day, a goal or a week.
export function ComingUp({ today, backTo, onBack, onOpenDay, onOpenGoal, onShowWeek }: ComingUpProps) {
  const { weeks, failed, toggle } = useComingUp(today)

  function open(row: ComingUpRow) {
    if ('day' in row.opens) onOpenDay(row.opens.day)
    else onOpenGoal(row.opens.goalId)
  }

  return (
    <main className="coming-up" aria-busy={!weeks && !failed}>
      <header className="screen-top">
        <BackLink to={backTo} onBack={onBack} />
        <h1 className="screen-title">Coming up</h1>
        <p className="coming-up-subtitle">The next 12 weeks, starting next week</p>
      </header>

      {!weeks && !failed && <Loading />}

      {failed && <p className="coming-up-note">{failed}</p>}

      {weeks && (
        <ul className="coming-up-weeks">
          {weeks.map((week) => (
            <WeekRow
              key={week.week}
              week={week}
              onToggle={() => toggle(week.week)}
              onOpen={open}
              onShowWeek={() => onShowWeek(week.week)}
            />
          ))}
        </ul>
      )}
    </main>
  )
}

type WeekRowProps = {
  week: ComingUpWeekView
  onToggle: () => void
  onOpen: (row: ComingUpRow) => void
  onShowWeek: () => void
}

function WeekRow({ week, onToggle, onOpen, onShowWeek }: WeekRowProps) {
  return (
    <li className="coming-up-week">
      <button type="button" className="coming-up-toggle" aria-expanded={week.isOpen} onClick={onToggle}>
        <span className="coming-up-line">
          <span className="coming-up-range">{week.range}</span>
          <span className="coming-up-marker">
            {week.marker && (
              <>
                <span className="coming-up-ring" aria-hidden="true" />
                {week.marker}
              </>
            )}
          </span>
          {/* The counts line below says the same, so the toggle's name stays short. */}
          <span className="coming-up-bar" aria-hidden="true">
            <FullnessBar counts={week.counts} against={TYPICAL_WEEK} size="week" label={weekBarLabel(week.counts)} />
          </span>
          <span className="coming-up-chevron" aria-hidden="true">
            {week.isOpen ? '▾' : '▸'}
          </span>
        </span>
        <CountsLine counts={week.counts} as="span" />
      </button>

      {week.isOpen && (
        <div className="coming-up-open">
          {week.days.length === 0 ? (
            <p className="coming-up-nothing">Nothing set to a day</p>
          ) : (
            <ul className="coming-up-days">
              {week.days.map((day) => (
                <li key={day.date} className="coming-up-day">
                  <span className="coming-up-date">{day.label}</span>
                  <ul className="coming-up-rows">
                    {day.rows.map((row) => (
                      <li key={row.key}>
                        <button type="button" className="coming-up-row" onClick={() => onOpen(row)}>
                          <span className="coming-up-mark" data-kind={row.kind} aria-hidden="true" />
                          <span className="coming-up-text">
                            <span>{row.title}</span>
                            {row.detail && <span className="coming-up-detail">{row.detail}</span>}
                          </span>
                          <span className="coming-up-go" aria-hidden="true">
                            ›
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="coming-up-see-week" onClick={onShowWeek}>
            See the week ›
          </button>
        </div>
      )}
    </li>
  )
}
