'use client'

import { Fragment, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Button, buttonVariants } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { cn } from '@/utils/utils'
import type { LiveSession } from '../types'
import {
  DEFAULT_SESSION_FILTER,
  SESSION_FILTERS,
  SESSION_FILTER_EMPTY_STATES,
  countSessionsByFilter,
  filterSessionsByStatus,
  type SessionFilter,
} from '../session-filter'

export interface SupplierLiveSessionListItem {
  id: string
  status: LiveSession['status']
  // The existing SupplierLiveSessionRow, rendered by the page.
  row: ReactNode
}

function EmptyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="5" width="18" height="12" rx="2" />
      <path d="M7 9l3 2.5L7 14" />
    </svg>
  )
}

// Status filter for the supplier's sessions. Filters the already-loaded
// list in place (no navigation, no extra request); the selection is local
// state, so a data refresh re-filters the new list under the same filter.
export function SupplierLiveSessionsList({ items }: { items: SupplierLiveSessionListItem[] }) {
  const [filter, setFilter] = useState<SessionFilter>(DEFAULT_SESSION_FILTER)
  const counts = countSessionsByFilter(items)
  const visible = filterSessionsByStatus(items, filter)
  const empty = SESSION_FILTER_EMPTY_STATES[filter]

  let emptyAction: ReactNode = null
  if (filter === 'Live' && counts.Scheduled > 0) {
    emptyAction = (
      <Button type="button" variant="outline" onClick={() => setFilter('Scheduled')}>
        View scheduled sessions
      </Button>
    )
  } else if (filter === 'Scheduled') {
    emptyAction = (
      <Link href="/supplier/live-sessions/new" className={buttonVariants()}>
        Schedule Session
      </Link>
    )
  } else if (filter === 'All') {
    emptyAction = (
      <Link href="/supplier/live-sessions/new" className={buttonVariants()}>
        Create your first Live Session
      </Link>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Filter sessions by status"
        className="border-border bg-card flex w-full gap-1 overflow-x-auto rounded-lg border p-1 sm:w-fit"
      >
        {SESSION_FILTERS.map((option) => {
          const selected = option === filter
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => setFilter(option)}
              className={cn(
                'flex min-h-8 flex-1 shrink-0 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none sm:px-3',
                selected ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {option}
              {/* Counts hide on the narrowest phones so all five filters fit. */}
              <span className={cn('hidden tabular-nums min-[360px]:inline', selected ? 'text-background/70' : 'text-muted-foreground/70')}>
                {counts[option]}
              </span>
            </button>
          )
        })}
      </div>

      {visible.length === 0 ? (
        <Card className="py-0">
          <EmptyState icon={<EmptyIcon />} title={empty.title} description={empty.description} action={emptyAction} />
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          {visible.map((item) => (
            <Fragment key={item.id}>{item.row}</Fragment>
          ))}
        </Card>
      )}
    </div>
  )
}
