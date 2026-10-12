'use client'

import { useCallback, useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { useDeadlineCountdown, formatCountdown } from './live-session-countdown'
import { BROADCAST_STARTUP_REMINDER_MS } from '../broadcast-lifecycle'
import { extendBroadcastStartup, type StartupTimingState } from '../actions/extend-broadcast-startup'

interface BroadcastStartupCountdownProps {
  sessionId: string
  // Server-clock epoch ms, already including the extension if granted.
  deadlineMs: number
  clockOffsetMs: number
  extensionUsed: boolean
  // Apply authoritative timing returned by the server (granted or refused).
  onTimingUpdate: (state: StartupTimingState) => void
}

// "Continue without extending" only hides the prompt — it never touches the
// deadline. Remembered per session in sessionStorage (a per-tab
// convenience, not lifecycle state) so a refresh doesn't reopen it.
const dismissedKey = (sessionId: string) => `vintai:startup-extension-dismissed:${sessionId}`
const dismissListeners = new Set<() => void>()

function readDismissed(sessionId: string): boolean {
  try {
    return window.sessionStorage.getItem(dismissedKey(sessionId)) === '1'
  } catch {
    return false
  }
}

function writeDismissed(sessionId: string) {
  try {
    window.sessionStorage.setItem(dismissedKey(sessionId), '1')
  } catch {
    // Storage unavailable (private mode etc.): the in-memory flag below
    // still hides the prompt for this page view.
  }
  dismissListeners.forEach((listener) => listener())
}

const noopSubscribe = () => () => {}

function subscribeDismissed(listener: () => void) {
  dismissListeners.add(listener)
  return () => {
    dismissListeners.delete(listener)
  }
}

// Startup deadline (2026-10-12): 3 minutes from activation to start
// broadcasting, extendable once by 2 minutes. The deadline itself is
// enforced by the database (expire_overdue_live_sessions(),
// extend_broadcast_startup()); this component shows it, offers the
// extension at 30 seconds remaining, and asks the server to re-check when
// it reaches zero. The prompt appears whenever the authoritative remaining
// time is at or under 30 seconds — including straight after a refresh —
// unless the extension has been used or the supplier dismissed it.
export function BroadcastStartupCountdown({
  sessionId,
  deadlineMs,
  clockOffsetMs,
  extensionUsed,
  onTimingUpdate,
}: BroadcastStartupCountdownProps) {
  const router = useRouter()
  const handleExpired = useCallback(() => router.refresh(), [router])
  const remainingMs = useDeadlineCountdown(sessionId, deadlineMs, clockOffsetMs, handleExpired)
  const display = formatCountdown(remainingMs)

  const storedDismissal = useSyncExternalStore(
    subscribeDismissed,
    () => readDismissed(sessionId),
    () => false
  )
  const [dismissedThisView, setDismissedThisView] = useState(false)
  const isDismissed = storedDismissal || dismissedThisView
  // The prompt is only rendered once hydrated: the server can't see the
  // stored dismissal (it would flash back open on refresh), and a button
  // rendered before hydration would ignore clicks.
  const isHydrated = useSyncExternalStore(noopSubscribe, () => true, () => false)

  const [isExtending, startExtending] = useTransition()
  const [extendError, setExtendError] = useState<string | null>(null)

  const isFinalSeconds = remainingMs > 0 && remainingMs <= BROADCAST_STARTUP_REMINDER_MS
  const showPrompt = isHydrated && isFinalSeconds && !extensionUsed && !isDismissed

  function handleExtend() {
    if (isExtending || extensionUsed) {
      return
    }
    setExtendError(null)
    startExtending(async () => {
      const result = await extendBroadcastStartup(sessionId)
      if (result.state) {
        onTimingUpdate(result.state)
      }
      if (!result.success) {
        setExtendError(result.error)
        if (result.state && result.state.status !== 'Live') {
          router.refresh()
        }
      }
    })
  }

  function handleDismiss() {
    setDismissedThisView(true)
    writeDismissed(sessionId)
  }

  const extensionNote = extensionUsed
    ? ' Extension used: 2 minutes were added. No further extensions are available.'
    : ''

  if (remainingMs <= 0) {
    return (
      <div role="status" className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-xs font-semibold">
        Startup window over. Checking with the server…
      </div>
    )
  }

  if (showPrompt) {
    return (
      <div
        role="alertdialog"
        aria-modal="false"
        aria-labelledby={`startup-extension-title-${sessionId}`}
        aria-describedby={`startup-extension-body-${sessionId}`}
        className="bg-destructive-muted text-destructive flex flex-col gap-2 rounded-lg px-3 py-2.5 text-xs"
      >
        <p id={`startup-extension-title-${sessionId}`} className="text-sm font-bold">
          Startup window almost over: {display} left
        </p>
        <p id={`startup-extension-body-${sessionId}`} className="font-medium">
          Broadcasting hasn’t started. If it doesn’t start within {display}, this session will end.
          Selecting “Extend by 2 minutes” adds 120 seconds to this deadline. You can extend only
          once, and extending doesn’t start the broadcast.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleExtend} disabled={isExtending}>
            {isExtending ? 'Extending…' : 'Extend by 2 minutes'}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleDismiss} disabled={isExtending}>
            Continue without extending
          </Button>
        </div>
        {extendError && <p role="alert">{extendError}</p>}
      </div>
    )
  }

  return (
    <div
      role={isFinalSeconds ? 'alert' : 'status'}
      className={`rounded-lg px-3 py-2 text-xs font-semibold ${
        isFinalSeconds ? 'bg-destructive-muted text-destructive' : 'bg-warning-muted text-warning'
      }`}
    >
      {isFinalSeconds
        ? `Start broadcasting now. Not broadcasting yet. This session will end in ${display} if no broadcast starts.`
        : `Waiting for broadcast to start. Not broadcasting yet. Start broadcasting within ${display} or this session will end.`}
      {extensionNote}
      {extendError && <span className="mt-1 block">{extendError}</span>}
    </div>
  )
}
