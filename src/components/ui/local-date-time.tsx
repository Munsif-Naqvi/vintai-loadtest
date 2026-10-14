'use client'

import { useSyncExternalStore } from 'react'
import { formatInstant, getBrowserTimeZone } from '@/lib/datetime'

interface LocalDateTimeProps {
  // An instant: an ISO string with an offset (as timestamptz columns
  // arrive) or a Date.
  value: string | Date
  // Same options as toLocaleString(); omitted means its default output.
  options?: Intl.DateTimeFormatOptions
  className?: string
}

const subscribeToNothing = () => () => {}

// Renders an instant in the viewer's own time zone. Formatting inside a
// server component would use the server host's zone instead, so this is
// the one place times are turned into text. The server render (and the
// first client pass, so hydration matches) shows the time in UTC, labelled;
// the browser's zone takes over as soon as the page hydrates.
export function LocalDateTime({ value, options, className }: LocalDateTimeProps) {
  const timeZone = useSyncExternalStore(subscribeToNothing, getBrowserTimeZone, () => null)
  const instant = new Date(value)

  return (
    <time dateTime={instant.toISOString()} className={className}>
      {timeZone ? formatInstant(instant, timeZone, options) : `${formatInstant(instant, 'UTC', options)} UTC`}
    </time>
  )
}
