import { useCallback, useEffect, useState } from 'react'
import { mondayOfDay } from './api/dates.ts'
import { flush, installTriggers } from './api/queue.ts'
import { AddSheet } from './components/AddSheet.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ScreenMessage } from './components/ScreenMessage.tsx'
import { SessionEndedSheet } from './components/SessionEndedSheet.tsx'
import { SignedOutBanner } from './components/SignedOutBanner.tsx'
import { TabBar } from './components/TabBar.tsx'
import type { StartStep } from './domain/startStep.ts'
import { addOriginFor, type AddOrigin } from './hooks/useAdd.ts'
import { DataRevision, useRevisionCounter } from './hooks/dataRevision.ts'
import { useFleetingMessage } from './hooks/useFleetingMessage.ts'
import { useMessageDay } from './hooks/useMessageDay.ts'
import { useNavigation, type Screen } from './hooks/useNavigation.ts'
import { useQueue } from './hooks/useQueue.ts'
import { keptNewAccount } from './hooks/useStartStep.ts'
import { useSession, type UseSession } from './hooks/useSession.ts'
import { useToday } from './hooks/useToday.ts'
import { Aspiration } from './screens/Aspiration.tsx'
import { Aspirations } from './screens/Aspirations.tsx'
import { ComingUp } from './screens/ComingUp.tsx'
import { Day } from './screens/Day.tsx'
import { GoalDetail } from './screens/GoalDetail.tsx'
import { Settings } from './screens/Settings.tsx'
import { SignIn } from './screens/SignIn.tsx'
import { Upkeep } from './screens/Upkeep.tsx'
import { Week } from './screens/Week.tsx'
import { tabOf } from './storage/navigation.ts'
import './App.css'

