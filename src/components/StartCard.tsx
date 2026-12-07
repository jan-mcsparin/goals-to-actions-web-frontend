import type { StartStep } from '../domain/startStep.ts'
import './StartCard.css'

type StartCardProps = {
  step: StartStep
  // Opens Add on the step's tab.
  onStart: (step: StartStep) => void
}

// Where a new account starts (#116): on Today and the Aspirations tab.
export function StartCard({ step, onStart }: StartCardProps) {
  return (
    <section className="start-card" aria-label={step.title}>
      <h2 className="start-card-title">{step.title}</h2>
      <p className="start-card-text">{step.text}</p>
      <button type="button" className="start-card-action" onClick={() => onStart(step)}>
        {step.action}
      </button>
    </section>
  )
}
