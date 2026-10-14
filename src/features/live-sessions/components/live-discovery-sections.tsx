import { cn } from "@/utils/utils"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { LiveSessionCard } from "./live-session-card"
import { UpcomingLiveSessionCard } from "./upcoming-live-session-card"
import type { LiveSessionWithPresenting } from "../queries/get-live-sessions-with-presenting"

export type { LiveSessionWithPresenting }

export interface UpcomingLiveSessionSummary {
  id: string
  title: string
  scheduled_start_at: string
}

interface LiveDiscoverySectionsProps {
  liveSessions: LiveSessionWithPresenting[]
  upcomingSessions: UpcomingLiveSessionSummary[]
  // Opt-in, off by default — every existing caller (the full /live
  // discovery page) keeps its current fixed 1/2/3-column grid unless it
  // explicitly asks otherwise. The landing page's preview strip is the
  // only caller that passes this: it wants the approved wireframe's own
  // sizing (`repeat(auto-fill, minmax(240px, 1fr))`), which packs more,
  // smaller cards per row than the fixed-column grid does at wide
  // viewports.
  compact?: boolean
  // Opt-in, off by default (the full /live page keeps its single combined
  // empty card). When passed, each section is evaluated on its own: an
  // empty section whose flag is true keeps its heading and shows a compact
  // empty state in place of cards; an empty section whose flag is false is
  // left out entirely. The landing page passes false for a section whose
  // fetch failed, so an empty state never stands in for an error.
  sectionEmptyStates?: { live: boolean; upcoming: boolean }
}

function SectionEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Card>
      <EmptyState title={title} description={description} className="gap-1 px-4 py-6" />
    </Card>
  )
}

function BroadcastIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="5" width="18" height="12" rx="2" />
      <path d="M9 9l4 2.5L9 14z" />
    </svg>
  )
}

// Pure composition, no data fetching — receives exactly what the page
// already fetched via getPublicLiveSessions/getPublicUpcomingLiveSessions
// (+ the per-session active-presentation lookup composed in the page).
// The empty state below only covers "no live and no upcoming sessions";
// browsing published listings remains a separate, always-rendered
// section on the page itself (matching the wireframe's own layout,
// where "Browse Listings" appears in every discovery state, not just
// the empty one).
export function LiveDiscoverySections({
  liveSessions,
  upcomingSessions,
  compact,
  sectionEmptyStates,
}: LiveDiscoverySectionsProps) {
  const gridClassName = cn(
    "grid gap-3.5",
    compact ? "grid-cols-[repeat(auto-fill,minmax(240px,1fr))]" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
  )

  if (!sectionEmptyStates && liveSessions.length === 0 && upcomingSessions.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<BroadcastIcon />}
          title="No one is live right now"
          description="Nothing's scheduled either at the moment. Check back soon, or browse everything currently in stock below."
          className="py-12"
        />
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      {(liveSessions.length > 0 || sectionEmptyStates?.live) && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-1 rounded-full bg-destructive" />
            <h2 className="text-destructive text-xs font-bold tracking-wide uppercase">Live Now</h2>
            {liveSessions.length > 0 && (
              <span className="text-muted-foreground bg-card border-border ml-auto rounded-full border px-2 py-0.5 text-xs">
                {liveSessions.length} {liveSessions.length === 1 ? "session" : "sessions"}
              </span>
            )}
          </div>
          {liveSessions.length > 0 ? (
            <div className={gridClassName}>
              {liveSessions.map((session) => (
                <LiveSessionCard
                  key={session.id}
                  sessionId={session.id}
                  title={session.title}
                  availability={session.availability}
                  presenting={session.presenting}
                />
              ))}
            </div>
          ) : (
            <SectionEmptyState
              title="No live sessions right now"
              description="Check back soon to watch suppliers present their vintage stock live. You can explore the listings below"
            />
          )}
        </section>
      )}

      {(upcomingSessions.length > 0 || sectionEmptyStates?.upcoming) && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="bg-muted-foreground h-3 w-1 rounded-full" />
            <h2 className="text-muted-foreground text-xs font-bold tracking-wide uppercase">Upcoming</h2>
            {upcomingSessions.length > 0 && (
              <span className="text-muted-foreground bg-card border-border ml-auto rounded-full border px-2 py-0.5 text-xs">
                {upcomingSessions.length} {upcomingSessions.length === 1 ? "session" : "sessions"}
              </span>
            )}
          </div>
          {upcomingSessions.length > 0 ? (
            <div className={gridClassName}>
              {upcomingSessions.map((session) => (
                <UpcomingLiveSessionCard
                  key={session.id}
                  title={session.title}
                  scheduledStartAt={session.scheduled_start_at}
                />
              ))}
            </div>
          ) : (
            <SectionEmptyState
              title="No upcoming sessions"
              description="There are no scheduled live sessions at the moment. You can browse the listings below."
            />
          )}
        </section>
      )}
    </div>
  )
}
