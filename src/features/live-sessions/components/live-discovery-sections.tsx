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
  // Below sm each section is one swipeable row (cards ~80% wide, so the
  // next one peeks in) instead of a tall stack; from sm up, a grid.
  const gridClassName = cn(
    "scrollbar-none relative -mx-4 flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 *:w-[80%] *:shrink-0 *:snap-start sm:mx-0 sm:grid sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 sm:*:w-auto",
    compact ? "sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]" : "sm:grid-cols-2 lg:grid-cols-3"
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
    <div className="flex flex-col gap-7">
      {(liveSessions.length > 0 || sectionEmptyStates?.live) && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="bg-live motion-safe:animate-pulse size-2 rounded-full" />
            <h2 className="text-live font-sans text-xs font-bold tracking-wider uppercase">Live Now</h2>
            {liveSessions.length > 0 && (
              <span className="text-muted-foreground bg-muted ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium">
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
                  viewerCount={session.viewerCount}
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
            <span aria-hidden="true" className="bg-gold size-2 rounded-full" />
            <h2 className="text-gold-ink font-sans text-xs font-bold tracking-wider uppercase">Upcoming</h2>
            {upcomingSessions.length > 0 && (
              <span className="text-muted-foreground bg-muted ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium">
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