function App() {
  const today = useToday()
  const { current, goTo } = useNavigation()
  // Stable, so the Aspiration page's not-found effect runs once.
  const backToAspirations = useCallback(() => goTo({ screen: 'aspirations' }), [goTo])
  // The Add sheet, open while there's an origin. After a save the open screen
  // loads again (the data revision) and the app's own message says where it went.
  const [adding, setAdding] = useState<AddOrigin>()
  const { revision, bump } = useRevisionCounter()
  const [confirmation, setConfirmation] = useState<string>()
  const shownConfirmation = useFleetingMessage(confirmation)
  const { messageDay: confirmationDay, nameDay } = useMessageDay(confirmation)
  // Signed out with nothing stored, the sign-in page takes the app's place. A
  // session that ended over what's stored keeps the screen, with a sheet, then
  // a banner (ADR-012). Signing in sends what waited (ADR-010), then loads the
  // open screen again.
  const session = useSession(
    useCallback(() => {
      void flush().finally(bump)
    }, [bump]),
  )

  // Signed out, the screen that was open goes with everything else: signing in lands on Today.
  useEffect(() => {
    if (session.status === 'signedOut') goTo({ screen: 'today' })
  }, [session.status, goTo])

  // What waited is sent on opening, on coming back to the front and when the
  // network is back; each new change sends too (api/queue.ts).
  useEffect(() => {
    void flush()
    return installTriggers()
  }, [])

  // Cleared on open, so the same line after the next save shows again.
  // A new account's + opens on Aspiration; a link that names its tab doesn't ask.
  async function openAdd(opening: Partial<AddOrigin> = {}) {
    setConfirmation(undefined)
    const newAccount = opening.tab === undefined && (await keptNewAccount())
    setAdding({ ...addOriginFor(current, today, newAccount), ...opening })
  }

  // A new account's start card: Add on the Aspiration tab, or the Goal tab for its aspiration.
  function startAdd(step: StartStep) {
    openAdd(step.kind === 'goal' ? { tab: 'goal', aspirationId: step.aspirationId } : { tab: 'aspiration' })
  }

  // A new goal opens on its own page, where milestones are added.
  function saved(line: string, open?: Screen, day?: string) {
    setAdding(undefined)
    bump()
    if (open) goTo(open)
    setConfirmation(line)
    if (day) nameDay(line, day)
  }

  // Today opens as Today; any other day as a day of its week.
  function openDay(date: string) {
    goTo(date === today ? { screen: 'today' } : { screen: 'day', date })
  }

  const onNamedDay =
    (current.screen === 'today' && confirmationDay === today) || (current.screen === 'day' && current.date === confirmationDay)
  const openConfirmationDay = confirmationDay && !onNamedDay ? () => openDay(confirmationDay) : undefined

  if (session.status === 'signedOut') return <SignIn session={session} />

  return (
    <DataRevision value={revision}>
      <div className="app">
        {session.status === 'sessionEnded' && <SessionEnded session={session} />}
        {/* Only the open screen: a screen that fails to draw leaves the tab bar
            and + working, and any other screen starts fresh. */}
        <ErrorBoundary key={JSON.stringify(current)}>
          {current.screen === 'today' && (
            <Day
              key="today"
              date={today}
              today={today}
              signedOut={session.status !== 'signedIn'}
              onOpenComingUp={() => goTo({ screen: 'comingUp', from: { screen: 'today' } })}
              onOpenGoal={(goalId) => goTo({ screen: 'goal', goalId, from: { screen: 'today' } })}
              onStart={startAdd}
              onOpenDay={openDay}
            />
          )}
          {current.screen === 'week' && (
            <Week
              today={today}
              week={current.week}
              onShowWeek={(week) => goTo(week ? { screen: 'week', week } : { screen: 'week' })}
              onOpenDay={(date) => goTo({ screen: 'day', date })}
              onOpenComingUp={(week) => goTo({ screen: 'comingUp', from: week ? { screen: 'week', week } : { screen: 'week' } })}
              onOpenGoal={(goalId) =>
                goTo({ screen: 'goal', goalId, from: current.week ? { screen: 'week', week: current.week } : { screen: 'week' } })
              }
              onStart={startAdd}
            />
          )}
          {current.screen === 'day' && (
            <Day
              key={current.date}
              date={current.date}
              today={today}
              backLabel={current.from && 'Coming up'}
              onBack={() => goTo(current.from ?? { screen: 'week', week: mondayOfDay(current.date) })}
              onOpenGoal={(goalId) => goTo({ screen: 'goal', goalId, from: current })}
              onOpenDay={openDay}
            />
          )}
          {current.screen === 'comingUp' && (
            <ComingUp
              today={today}
              backTo={current.from.screen === 'week' ? 'Week' : 'Today'}
              onBack={() => goTo(current.from)}
              onOpenDay={(date) => goTo({ screen: 'day', date, from: current })}
              onOpenGoal={(goalId) => goTo({ screen: 'goal', goalId, from: current })}
              onShowWeek={(week) => goTo({ screen: 'week', week })}
            />
          )}
          {current.screen === 'aspirations' && (
            <Aspirations
              today={today}
              onOpenAspiration={(aspirationId) => goTo({ screen: 'aspiration', aspirationId })}
              onOpenGoal={(goalId) => goTo({ screen: 'goal', goalId, from: { screen: 'aspirations' } })}
              onOpenUpkeep={() => goTo({ screen: 'upkeep' })}
              onOpenSettings={() => goTo({ screen: 'settings' })}
              onStart={startAdd}
            />
          )}
          {current.screen === 'settings' && (
            <Settings
              onBack={backToAspirations}
              onSignOut={session.signOut}
              signingOut={session.busy}
              unsent={session.unsent}
              onCancelSignOut={session.cancelSignOut}
            />
          )}
          {current.screen === 'upkeep' && (
            <Upkeep
              today={today}
              onBack={() => goTo({ screen: 'aspirations' })}
              onAddRecurring={() => openAdd({ tab: 'recurring' })}
              onOpenDay={openDay}
            />
          )}
          {current.screen === 'aspiration' && (
            <Aspiration
              key={current.aspirationId}
              aspirationId={current.aspirationId}
              today={today}
              onBack={backToAspirations}
              onRetired={backToAspirations}
              onAddGoal={() => openAdd({ tab: 'goal', aspirationId: current.aspirationId })}
              onAddRecurring={() => openAdd({ tab: 'recurring', aspirationId: current.aspirationId })}
              onOpenGoal={(goalId) =>
                goTo({ screen: 'goal', goalId, from: { screen: 'aspiration', aspirationId: current.aspirationId } })
              }
            />
          )}
          {current.screen === 'goal' && (
            <GoalDetail
              key={current.goalId}
              goalId={current.goalId}
              from={current.from}
              today={today}
              onBack={() => goTo(current.from)}
              onOpenAspiration={(aspirationId) => goTo({ screen: 'aspiration', aspirationId })}
              onNotFound={backToAspirations}
              onKeepGoing={({ name, fromGoalId, aspirationId }) =>
                openAdd({ tab: 'recurring', aspirationId, recurring: { name, fromGoalId } })
              }
              onOpenDay={openDay}
            />
          )}
        </ErrorBoundary>
        <ScreenMessage message={shownConfirmation.shown} onTap={openConfirmationDay} onDismiss={shownConfirmation.dismiss} />
        <TabBar current={tabOf(current)} onSelect={(tab) => goTo({ screen: tab })} onAdd={() => openAdd()} />
        <AddSheet
          origin={adding}
          today={today}
          onSaved={saved}
          onChanged={bump}
          onClose={() => setAdding(undefined)}
        />
      </div>
    </DataRevision>
  )
}

// The session ended over what's stored: the sheet, or after Not now the banner,
// each with the count waiting. Its own component, so only it follows the queue.
function SessionEnded({ session }: { session: UseSession }) {
  const { waiting } = useQueue()
  return (
    <>
      {!session.askingToSignIn && <SignedOutBanner waiting={waiting} busy={session.busy} onSignIn={session.signIn} />}
      <SessionEndedSheet
        open={session.askingToSignIn}
        waiting={waiting}
        busy={session.busy}
        message={session.message}
        onSignIn={session.signIn}
        onNotNow={session.notNow}
        onCode={session.canUsePasskey ? undefined : (code) => void session.submitCode(code)}
      />
    </>
  )
}

export default App
