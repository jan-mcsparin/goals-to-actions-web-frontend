// Settings: the one dial, intensity; when next week is planned if the person hasn't (spec 118);
// and the few other preferences, shown.
// Opened only when the person chooses; nothing here suggests a change. Sign
// out sits at the bottom, under Account, and asks once.
import { useState } from 'react'
import { Loading } from '../components/Loading.tsx'
import { BackLink } from '../components/BackLink.tsx'
import { ScreenMessage } from '../components/ScreenMessage.tsx'
import { SignOutSheet } from '../components/SignOutSheet.tsx'
import { capLine, INTENSITIES, isPlanNextWeek, PLAN_NEXT_WEEK_CHOICES } from '../domain/settings.ts'
import { useFleetingMessage } from '../hooks/useFleetingMessage.ts'
import { useSettings } from '../hooks/useSettings.ts'
import './Settings.css'

type SettingsProps = {
  onBack: () => void
  onSignOut: () => void
  signingOut?: boolean
  // Changes signing out couldn't send (useSession).
  unsent?: number
  onCancelSignOut?: () => void
}

export function Settings({ onBack, onSignOut, signingOut, unsent, onCancelSignOut }: SettingsProps) {
  const [askingToSignOut, setAskingToSignOut] = useState(false)
  const { loaded, intensity, planNextWeek, chooseIntensity, choosePlanNextWeek, exportData, message, clearMessage } =
    useSettings()
  // With nothing loaded, the message stays.
  const shownMessage = useFleetingMessage(message, { sticky: !loaded, onGone: clearMessage })

  return (
    <main className="settings" aria-busy={!loaded && !message}>
      <header className="screen-top">
        <BackLink to="Aspirations" onBack={onBack} />
        <h1 className="screen-title">Settings</h1>
      </header>

      {!loaded && !message && <Loading />}

      {loaded && (
        <section className="settings-intensity" aria-labelledby="intensity-heading">
          <h2 id="intensity-heading">Intensity</h2>
          {/* Native radios: arrow keys move the choice, and each move saves. */}
          <div
            className="intensity-choice"
            role="radiogroup"
            aria-labelledby="intensity-heading"
            aria-describedby="intensity-note"
          >
            {INTENSITIES.map((choice) => (
              <label key={choice.value}>
                <input
                  type="radio"
                  name="intensity"
                  value={choice.value}
                  checked={intensity === choice.value}
                  onChange={() => chooseIntensity(choice.value)}
                  aria-labelledby={`intensity-${choice.value}`}
                  aria-describedby={`intensity-${choice.value}-cap`}
                />
                <span id={`intensity-${choice.value}`}>{choice.label}</span>
                <span id={`intensity-${choice.value}-cap`} className="intensity-cap">
                  {capLine(choice.value)}
                </span>
              </label>
            ))}
          </div>
          <p id="intensity-note" className="settings-note">
            Sets how full days are and how much is free.
          </p>
        </section>
      )}

      {/* Fixed, so plain text, not a row that looks changeable (L8). */}
      <p className="settings-note settings-weeks">Weeks start on Monday.</p>

      {planNextWeek && (
        <section className="settings-plan-next-week">
          <label htmlFor="plan-next-week">If I haven't planned next week, plan it</label>
          <select
            id="plan-next-week"
            value={planNextWeek}
            aria-describedby="plan-next-week-note"
            onChange={(event) => isPlanNextWeek(event.target.value) && choosePlanNextWeek(event.target.value)}
          >
            {PLAN_NEXT_WEEK_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          <p id="plan-next-week-note" className="settings-note">
            You can always plan it earlier yourself, from Week.
          </p>
        </section>
      )}

      <dl className="settings-rows">
        <div className="settings-row">
          <dt>Notifications</dt>
          <dd>Off</dd>
        </div>
      </dl>

      {loaded && (
        <button type="button" className="settings-row settings-export" onClick={exportData}>
          Export my data
        </button>
      )}

      <section className="settings-account" aria-labelledby="account-heading">
        <h2 id="account-heading">Account</h2>
        <button type="button" className="settings-row settings-sign-out" onClick={() => setAskingToSignOut(true)}>
          Sign out
        </button>
      </section>

      <SignOutSheet
        open={askingToSignOut}
        busy={signingOut}
        unsent={unsent}
        onSignOut={onSignOut}
        onClose={() => {
          setAskingToSignOut(false)
          onCancelSignOut?.()
        }}
      />
      <ScreenMessage message={shownMessage.shown} onDismiss={shownMessage.dismiss} />
    </main>
  )
}
