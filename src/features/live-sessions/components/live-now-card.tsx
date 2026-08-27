import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import type { LiveSession } from "../types"

interface LiveNowCardProps {
  session: LiveSession | null
  presentingListingTitle: string | null
  viewerCount: number | null
}

// Maps the wireframe's .dash-live-card (dark, brand surface) onto real
// data: session/presentingListingTitle/viewerCount are exactly what
// app/supplier/page.tsx already derives from getMyLiveSessions +
// getActivePresentation + getLiveSessionViewerCount (Pre-Stage 6) — this
// component adds no query of its own, purely presentation.
//
// The wireframe only shows this card's Live state — it has no "nothing
// live right now" example anywhere in the dashboard screen. The
// not-live branch below is an adaptation, not a reproduction: same dark
// card shape/tone for visual consistency, with a "Go live" entry point
// instead of a resume link, since there's no session to resume.
export function LiveNowCard({ session, presentingListingTitle, viewerCount }: LiveNowCardProps) {
  if (!session) {
    return (
      <div className="bg-sidebar text-sidebar-foreground flex flex-col justify-between gap-3 rounded-xl p-5">
        <div>
          <p className="text-sidebar-foreground/50 mb-2 text-xs font-bold tracking-wide uppercase">
            Live now
          </p>
          <p className="text-sidebar-foreground/70 text-sm">No live session right now.</p>
        </div>
        <Link
          href="/supplier/live-sessions"
          className={buttonVariants({ variant: "amber", className: "w-fit" })}
        >
          Go live
        </Link>
      </div>
    )
  }

  return (
    <div className="bg-sidebar text-sidebar-foreground flex flex-col justify-between gap-3 rounded-xl p-5">
      <div>
        <p className="text-sidebar-foreground/50 mb-2 text-xs font-bold tracking-wide uppercase">
          Live now
        </p>
        <p className="text-base font-extrabold">{session.title}</p>
        <p className="text-sidebar-foreground/50 mt-1 text-xs">
          {presentingListingTitle ? `Presenting: ${presentingListingTitle}` : "Nothing presenting yet"}
          {viewerCount !== null && ` · ${viewerCount} watching`}
        </p>
      </div>
      <Link
        href={`/supplier/live-sessions/${session.id}/present`}
        className={buttonVariants({ variant: "amber", className: "w-fit" })}
      >
        Resume live workspace
      </Link>
    </div>
  )
}
